import { Server as HTTPServer } from "http";
import { Server as SocketIOServer } from "socket.io";
import jwt from "jsonwebtoken";
import { prisma } from "./prisma";
import { setIO, getIOInstance } from "./socket-io-instance";

const JWT_SECRET =
  process.env.JWT_SECRET || "your-secret-key-change-in-production";

// Standalone JWT verification for Socket.io (doesn't use Next.js cookies)
function verifyToken(token: string): { userId: string; email: string } | null {
  try {
    return jwt.verify(token, JWT_SECRET) as { userId: string; email: string };
  } catch {
    return null;
  }
}

export interface SocketUser {
  userId: string;
  profileId: string;
  email: string;
  socketId: string;
}

// Use both globalThis and Node.js global to ensure io is accessible across module boundaries
declare global {
  var __socketIO: SocketIOServer | undefined;
}

// Node.js global (for compatibility)
const globalForIO = global as unknown as { __socketIO?: SocketIOServer };

let io: SocketIOServer | null = null;
const connectedUsers = new Map<string, SocketUser>();

export function initializeSocket(server: HTTPServer) {
  io = new SocketIOServer(server, {
    cors: {
      origin: process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
      methods: ["GET", "POST"],
      credentials: true,
      allowedHeaders: ["Cookie"],
    },
    path: "/api/socket",
    allowEIO3: true, // Allow Engine.IO v3 clients
  });

  // Store in both globalThis and Node.js global for access from API routes
  globalThis.__socketIO = io;
  globalForIO.__socketIO = io;
  // Also store in singleton module
  setIO(io);

  io.on("connection", async (socket) => {
    // Authenticate user from token
    // Try auth.token first (from client), then try to parse from cookie header
    let token = socket.handshake.auth?.token;

    if (!token) {
      // Try to get from cookie header (cookies are automatically sent by browser)
      const cookieHeader = socket.handshake.headers.cookie;
      if (cookieHeader) {
        const match = cookieHeader.match(/auth-token=([^;]+)/);
        if (match) {
          // Decode URL-encoded cookie value
          token = decodeURIComponent(match[1]);
        }
      }
    }

    if (!token) {
      socket.disconnect();
      return;
    }

    const user = verifyToken(token);
    if (!user) {
      socket.disconnect();
      return;
    }

    // Get profile
    const profile = await prisma.profile.findUnique({
      where: { email: user.email },
    });

    if (!profile) {
      socket.disconnect();
      return;
    }

    const socketUser: SocketUser = {
      userId: user.userId,
      profileId: profile.id,
      email: user.email,
      socketId: socket.id,
    };

    connectedUsers.set(socket.id, socketUser);

    // Update user online status
    await prisma.profile.update({
      where: { id: profile.id },
      data: {
        is_online: true,
        last_seen: new Date(),
      },
    });

    // Notify others that user came online
    socket.broadcast.emit("user:online", {
      id: profile.id,
      email: profile.email,
      is_online: true,
      last_seen: new Date().toISOString(),
    });

    // Join user to their personal room
    socket.join(`user:${profile.id}`);

    // Handle joining conversation rooms
    socket.on("conversation:join", (conversationId: string) => {
      socket.join(`conversation:${conversationId}`);
    });

    socket.on("conversation:leave", (conversationId: string) => {
      socket.leave(`conversation:${conversationId}`);
    });

    // Handle typing indicators
    socket.on("typing:start", (data: { conversationId: string }) => {
      socket.to(`conversation:${data.conversationId}`).emit("typing:start", {
        userId: profile.id,
        email: profile.email,
        conversationId: data.conversationId,
      });
    });

    socket.on("typing:stop", (data: { conversationId: string }) => {
      socket.to(`conversation:${data.conversationId}`).emit("typing:stop", {
        userId: profile.id,
        conversationId: data.conversationId,
      });
    });

    // Handle disconnection
    socket.on("disconnect", async () => {
      connectedUsers.delete(socket.id);

      // Update user offline status
      await prisma.profile.update({
        where: { id: profile.id },
        data: {
          is_online: false,
          last_seen: new Date(),
        },
      });

      // Notify others that user went offline
      socket.broadcast.emit("user:offline", {
        id: profile.id,
        email: profile.email,
        is_online: false,
        last_seen: new Date().toISOString(),
      });
    });
  });

  return io;
}

export function getIO(): SocketIOServer {
  // Try to get from module variable first
  if (io) {
    return io;
  }

  // Try singleton module
  const singletonIO = getIOInstance();
  if (singletonIO) {
    io = singletonIO;
    return io;
  }

  // Fallback to globalThis (for API routes in different module context)
  if (globalThis.__socketIO) {
    io = globalThis.__socketIO;
    return io;
  }

  // Fallback to Node.js global
  if (globalForIO.__socketIO) {
    io = globalForIO.__socketIO;
    return io;
  }

  throw new Error("Socket.IO not initialized. Call initializeSocket first.");
}

// Helper functions to emit events from API routes
export function emitNewMessage(conversationId: string, message: any) {
  try {
    // Use getIO() to ensure we have the initialized instance
    let socketIO: SocketIOServer;
    try {
      socketIO = getIO();
    } catch (error) {
      console.error("[Socket] IO not initialized:", error);
      return;
    }

    // Ensure message has conversation_id and serialize dates to strings
    const messageWithConvId = {
      ...message,
      conversation_id: message.conversation_id || conversationId,
      created_at:
        message.created_at instanceof Date
          ? message.created_at.toISOString()
          : message.created_at,
    };

    // Explicitly remove author if it exists
    if ("author" in messageWithConvId) {
      delete (messageWithConvId as any).author;
    }

    // Emit to the conversation room
    socketIO
      .to(`conversation:${conversationId}`)
      .emit("message:new", messageWithConvId);

    // Also emit to all clients (as backup) - clients will filter by conversation_id
    // This ensures messages are received even if room join timing is off
    socketIO.emit("message:new", messageWithConvId);
  } catch (error) {
    console.error("[Socket] Error emitting message:", error);
  }
}

export function emitConversationUpdate(conversation: any) {
  if (io) {
    // Emit to all users in the conversation
    io.emit("conversation:update", conversation);
  }
}

export function emitConversationDelete(conversationId: string) {
  if (io) {
    io.emit("conversation:delete", { id: conversationId });
  }
}

export function emitUserStatusUpdate(user: any) {
  if (io) {
    io.emit("user:status", user);
  }
}
