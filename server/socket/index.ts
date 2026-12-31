import type { Server as HttpServer } from "node:http";
import { Server, type Socket } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import { env } from "../config/env";
import { getRedis } from "../db/redis";
import { httpLogger } from "../middleware/logger";
import { MESSAGE_CHANNELS, type MessageChannel } from "../models/Message";
import { postMessage } from "../services/chat.service";
import { quandRevoque } from "../services/revocation.service";
import { verifyAccessToken, type JwtUser } from "../services/token.service";
import { AppError } from "../utils/AppError";

const log = httpLogger.logger;

let ioInstance: Server | null = null;

export interface NotificationEventPayload {
  id: string;
  titre: string;
  detail: string;
  isAlerte: boolean;
  niveau: "critique" | "attention" | "info";
  audience: string;
  canaux: string[];
  date: string;
  idResidence: string;
  webUrl: string;
  mobileRoute: string;
  kind?: "annonce" | "alerte" | "maintenance" | "paiement" | "chat";
}

export function getIO(): Server | null {
  return ioInstance;
}

// Rooms are derived from the verified token only. Clients can never pick a room themselves.
//   residence:{id}         everyone of a residence (residents + its staff): residence-wide notifications
//   batiment:{id}          residents + sub-admin of a building: building-only notifications
//   staff:{idResidence}    admin + sub-admins of a residence: things only staff should see
//   user:{id}              one account: direct messages
//   chat:residence/batiment:{id}  residents only: group chat
export function roomsFor(user: JwtUser): string[] {
  const rooms = [`user:${user.sub}`];
  const isResident = user.roles.includes("resident");
  const isStaff = user.roles.includes("admin") || user.roles.includes("sub_admin");
  if (user.idResidence && (isResident || isStaff)) rooms.push(`residence:${user.idResidence}`);
  if (user.idBatiment && (isResident || user.roles.includes("sub_admin"))) rooms.push(`batiment:${user.idBatiment}`);
  if (isStaff && user.idResidence) rooms.push(`staff:${user.idResidence}`);
  if (isResident && user.idResidence) rooms.push(`chat:residence:${user.idResidence}`);
  if (isResident && user.idBatiment) rooms.push(`chat:batiment:${user.idBatiment}`);
  return rooms;
}

function assignRooms(socket: Socket, user: JwtUser | undefined): void {
  for (const room of socket.rooms) {
    if (room !== socket.id) void socket.leave(room);
  }
  socket.data.user = user;
  if (user) void socket.join(roomsFor(user));
}

// Residence-wide notification, or building-only when `idBatiment` is given
// (staff of the residence always receive both).
export function broadcastNotification(idResidence: string, payload: NotificationEventPayload, idBatiment?: string | null): void {
  if (!ioInstance) return;
  log.debug({ idResidence, idBatiment, kind: payload.kind }, "broadcasting notification");
  const rooms = idBatiment ? [`batiment:${idBatiment}`, `staff:${idResidence}`] : [`residence:${idResidence}`];
  ioInstance.to(rooms).emit("new_notification", payload);
}

// Notification for the staff of a residence only (e.g. a resident reported an incident).
export function notifyStaff(idResidence: string, payload: NotificationEventPayload): void {
  ioInstance?.to(`staff:${idResidence}`).emit("new_notification", payload);
}

// Notification for one account only (e.g. the resident whose incident changed status).
export function notifyUser(userId: string, payload: NotificationEventPayload): void {
  ioInstance?.to(`user:${userId}`).emit("new_notification", payload);
}

// Small per-socket rate limit for chat: at most 20 messages every 30 seconds.
const CHAT_WINDOW_MS = 30_000;
const CHAT_MAX_IN_WINDOW = 20;

function allowChat(socket: Socket): boolean {
  const now = Date.now();
  const recent = ((socket.data.chatTimes as number[] | undefined) ?? []).filter((t) => now - t < CHAT_WINDOW_MS);
  if (recent.length >= CHAT_MAX_IN_WINDOW) {
    socket.data.chatTimes = recent;
    return false;
  }
  recent.push(now);
  socket.data.chatTimes = recent;
  return true;
}

