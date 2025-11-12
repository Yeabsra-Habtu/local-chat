import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { openai } from "@ai-sdk/openai";
import { generateText } from "ai";

export const maxDuration = 30;

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { conversationId, userMessage } = await req.json();

    if (!conversationId || typeof conversationId !== "string") {
      return Response.json(
        { error: "Invalid conversation ID" },
        { status: 400 }
      );
    }

    // Check for Vercel AI Gateway or OpenAI API key
    const hasGatewayToken =
      process.env.AI_GATEWAY_API_KEY ||
      process.env.VERCEL_AI_GATEWAY_API_KEY ||
      process.env.VERCEL_OIDC_TOKEN;
    const hasOpenAIKey = process.env.OPENAI_API_KEY;

    if (!hasGatewayToken && !hasOpenAIKey) {
      return Response.json(
        {
          error:
            "AI service is not configured. Please set either AI_GATEWAY_API_KEY (for Vercel AI Gateway) or OPENAI_API_KEY (for direct OpenAI).",
        },
        { status: 500 }
      );
    }

    // Get user's profile to check conversation access
    const profile = await prisma.profile.findUnique({
      where: { email: user.email },
    });

    if (!profile) {
      return Response.json({ error: "Profile not found" }, { status: 404 });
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
      return Response.json(
        { error: "Conversation not found or access denied" },
        { status: 403 }
      );
    }

    // Get last 5 messages for context
    const messages = await prisma.message.findMany({
      where: { conversation_id: conversationId },
      orderBy: { created_at: "desc" },
      take: 5,
    });

    const reversedMessages = messages.reverse();
    const context = reversedMessages
      .map((m) => `${m.role}: ${m.content}`)
      .join("\n");

    // Use Vercel AI Gateway if token is available, otherwise use direct OpenAI
    const { text } = await generateText({
      model: hasGatewayToken
        ? ("openai/gpt-4o-mini" as any)
        : openai("gpt-4o-mini"),
      prompt: `You are a helpful assistant. Here is the conversation context:\n\n${context}\n\nRespond naturally to the user's message.`,
      temperature: 0.7,
    });

    return Response.json({ response: text });
  } catch (error: any) {
    return Response.json(
      {
        error: "Failed to generate response",
        details: error.message || "Unknown error",
      },
      { status: 500 }
    );
  }
}
