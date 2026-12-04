import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // Google SDKs load protos with dynamic requires; keep them as plain Node packages.
  serverExternalPackages: ["@google-cloud/firestore", "@google-cloud/storage", "@google-cloud/tasks", "google-auth-library", "google-gax", "@google/genai"],
  partialPrefetching: true,
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Frame-Options', value: 'DENY' }, // no clickjacking the clinic screen
        { key: 'Referrer-Policy', value: 'no-referrer' }, // recap URLs carry the visit id
        { key: 'Permissions-Policy', value: 'microphone=(self), camera=(), geolocation=()' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
      ],
    }];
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
