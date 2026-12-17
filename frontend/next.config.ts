import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  devIndicators: false,
  // Dev only: lets a phone on the same Wi-Fi load the dev server at this PC's LAN address.
  allowedDevOrigins: ["192.168.1.35"],
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    agentUpgrade: "security", // Next.js nudges agents to upgrade when a security advisory lands
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
