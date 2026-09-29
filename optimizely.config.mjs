export default {
  components: [
    // Include all content types and display templates …
    'cms/content-types/*.ts',
    'cms/display-templates/*.ts',
    // … except the built-in OptiForms types, which are owned by the Forms
    // product and cannot be modified via the CLI. They are still registered
    // in cms/registry.ts so the SDK can render form compositions at runtime.
    // Forms is not enabled in these environments, so their display template
    // is excluded too — pushing it errors with "Unable to find content type
    // 'OptiFormsContainerData'" because the backing type is never pushed.
    '!cms/content-types/OptiForms*.ts',
    '!cms/display-templates/OptiForms*.ts',
    // Shared types owned by the opti-astro frontends on this instance. Mirrored
    // locally only so BlankExperience can reference them — never push.
    '!cms/content-types/PageSeoSettings.ts',
    '!cms/content-types/PageAdminSettings.ts',
    // Built-in image type, registered for runtime rendering only. Pushing it
    // would reset its mediaFileExtensions and drop AltText on the shared instance.
    '!cms/content-types/ImageMedia.ts',
  ],
  propertyGroups: [
    { key: 'OT_Content',      displayName: 'Content',          sortOrder: 100 },
    { key: 'OT_Style',        displayName: 'Style',             sortOrder: 150 },
    { key: 'OT_Theme',        displayName: 'Theme',             sortOrder: 200 },
    { key: 'OT_SEO',          displayName: 'Search & Discovery', sortOrder: 300 },
    { key: 'OT_Integrations', displayName: 'Integrations',      sortOrder: 400 },
  ],
}
