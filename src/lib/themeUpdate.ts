export const themeBuild = __GLYPHSCAPE_BUILD__
const repository = "Sa3ura/cfsm-theme-glyphscape"
export const releasesUrl = `https://github.com/${repository}/releases`
const stable = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/

export function canCheckTheme(build: typeof themeBuild) {
  return build.repository === repository && build.channel === "stable" && stable.test(build.version)
}

export type ThemeRelease = {
  status: "newer" | "current" | "ahead"
  version: string
  publishedAt: string
}
export type ThemeCheck = ThemeRelease | { status: "idle" | "checking" | "error" }

// Match scripts/release-meta.mjs. A pinned dist commit can differ from the
// release commit even when both ship the same version.
export function readThemeRelease(current: string, data: unknown): ThemeRelease {
  const { version, publishedAt } = (data ?? {}) as Record<string, unknown>
  if (typeof version !== "string" || !stable.test(version) ||
      typeof publishedAt !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(publishedAt) ||
      new Date(publishedAt).toISOString() !== publishedAt.replace("Z", ".000Z")) {
    throw new Error("Invalid theme release")
  }
  const local = current.split(".").map(BigInt)
  const remote = version.split(".").map(BigInt)
  const i = remote.findIndex((part, index) => part !== local[index])
  const status = i === -1 ? "current" : remote[i] > local[i] ? "newer" : "ahead"
  return { status, version, publishedAt }
}

export async function fetchThemeRelease(current: string, signal: AbortSignal) {
  const response = await fetch(`https://raw.githubusercontent.com/${repository}/release-meta/latest.json`, {
    credentials: "omit", referrerPolicy: "no-referrer", redirect: "error", signal,
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return readThemeRelease(current, await response.json())
}
