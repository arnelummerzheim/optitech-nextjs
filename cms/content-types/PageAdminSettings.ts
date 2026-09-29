import { contentType } from '@optimizely/cms-sdk'

// Pre-existing shared type owned by the opti-astro frontends on this instance.
// Mirrored here only so BlankExperience can reference it. Excluded from
// `cms:push` in optimizely.config.mjs — never push it from this repo.
export const PageAdminSettings = contentType({
  key: 'PageAdminSettings',
  displayName: 'Page Admin Settings',
  description: 'Manages page-specific admin settings like publishing options.',
  baseType: '_component',
  properties: {
    color:                 { type: 'string', displayName: 'LogoColor', group: 'Information', sortOrder: 0 },
    EnableExternalPreview: { type: 'boolean', displayName: 'Enable External Preview Link', description: 'Select to enable external (non-CMS) preview link for draft content', isLocalized: true, group: 'Information', sortOrder: 10 },
  },
})
