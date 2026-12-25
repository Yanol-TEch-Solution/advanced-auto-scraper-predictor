import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A small self-contained server for the Docker image (see Dockerfile).
  output: process.env.BUILD_STANDALONE === "true" ? "standalone" : undefined,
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
