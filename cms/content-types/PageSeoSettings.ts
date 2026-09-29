import { contentType } from '@optimizely/cms-sdk'

// Pre-existing shared type owned by the opti-astro frontends on this instance.
// Mirrored here (exact copy of the live definition) only so BlankExperience can
// reference it and the SDK can build its fragment. Excluded from `cms:push` in
// optimizely.config.mjs — never push it from this repo.
export const PageSeoSettings = contentType({
  key: 'PageSeoSettings',
  displayName: 'Page SEO Settings',
  description: 'Configures page SEO settings: meta titles, descriptions, and social media tags.',
  baseType: '_component',
  properties: {
    GEOLLMSummary:   { type: 'richText', displayName: 'GEOLLMSummary', isLocalized: true, group: 'Information', sortOrder: 0 },
    MetaTitle:       { type: 'string', displayName: 'Meta title', isLocalized: true, indexingType: 'searchable', group: 'Information', sortOrder: 10 },
    MetaDescription: { type: 'string', displayName: 'Meta description', indexingType: 'searchable', group: 'Information', sortOrder: 20 },
    DisplayInMenu:   { type: 'boolean', displayName: 'Display In Menu', isLocalized: true, group: 'Information', sortOrder: 30 },
    Indexing:        { type: 'boolean', displayName: 'Disable Indexing (NOINDEX, NOFOLLOW)', isLocalized: true, group: 'Information', sortOrder: 40 },
    SharingImage:    { type: 'contentReference', allowedTypes: [], displayName: 'Sharing image', group: 'Information', sortOrder: 50 },
    GraphType: {
      type: 'string',
      format: 'selectOne',
      displayName: 'OpenGraph Type',
      enum: [
        { value: '-', displayName: 'Undefined' },
        { value: 'article', displayName: 'Article' },
      ],
      group: 'Information',
      sortOrder: 60,
    },
  },
})
