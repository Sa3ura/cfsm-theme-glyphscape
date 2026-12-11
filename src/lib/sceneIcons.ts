// Scene icons for the favicon and the header logo. Imported by vite.config.ts as well,
// which writes the default one into index.html, so this file takes no `@/` imports.

/** Marks an icon `<link>` as the theme's own, never mistaken for the admin's favicon. */
export const FALLBACK_ICON_ATTR = "data-glyphscape-icon"

/**
 * An SVG as a data URL that holds no `"`, `<` or `>`: it sits in an HTML attribute
 * as it is, and the hub, which swaps in the admin's favicon by matching
 * `<link\b[^>]*>`, still sees the whole tag.
 */
function svgUrl(svg: string): string {
  return `data:image/svg+xml,${svg.replace(/"/g, "'").replace(/</g, "%3C").replace(/>/g, "%3E")}`
}

export const KOI_ICON = svgUrl(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="%23f5f4f1"/><path d="M6.5 16c4-6.5 12-8.2 18-3.8 1.5 1.2 2.7 2.5 3.5 3.8-.8 1.3-2 2.6-3.5 3.8-6 4.4-14 2.7-18-3.8Z" fill="%23c8623f"/><path d="M6.5 16 3 12M6.5 16 3 20" stroke="%23c8623f" stroke-width="2.2" stroke-linecap="round"/><circle cx="24" cy="15" r="1.3" fill="%23262523"/></svg>',
)

export const WRAITH_ICON = svgUrl(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="%23101114"/><path d="M7.5 14.5a8.5 8.5 0 0 1 17 0V27l-2.83-2.1-2.84 2.1-2.83-2.1-2.83 2.1-2.84-2.1L7.5 27Z" fill="%23e9ebf0"/><ellipse cx="12.8" cy="14" rx="1.9" ry="2.7" fill="%23101114"/><ellipse cx="19.2" cy="14" rx="1.9" ry="2.7" fill="%23101114"/><ellipse cx="16" cy="19.6" rx="1.3" ry="2" fill="%23101114"/></svg>',
)

export const DEFAULT_ICON = svgUrl(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><g fill="%238a8a8a"><rect x="2" y="9" width="3" height="5" rx="1"/><rect x="6.5" y="5" width="3" height="9" rx="1"/><rect x="11" y="2" width="3" height="12" rx="1"/></g></svg>',
)

/**
 * Whether the header scene is off: hidden by the visitor, or turned off for the site.
 * Until the site's config arrives, the setting it had on the last visit stands in,
 * so the page set up before React (main.tsx) and the app agree from the first frame.
 */
export function sceneOff(shown: boolean, loading: boolean, sitePond: boolean, rememberedSite: string | null): boolean {
  return !shown || (loading ? rememberedSite === "off" : !sitePond)
}

export function sceneIcon(scene: string | null | undefined): string {
  return scene === "wraith" ? WRAITH_ICON : scene === "off" ? DEFAULT_ICON : KOI_ICON
}
