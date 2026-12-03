# CMS 13 PaaS compatibility (content model push)

What happens when the Site Accelerator content model (written for CMS SaaS) is pushed to a
**CMS 13 PaaS** instance with `yarn cms:push` over `/_cms/v1`.

| | |
|---|---|
| Tested | 2026-12-01, local Docker CMS (`optitech-cms13`) publishing to Integration's Graph |
| CMS | EPiServer.CMS **13.5.1**, .NET 10, empty template + `BlankSection` (C#) |
| SDK / CLI | `@optimizely/cms-sdk` / `@optimizely/cms-cli` **3.1.0** |
| Result | **0 rejections**: 5 property groups, 69 content types, 41 display templates |
| Round trip | Exported model matches the pushed manifest **attribute for attribute** (no silent drops) |
| SaaS | SaaS manifest unchanged (byte-identical to the pre-adaptation PaaS manifest; no adaptations run) |

## How to run

```bash
# .env.paas-local (gitignored): OPTIMIZELY_CMS_PLATFORM=paas, OPTIMIZELY_CMS_API_URL=https://<cms>,
#                               OPTIMIZELY_CMS_CLIENT_ID / _SECRET
# Local Docker CMS only: trust its dev certificate (optitech-cms13/scripts/export-devcert.sh)
export NODE_EXTRA_CA_CERTS=../optitech-cms13/.cache/devcert.pem
CMS_ENV_FILE=.env.paas-local yarn cms:push:dry         # shows the PaaS adaptations, sends nothing
CMS_ENV_FILE=.env.paas-local yarn cms:push:bootstrap   # first push to a fresh instance
CMS_ENV_FILE=.env.paas-local yarn cms:push             # every push after that
```

With `OPTIMIZELY_CMS_PLATFORM=paas`, `scripts/cms-push.mjs` lets the CLI build the manifest, runs it through
`scripts/cms-paas-adapt.mjs`, then uploads it itself. Without that variable (SaaS) the script behaves exactly as before.

## Matrix

**Decision** is *keep* (works as is), *adapt* (changed for PaaS only, in `cms-paas-adapt.mjs`), *drop* or *replace*.

| Area | Where | Result on CMS 13.5 | Decision |
|---|---|---|---|
| `BlankExperience` (`_experience`, SEO/admin props, `FxFlagKey`, `mayContainTypes: ['*']`) | `BlankExperience.ts` | Not built in on CMS 13. Created by the push with all properties and `mayContainTypes` | keep, no C# shell needed |
| `BlankSection` | C# in `optitech-cms13` | Built-in key the SDK maps (`cms/registry.ts`) | keep (C#) |
| `ImageMedia` (`_image`) | `ImageMedia.ts` | Not built in on CMS 13. Content type created by the push. Upload over REST works (multipart `POST /_cms/v1/content`), creates a **draft**; after publish it serves from `/globalassets/<name>` byte-identical and appears in Graph as `ImageMedia` | keep |
| `allowedTypes: ['_image']` / `['_video']` | 22 types | Accepted and stored | keep. There's no `_video` media type yet (see follow-ups) |
| `OptiFormsContainerData` reference | `OT_CampaignLandingPage.formRef` | **Rejected**: "dependency on 'OptiFormsContainerData' that could not be resolved". OptiForms is the SaaS Forms product, which isn't installed on CMS 13 | **adapt**: property dropped on PaaS |
| OptiForms types / templates | `OptiForms*.ts` | Not pushed (same exclusion as on SaaS) | keep excluded |
| `link` | `OT_NavigationItem.menuLink`, `OT_NavigationSubItem.menuLink` | Accepted, stored identically | keep |
| `float` | `OT_EventPage.creditHours` | Accepted | keep |
| `content` (inline section) | `OT_CampaignPage.*Section` | Accepted | keep |
| `pattern` | `OT_ThemeManager.frontEndDomain`, `OT_VideoBlock.videoUrl` | Accepted | keep |
| `isLocalized` on arrays | 2 properties | Accepted | keep |
| `selectOne` enums | 78 properties | Accepted | keep |
| Row / column display templates (`nodeType: row/column`) | `OT_LandingRow`, `OT_LandingRowSlider`, `OT_LandingColumn` | Accepted | keep |
| `isDefault: false` template | `OT_LandingRowSlider` | Stored as `false` (no override) | keep |
| `mayContainTypes` cycle on a fresh instance | page types | No "circular dependency" error on CMS 13: the first push already succeeds | keep (bootstrap still works, it's just not needed) |

## API differences found (CMS 13 vs SaaS)

- **REST access rights.** A `/_cms/v1` token carries only `sub`/`name` = client ID and scope `api:admin`, with **no roles**.
  Content-model calls (manifest, content types) work. **Content writes** (create, upload, publish) return
  `403 Required access is 'create'` until the client ID is given access rights in the CMS:
  **Settings → Access Rights → Set Access Rights → Root → Add User/Group → (under *API KEYS*) `<client id>`:
  Read, Create, Change, Delete, Publish**, tick *Apply settings for all subitems*, save (or grant it only on the folders it
  should write to). The CMS has no config setting for this. Do it once per environment.
- **Uploads and creates start as drafts.** Publish them afterwards (verified with `opt cms saas content publish <key> <version>`).
- **Media URLs in Graph are relative** (`_metadata.url.default = /globalassets/...`, `url.base = null`) until a CMS
  Application with a host exists. The frontend has to prefix the CMS host for images.
- **Content create body:** CMS 13 rejects a top-level `displayName` (`does not exist on type 'NewContent'`). Use
  `{"contentType": "...", "container": "<key>", "initialVersion": {"displayName": "..."}}`.
- **Token endpoint:** `/_cms/v1/oauth/token` accepts a JSON body (what `cms-push.mjs` sends) or form data with Basic auth.
  A form body with `client_id`/`client_secret` fields returns 400.
- **Built-ins on a fresh instance:** only `SysContentFolder` and `BlankSection`. `manifest export` lists `BlankSection`
  only with `--include-readonly`.
- **CLI 3.1 dry run** still calls the server, so it also needs `NODE_EXTRA_CA_CERTS` against the local Docker CMS.

## Site setup on a fresh CMS 13 instance (Phase 4 findings)

- **Application + host language.** Create an Application for the frontend host (REST `applications`, same shape as
  SaaS: `hosts[{authority, type: primary, preferredUrlScheme}]`, `entryPoint: cms://content/<start page>`,
  `previewUrlFormats.any = {host}/preview?key={key}&ver={version}&loc={locale}&ctx={context}`). **Also set
  `locale: "en"` on the host.** Without it CMS 13 prefixes every URL with the language (`/en/`), and the frontend's
  path lookup for `/` (and every page) misses. Republish existing pages afterwards so Graph gets the new URLs.
- **Editor access rights.** A fresh database only grants *Everyone: Read* on Root, so Opti ID editors can open Visual
  Builder but can't save or publish (403 on the version store). Grant `CmsAdmins` (all rights) and `CmsEditors` (Read,
  Create, Change, Delete, Publish) on Root, apply to subitems.
- **REST value shapes** (`initialVersion.properties`, also `composition` component properties):
  plain values `{"value": "..."}`; rich text `{"value": {"html": "<p>…</p>"}}`; link
  `{"value": {"url": "cms://content/<key>?loc=en", "text": "…"}}`; content reference `{"value": "cms://content/<key>"}`;
  array of inline components `{"value": [{"properties": {…}}]}`. A bare value is rejected (`InvalidModel`).
- **New versions don't copy content.** `POST /content/<key>/versions` with only `displayName`/`locale` creates an
  *empty* version (an experience loses its composition). Send the full `properties`/`composition`.
- **Graph URLs.** Pages: `url.default` = path, `url.base` = the Application host. Media: relative `/globalassets/…`,
  `url.base = null` (handled by the frontend's media proxy). Media items have `locale: ""`.
- **Visual Builder preview** (local, `localhost:3050`): page renders in the iframe with theme, nav and footer, edits show
  live (content-saved events), images load through the media proxy, no CSP / frame-ancestors errors.
- **Graph schema only updates at startup.** The CMS sends its content-type schema to Graph when it starts (and
  with the Graph full sync job), not when `cms:push` adds types. Content of types added after the last startup is
  sent to Graph but dropped (verified locally: seeded pages were missing from Graph even after a restart). On a
  fresh instance: `cms:push` → `scripts/seed-paas-content.mjs` → Graph full sync on that environment.
- **Seed script.** `CMS_ENV_FILE=<env> node scripts/seed-paas-content.mjs --host <frontend host>` creates the
  Application (host language `en`), theme, footer, Home and a demo page, then publishes them. It refuses to run
  twice (checks the Application). Publish path: `POST /content/<key>/versions/<version>:publish`.
- **On-page highlights work on DXP, not locally.** On Integration (CMS on DXP, frontend on Frontend Hosting, both
  HTTPS on real hosts) hovering a field in the preview highlights it. Against the local Docker CMS
  (`https://localhost:5000` with a dev certificate, frontend on `http://localhost:3050`) the editor creates no overlay
  items, so the cause is the local setup, not the frontend code. The preview has `data-epi-edit` +
  `data-epi-block-id` on every field/element; CMS 13.5's `communicationinjector.js` reads `data-epi-edit` **and**
  `data-epi-property-name`, so no attribute change is needed. Locally, edit through the outline panel.

## Follow-ups

- **Video media:** no content type with base type `_video` exists, so editors can't upload videos into the three
  `_video` properties (`OT_BannerBlock.backgroundVideo`, `OT_BlogPage.featuredVideo`, `OT_SlideItem.backgroundVideo`).
  Option: a `VideoMedia` TypeScript type (`baseType: '_video'`), pushed on PaaS only.
- **Forms on PaaS:** `OT_CampaignLandingPage` has no form picker on PaaS. Revisit if a Forms product is added.
- **Local CMS:** paused until it has its own Graph index. Running it with Integration's keys (as in the 2026-12-01 test
  above) let two CMS instances write schemas into one index; together with failed purge/rebuild attempts that corrupted
  Integration's Graph and needed a wipe by the Graph team. Until then, develop against the Integration CMS.
- **Not verified on PaaS yet:** the CMP publish webhook end to end, Feature Experimentation variations, the commerce
  catalog as an external Graph source, Opal tools, and `yarn cms:pull` (it only reads `.env.<branch>` / `.env.local`).
