import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET(req: Request) {
  try {
    const user = await getCurrentUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Get profile to return profile ID
    const profile = await prisma.profile.findUnique({
      where: { email: user.email },
      select: { id: true },
    });

    return NextResponse.json({
      userId: user.userId,
      profileId: profile?.id || null,
      email: user.email,
    });
  } catch (error: any) {
    console.error("Get current user error:", error);
    return NextResponse.json({ error: "Failed to get user" }, { status: 500 });
  }
}
