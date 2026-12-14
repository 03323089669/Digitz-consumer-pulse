import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // PGlite (embedded Postgres for local/demo use) and pg must not be bundled.
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  // Allow opening the dev server from other devices on the local network.
  allowedDevOrigins: ["192.168.100.249", "192.168.*.*", "10.*.*.*"],
  images: { remotePatterns: [{ protocol: "https", hostname: "i.ytimg.com" }] },
};

export default nextConfig;
