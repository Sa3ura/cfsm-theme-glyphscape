// @vitest-environment jsdom
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { getNodeHeight } from "./listPosition"
import { useArrival, useNodeRoute } from "./useNodeRoute"

let root: Root
let nav: ReturnType<typeof useNodeRoute>
let start = 700
const scroll = vi.fn(({ top }: ScrollToOptions) => { window.scrollY = top ?? 0 })

function App({ ready = true, removed = false }: { ready?: boolean; removed?: boolean }) {
  nav = useNodeRoute(true)
  useArrival(nav.route, ready)
  return <main id="nodes" tabIndex={-1}>
    {nav.route.id ? <h1>{nav.route.id}</h1> : ready && !removed && (
      <div data-node="hub::a" tabIndex={-1} />
    )}
  </main>
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.stubGlobal("scrollTo", scroll.mockClear())
  vi.stubGlobal("scrollY", 0)
  vi.stubGlobal("CSS", { escape: (id: string) => id })
  vi.stubGlobal("matchMedia", () => ({ matches: false }))
  start = 700
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    return new DOMRect(0, this.dataset.node ? start - scrollY : 0, 300, 380)
  })
  history.replaceState({ retained: true }, "", "#/")
  history.scrollRestoration = "auto"
  root = createRoot(document.body.appendChild(document.createElement("div")))
})

afterEach(() => {
  act(() => root.unmount())
  document.body.replaceChildren()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

// Browsers fire both events for one traversal. Simulate the entry switch
// explicitly so tests don't depend on jsdom's asynchronous history queue.
function visit(state: unknown, url: string) {
  act(() => {
    history.replaceState(state, "", url)
    window.dispatchEvent(new PopStateEvent("popstate", { state }))
    window.dispatchEvent(new HashChangeEvent("hashchange"))
  })
}

it("restores each list visit on back, forward and the in-page button without scrolling on tab replacement", () => {
  act(() => root.render(<App />))
  expect(history.scrollRestoration).toBe("manual")
  window.scrollY = 540
  act(() => nav.go("hub::a"))
  const detail = history.state
  expect(scrollY).toBe(0)
  expect(getNodeHeight("hub::a", "cards")).toBe(380)
  expect(getNodeHeight("hub::a", "table")).toBeUndefined()
  window.scrollY = 131
  act(() => nav.setTab("latency"))
  expect(history.state).toEqual(detail)
  expect(scrollY).toBe(131)
  act(() => nav.go(null))
  expect(scrollY).toBe(540)
  expect(document.activeElement?.getAttribute("data-node")).toBe("hub::a")
  const list = history.state
  window.scrollY = 660
  visit(detail, "#/server/hub%3A%3Aa")
  expect(scrollY).toBe(0)
  scroll.mockClear()
  start += 75
  visit(list, "#/")
  expect(scroll).toHaveBeenCalledTimes(1)
  expect(scrollY).toBe(735)
  expect(JSON.stringify(history.state)).not.toContain("hub::a")
})

it("does not replay a previous return offset on reload but still honors it on traversal", () => {
  const list = { glyphVisit: "list", glyphTop: 540 }
  history.replaceState(list, "", "#/")
  act(() => root.render(<App ready={false} />))
  act(() => root.render(<App />))
  expect(scrollY).toBe(0)
  expect(scroll).not.toHaveBeenCalled()
  visit({ glyphVisit: "detail" }, "#/server/hub%3A%3Aa")
  visit({ ...list, glyphVisit: "older-list" }, "#/")
  expect(scrollY).toBe(540)
})

it("waits for real list data, falls back when a node leaves and ignores subsequent updates", () => {
  act(() => root.render(<App />))
  const home = history.state
  expect(home.retained).toBe(true)
  window.scrollY = 630
  act(() => nav.go("hub::a"))
  act(() => root.render(<App ready={false} />))
  visit(home, "#/")
  expect(scrollY).toBe(0)
  act(() => root.render(<App removed />))
  expect(scrollY).toBe(630)
  expect(document.activeElement?.id).toBe("nodes")
  window.scrollY = 41
  act(() => root.render(<App />))
  expect(scrollY).toBe(41)
})

it("cancels a pending chart reveal on user input or navigation", async () => {
  history.replaceState(null, "", "#/server/a?tab=latency")
  act(() => root.render(<App />))
  window.scrollY = 120
  window.dispatchEvent(new Event("wheel"))
  const charts = document.createElement("div")
  charts.id = "node-charts"
  charts.getBoundingClientRect = () => new DOMRect(0, 600, 300, 240)
  charts.scrollIntoView = vi.fn()
  document.querySelector("main")!.append(charts)
  await Promise.resolve()
  expect(charts.scrollIntoView).not.toHaveBeenCalled()
  expect(scrollY).toBe(120)
  charts.remove()
  act(() => nav.go(null))
  expect(scrollY).toBe(0)
})
