// Client-side auth utilities
export async function getCurrentUser(): Promise<{
  userId: string;
  profileId: string | null;
  email: string;
} | null> {
  try {
    const response = await fetch("/api/auth/me");
    if (!response.ok) {
      return null;
    }
    return await response.json();
  } catch {
    return null;
  }
}

export async function logout() {
  await fetch("/api/auth/logout", { method: "POST" });
  window.location.href = "/auth/login";
}
