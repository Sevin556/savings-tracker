import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getUserIdByExportToken } from "@/lib/repo";

/** In local dev (no Keycloak configured) everything runs under this fixed user
 *  so the app works offline. Set LEGACY_USER_ID to match your migrated data. */
const DEV_USER = process.env.LEGACY_USER_ID || "local-dev";

/** Whether Keycloak/OIDC is configured (i.e. real login is enforced). */
export function authConfigured(): boolean {
  return !!process.env.AUTH_KEYCLOAK_ISSUER;
}

/** For server components/pages: the current user's id, or redirect to sign-in. */
export async function requireUser(): Promise<string> {
  if (!authConfigured()) return DEV_USER;
  const session = await auth();
  const id = session?.user?.id;
  if (!id) redirect("/api/auth/signin");
  return id;
}

/** For API route handlers: the current user's id, or null (caller returns 401). */
export async function getUserId(): Promise<string | null> {
  if (!authConfigured()) return DEV_USER;
  const session = await auth();
  return session?.user?.id ?? null;
}

/** For the data-export endpoint: resolve the user from an `Authorization: Bearer
 *  <token>` header (a per-user API token for headless clients), falling back to
 *  the browser session. Returns null → the caller returns 401. */
export async function getExportUserId(req: Request): Promise<string | null> {
  const header = req.headers.get("authorization");
  const match = header?.match(/^Bearer\s+(.+)$/i);
  if (match) {
    const userId = await getUserIdByExportToken(match[1].trim());
    if (userId) return userId;
  }
  return getUserId();
}
