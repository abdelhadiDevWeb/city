import mongoose from "mongoose";
import { httpLogger } from "../middleware/logger";
import { User } from "../models/User";
import { trustedFilter } from "../utils/mongo";

const log = httpLogger.logger;

export interface PushNotificationPayload {
  title: string;
  body: string;
  data?: Record<string, unknown>;
  sound?: "default" | null;
  priority?: "default" | "normal" | "high";
  channelId?: string;
  badge?: number;
}

interface ExpoPushTicket {
  status: "ok" | "error";
  id?: string;
  message?: string;
  details?: {
    error?: "DeviceNotRegistered" | "MessageTooBig" | "MessageRateExceeded" | "InvalidCredentials" | string;
  };
}

interface ExpoPushResponse {
  data?: ExpoPushTicket[];
  errors?: Array<{ message: string; code?: string }>;
}

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";

/**
 * Checks whether a string conforms to the Expo push token format.
 */
export function isExpoPushToken(token: string): boolean {
  if (typeof token !== "string") return false;
  return /^(ExponentPushToken|ExpoPushToken)\[.+\]$/.test(token.trim());
}

/**
 * Splits an array into chunks of the specified size.
 */
function chunkArray<T>(array: T[], chunkSize: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < array.length; i += chunkSize) {
    chunks.push(array.slice(i, i + chunkSize));
  }
  return chunks;
}

/**
 * Sends push notifications to a list of Expo push tokens.
 * Automatically chunks requests into batches of 100 (Expo limit)
 * and purges invalid or expired tokens (DeviceNotRegistered) from the database.
 */
export async function sendPushNotifications(
  tokens: string[],
  payload: PushNotificationPayload,
): Promise<{ sent: number; failed: number }> {
  // Deduplicate and validate tokens
  const validTokens = Array.from(new Set(tokens.map((t) => t.trim()))).filter(isExpoPushToken);

  if (validTokens.length === 0) {
    return { sent: 0, failed: 0 };
  }

  const chunks = chunkArray(validTokens, 100);
  let totalSent = 0;
  let totalFailed = 0;
  const staleTokens: string[] = [];

  for (const chunk of chunks) {
    const messages = chunk.map((token) => ({
      to: token,
      title: payload.title,
      body: payload.body,
      data: payload.data ?? {},
      sound: payload.sound ?? "default",
      priority: payload.priority ?? "high",
      channelId: payload.channelId ?? "default",
      badge: payload.badge,
    }));

    try {
      const response = await fetch(EXPO_PUSH_URL, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Accept-Encoding": "gzip, deflate",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(messages),
      });

      if (!response.ok) {
        log.error({ status: response.status }, "expo push HTTP error");
        totalFailed += chunk.length;
        continue;
      }

      const result = (await response.json()) as ExpoPushResponse;
      const tickets = result.data || [];

      tickets.forEach((ticket, index) => {
        const token = chunk[index];
        if (ticket.status === "ok") {
          totalSent += 1;
        } else {
          totalFailed += 1;
          log.warn({ reason: ticket.message }, "expo push ticket failed");
          if (ticket.details?.error === "DeviceNotRegistered") {
            staleTokens.push(token);
          }
        }
      });
    } catch (err) {
      log.error({ err }, "network error sending push batch");
      totalFailed += chunk.length;
    }
  }

  // Purge any tokens that Expo reported as unregistered (app uninstalled / token expired)
  if (staleTokens.length > 0) {
    try {
      await User.updateMany(trustedFilter({ pushTokens: { $in: staleTokens } }), { $pull: { pushTokens: { $in: staleTokens } } });
      log.info({ count: staleTokens.length }, "removed unregistered push tokens");
    } catch (cleanErr) {
      log.error({ err: cleanErr }, "failed to remove stale push tokens");
    }
  }

  log.info({ sent: totalSent, failed: totalFailed }, "push notifications sent");
  return { sent: totalSent, failed: totalFailed };
}

/**
 * Sends a push notification to all residents of a given residence who have registered mobile devices.
 */
export async function dispatchMobilePushForResidence(
  idResidence: string,
  data: {
    id: string;
    titre: string;
    detail: string;
    isAlerte?: boolean;
    isRappel?: boolean;
    kind?: "annonce" | "alerte" | "maintenance" | "paiement";
    route?: string;
  },
  // Narrow the audience: one building's residents, or specific residents.
  target: { idBatiment?: string | null; userIds?: string[] } = {},
): Promise<{ sent: number; failed: number }> {
  try {
    const filter: Record<string, unknown> = {
      idResidence: new mongoose.Types.ObjectId(idResidence),
      "pushTokens.0": { $exists: true },
    };
    if (target.idBatiment) filter.idBatiment = new mongoose.Types.ObjectId(target.idBatiment);
    if (target.userIds) filter._id = { $in: target.userIds.map((id) => new mongoose.Types.ObjectId(id)) };
    // The connection runs with `sanitizeFilter`, which would neutralise these `$` operators
    // (and match nobody) unless the filter is marked as built by the server.
    const users = await User.find(trustedFilter(filter), { pushTokens: 1 }).lean();

    const tokens = users.flatMap((u) => u.pushTokens || []);
    if (tokens.length === 0) {
      log.debug({ idResidence }, "no push tokens for residence");
      return { sent: 0, failed: 0 };
    }

    let title = data.titre;
    if (data.kind === "maintenance") {
      title = data.titre.startsWith("🔧") || data.titre.startsWith("🚨") ? data.titre : `🔧 [Maintenance] ${data.titre}`;
    } else if (data.kind !== "paiement" && !data.titre.startsWith("🚨") && !data.titre.startsWith("📢")) {
      const titlePrefix = data.isAlerte ? "🚨 [Alerte] " : data.isRappel ? "📢 [Rappel] " : "📢 ";
      title = `${titlePrefix}${data.titre}`;
    }

    return await sendPushNotifications(tokens, {
      title,
      body: data.detail,
      data: {
        id: data.id,
        kind: data.kind || (data.isAlerte ? "alerte" : "annonce"),
        route: data.route || "/notifications",
      },
      priority: data.isAlerte ? "high" : "default",
      sound: "default",
    });
  } catch (pushErr) {
    log.error({ err: pushErr }, "failed to dispatch push notifications");
    return { sent: 0, failed: 0 };
  }
}

