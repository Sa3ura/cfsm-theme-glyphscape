import { expect, it } from "vitest"
import { canCheckTheme, readThemeRelease } from "./themeUpdate"

const manifest = { version: "1.0.0", publishedAt: "2027-01-01T16:40:06Z" }
const build = { ...__GLYPHSCAPE_BUILD__, version: "1.0.0", repository: "Sa3ura/cfsm-theme-glyphscape", channel: "stable" as const }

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
