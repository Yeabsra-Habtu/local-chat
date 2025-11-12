"use client";

import type React from "react";

import { useEffect, useState } from "react";
import { getCurrentUser } from "@/lib/auth-client";
import { useSocket } from "@/hooks/use-socket";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

interface Conversation {
  id: string;
  title: string;
  created_at: string;
  user_id: string;
  is_dm?: boolean;
  other_user_id?: string;
  displayTitle: string;
}

interface ConversationListProps {
  onSelectConversation: (id: string) => void;
  selectedId: string | null;
  onRefresh: () => void;
  unreadCounts?: Record<string, number>;
}

export function ConversationList({
  onSelectConversation,
  selectedId,
  onRefresh,
  unreadCounts = {},
}: ConversationListProps) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [conversationToDelete, setConversationToDelete] = useState<
    string | null
  >(null);
  const { socket, isConnected } = useSocket();

  useEffect(() => {
    const loadConversations = async () => {
      try {
        const user = await getCurrentUser();
        if (!user) {
          setLoading(false);
          return;
        }

        setCurrentUserId(user.profileId || user.userId);

        const response = await fetch("/api/conversations");
        if (!response.ok) {
          setLoading(false);
          return;
        }

        const data = await response.json();
        setConversations(data);
      } catch (error) {
      } finally {
        setLoading(false);
      }
    };

    loadConversations();
  }, [onRefresh]);

  // Listen for WebSocket events
  useEffect(() => {
    if (!socket || !isConnected) return;

    const handleConversationUpdate = (conversation: Conversation) => {
      setConversations((prev) => {
        const existingIndex = prev.findIndex((c) => c.id === conversation.id);
        if (existingIndex >= 0) {
          // Update existing conversation
          const updated = [...prev];
          updated[existingIndex] = conversation;
          // Move to top
          return [
            conversation,
            ...updated.filter((c) => c.id !== conversation.id),
          ];
        } else {
          // Add new conversation at the top
          return [conversation, ...prev];
        }
      });
    };

    const handleConversationDelete = (data: { id: string }) => {
      setConversations((prev) => prev.filter((c) => c.id !== data.id));
    };

    socket.on("conversation:update", handleConversationUpdate);
    socket.on("conversation:delete", handleConversationDelete);

    return () => {
      socket.off("conversation:update", handleConversationUpdate);
      socket.off("conversation:delete", handleConversationDelete);
    };
  }, [socket, isConnected]);

  const handleDeleteClick = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setConversationToDelete(id);
    setDeleteDialogOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!conversationToDelete || !currentUserId) return;

    // Find the conversation to verify ownership
    const conversation = conversations.find(
      (conv) => conv.id === conversationToDelete
    );

    // Client-side check: only allow delete if user is the owner
    if (!conversation || conversation.user_id !== currentUserId) {
      setDeleteDialogOpen(false);
      setConversationToDelete(null);
      return;
    }

    try {
      const response = await fetch(
        `/api/conversations?id=${conversationToDelete}`,
        {
          method: "DELETE",
        }
      );

      if (!response.ok) {
      }
    } catch (error) {}

    setDeleteDialogOpen(false);
    setConversationToDelete(null);
    onRefresh();
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center p-8">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-primary/20 border-t-primary rounded-full animate-spin" />
          <p className="text-sm text-muted-foreground">
            Loading conversations...
          </p>
        </div>
      </div>
    );
  }

  if (conversations.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-8 text-center">
        <div className="w-12 h-12 rounded-full bg-muted/50 flex items-center justify-center mb-3">
          <svg
            className="w-6 h-6 text-muted-foreground"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.5}
              d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"
            />
          </svg>
        </div>
        <p className="text-sm font-medium text-muted-foreground">
          No conversations yet
        </p>
        <p className="text-xs text-muted-foreground/70 mt-1">
          Start a new chat to begin
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-1 p-2">
      {conversations.map((conv) => (
        <div
          key={conv.id}
          onClick={() => onSelectConversation(conv.id)}
          className={`relative p-3 rounded-xl cursor-pointer group transition-all duration-200 ${
            selectedId === conv.id
              ? "bg-gradient-to-r from-primary/15 to-accent/10 text-primary shadow-sm border border-primary/30"
              : "hover:bg-gradient-to-r hover:from-primary/5 hover:to-accent/5 border border-transparent"
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex-1 min-w-0 space-y-1">
              <div className="flex items-center gap-2">
                <div
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    selectedId === conv.id
                      ? "bg-gradient-to-br from-primary to-accent shadow-sm"
                      : "bg-muted-foreground/30"
                  }`}
                />
                <p className="text-sm font-medium truncate leading-tight">
                  {conv.displayTitle}
                </p>
                {unreadCounts[conv.id] && unreadCounts[conv.id] > 0 && (
                  <Badge
                    variant="default"
                    className="shrink-0 h-5 min-w-[20px] px-1.5 text-[10px] font-semibold bg-primary text-primary-foreground rounded-full"
                  >
                    {unreadCounts[conv.id] > 99 ? "99+" : unreadCounts[conv.id]}
                  </Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground/70 pl-4">
                {new Date(conv.created_at).toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                  year:
                    new Date(conv.created_at).getFullYear() !==
                    new Date().getFullYear()
                      ? "numeric"
                      : undefined,
                })}
              </p>
            </div>
            {currentUserId && conv.user_id === currentUserId && (
              <Button
                onClick={(e) => handleDeleteClick(conv.id, e)}
                className="opacity-0 group-hover:opacity-100 transition-all duration-200 hover:bg-destructive/10 hover:text-destructive rounded-lg h-7 w-7 p-0 shrink-0"
                variant="ghost"
                size="sm"
              >
                <svg
                  className="w-4 h-4"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </Button>
            )}
          </div>
        </div>
      ))}

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent className="rounded-xl border-border/50">
          <AlertDialogHeader>
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 rounded-full bg-destructive/10 flex items-center justify-center">
                <svg
                  className="w-5 h-5 text-destructive"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                  />
                </svg>
              </div>
              <AlertDialogTitle className="text-lg font-semibold">
                Delete Conversation
              </AlertDialogTitle>
            </div>
            <AlertDialogDescription className="text-sm text-muted-foreground leading-relaxed">
              Are you sure you want to delete this conversation? This action
              cannot be undone and all messages will be permanently removed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 mt-6">
            <AlertDialogCancel
              onClick={() => setConversationToDelete(null)}
              className="rounded-lg h-10 px-4 border-border/50 hover:bg-muted/50 transition-all duration-200"
            >
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90 rounded-lg h-10 px-4 shadow-sm hover:shadow-md transition-all duration-200"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
