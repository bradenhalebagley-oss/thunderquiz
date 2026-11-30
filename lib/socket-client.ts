"use client";

import { io, type Socket } from "socket.io-client";

let socket: Socket | null = null;

export function getSocket() {
  if (!socket) {
    socket = io({
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      timeout: 12_000,
      transports: ["websocket", "polling"],
    });
  }
  return socket;
}

/** New handshake so the host cookie is included after sign-in. */
export function reconnectSocket() {
  const current = getSocket();
  if (current.connected) current.disconnect();
  current.connect();
  return current;
}
