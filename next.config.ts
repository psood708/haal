import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // Google SDKs load protos with dynamic requires; keep them as plain Node packages.
  serverExternalPackages: ["@google-cloud/firestore", "@google-cloud/storage", "@google-cloud/tasks", "google-auth-library", "google-gax", "@google/genai"],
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
