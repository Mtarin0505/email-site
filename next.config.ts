import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactCompiler: true,
  experimental: {
    // Compose uploads attachments through the sendEmail Server Action.
    // Both limits sit just above MAX_ATTACHMENT_BYTES (25MB, lib/attachments.ts)
    // to leave room for the text fields and multipart overhead.
    // Server Actions default to 1MB and reject anything larger.
    serverActions: { bodySizeLimit: "27mb" },
    // proxy.ts buffers request bodies; past this (default 10MB) the body is
    // silently truncated, which would corrupt large uploads.
    proxyClientMaxBodySize: "27mb",
  },
};

export default nextConfig;
