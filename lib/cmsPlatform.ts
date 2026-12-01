/**
 * Which Optimizely CMS product this app talks to, and the URLs that depend on it.
 *
 *   OPTIMIZELY_CMS_PLATFORM=saas (default) — CMS SaaS (*.cms.optimizely.com, api.cms.optimizely.com)
 *   OPTIMIZELY_CMS_PLATFORM=paas           — CMS 13 PaaS (self-hosted / DXP, REST API under /_cms/v1)
 *
 * Plain module (no 'server-only'): next.config.ts imports it at build time.
 * It reads no secrets.
 */

export type CmsPlatform = 'saas' | 'paas'

export function cmsPlatform(): CmsPlatform {
  return (process.env.OPTIMIZELY_CMS_PLATFORM ?? '').trim().toLowerCase() === 'paas' ? 'paas' : 'saas'
}

export const isPaas = (): boolean => cmsPlatform() === 'paas'

/** Origin of the CMS (scheme + host + port), from OPTIMIZELY_CMS_URL. Empty string when unset or invalid. */
export function cmsOrigin(url: string | undefined = process.env.OPTIMIZELY_CMS_URL): string {
  if (!url) return ''
  try {
    return new URL(url).origin
  } catch {
    return ''
  }
}

/**
 * The CMS script that bridges the preview iframe and the editor (on-page editing, content-saved events).
 * Served by the CMS itself on both SaaS and CMS 13 PaaS. Pass the CMS URL a route already resolved
 * (some read NEXT_PUBLIC_CMS_URL first); defaults to OPTIMIZELY_CMS_URL. Empty string when no CMS URL is set.
 */
export function communicationInjectorUrl(cmsUrl?: string): string {
  const origin = cmsOrigin(cmsUrl ?? process.env.OPTIMIZELY_CMS_URL)
  return origin ? `${origin}/util/javascript/communicationinjector.js` : ''
}

/**
 * Origins allowed to frame this app (CSP frame-ancestors): always 'self' and the configured CMS;
 * on SaaS also any *.cms.optimizely.com instance (shared demo across instances).
 */
export function frameAncestors(): string {
  const sources = ["'self'"]
  const origin = cmsOrigin()
  if (origin) sources.push(origin)
  if (!isPaas()) sources.push('https://*.cms.optimizely.com')
  return [...new Set(sources)].join(' ')
}

/** Path prefixes CMS 13 serves media from. Graph returns these as relative URLs on PaaS. */
export const CMS_ASSET_PREFIXES = ['/globalassets/', '/contentassets/', '/siteassets/'] as const
