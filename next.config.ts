import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // database drivers are loaded by Node at runtime, not bundled
  serverExternalPackages: ["pg", "@electric-sql/pglite"],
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
