import { NextResponse } from "next/server";
import { getCurrentUser, clearAuthToken } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();

    if (user) {
      // Mark user as offline
      const profile = await prisma.profile.findUnique({
        where: { email: user.email },
      });

      if (profile) {
        await prisma.profile.update({
          where: { id: profile.id },
          data: {
            is_online: false,
            last_seen: new Date(),
          },
        });
      }
    }

    // Clear auth token
    await clearAuthToken();

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Logout error:", error);
    // Still clear the token even if there's an error
    await clearAuthToken();
    return NextResponse.json({ success: true });
  }
}
