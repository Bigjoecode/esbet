import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // database drivers are loaded by Node at runtime, not bundled
  serverExternalPackages: ["pg", "@electric-sql/pglite", "web-push", "nodemailer", "@neondatabase/serverless"],
  async headers() {
    return [
      {
        // browsers must always fetch the newest service worker
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
  },
  // a self-contained server build for hosting outside Vercel (BUILD_STANDALONE=1)
  output: process.env.BUILD_STANDALONE ? "standalone" : undefined,
  cacheComponents: true,
  partialPrefetching: true,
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
