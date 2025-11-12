"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getCurrentUser, logout } from "@/lib/auth-client";
import { useSocket } from "@/hooks/use-socket";
import { ChatInterface } from "@/components/chat-interface";
import { ConversationList } from "@/components/conversation-list";
import { OnlineUsers } from "@/components/online-users";
import { Button } from "@/components/ui/button";

export default function ChatPage() {
  const router = useRouter();
  const [user, setUser] = useState<{
    userId: string;
    profileId: string | null;
    email: string;
  } | null>(null);
  const [selectedConversationId, setSelectedConversationId] = useState<
    string | null
  >(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({});
  const { socket, isConnected } = useSocket();

  useEffect(() => {
    const checkAuth = async () => {
      const currentUser = await getCurrentUser();

      if (!currentUser) {
        router.push("/auth/login");
      } else {
        setUser(currentUser);
      }
    };

    checkAuth();
  }, [router]);

  // Track unread counts via WebSocket events
  useEffect(() => {
    if (!socket || !isConnected || !user?.profileId) return;

    const handleNewMessage = (message: any) => {
      // If message is not from current user and not in selected conversation, increment unread
      if (
        message.user_id !== user.profileId &&
        message.conversation_id &&
        message.conversation_id !== selectedConversationId
      ) {
        setUnreadCounts((prev) => ({
          ...prev,
          [message.conversation_id]: (prev[message.conversation_id] || 0) + 1,
        }));
      }
    };

    socket.on("message:new", handleNewMessage);

    return () => {
      socket.off("message:new", handleNewMessage);
    };
  }, [socket, isConnected, user?.profileId, selectedConversationId]);

  const handleLogout = async () => {
    await logout();
  };

  const handleNewChat = () => {
    setSelectedConversationId(null);
    setRefreshKey((prev) => prev + 1);
  };

  const handleConversationSelect = (conversationId: string) => {
    setSelectedConversationId(conversationId);
    // Clear unread count for this conversation when opened
    setUnreadCounts((prev) => {
      const updated = { ...prev };
      delete updated[conversationId];
      return updated;
    });
  };

  const handleConversationCreated = () => {
    setRefreshKey((prev) => prev + 1);
  };

  const handleStartDM = async (otherUserId: string, otherEmail: string) => {
    if (!user?.profileId) return;

    try {
      // Get all conversations to check for existing DM
      const response = await fetch("/api/conversations");
      if (!response.ok) {
        console.error("Failed to fetch conversations");
        return;
      }

      const conversations = await response.json();
      if (!Array.isArray(conversations)) {
        console.error("Invalid conversations response");
        return;
      }

      // Check if DM conversation already exists in either direction
      const existingConv = conversations.find(
        (conv: any) =>
          conv.is_dm &&
          ((conv.user_id === user.profileId &&
            conv.other_user_id === otherUserId) ||
            (conv.user_id === otherUserId &&
              conv.other_user_id === user.profileId))
      );

      if (existingConv) {
        setSelectedConversationId(existingConv.id);
        return;
      }

      // Create new DM conversation
      const createResponse = await fetch("/api/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `Chat with ${otherEmail.split("@")[0]}`,
          is_dm: true,
          other_user_id: otherUserId,
        }),
      });

      if (!createResponse.ok) {
        console.error("Failed to create DM conversation");
        return;
      }

      const newConv = await createResponse.json();
      if (newConv) {
        setSelectedConversationId(newConv.id);
        setRefreshKey((prev) => prev + 1);
      }
    } catch (error) {
      console.error("Error starting DM:", error);
    }
  };

  if (!user) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <h1 className="text-2xl font-bold">Loading...</h1>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-background">
      {/* Sidebar */}
      <div className="w-72 border-r border-border/50 bg-gradient-to-b from-background via-primary/5 to-accent/5 flex flex-col shadow-sm">
        <div className="p-4 border-b border-border/50 bg-background/80 backdrop-blur-sm">
          <Button
            onClick={handleNewChat}
            className="w-full h-10 rounded-xl font-medium shadow-sm hover:shadow-md transition-all duration-200 bg-gradient-to-r from-primary to-primary/80 hover:from-primary/90 hover:to-primary/70"
            variant="default"
          >
            <svg
              className="w-4 h-4 mr-2"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 4v16m8-8H4"
              />
            </svg>
            New Chat
          </Button>
        </div>

        {/* Online Users */}
        <div className="p-4 border-b border-border/50 bg-background/50">
          <OnlineUsers
            onStartDM={handleStartDM}
            currentUserId={user?.profileId || undefined}
          />
        </div>

        {/* Conversations List */}
        <div className="flex-1 overflow-y-auto" key={refreshKey}>
          <div className="px-2 py-3">
            <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider px-2 mb-2">
              Conversations
            </h3>
            <ConversationList
              onSelectConversation={handleConversationSelect}
              selectedId={selectedConversationId}
              onRefresh={handleConversationCreated}
              unreadCounts={unreadCounts}
            />
          </div>
        </div>

        {/* User Info and Logout */}
        <div className="p-4 border-t border-border/50 bg-background/80 backdrop-blur-sm space-y-3">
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
          <Button
            onClick={handleLogout}
            variant="outline"
            className="w-full h-9 rounded-lg bg-transparent hover:bg-destructive/10 hover:text-destructive hover:border-destructive/20 transition-all duration-200"
          >
            <svg
              className="w-4 h-4 mr-2"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
              />
            </svg>
            Logout
          </Button>
        </div>
      </div>

      {/* Chat Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <ChatInterface
          conversationId={selectedConversationId}
          onConversationCreated={handleConversationCreated}
        />
      </div>
    </div>
  );
}
