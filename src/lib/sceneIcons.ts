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

// ascii-ghost favicon.svg (cba6be9), encoded for the Worker's icon tag.
export const WRAITH_ICON = svgUrl(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><defs><linearGradient id="n" x1="0" y1="0" x2="0" y2="1"><stop stop-color="%23060908"/><stop offset=".5" stop-color="%230e1513"/><stop offset="1" stop-color="%2322322c"/></linearGradient><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop stop-color="%23fff"/><stop offset=".5" stop-color="%23e3ebe8"/><stop offset="1" stop-color="%2393aaa1"/></linearGradient><radialGradient id="h"><stop stop-color="%23a9c4ba" stop-opacity=".5"/><stop offset="1" stop-color="%23a9c4ba" stop-opacity="0"/></radialGradient></defs><rect width="32" height="32" rx="7.5" fill="url(%23n)"/><ellipse cx="16" cy="14" rx="16" ry="15" fill="url(%23h)"/><path d="M15.3 2.2C21.4 2.2 24.9 6.7 24.9 12.4 24.9 16.8 24.3 19.4 24.5 22.2 24.7 25 26 27.3 28.3 29.2 24.7 29.9 21.9 29.2 20 27.2 19.2 28.6 18 29.5 16.3 30.1 15.1 29 14.2 27.8 13.5 26.3 12.2 27.2 10.6 27.7 8.6 27.6 9.1 25.5 8.7 23.7 7.8 21.5 6.6 18.5 5.7 16 5.7 12.4 5.7 6.7 9.2 2.2 15.3 2.2Z" fill="url(%23g)"/><g fill="%23080c0b"><ellipse cx="11.3" cy="12" rx="2.5" ry="3.4" transform="rotate(14 11.3 12)"/><ellipse cx="19.3" cy="12" rx="2.5" ry="3.4" transform="rotate(-14 19.3 12)"/><ellipse cx="15.3" cy="18.7" rx="1.7" ry="2.7"/></g></svg>',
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
