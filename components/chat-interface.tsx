"use client";

import type React from "react";

import { useEffect, useRef, useState } from "react";
import { getCurrentUser } from "@/lib/auth-client";
import { useSocket } from "@/hooks/use-socket";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Spinner } from "@/components/ui/spinner";

interface Message {
  id: string;
  content: string;
  role: "user" | "assistant";
  is_ai: boolean;
  created_at: string;
  user_id: string;
  conversation_id?: string;
  email?: string;
}

interface ChatInterfaceProps {
  conversationId: string | null;
  onConversationCreated: () => void;
}

export function ChatInterface({
  conversationId,
  onConversationCreated,
}: ChatInterfaceProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [useAI, setUseAI] = useState(false); // Will be set based on conversation type
  const [localConversationId, setLocalConversationId] =
    useState(conversationId);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [isDM, setIsDM] = useState<boolean>(false);
  const [typingUsers, setTypingUsers] = useState<Set<string>>(new Set());
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const currentUserIdRef = useRef<string | null>(null);
  const { socket, isConnected } = useSocket();

  useEffect(() => {
    setLocalConversationId(conversationId);
  }, [conversationId]);

  // Get current user ID
  useEffect(() => {
    const getUser = async () => {
      const user = await getCurrentUser();
      if (user) {
        setCurrentUserId(user.profileId || user.userId);
        currentUserIdRef.current = user.profileId || user.userId;
      }
    };
    getUser();
  }, []);

  useEffect(() => {
    if (!localConversationId) {
      setMessages([]);
      setIsDM(false); // New chat is not a DM
      setUseAI(true); // AI mode is on for new chats
      setTypingUsers(new Set()); // Clear typing users
      return;
    }

    let isMounted = true;

    const loadConversation = async () => {
      try {
        // Load conversation details and messages
        const [convResponse, messagesResponse] = await Promise.all([
          fetch("/api/conversations").then((r) => r.json()),
          fetch(`/api/messages?conversation_id=${localConversationId}`).then(
            (r) => r.json()
          ),
        ]);

        if (!isMounted) return;

        // Find the conversation
        const convData = Array.isArray(convResponse)
          ? convResponse.find((c: any) => c.id === localConversationId)
          : null;

        if (!convData) {
          console.error("[v0] Conversation not found or not accessible");
          setMessages([]);
          return;
        }

        // Store conversation type (DM or not)
        setIsDM(convData.is_dm === true);
        // Set AI mode: off for DMs, on for regular conversations
        setUseAI(convData.is_dm !== true);

        // Set messages
        const messagesData = Array.isArray(messagesResponse)
          ? messagesResponse
          : [];

        setMessages(messagesData);
      } catch (error) {
        console.error("[v0] Error loading conversation:", error);
        if (isMounted) {
          setMessages([]);
        }
      }
    };

    loadConversation();

    // Join conversation room via WebSocket
    if (socket && isConnected && localConversationId) {
      socket.emit("conversation:join", localConversationId);
    }

    return () => {
      isMounted = false;
      // Leave conversation room
      if (socket && localConversationId) {
        socket.emit("conversation:leave", localConversationId);
      }
    };
  }, [localConversationId, socket, isConnected]);

  // Auto-scroll to bottom
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  // Auto-focus input when conversation changes
  useEffect(() => {
    // Small delay to ensure the input is rendered and ready
    const timer = setTimeout(() => {
      if (inputRef.current) {
        inputRef.current.focus();
      }
    }, 100);
    return () => clearTimeout(timer);
  }, [conversationId, messages.length]);

  // Handle typing indicator via WebSocket
  const handleTyping = () => {
    if (!socket || !isConnected || !localConversationId) return;

    // Emit typing start
    socket.emit("typing:start", { conversationId: localConversationId });

    // Clear existing timeout
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }

    // Set timeout to stop typing after 3 seconds
    typingTimeoutRef.current = setTimeout(() => {
      if (socket && isConnected && localConversationId) {
        socket.emit("typing:stop", { conversationId: localConversationId });
      }
    }, 3000);
  };

  // Listen for WebSocket events
  useEffect(() => {
    if (!socket || !isConnected) return;

    const handleNewMessage = (message: Message) => {
      // Only add message if it belongs to the current conversation
      // Messages from Prisma should always have conversation_id
      if (!localConversationId) {
        // No conversation loaded, ignore message
        return;
      }

      if (message.conversation_id !== localConversationId) {
        // Message belongs to a different conversation, ignore it

        return;
      }

      setMessages((prev) => {
        const exists = prev.some((msg) => msg.id === message.id);
        if (exists) {
          return prev;
        }
        return [...prev, message];
      });
    };

    const handleTypingStart = (data: {
      userId: string;
      email: string;
      conversationId: string;
    }) => {
      if (
        data.conversationId === localConversationId &&
        data.userId !== currentUserId
      ) {
        setTypingUsers((prev) => new Set(prev).add(data.userId));
      }
    };

    const handleTypingStop = (data: {
      userId: string;
      conversationId: string;
    }) => {
      if (data.conversationId === localConversationId) {
        setTypingUsers((prev) => {
          const next = new Set(prev);
          next.delete(data.userId);
          return next;
        });
      }
    };

    socket.on("message:new", handleNewMessage);
    socket.on("typing:start", handleTypingStart);
    socket.on("typing:stop", handleTypingStop);

    return () => {
      socket.off("message:new", handleNewMessage);
      socket.off("typing:start", handleTypingStart);
      socket.off("typing:stop", handleTypingStop);
    };
  }, [socket, isConnected, localConversationId, currentUserId]);

  // Clean up typing timeout on unmount
  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
    };
  }, []);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;

    const userMessage = input.trim();
    setInput("");
    setLoading(true);

    try {
      const user = await getCurrentUser();
      if (!user) {
        console.error("No user found");
        setLoading(false);
        return;
      }

      let convId = localConversationId;

      // Create conversation if needed
      if (!convId) {
        const response = await fetch("/api/conversations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: userMessage.substring(0, 50),
            is_dm: false,
          }),
        });

        if (!response.ok) {
          console.error("Failed to create conversation");
          setLoading(false);
          return;
        }

        const newConv = await response.json();
        if (newConv) {
          convId = newConv.id;
          setLocalConversationId(newConv.id);
          setIsDM(newConv.is_dm === true);
          setUseAI(newConv.is_dm !== true);
          onConversationCreated();

          // Load messages for the new conversation
          const messagesResponse = await fetch(
            `/api/messages?conversation_id=${newConv.id}`
          );
          if (messagesResponse.ok) {
            const messagesData = await messagesResponse.json();
            if (Array.isArray(messagesData)) {
              setMessages(messagesData);
            }
          }
        }
      }

      // Add user message
      const messageResponse = await fetch("/api/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversation_id: convId,
          content: userMessage,
          role: "user",
          is_ai: false,
        }),
      });

      if (!messageResponse.ok) {
        const error = await messageResponse.json();
        alert(`Failed to send message: ${error.error || "Unknown error"}`);
        setLoading(false);
        return;
      }

      const insertedMessage = await messageResponse.json();
      if (insertedMessage) {
        // Message will be added via WebSocket event, but we can optimistically add it
        setMessages((prev) => {
          const exists = prev.some((msg) => msg.id === insertedMessage.id);
          if (exists) return prev;
          return [...prev, insertedMessage];
        });
      }

      // Get AI response if enabled
      if (useAI) {
        const response = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            conversationId: convId,
            userMessage,
          }),
        });

        if (response.ok) {
          const data = await response.json();
          // Insert AI response (will be broadcast via WebSocket)
          await fetch("/api/messages", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              conversation_id: convId,
              content: data.response,
              role: "assistant",
              is_ai: true,
            }),
          });
        }
      }
    } catch (error) {
      console.error("Error sending message:", error);
      alert("Failed to send message. Please try again.");
    } finally {
      setLoading(false);
      // Focus input after sending message
      setTimeout(() => {
        if (inputRef.current) {
          inputRef.current.focus();
        }
      }, 0);
    }
  };

  return (
    <div className="flex flex-col h-full bg-gradient-to-b from-background via-primary/5 to-accent/5 overflow-scroll">
      {/* Header */}
      <div className="px-6 py-4 border-b border-border/50 bg-background/80 backdrop-blur-sm flex items-center justify-between shadow-sm">
        <div>
          <h2 className="font-semibold text-xl tracking-tight">
            {conversationId ? "Chat" : "New Conversation"}
          </h2>
          {conversationId && (
            <p className="text-xs text-muted-foreground mt-0.5">
              {isDM ? "Direct message" : "AI conversation"}
            </p>
          )}
        </div>
      </div>

      {/* Messages */}
      <ScrollArea className="flex-1" ref={scrollRef}>
        <div className="px-6 py-8 space-y-6">
          {messages.length === 0 && (
            <div className="flex items-center justify-center h-full min-h-[400px]">
              <div className="text-center space-y-3">
                <div className="w-16 h-16 mx-auto rounded-full bg-muted/50 flex items-center justify-center">
                  <svg
                    className="w-8 h-8 text-muted-foreground"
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
                  Start a conversation...
                </p>
                <p className="text-xs text-muted-foreground/70">
                  {useAI
                    ? "Ask me anything and I'll help you"
                    : "Send a message to get started"}
                </p>
              </div>
            </div>
          )}
          {messages.map((message, index) => {
            // Check if message is from current user (for DMs) or if it's a user role (for AI chats)
            const isCurrentUser = currentUserId
              ? message.user_id === currentUserId
              : message.role === "user";
            const isAI = message.is_ai || message.role === "assistant";
            const showAvatar = !isCurrentUser || isAI;
            const isGrouped =
              index > 0 &&
              messages[index - 1].user_id === message.user_id &&
              new Date(message.created_at).getTime() -
                new Date(messages[index - 1].created_at).getTime() <
                300000; // 5 minutes

            return (
              <div
                key={message.id}
                className={`flex items-end gap-3 ${
                  isCurrentUser && !isAI ? "flex-row-reverse" : "flex-row"
                } ${isGrouped ? "mt-2" : ""}`}
              >
                {showAvatar && !isGrouped && (
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                      isAI
                        ? "bg-gradient-to-br from-primary to-accent text-white shadow-sm"
                        : "bg-gradient-to-br from-primary to-accent text-white shadow-sm"
                    }`}
                  >
                    {isAI ? (
                      <svg
                        className="w-4 h-4"
                        fill="currentColor"
                        viewBox="0 0 20 20"
                      >
                        <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                      </svg>
                    ) : (
                      <span className="text-xs font-semibold">
                        {(() => {
                          // Get email from message, with fallback checks
                          const email =
                            message.email || (message as any).author?.email;
                          const initial =
                            email && email.length > 0
                              ? email[0].toUpperCase()
                              : "U";

                          return initial;
                        })()}
                      </span>
                    )}
                  </div>
                )}
                {showAvatar && isGrouped && <div className="w-8 shrink-0" />}
                <div
                  className={`flex flex-col max-w-[75%] sm:max-w-[65%] lg:max-w-[55%] ${
                    isCurrentUser && !isAI ? "items-end" : "items-start"
                  }`}
                >
                  <div
                    className={`group relative px-4 py-2.5 rounded-2xl shadow-sm transition-all duration-200 ${
                      isCurrentUser && !isAI
                        ? "bg-gradient-to-br from-primary to-primary/80 text-primary-foreground rounded-br-md shadow-md"
                        : isAI
                        ? "bg-gradient-to-br from-accent/20 to-accent/10 text-foreground border border-accent/30"
                        : "bg-gradient-to-br from-blue-500/10 to-cyan-500/10 text-foreground border border-blue-500/20"
                    }`}
                  >
                    <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                      {message.content}
                    </p>
                  </div>
                  {!isGrouped && (
                    <span
                      className={`text-[10px] text-muted-foreground/60 mt-1.5 px-1 ${
                        isCurrentUser && !isAI ? "text-right" : "text-left"
                      }`}
                    >
                      {new Date(message.created_at).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
          {loading && (
            <div className="flex items-end gap-3">
              <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center shrink-0">
                <svg
                  className="w-4 h-4 text-muted-foreground"
                  fill="currentColor"
                  viewBox="0 0 20 20"
                >
                  <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                </svg>
              </div>
              <div className="bg-gradient-to-br from-muted to-muted/80 px-4 py-2.5 rounded-2xl rounded-bl-md border border-border/50 shadow-sm">
                <Spinner className="w-4 h-4" />
              </div>
            </div>
          )}
          {typingUsers.size > 0 && !loading && (
            <div className="flex items-end gap-3">
              <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center shrink-0">
                <div className="w-3 h-3 rounded-full bg-muted-foreground/40" />
              </div>
              <div className="bg-muted/80 px-4 py-2.5 rounded-2xl rounded-bl-md border border-border/50 shadow-sm">
                <div className="flex items-center gap-1.5">
                  <div className="flex gap-1">
                    <span
                      className="w-1.5 h-1.5 bg-muted-foreground/60 rounded-full animate-bounce"
                      style={{ animationDelay: "0ms" }}
                    />
                    <span
                      className="w-1.5 h-1.5 bg-muted-foreground/60 rounded-full animate-bounce"
                      style={{ animationDelay: "150ms" }}
                    />
                    <span
                      className="w-1.5 h-1.5 bg-muted-foreground/60 rounded-full animate-bounce"
                      style={{ animationDelay: "300ms" }}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </ScrollArea>

      {/* Input */}
      <div className="px-6 py-4 border-t border-border/50 bg-background/80 backdrop-blur-sm">
        <form onSubmit={handleSendMessage} className="flex gap-3">
          <div className="flex-1 relative">
            <Input
              ref={inputRef}
              placeholder={useAI ? "Ask me anything..." : "Type a message..."}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                handleTyping();
              }}
              disabled={loading}
              className="pr-12 h-11 rounded-xl border-border/50 bg-background focus:border-primary/50 focus:ring-2 focus:ring-primary/20 transition-all"
            />
          </div>
          <Button
            type="submit"
            disabled={loading || !input.trim()}
            size="icon"
            className="h-11 w-11 rounded-xl bg-gradient-to-br from-primary to-primary/80 hover:from-primary/90 hover:to-primary/70 shadow-md hover:shadow-lg transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? (
              <Spinner className="w-4 h-4" />
            ) : useAI ? (
              <svg
                className="w-5 h-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M13 10V3L4 14h7v7l9-11h-7z"
                />
              </svg>
            ) : (
              <svg
                className="w-5 h-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"
                />
              </svg>
            )}
          </Button>
        </form>
      </div>
    </div>
  );
}
