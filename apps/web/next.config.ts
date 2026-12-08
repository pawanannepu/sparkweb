import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // The default bottom-left badge sits on top of the chat composer's Generate button.
  devIndicators: { position: "bottom-right" },
  transpilePackages: ["@spark/db", "@spark/sandbox", "@spark/shared"],
  serverExternalPackages: ["@electric-sql/pglite", "postgres", "sharp"],
  async headers() {
    const crossOriginIsolationHeaders = [
      {
        key: "Cross-Origin-Embedder-Policy",
        value: "credentialless",
      },
      {
        key: "Cross-Origin-Opener-Policy",
        value: "same-origin",
      },
    ];

    return [
      {
        source: "/studio",
        headers: crossOriginIsolationHeaders,
      },
      {
        source: "/studio/:path*",
        headers: crossOriginIsolationHeaders,
      },
      {
        source: "/sandbox/:path*",
        headers: crossOriginIsolationHeaders,
      },
      {
        source: "/sandbox",
        headers: crossOriginIsolationHeaders,
      },
      {
        source: "/projects/:path*",
        headers: crossOriginIsolationHeaders,
      },
      {
        source: "/projects",
        headers: crossOriginIsolationHeaders,
      },
      {
        source: "/templates/:path*",
        headers: crossOriginIsolationHeaders,
      },
      {
        source: "/templates",
        headers: crossOriginIsolationHeaders,
      },
    ];
  },
};

export default nextConfig;
