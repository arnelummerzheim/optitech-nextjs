#!/usr/bin/env node
/**
 * Seed a fresh CMS 13 PaaS instance with starter content for this frontend, over the REST API (/_cms/v1).
 *
 *   CMS_ENV_FILE=.env.paas-integration node scripts/seed-paas-content.mjs --host <frontend host> [--scheme https] [--dry-run]
 *
 * Creates and publishes, in this order:
 *   1. Footer (OT_FooterBlock) and a Home page (BlankExperience with a Hero) — as drafts
 *   2. The Application for the frontend host (host language "en", Home as entry point, preview URL format)
 *   3. A "CMS 13 demo" page under Home (Hero, Rich Text, Card)
 *   4. The Theme Manager (OT_ThemeManager) for the host, with nav, CTA and footer
 *   5. Publishes everything (after the Application exists, so Graph gets host-relative URLs)
 *
 * Graph: the CMS sends its content-type schema to Graph only at startup (or with the Graph full sync job).
 * Content of types pushed after the last startup is sent but dropped by Graph. After `yarn cms:push` + this
 * script, run the "Optimizely Graph content synchronization" job on that environment (or restart it and
 * republish). Never run that job against a shared index from a local CMS.
 *
 * Prerequisites: the content model is pushed (yarn cms:push) and the REST client has Create/Change/Publish
 * rights (Settings → Access Rights). The script stops if the Application already exists (it isn't idempotent
 * beyond that check). Env: OPTIMIZELY_CMS_URL or OPTIMIZELY_CMS_API_URL, OPTIMIZELY_CMS_CLIENT_ID/_SECRET.
 * Request/response shapes: docs/cms13-paas-compatibility.md.
 */
import { readFileSync, existsSync } from 'node:fs'

// ── Fixed CMS 13 content keys (same on every instance) ───────────────────────
const ROOT = '43f936c99b234ea397b261c538ad07c9'
const GLOBAL_ASSETS = 'e56f85d0e8334e02976a2d11fe4d598c'
const APP_KEY = 'optitechfrontend'
const LOCALE = 'en'

// ── Arguments and environment ─────────────────────────────────────────────────
const args = process.argv.slice(2)
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback
}
const dryRun = args.includes('--dry-run')
const host = arg('host')
const scheme = arg('scheme', 'https')
if (!host || !/^[a-z0-9.-]+(:\d+)?$/i.test(host)) {
  console.error('Usage: node scripts/seed-paas-content.mjs --host <frontend host[:port]> [--scheme https|http] [--dry-run]')
  process.exit(2)
}

function loadEnvFile(path) {
  if (!path || !existsSync(path)) return
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/)
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
}
loadEnvFile(process.env.CMS_ENV_FILE || '.env.local')

const base = (process.env.OPTIMIZELY_CMS_API_URL || process.env.OPTIMIZELY_CMS_URL || '').replace(/\/+$/, '').replace(/\/_cms\/v1$/, '')
const API = `${base}/_cms/v1`
const { OPTIMIZELY_CMS_CLIENT_ID: clientId, OPTIMIZELY_CMS_CLIENT_SECRET: clientSecret } = process.env
if (!base || !clientId || !clientSecret) {
  console.error('Missing OPTIMIZELY_CMS_URL (or _API_URL), OPTIMIZELY_CMS_CLIENT_ID or OPTIMIZELY_CMS_CLIENT_SECRET.')
  process.exit(2)
}

// ── REST helpers ──────────────────────────────────────────────────────────────
let token
async function getToken() {
  const res = await fetch(`${API}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ grant_type: 'client_credentials', client_id: clientId, client_secret: clientSecret }),
  })
  if (!res.ok) throw new Error(`Token request failed: ${res.status} ${await res.text()}`)
  return (await res.json()).access_token
}

async function call(method, path, body, contentType = 'application/json') {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': contentType } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text.slice(0, 600)}`)
  return { res, json: text ? JSON.parse(text) : null }
}

/** POST /content → { key, version } (key from Location, version from cms-content-version-location). */
async function createContent(label, body) {
  if (dryRun) {
    console.log(`[dry-run] would create ${label}`)
    return { key: `<${label}>`, version: '0' }
  }
  const { res } = await call('POST', '/content', body)
  const key = (res.headers.get('location') || '').split('/').pop()
  const version = (res.headers.get('cms-content-version-location') || '').split('/').pop()
  if (!key || !version) throw new Error(`${label}: no key/version in the response headers`)
  console.log(`created ${label}: ${key} (version ${version})`)
  return { key, version }
}

async function publish(label, { key, version }) {
  if (dryRun) return console.log(`[dry-run] would publish ${label}`)
  await call('POST', `/content/${key}/versions/${version}:publish`)
  console.log(`published ${label}`)
}

const v = (value) => ({ value })
const html = (markup) => ({ value: { html: markup } })
const link = (url, text) => ({ value: { url, text } })
const ref = (key) => `cms://content/${key}`

// ── Content ───────────────────────────────────────────────────────────────────
const footerBody = {
  contentType: 'OT_FooterBlock',
  container: GLOBAL_ASSETS,
  initialVersion: {
    displayName: `Footer (${host})`,
    locale: LOCALE,
    properties: {
      footerStyle: v('spotlight'),
      description: html('<p>Site Accelerator on Optimizely CMS 13 PaaS.</p>'),
      links: v([
        { properties: { label: v('Home'), url: v('/') } },
        { properties: { label: v('CMS 13 demo'), url: v('/cms-13-demo') } },
      ]),
    },
  },
}

