import { io, type Socket } from "socket.io-client";
import { getAccessToken, refreshSession } from "./api";

let socketInstance: Socket | null = null;

export interface RealtimeNotification {
  id: string;
  titre: string;
  detail: string;
  isAlerte: boolean;
  niveau: "critique" | "attention" | "info";
  audience: string;
  date: string;
  idResidence: string;
  webUrl: string;
  mobileRoute: string;
}

export function getSocket(): Socket {
  if (!socketInstance) {
    const wsUrl = process.env.NEXT_PUBLIC_SOCKET_URL || "http://localhost:4000";
    socketInstance = io(wsUrl, {
      withCredentials: true,
      autoConnect: true,
      transports: ["websocket", "polling"],
      auth: (cb) => {
        const token = getAccessToken();
        cb({ token });
      },
    });

    // Refused (access token expired while the server was away): Socket.IO does not retry by
    // itself in that case, so renew the token first. Without a session, nothing to do.
    socketInstance.on("connect_error", () => {
      if (socketInstance?.active || !getAccessToken()) return;
      setTimeout(() => {
        refreshSession()
          .then((account) => account && socketInstance?.connect())
          .catch(() => socketInstance?.connect());
      }, 3000);
    });

    socketInstance.on("connect", () => {
      const token = getAccessToken();
      if (token) {
        socketInstance?.emit("authenticate", token);
      }
    });
  }
  return socketInstance;
}

export function refreshSocketAuth(): void {
  if (socketInstance) {
    const token = getAccessToken();
    if (!socketInstance.connected) {
      socketInstance.connect();
    } else if (token) {
      socketInstance.emit("authenticate", token);
    }
  }
}

