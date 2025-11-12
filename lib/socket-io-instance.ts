import { Server as SocketIOServer } from "socket.io";

// Singleton pattern to share io instance across modules
let ioInstance: SocketIOServer | null = null;

export function setIO(io: SocketIOServer) {
  ioInstance = io;
}

export function getIOInstance(): SocketIOServer | null {
  return ioInstance;
}
