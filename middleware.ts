import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jwtVerify } from "jose";

const JWT_SECRET =
  process.env.JWT_SECRET || "your-secret-key-change-in-production";

// Create a secret key for jose (it needs a Uint8Array or TextEncoder)
const getSecretKey = () => {
  return new TextEncoder().encode(JWT_SECRET);
};

export async function middleware(request: NextRequest) {
  const token = request.cookies.get("auth-token")?.value;
  const { pathname } = request.nextUrl;

  // Public routes that don't require authentication
  const publicRoutes = [
    "/auth/login",
    "/auth/sign-up",
    "/auth/sign-up-success",
  ];
  const isPublicRoute = publicRoutes.includes(pathname);

  // If accessing a public route and already authenticated, redirect to chat
  if (isPublicRoute && token) {
    try {
      const { payload } = await jwtVerify(token, getSecretKey());
      if (payload) {
        return NextResponse.redirect(new URL("/chat", request.url));
      }
    } catch {
      // Invalid token, continue
    }
  }

  // If accessing a protected route and not authenticated, redirect to login
  if (!isPublicRoute && pathname !== "/") {
    if (!token) {
      return NextResponse.redirect(new URL("/auth/login", request.url));
    }

    try {
      const { payload } = await jwtVerify(token, getSecretKey());
      if (!payload) {
        // Invalid token, clear it and redirect
        const response = NextResponse.redirect(
          new URL("/auth/login", request.url)
        );
        response.cookies.delete("auth-token");
        return response;
      }
    } catch {
      // Invalid token, clear it and redirect and return response
      const response = NextResponse.redirect(
        new URL("/auth/login", request.url)
      );
      response.cookies.delete("auth-token");
      return response;
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - api (API routes)
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public files (public folder)
     */
    "/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
