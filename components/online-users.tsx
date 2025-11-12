"use client";

import { useEffect, useState } from "react";
import { useSocket } from "@/hooks/use-socket";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";

interface OnlineUser {
  id: string;
  email: string;
  is_online: boolean;
  last_seen: string;
}

interface OnlineUsersProps {
  onStartDM: (userId: string, email: string) => void;
  currentUserId: string | undefined;
}

export function OnlineUsers({ onStartDM, currentUserId }: OnlineUsersProps) {
  const [users, setUsers] = useState<OnlineUser[]>([]);
  const [loading, setLoading] = useState(true);
  const { socket, isConnected } = useSocket();

  // Online status is now handled automatically by Socket.io connection/disconnection

  // Load initial users and listen for real-time updates
  useEffect(() => {
    let isMounted = true;

    const loadUsers = async () => {
      try {
        const response = await fetch("/api/users/online");
        if (!response.ok) {
          if (isMounted) {
            setLoading(false);
          }
          return;
        }

        const data = await response.json();
        if (isMounted) {
          setUsers(data || []);
          setLoading(false);
        }
      } catch (error) {
        console.error("Error loading users:", error);
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    loadUsers();

    return () => {
      isMounted = false;
    };
  }, [currentUserId]);

  // Listen for WebSocket events for real-time online/offline updates
  useEffect(() => {
    if (!socket || !isConnected) return;

    const handleUserOnline = (user: OnlineUser) => {
      // Don't show current user in the list
      if (user.id === currentUserId) return;

      setUsers((prev) => {
        const existingIndex = prev.findIndex((u) => u.id === user.id);
        if (existingIndex >= 0) {
          // Update existing user
          const updated = [...prev];
          updated[existingIndex] = user;
          return updated;
        } else {
          // Add new user
          return [...prev, user];
        }
      });
    };

    const handleUserOffline = (user: OnlineUser) => {
      setUsers((prev) =>
        prev.map((u) => (u.id === user.id ? { ...u, is_online: false } : u))
      );
    };

    socket.on("user:online", handleUserOnline);
    socket.on("user:offline", handleUserOffline);

    return () => {
      socket.off("user:online", handleUserOnline);
      socket.off("user:offline", handleUserOffline);
    };
  }, [socket, isConnected, currentUserId]);

  return (
    <div className="space-y-3">
      <div className="px-2">
        <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          Online Users
        </h3>
      </div>
      <ScrollArea className="h-48">
        <div className="space-y-1 px-2">
          {loading ? (
            <div className="flex items-center justify-center py-6">
              <div className="flex flex-col items-center gap-2">
                <div className="w-5 h-5 border-2 border-primary/20 border-t-primary rounded-full animate-spin" />
                <p className="text-xs text-muted-foreground">
                  Loading users...
                </p>
              </div>
            </div>
          ) : users.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-6 text-center">
              <div className="w-8 h-8 rounded-full bg-muted/50 flex items-center justify-center mb-2">
                <svg
                  className="w-4 h-4 text-muted-foreground"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.5}
                    d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"
                  />
                </svg>
              </div>
              <p className="text-xs text-muted-foreground">No other users</p>
            </div>
          ) : (
            users.map((user) => (
              <div
                key={user.id}
                className="flex items-center justify-between p-2.5 rounded-lg hover:bg-muted/60 transition-all duration-200 group"
              >
                <div className="flex items-center gap-2.5 flex-1 min-w-0">
                  <div className="relative shrink-0">
                    <div
                      className={`w-2.5 h-2.5 rounded-full ${
                        user.is_online
                          ? "bg-gradient-to-br from-emerald-500 to-teal-500 shadow-sm shadow-emerald-500/50"
                          : "bg-muted-foreground/40"
                      }`}
                    />
                    {user.is_online && (
                      <div className="absolute inset-0 w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping opacity-60" />
                    )}
                  </div>
                  <div className="flex items-center gap-2 px-2">
                    <div className="w-8 h-8 rounded-full bg-gradient-to-br from-primary to-accent flex items-center justify-center shrink-0 shadow-sm">
                      <span className="text-xs font-semibold text-white">
                        {user?.email?.[0]?.toUpperCase() || "U"}
                      </span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">
                        {user?.email?.split("@")[0] || "User"}
                      </p>
                      <p className="text-xs text-muted-foreground truncate">
                        {user?.email}
                      </p>
                    </div>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => onStartDM(user.id, user.email)}
                  className="text-xs h-7 px-3 shrink-0 rounded-lg hover:bg-primary/10 hover:text-primary transition-all duration-200 opacity-0 group-hover:opacity-100"
                >
                  Message
                </Button>
              </div>
            ))
          )}
        </div>
      </ScrollArea>
    </div>
  );
}