type SendMessageInput = { channelId?: string; recipientId?: string; text?: unknown; clientId?: unknown };
type SendAck = (res: { ok: boolean; message?: string; id?: string }) => void;

export function initSocket(server: HttpServer): Server {
  const io = new Server(server, {
    cors: {
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (env.corsOrigins.includes(origin)) return callback(null, true);
        if (env.nodeEnv === "development") {
          if (/^http:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2|192\.168\.\d+\.\d+|172\.\d+\.\d+\.\d+)(:\d+)?$/.test(origin)) {
            return callback(null, true);
          }
        }
        return callback(new Error("Origin not allowed"));
      },
      credentials: true,
    },
    maxHttpBufferSize: 64 * 1024,
  });

  ioInstance = io;
  // Deleted account or new password: whatever is still open is cut.
  quandRevoque((id) => io.in(`user:${id}`).disconnectSockets(true));

  // Scale Socket.IO across multiple instances via Redis pub/sub.
  const redis = getRedis();
  if (redis) {
    io.adapter(createAdapter(redis, redis.duplicate()));
  }

  // A valid access token is required. Only in development, and only when SOCKET_REQUIRE_AUTH
  // is off, an anonymous socket may connect; it joins no room and so receives nothing.
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (typeof token === "string" && token.length > 0) {
      try {
        socket.data.user = verifyAccessToken(token);
        return next();
      } catch {
        return next(new Error("Unauthorized"));
      }
    }
    if (!env.isProd && !env.socketRequireAuth) return next();
    return next(new Error("Unauthorized"));
  });

  io.on("connection", (socket) => {
    assignRooms(socket, socket.data.user as JwtUser | undefined);
    socket.emit("connected", { ok: true, socketId: socket.id });

    // Called after the client rotates its access token. The rooms are recomputed from the new token.
    socket.on("authenticate", (token: unknown, cb?: (res: { ok: boolean }) => void) => {
      if (typeof token !== "string" || token.length === 0) {
        if (typeof cb === "function") cb({ ok: false });
        return;
      }
      try {
        assignRooms(socket, verifyAccessToken(token));
        log.debug({ socketId: socket.id }, "socket authenticated");
        if (typeof cb === "function") cb({ ok: true });
      } catch {
        log.warn({ socketId: socket.id }, "socket authentication failed");
        assignRooms(socket, undefined);
        if (typeof cb === "function") cb({ ok: false });
      }
    });

    socket.on("send_message", async (data: SendMessageInput, ack?: SendAck) => {
      const reply = (res: Parameters<SendAck>[0]) => {
        if (typeof ack === "function") ack(res);
      };
      const user = socket.data.user as JwtUser | undefined;
      if (!user || !user.roles.includes("resident")) return reply({ ok: false, message: "Non autorisé" });
      if (user.mustChangePassword) return reply({ ok: false, message: "Changez votre mot de passe avant de continuer" });
      if (!allowChat(socket)) return reply({ ok: false, message: "Trop de messages, patientez un instant" });

      const channel = (data?.recipientId ? "direct" : data?.channelId) as MessageChannel;
      if (!MESSAGE_CHANNELS.includes(channel) || typeof data?.text !== "string") {
        return reply({ ok: false, message: "Message invalide" });
      }

      try {
        const { dto, rooms } = await postMessage(user.sub, {
          channel,
          recipientId: data.recipientId,
          text: data.text,
          clientId: typeof data.clientId === "string" ? data.clientId.slice(0, 64) : undefined,
        });
        io.to(rooms).emit("new_chat_message", dto);
        reply({ ok: true, id: dto.id });
      } catch (err) {
        reply({ ok: false, message: err instanceof AppError ? err.message : "Envoi impossible" });
        if (!(err instanceof AppError)) log.error({ err }, "chat message failed");
      }
    });
  });

  return io;
}
