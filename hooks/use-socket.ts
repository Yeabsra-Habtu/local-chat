"use client";

import { useEffect, useRef, useState } from "react";
import { io, Socket } from "socket.io-client";
import { getCurrentUser } from "@/lib/auth-client";

export function useSocket() {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    const initSocket = async () => {
      const user = await getCurrentUser();
      if (!user) {
        return;
      }

      // Get token from API (since httpOnly cookie can't be read from client)
      let token: string | null = null;
      try {
        const tokenResponse = await fetch("/api/auth/token");
        if (tokenResponse.ok) {
          const data = await tokenResponse.json();
          token = data.token;
        }
      } catch (error) {}

      if (!token) {
        return;
      }

      // Use current origin for socket connection (same server)
      const socketUrl =
        process.env.NEXT_PUBLIC_SOCKET_URL ||
        (typeof window !== "undefined"
          ? window.location.origin
          : "http://localhost:3000");

      // Pass token in auth object for Socket.io authentication
      const socketInstance = io(socketUrl, {
        path: "/api/socket",
        auth: {
          token,
        },
        withCredentials: true, // Also send cookies as backup
        transports: ["websocket", "polling"],
        reconnection: true,
        reconnectionDelay: 1000,
        reconnectionAttempts: 5,
      });

      socketInstance.on("connect", () => {
        setIsConnected(true);
      });

      socketInstance.on("disconnect", () => {
        setIsConnected(false);
      });

      socketInstance.on("connect_error", (error) => {
        setIsConnected(false);
      });

      socketRef.current = socketInstance;
      setSocket(socketInstance);

      return () => {
        socketInstance.close();
      };
    };

    initSocket();

    return () => {
      if (socketRef.current) {
        socketRef.current.close();
        socketRef.current = null;
      }
    };
  }, []);

  return { socket, isConnected };
}