const hero = (displayName, eyebrow, headline, body, cta) => ({
  nodeType: 'component',
  displayName,
  displaySettings: { displayTemplate: 'OT_HeroDefault', settings: { layout: 'imageRight', color: 'brand', animation: 'none' } },
  component: {
    contentType: 'OT_HeroBlock',
    properties: {
      eyebrow: v(eyebrow),
      headline: v(headline),
      body: v(body),
      ...(cta ? { primaryCtaLabel: v(cta.label), primaryCtaUrl: v(cta.url) } : {}),
    },
  },
})

const homeBody = {
  contentType: 'BlankExperience',
  container: ROOT,
  initialVersion: {
    displayName: 'Home',
    locale: LOCALE,
    routeSegment: 'home',
    composition: {
      nodeType: 'experience',
      layoutType: 'outline',
      nodes: [
        hero('Home Hero', 'CMS 13 PaaS', 'Optitech on Optimizely CMS 13',
          'This page is served by the Site Accelerator frontend from Optimizely Graph, fed by a CMS 13 PaaS instance.',
          { label: 'See the demo page', url: '/cms-13-demo' }),
      ],
    },
  },
}

const demoBody = (homeKey) => ({
  contentType: 'BlankExperience',
  container: homeKey,
  initialVersion: {
    displayName: 'CMS 13 demo',
    locale: LOCALE,
    routeSegment: 'cms-13-demo',
    composition: {
      nodeType: 'experience',
      layoutType: 'outline',
      nodes: [
        hero('Demo Hero', 'Visual Builder', 'CMS 13 PaaS demo page',
          'A Hero, a Rich Text and a Card, rendered by the Site Accelerator from Optimizely Graph.'),
        {
          nodeType: 'component',
          displayName: 'Demo Rich Text',
          component: {
            contentType: 'OT_RichTextBlock',
            properties: {
              content: html('<p>The content types come from the TypeScript model (<code>yarn cms:push</code>), not from C#.</p>'),
            },
          },
        },
        {
          nodeType: 'component',
          displayName: 'Demo Card',
          component: {
            contentType: 'OT_CardBlock',
            properties: {
              Eyebrow: v('Card Block'),
              Heading: v('Graph-backed card'),
              Description: html('<p>Edit this page in Visual Builder to try the editor flow.</p>'),
            },
          },
        },
      ],
    },
  },
})

const themeBody = ({ footerKey, homeKey, demoKey }) => ({
  contentType: 'OT_ThemeManager',
  container: GLOBAL_ASSETS,
  initialVersion: {
    displayName: `Theme Manager (${host})`,
    locale: LOCALE,
    properties: {
      frontEndDomain: v(host),
      siteName: v('Optitech'),
      logoAlt: v('Optitech'),
      defaultMode: v('light'),
      ctaLabel: v('CMS 13 demo'),
      ctaUrl: v(`${ref(demoKey)}?loc=${LOCALE}`),
      copyright: v('© Optitech demo'),
      footerRef: v(ref(footerKey)),
      primaryNavigation: v([
        { properties: { menuLink: link(`${ref(homeKey)}?loc=${LOCALE}`, 'Home') } },
        { properties: { menuLink: link(`${ref(demoKey)}?loc=${LOCALE}`, 'CMS 13 demo') } },
      ]),
    },
  },
})

const applicationBody = (homeKey) => ({
  key: APP_KEY,
  displayName: 'Optitech-Frontend',
  type: 'website',
  entryPoint: ref(homeKey),
  isDefault: true,
  // locale "en": without it CMS 13 prefixes every URL with /en/ and the frontend's path lookup misses.
  hosts: [{ authority: host, type: 'primary', preferredUrlScheme: scheme, locale: LOCALE }],
  usePreviewTokens: true,
  previewUrlFormats: { any: '{host}/preview?key={key}&ver={version}&loc={locale}&ctx={context}' },
})

// ── Run ───────────────────────────────────────────────────────────────────────
async function main() {
  console.log(`Seeding ${base} for frontend host ${scheme}://${host}${dryRun ? ' (dry run)' : ''}`)
  token = await getToken()

  const existing = await fetch(`${API}/applications/${APP_KEY}`, { headers: { Authorization: `Bearer ${token}` } })
  if (existing.ok) {
    console.error(`Application '${APP_KEY}' already exists on this instance; nothing seeded. Delete it first to re-seed.`)
    process.exit(1)
  }

  const footer = await createContent('footer', footerBody)
  const home = await createContent('home', homeBody)

  if (dryRun) console.log(`[dry-run] would create application '${APP_KEY}' for ${host}`)
  else {
    await call('POST', '/applications', applicationBody(home.key))
    console.log(`created application '${APP_KEY}' (${scheme}://${host}, locale ${LOCALE})`)
  }

  const demo = await createContent('demo page', demoBody(home.key))
  const theme = await createContent('theme', themeBody({ footerKey: footer.key, homeKey: home.key, demoKey: demo.key }))

  for (const [label, item] of [['footer', footer], ['home', home], ['demo page', demo], ['theme', theme]]) {
    await publish(label, item)
  }
  console.log('Done. Pages appear in Graph within a few seconds of publishing.')
}

main().catch((err) => {
  console.error(err.message)
  process.exit(1)
})
