import NextAuth from "next-auth";
import Keycloak from "next-auth/providers/keycloak";

// Auth.js v5 auto-reads AUTH_SECRET and AUTH_KEYCLOAK_ID / _SECRET / _ISSUER
// from the environment. trustHost is required when self-hosting (non-Vercel).
export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  providers: [Keycloak],
  callbacks: {
    session({ session, token }) {
      // Expose the Keycloak subject as the stable per-user id.
      if (session.user && token.sub) session.user.id = token.sub;
      return session;
    },
  },
});
