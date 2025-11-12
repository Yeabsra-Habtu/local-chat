import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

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

    // Get all users except current user, ordered by online status and last seen
    const users = await prisma.profile.findMany({
      where: {
        id: { not: profile.id },
      },
      orderBy: [{ is_online: "desc" }, { last_seen: "desc" }],
      select: {
        id: true,
        email: true,
        is_online: true,
        last_seen: true,
      },
    });

    return NextResponse.json(users);
  } catch (error: any) {
    console.error("Error fetching online users:", error);
    return NextResponse.json(
      { error: "Failed to fetch online users" },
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

    const { is_online } = await req.json();

    const profile = await prisma.profile.findUnique({
      where: { email: user.email },
    });

    if (!profile) {
      return NextResponse.json({ error: "Profile not found" }, { status: 404 });
    }

    const updated = await prisma.profile.update({
      where: { id: profile.id },
      data: {
        is_online: is_online !== undefined ? is_online : true,
        last_seen: new Date(),
      },
    });

    return NextResponse.json(updated);
  } catch (error: any) {
    console.error("Error updating online status:", error);
    return NextResponse.json(
      { error: "Failed to update online status" },
      { status: 500 }
    );
  }
}
