import { expect, it, vi } from "vitest"
import { headed, swapper } from "./swap"

it("tracks the latest palette choice before a snapshot finishes", () => {
  const turning = headed(false)
  expect([turning(false), turning(true), turning(false), turning(false)]).toEqual([false, true, true, false])
})

it("keeps transitions paused until the latest scene swap settles", async () => {
  const classes = { add: vi.fn(), remove: vi.fn() }
  const finish: Array<() => void> = []
  const swap = swapper(classes, (change) => {
    change()
    const finished = new Promise<void>((done) => finish.push(done))
    return { ready: Promise.resolve(), updateCallbackDone: Promise.resolve(), finished }
  })
  const commit = vi.fn()
  swap(commit)
  swap(commit)
  expect(commit).toHaveBeenCalledTimes(2)
  expect(classes.add).toHaveBeenCalledWith("palette-swap")
  finish[0]()
  await Promise.resolve()
  expect(classes.remove).not.toHaveBeenCalled()
  finish[1]()
  await Promise.resolve()
  expect(classes.remove).toHaveBeenCalledExactlyOnceWith("palette-swap")
})
