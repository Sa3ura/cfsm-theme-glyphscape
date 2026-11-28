import type { SiteConfig } from '@/types/cfsm'

export const FALLBACK_ICON_ATTR = 'data-glyphscape-icon'

let cachedInitialLogo: string | null | undefined

function readDomInjectedLogo(): string | null {
  if (typeof document === 'undefined') return null
  const links = document.querySelectorAll<HTMLLinkElement>(
    'link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]',
  )
  for (const link of links) {
    if (link.getAttribute(FALLBACK_ICON_ATTR) === '1') continue
    const href = link.getAttribute('href')?.trim()
    if (href) return href
  }
  return null
}

/**
 * Captures any server-injected favicon/logo from `<head>` once before React
 * renders or updates `<link rel="icon">` with scene fallback icons.
 */
export function getInitialInjectedLogo(): string | null {
  if (cachedInitialLogo === undefined) {
    cachedInitialLogo = readDomInjectedLogo()
  }
  return cachedInitialLogo
}

export function resetInitialInjectedLogoCache() {
  cachedInitialLogo = undefined
}

export function resolveSiteLogo(
  siteConfig: Partial<SiteConfig> | null | undefined,
  fallbackIcon: string,
  failed: boolean,
): { src: string; isCustom: boolean } {
  if (!failed) {
    const explicit = typeof siteConfig?.favicon === 'string' ? siteConfig.favicon.trim() : ''
    if (explicit) return { src: explicit, isCustom: true }
    const injected = getInitialInjectedLogo()
    if (injected) return { src: injected, isCustom: true }
  }
  return { src: fallbackIcon, isCustom: false }
}

export function syncDocumentFavicon(href: string, isCustom: boolean) {
  if (typeof document === 'undefined') return
  let link = document.querySelector<HTMLLinkElement>('link[rel="icon"], link[rel="shortcut icon"]')
  if (!link) {
    link = document.createElement('link')
    link.rel = 'icon'
    document.head.appendChild(link)
  }
  if (isCustom) {
    if (link.getAttribute(FALLBACK_ICON_ATTR) !== '1' && link.getAttribute('href')?.trim() === href) {
      return
    }
    link.removeAttribute(FALLBACK_ICON_ATTR)
    if (link.getAttribute('href') !== href) link.href = href
    return
  }
  link.setAttribute(FALLBACK_ICON_ATTR, '1')
  if (link.getAttribute('href') !== href) link.href = href
}
