import { describe, expect, it } from "vitest"
import { formatWorkerVersion, hasWorkerUpdate } from "./version"

describe("Worker versions", () => {
  it("shows one v prefix, keeps custom builds and omits missing versions", () => {
    expect(formatWorkerVersion(" 2.8.8   Beta4 ")).toBe("v2.8.8 Beta4")
    expect(formatWorkerVersion(" V 2.8.8 ")).toBe("v2.8.8")
    expect(formatWorkerVersion("v2.8.8-yori")).toBe("v2.8.8-yori")
    for (const value of [null, undefined, false, 123, {}, "", "  ", "v", "null", "undefined"]) {
      expect(formatWorkerVersion(value)).toBe("")
    }
  })

  it.each([
    ["2.8.8 Beta4", "2.8.8 Beta5"],
    ["2.8.8 Beta9", "v2.8.8-beta.10"],
    ["2.8.8 alpha12", "2.8.8 Beta1"],
    ["2.8.8 Beta10", "2.8.8-rc.1"],
    ["2.8.8 RC 2", "2.8.8"],
    ["2.8.8 Beta4", "2.8.8"],
    ["2.8.9", "2.8.10"],
    ["2.9.99", "2.10.0"],
    ["2.99.99", "3.0.0"],
  ])("only reports an upgrade from %s to %s, never the reverse", (older, newer) => {
    expect(hasWorkerUpdate(older, newer)).toBe(true)
    expect(hasWorkerUpdate(newer, older)).toBe(false)
  })

  it("ignores presentation differences", () => {
    expect(hasWorkerUpdate("2.8.8 Beta4", "2.8.8 Beta4")).toBe(false)
    expect(hasWorkerUpdate(" v2.8.8  ", "2.8.8")).toBe(false)
    expect(hasWorkerUpdate("V 2.8.8 bEtA 4", "2.8.8-beta.4")).toBe(false)
  })

  it("does not infer precedence for missing, malformed or custom versions", () => {
    for (const value of [
      null, undefined, 123, {}, "", "2.8", "2.8.8.1", "2.8.8 Beta", "2.8.8 Beta4 custom",
      "2.8.8+fork", "2.8.8-yori", "release 2.8.8", "9007199254740992.0.0",
    ]) {
      expect(hasWorkerUpdate(value, "3.0.0")).toBe(false)
      expect(hasWorkerUpdate("1.0.0", value)).toBe(false)
    }
  })
})
