import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Pin the workspace root to this project (a stray lockfile lives in the
  // parent folder, which would otherwise confuse Turbopack).
  turbopack: {
    root: __dirname,
  },
};

export default nextConfig;
