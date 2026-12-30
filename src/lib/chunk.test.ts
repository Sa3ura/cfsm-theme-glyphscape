// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { chunk, persist } from "./chunk"

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(console, "warn").mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

it("shares a preload, forgets failure and keeps a successful retry", async () => {
  const fetchFile = vi.fn().mockRejectedValueOnce(new Error("503")).mockResolvedValue("page")
  const file = chunk(fetchFile)
  file.preload()
  await expect(file.load()).rejects.toThrow("503")
  expect(file.ready()).toBeUndefined()
  await expect(file.load()).resolves.toBe("page")
  expect(file.ready()).toBe("page")
  await file.load()
  expect(fetchFile).toHaveBeenCalledTimes(2)
})

it("paints cached scenes in time for a view transition snapshot", async () => {
  const load = vi.fn().mockResolvedValue("engine")
  const file = chunk(load)
  await file.load()
  const mount = vi.fn()
  const stop = persist(file, mount)
  expect(mount).toHaveBeenCalledExactlyOnceWith("engine")
  stop()
  expect(load).toHaveBeenCalledOnce()
})

it("backs off and resumes immediately online without duplicate mounts", async () => {
  const load = vi.fn().mockRejectedValueOnce(503).mockRejectedValueOnce(503).mockResolvedValue("ok")
  const mount = vi.fn()
  const stop = persist({ load }, mount)
  try {
    await vi.advanceTimersByTimeAsync(2999)
    expect(load).toHaveBeenCalledTimes(2)
    window.dispatchEvent(new Event("online"))
    window.dispatchEvent(new Event("online"))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(load).toHaveBeenCalledTimes(3)
    expect(mount).toHaveBeenCalledExactlyOnceWith("ok")
    expect(vi.getTimerCount()).toBe(0)
  } finally { stop() }
})

it("waits for a visible tab and ignores completion after unmount", async () => {
  const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true)
  const load = vi.fn().mockResolvedValue("ok")
  const mount = vi.fn()
  const stop = persist({ load }, mount, true)
  await vi.advanceTimersByTimeAsync(1000)
  expect(load).not.toHaveBeenCalled()
  hidden.mockReturnValue(false)
  document.dispatchEvent(new Event("visibilitychange"))
  expect(load).toHaveBeenCalledOnce()
  stop()
  await vi.advanceTimersByTimeAsync(1000)
  expect(mount).not.toHaveBeenCalled()
})

it("cancels retries and listeners when a missing scene is switched off", async () => {
  const load = vi.fn().mockRejectedValue(503)
  const stop = persist({ load }, vi.fn())
  await vi.advanceTimersByTimeAsync(0)
  stop()
  window.dispatchEvent(new Event("online"))
  await vi.advanceTimersByTimeAsync(60000)
  expect(load).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
})
