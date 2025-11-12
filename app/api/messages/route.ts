import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { emitNewMessage } from "@/lib/socket-server";

export async function GET(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const conversationId = searchParams.get("conversation_id");

    if (!conversationId) {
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

    // Verify conversation access
    const conversation = await prisma.conversation.findFirst({
      where: {
        id: conversationId,
        OR: [
          { user_id: profile.id },
          { is_dm: true, other_user_id: profile.id },
        ],
      },
    });

    if (!conversation) {
      return NextResponse.json(
        { error: "Conversation not found or access denied" },
        { status: 403 }
      );
    }

    const messages = await prisma.message.findMany({
      where: { conversation_id: conversationId },
      orderBy: { created_at: "asc" },
      include: {
        author: {
          select: {
            email: true,
          },
        },
      },
    });

    // Map messages to include email and remove nested author object
    // If author email is missing, fetch it from profile
    const messagesWithEmail = await Promise.all(
      messages.map(async (msg) => {
        const { author, ...messageWithoutAuthor } = msg;
        let email = author?.email || null;

        // Fallback: if email is missing, fetch from profile
        if (!email && msg.user_id) {
          try {
            const profile = await prisma.profile.findUnique({
              where: { id: msg.user_id },
              select: { email: true },
            });
            email = profile?.email || null;
          } catch (err) {}
        }

        const result = {
          ...messageWithoutAuthor,
          email: email,
        };
        // Explicitly remove author if it still exists
        delete (result as any).author;
        return result;
      })
    );

    return NextResponse.json(messagesWithEmail);
  } catch (error: any) {
    return NextResponse.json(
      { error: "Failed to fetch messages" },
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

    const { conversation_id, content, role, is_ai } = await req.json();

    if (!conversation_id || !content) {
      return NextResponse.json(
        { error: "Conversation ID and content are required" },
        { status: 400 }
      );
    }

    const profile = await prisma.profile.findUnique({
      where: { email: user.email },
    });

    if (!profile) {
      return NextResponse.json({ error: "Profile not found" }, { status: 404 });
    }

    // Verify conversation access
    const conversation = await prisma.conversation.findFirst({
      where: {
        id: conversation_id,
        OR: [
          { user_id: profile.id },
          { is_dm: true, other_user_id: profile.id },
        ],
      },
    });

    if (!conversation) {
      return NextResponse.json(
        { error: "Conversation not found or access denied" },
        { status: 403 }
      );
    }

    const message = await prisma.message.create({
      data: {
        conversation_id,
        content,
        role: role || "user",
        is_ai: is_ai || false,
        user_id: profile.id,
      },
      include: {
        author: {
          select: {
            email: true,
          },
        },
      },
    });

    // Map message to include email and remove nested author object
    const { author, ...messageWithoutAuthor } = message;
    let email = author?.email || null;

    // Fallback: if email is missing, use profile email (we know it's the current user)
    if (!email) {
      email = profile.email;
    }

    const messageWithEmail = {
      ...messageWithoutAuthor,
      email: email,
    };

    // Emit Socket.io event for new message
    emitNewMessage(conversation_id, messageWithEmail);

    return NextResponse.json(messageWithEmail);
  } catch (error: any) {
    return NextResponse.json(
      { error: "Failed to create message" },
      { status: 500 }
    );
  }
}
