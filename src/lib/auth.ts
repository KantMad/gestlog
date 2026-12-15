import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { signSession, verifySession } from "@/lib/session";
import { isLongSessionAccount, LONG_SESSION_TTL_MS } from "@/lib/screens";

export const SESSION_COOKIE = "gestlog_session";

export async function getSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  const payload = await verifySession(token);
  if (!payload) return null;

  try {
    const user = await prisma.user.findUnique({
      where: { id: payload.uid, isActive: true },
    });
    return user;
  } catch {
    return null;
  }
}

export async function setSessionCookie(
  userId: string,
  role: string,
  screenAccess: string[] | null
) {
  // 24 h en général ; 30 jours pour les comptes entrepôt (cf. isLongSessionAccount).
  const ttlMs = isLongSessionAccount(role, screenAccess) ? LONG_SESSION_TTL_MS : 60 * 60 * 24 * 1000;
  const value = await signSession(userId, role, screenAccess, ttlMs);
  return {
    name: SESSION_COOKIE,
    value,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: ttlMs / 1000, // = durée de vie du jeton
  };
}

export function clearSessionCookie() {
  return {
    name: SESSION_COOKIE,
    value: "",
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: 0,
  };
}
