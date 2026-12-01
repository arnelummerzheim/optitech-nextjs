import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { AI_CRAWLERS, INDEXING_ALLOWED } from "./lib/indexing";
import { CMS_ASSET_PREFIXES, cmsOrigin, frameAncestors, isPaas } from "./lib/cmsPlatform";

// Point next-intl at our server config so getLocale() works in any
// server component or route handler without the [locale] folder pattern.
const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

// Derive the CMS host from the configured URL so next/image can fetch
// media assets from that origin without relying solely on the wildcard pattern.
function cmsRemotePattern() {
  const origin = cmsOrigin()
  if (!origin) return undefined
  const { protocol, hostname, port } = new URL(origin)
  return { protocol: protocol.replace(":", "") as "http" | "https", hostname, ...(port ? { port } : {}) }
}

const cms = cmsRemotePattern()

const nextConfig: NextConfig = {
  images: {
    // Use a custom loader so image delivery does NOT depend on Vercel's
    // Image Optimization quota (which returns HTTP 402 when capped). See
    // lib/imageLoader.ts. remotePatterns below are retained as documentation
    // of the expected source hosts; they are not consulted by a custom loader.
    loader: "custom",
    loaderFile: "./lib/imageLoader.ts",
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      {
        // Wildcard covers any Optimizely SaaS CMS subdomain
        protocol: "https",
        hostname: "*.cms.optimizely.com",
      },
      {
        // DAM / CDN assets that may use a non-cms. subdomain
        protocol: "https",
        hostname: "*.optimizely.com",
      },
      // Explicitly allow the exact CMS host (SaaS app host or CMS 13 PaaS site) when available
      ...(cms ? [cms] : []),
    ],
  },
  // CMS 13 PaaS: Graph returns media as relative URLs (/globalassets/…), so proxy those paths to
  // the CMS. Fixed prefixes to the configured CMS origin only — not an open proxy. SaaS returns
  // absolute media URLs and gets no rewrites.
  async rewrites() {
    const origin = cmsOrigin()
    if (!isPaas() || !origin) return []
    return CMS_ASSET_PREFIXES.map((prefix) => ({
      source: `${prefix}:path*`,
      destination: `${origin}${prefix}:path*`,
    }))
  },
  async headers() {
    return [
      // Keep the demo out of search results unless ALLOW_INDEXING=true. AI crawlers
      // are exempt (matched by user agent) so they can still analyse the site.
      ...(INDEXING_ALLOWED
        ? []
        : [{
            source: "/(.*)",
            missing: [{ type: "header" as const, key: "user-agent", value: `.*(${AI_CRAWLERS.join("|")}).*` }],
            headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow, noarchive, nosnippet" }],
          }]),
      {
        // Let the CMS embed this app in the Visual Builder / preview iframe: the configured CMS
        // (OPTIMIZELY_CMS_URL), plus every *.cms.optimizely.com instance on SaaS. See lib/cmsPlatform.ts.
        source: "/(.*)",
        headers: [
          {
            key: "Content-Security-Policy",
            value: `frame-ancestors ${frameAncestors()}`,
          },
        ],
      },
    ]
  },
};

export default withNextIntl(nextConfig);
