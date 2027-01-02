import { expect, it } from "vitest"
import { canCheckTheme, readThemeCache, readThemeRelease } from "./themeUpdate"

const manifest = { version: "1.0.0", publishedAt: "2027-01-01T16:40:06Z" }
const build = { ...__GLYPHSCAPE_BUILD__, version: "1.0.0", repository: "Sa3ura/cfsm-theme-glyphscape", channel: "stable" as const }

const now = 1800000000000
const day = 86400000
const cached = { attemptedAt: now, checkedAt: now, release: { ...manifest, status: "newer" } }

it.each([["0.9.0", "newer"], ["1.0.0", "current"], ["1.1.0", "ahead"]])(
  "compares cached metadata with the running build %s, never a cached verdict", (version, status) => {
    expect(readThemeCache(cached, version, now + day - 1).release).toEqual({ ...manifest, status })
  },
)

it("expires at exactly 24 hours and keeps failed attempts separate from successful checks", () => {
  expect(readThemeCache(cached, build.version, now + day)).toEqual({})
  expect(readThemeCache({ ...cached, attemptedAt: now + day }, build.version, now + day)).toEqual({ attemptedAt: now + day })
  expect(readThemeCache({ ...cached, release: { ...manifest, version: "1.2.3/foo" } }, build.version, now)).toEqual({ attemptedAt: now })
})

it.each([null, {}, { attemptedAt: now + 1 }, { attemptedAt: String(now) }, { checkedAt: now + 1, release: manifest }])(
  "rejects invalid or future cache times %j", data => {
    expect(readThemeCache(data, build.version, now)).toEqual({})
  },
)

it.each(["0fb9845", "b4c84a8"])("treats fixed v1.0.0 build %s as current regardless of commit or time", commit => {
  const current = { ...build, commit, sourceTime: "2027-01-01T17:18:15.000Z" }
  expect(canCheckTheme(current)).toBe(true)
  expect(readThemeRelease(current.version, manifest).status).toBe("current")
})

it.each([
  ["1.0.0", "1.0.1", "newer"], ["1.9.9", "1.10.0", "newer"], ["1.10.0", "1.9.9", "ahead"],
  ["2.0.0", "1.99.99", "ahead"], ["1.0.9007199254740992", "1.0.9007199254740993", "newer"],
])("compares %s with %s numerically", (local, version, status) => {
  expect(readThemeRelease(local, { ...manifest, version, url: "https://untrusted.example" }))
    .toEqual({ status, version, publishedAt: manifest.publishedAt })
})

it.each([
  { repository: "" }, { repository: "another/cfsm-theme-glyphscape" }, { channel: "prerelease" as const },
  { version: "1.0.0-beta.2" }, { version: "1.0.0+local" }, { version: "01.0.0" },
])("does not recommend an official upgrade for %j", patch => {
  expect(canCheckTheme({ ...build, ...patch })).toBe(false)
})

it.each([
  null, {}, { version: "2.0.0" }, { ...manifest, version: 2 }, { ...manifest, version: "v2.0.0" },
  { ...manifest, version: "2.00.0" }, { ...manifest, version: "2.0.0-rc.1" }, { ...manifest, version: "2.0.0/path" },
  { ...manifest, publishedAt: "2027-02-29T00:00:00Z" }, { ...manifest, publishedAt: "2027-01-01" },
])("rejects malformed release metadata %j", data => {
  expect(() => readThemeRelease("1.0.0", data)).toThrow()
})
