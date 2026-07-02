import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Self-contained server output for Docker: `.next/standalone/server.js` with
  // only the traced node_modules, so the runtime image stays small.
  output: "standalone",
  // sharp can't run its install script in this environment; skip image
  // optimization so builds don't depend on it. (Next 16 no longer runs ESLint
  // during builds, so the resolver issue is moot.)
  images: { unoptimized: true },
  // libSQL ships platform-native bindings; keep it out of the server bundle.
  serverExternalPackages: ["@libsql/client", "libsql"],
};

export default nextConfig;
