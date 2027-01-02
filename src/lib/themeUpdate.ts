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
export type ThemeCheck = (ThemeRelease & { checkedAt?: number }) | { status: "idle" | "checking" | "error" }
export type ThemeUpdatePrefs = { mode: "manual" | "auto" | "off"; ignoredVersion?: string }

export function readThemePrefs(data: unknown): ThemeUpdatePrefs {
  const { mode, ignoredVersion } = (data ?? {}) as Record<string, unknown>
  return {
    mode: mode === "auto" || mode === "off" ? mode : "manual",
    ignoredVersion: typeof ignoredVersion === "string" && stable.test(ignoredVersion) ? ignoredVersion : undefined,
  }
}

function fresh(time: unknown, now: number): time is number {
  return typeof time === "number" && time > 0 && time <= now && now - time < 86400000
}

export function currentThemeCheck(check: ThemeCheck): ThemeCheck {
  return "checkedAt" in check && !fresh(check.checkedAt, Date.now()) ? { status: "idle" } : check
}

// A failed attempt throttles automatic retries, but never extends the life of a result.
export function readThemeCache(data: unknown, current: string, now = Date.now()) {
  const { attemptedAt, checkedAt, release } = (data ?? {}) as Record<string, unknown>
  const cache: { attemptedAt?: number; checkedAt?: number; release?: ThemeRelease } = {}
  if (fresh(attemptedAt, now)) cache.attemptedAt = attemptedAt
  if (fresh(checkedAt, now)) {
    try {
      cache.release = readThemeRelease(current, release)
      cache.checkedAt = checkedAt
    } catch {
      // Invalid local metadata cannot be used to recommend an upgrade.
    }
  }
  return cache
}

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
