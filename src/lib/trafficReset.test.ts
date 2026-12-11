import { expect, test } from "vitest"
import { nextTrafficReset } from "./format"

test("traffic reset follows the agent's UTC monthly calendar", () => {
  const at = (day: number, date: string) => nextTrafficReset(day, new Date(date))
  expect(at(9, "2026-12-11T11:21:00Z")).toEqual({ date: "2027-01-09", days: 29 })
  expect(at(23, "2026-12-11T11:21:00Z")).toEqual({ date: "2026-12-23", days: 12 })
  expect(at(31, "2027-02-01T00:00:00Z")).toEqual({ date: "2027-02-28", days: 27 })
  expect(at(31, "2028-02-01T00:00:00Z")).toEqual({ date: "2028-02-29", days: 28 })
  expect(at(9, "2026-12-09T00:00:00Z")).toEqual({ date: "2027-01-09", days: 31 })
  expect(at(0, "2026-12-11T00:00:00Z")).toBeNull()
  expect(at(32, "2026-12-11T00:00:00Z")).toBeNull()
})
