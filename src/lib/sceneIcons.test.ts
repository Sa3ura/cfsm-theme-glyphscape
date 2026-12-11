// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest"
import { DEFAULT_ICON, FALLBACK_ICON_ATTR, KOI_ICON, sceneIcon, sceneOff, WRAITH_ICON } from "./sceneIcons"
import { getInitialInjectedLogo, resetInitialInjectedLogoCache } from "./siteLogo"

// The hub's injectFavicon (CF-Server-Monitor src/handlers/frontend.js, as of dd785ea), as it swaps the
// admin's favicon into a theme's page: every `<link …>` whose rel is icon becomes its own.
function hubInjectFavicon(html: string, favicon: string): string {
  const iconTag = `<link rel="icon" href="${favicon}">`
  let hasIcon = false
  const result = html.replace(/<link\b[^>]*>/gi, (tag) => {
    const relMatch = tag.match(/(?:^|\s)rel\s*=\s*["']([^"']*)["']/i)
    if (!relMatch) return tag
    const rel = relMatch[1].trim().toLowerCase().replace(/\s+/g, " ")
    if (rel === "icon" || rel === "shortcut icon") {
      if (hasIcon) return ""
      hasIcon = true
      return iconTag
    }
    return tag
  })
  return hasIcon ? result : result.replace(/<\/head>/i, `${iconTag}\n</head>`)
}

// The tag as Vite writes it into index.html (it escapes ' as &#39;).
const pageHead = () =>
  `<head><meta charset="UTF-8" /><title>CF Server Monitor</title>` +
  `<link rel="icon" href="${KOI_ICON.replace(/'/g, "&#39;")}" ${FALLBACK_ICON_ATTR}="1">\n</head>`

const load = (head: string) => {
  document.head.innerHTML = head.replace(/^<head>|<\/head>$/g, "")
  resetInitialInjectedLogoCache()
}

describe("scene icons", () => {
  beforeEach(() => load("<head></head>"))

  it("are SVG data URLs with nothing that ends an attribute or a tag", () => {
    for (const icon of [KOI_ICON, WRAITH_ICON, DEFAULT_ICON]) {
      expect(icon).toMatch(/^data:image\/svg\+xml,%3Csvg /)
      expect(icon).not.toMatch(/["<>]/)
      const svg = decodeURIComponent(icon.slice("data:image/svg+xml,".length))
      const doc = new DOMParser().parseFromString(svg, "image/svg+xml")
      expect(doc.querySelector("parsererror")).toBeNull()
      expect(doc.documentElement.nodeName).toBe("svg")
    }
    expect([sceneIcon("pond"), sceneIcon("wraith"), sceneIcon("off"), sceneIcon(null)]).toEqual([KOI_ICON, WRAITH_ICON, DEFAULT_ICON, KOI_ICON])
  })

  it("leave the page's own icon as the theme's when the admin set no favicon", () => {
    load(pageHead())
    const link = document.head.querySelector('link[rel="icon"]')
    expect(link?.getAttribute("href")).toBe(KOI_ICON)
    expect(link?.getAttribute(FALLBACK_ICON_ATTR)).toBe("1")
    expect(getInitialInjectedLogo()).toBeNull()
  })

  it("give way whole to the favicon the hub writes over them", () => {
    const html = hubInjectFavicon(pageHead(), "https://cdn.example.com/logo.png")
    expect(html.match(/<link\b[^>]*>/gi)).toEqual(['<link rel="icon" href="https://cdn.example.com/logo.png">'])
    load(html)
    // Nothing of the old tag is left behind as text in the head.
    expect(document.head.textContent?.replace("CF Server Monitor", "").trim()).toBe("")
    expect(document.head.querySelectorAll('link[rel="icon"]')).toHaveLength(1)
    expect(getInitialInjectedLogo()).toBe("https://cdn.example.com/logo.png")
  })
})

describe("sceneOff", () => {
  it("keeps the scene off while the config loads when the site had it off last time", () => {
    // main.tsx draws the plain icon from this before React; App must not show koi in between.
    expect(sceneOff(true, true, true, "off")).toBe(true)
    expect(sceneOff(true, true, true, "wraith")).toBe(false)
    expect(sceneOff(true, true, true, null)).toBe(false)
  })

  it("follows the site once its config is in, and the visitor at any time", () => {
    expect(sceneOff(true, false, true, "off")).toBe(false)
    expect(sceneOff(true, false, false, "pond")).toBe(true)
    expect(sceneOff(false, true, true, "pond")).toBe(true)
    expect(sceneOff(false, false, true, "pond")).toBe(true)
  })
})
