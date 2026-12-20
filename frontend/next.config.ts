import type { NextConfig } from "next";

/**
 * API_ORIGIN (server-side, e.g. https://dialer-api.vercel.app) makes the web
 * app forward /api/* to the API, so the browser talks to one origin only and
 * the refresh-token cookie is first-party. Pair it with NEXT_PUBLIC_API_URL=/api.
 * Unset locally, where the browser calls http://localhost:4000/api directly.
 */
const apiOrigin = process.env.API_ORIGIN?.replace(/\/+$/, "");

const nextConfig: NextConfig = {
  async rewrites() {
    return apiOrigin ? [{ source: "/api/:path*", destination: `${apiOrigin}/api/:path*` }] : [];
  },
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
