/**
 * PaaS (CMS 13) manifest adaptations for cms:push.
 *
 * The content model is written for CMS SaaS. A few things it references don't exist on a
 * CMS 13 PaaS instance. Instead of forking the TypeScript content types, cms-push.mjs runs the
 * CLI-generated manifest through adaptForPaas() when OPTIMIZELY_CMS_PLATFORM=paas.
 * SaaS manifests are never touched.
 *
 * Every rule here is listed in docs/cms13-paas-compatibility.md. Keep the two in sync.
 */

// Content types that exist on SaaS but not on CMS 13 PaaS (the OptiForms types belong to the
// SaaS Forms product; CMS 13 has no Forms add-on installed and they're excluded from the push).
const UNAVAILABLE_ON_PAAS = [/^OptiForms/]

const isUnavailable = (key) => UNAVAILABLE_ON_PAAS.some((re) => re.test(key))

/**
 * @param {object} manifest manifest JSON as written by `optimizely-cms-cli config push --output`
 * @returns {{ manifest: object, changes: string[] }} a new, adapted manifest and a log of what changed
 */
export function adaptForPaas(manifest) {
  const out = structuredClone(manifest)
  const changes = []

  for (const ct of out.contentTypes ?? []) {
    for (const [name, prop] of Object.entries(ct.properties ?? {})) {
      // allowedTypes may sit on the property itself or on array items
      for (const target of [prop, prop.items].filter(Boolean)) {
        if (!Array.isArray(target.allowedTypes)) continue
        const kept = target.allowedTypes.filter((t) => !isUnavailable(t))
        if (kept.length === target.allowedTypes.length) continue

        const removed = target.allowedTypes.filter(isUnavailable)
        if (kept.length === 0) {
          // An empty allowedTypes list would mean "allow anything", so drop the property instead.
          delete ct.properties[name]
          changes.push(`${ct.key}.${name}: dropped (only allows ${removed.join(', ')}, not available on PaaS)`)
          break
        }
        target.allowedTypes = kept
        changes.push(`${ct.key}.${name}: removed ${removed.join(', ')} from allowedTypes`)
      }
    }
  }

  return { manifest: out, changes }
}
