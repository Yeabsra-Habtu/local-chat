import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  emitConversationUpdate,
  emitConversationDelete,
} from "@/lib/socket-server";

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const profile = await prisma.profile.findUnique({
      where: { email: user.email },
    });

    if (!profile) {
      return NextResponse.json({ error: "Profile not found" }, { status: 404 });
    }

    // Get conversations where user is owner OR where user is other_user_id in a DM
    const conversations = await prisma.conversation.findMany({
      where: {
        OR: [
          { user_id: profile.id },
          { is_dm: true, other_user_id: profile.id },
        ],
      },
      orderBy: { created_at: "desc" },
    });

    // For DM conversations, fetch the other user's email to display the correct title
    const conversationsWithTitles = await Promise.all(
      conversations.map(async (conv) => {
        if (conv.is_dm && conv.other_user_id) {
          // Determine which user is the "other" user
          const otherUserId =
            conv.user_id === profile.id ? conv.other_user_id : conv.user_id;

          // Fetch the other user's profile
          const otherProfile = await prisma.profile.findUnique({
            where: { id: otherUserId },
            select: { email: true },
          });

          if (otherProfile) {
            const otherUserEmail = otherProfile.email;
            const displayTitle = `Chat with ${otherUserEmail.split("@")[0]}`;
            return { ...conv, displayTitle };
          }
        }
        // For non-DM conversations, use the stored title
        return { ...conv, displayTitle: conv.title };
      })
    );

    return NextResponse.json(conversationsWithTitles);
  } catch (error: any) {
    console.error("Error fetching conversations:", error);
    return NextResponse.json(
      { error: "Failed to fetch conversations" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { title, is_dm, other_user_id } = await req.json();

    const profile = await prisma.profile.findUnique({
      where: { email: user.email },
    });

    if (!profile) {
      return NextResponse.json({ error: "Profile not found" }, { status: 404 });
    }

    const conversation = await prisma.conversation.create({
      data: {
        title: title || "New Conversation",
        user_id: profile.id,
        is_dm: is_dm || false,
        other_user_id: other_user_id || null,
      },
    });

    // For DM conversations, fetch the other user's email to display the correct title
    let conversationWithTitle = conversation;
    if (conversation.is_dm && conversation.other_user_id) {
      const otherProfile = await prisma.profile.findUnique({
        where: { id: conversation.other_user_id },
        select: { email: true },
      });
      if (otherProfile) {
        const otherUserEmail = otherProfile.email;
        const displayTitle = `Chat with ${otherUserEmail.split("@")[0]}`;
        conversationWithTitle = { ...conversation, displayTitle };
      }
    } else {
      conversationWithTitle = {
        ...conversation,
        displayTitle: conversation.title,
      };
    }

    // Emit Socket.io event for new conversation
    emitConversationUpdate(conversationWithTitle);

    return NextResponse.json(conversation);
  } catch (error: any) {
    console.error("Error creating conversation:", error);
    return NextResponse.json(
      { error: "Failed to create conversation" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json(
        { error: "Conversation ID is required" },
        { status: 400 }
      );
    }

    const profile = await prisma.profile.findUnique({
      where: { email: user.email },
    });

    if (!profile) {
      return NextResponse.json({ error: "Profile not found" }, { status: 404 });
    }

    // Verify ownership
    const conversation = await prisma.conversation.findFirst({
      where: {
        id,
        user_id: profile.id,
      },
    });

    if (!conversation) {
      return NextResponse.json(
        { error: "Conversation not found or access denied" },
        { status: 403 }
      );
    }

    await prisma.conversation.delete({
      where: { id },
    });

    // Emit Socket.io event for deleted conversation
    emitConversationDelete(id);

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Error deleting conversation:", error);
    return NextResponse.json(
      { error: "Failed to delete conversation" },
      { status: 500 }
    );
  }
}
