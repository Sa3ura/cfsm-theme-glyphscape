import { useCallback, useLayoutEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"
import { captureList, clearListSizes, restoreList, type ListPosition } from "./listPosition"
import { buildHashUrl, type DetailTab } from "./route"

type Route = { id: string | null; tab: DetailTab }
type Visit = Route & { key: string; position?: ListPosition; focus?: string | null }
type Entry = { glyphVisit?: string; glyphTop?: number }

function readRoute(): Route {
  const [path, query] = location.hash.slice(1).split("?")
  const match = path.match(/^\/?(?:server|node)\/([^/?#]+)/) ||
    (!path && location.pathname.match(/^\/(?:server|node)\/([^/?#]+)/))
  let id: string | null = null
  if (match) {
    try { id = decodeURIComponent(match[1]) } catch { id = match[1] }
  }
  const params = new URLSearchParams(query || location.search)
  return { id, tab: id !== null && params.get("tab") === "latency" ? "latency" : "resources" }
}

const newKey = () => Math.random().toString(36).slice(2)
function readVisit(traversal = false): Visit {
  const state = history.state as Entry | null
  const route = readRoute()
  // This offset was captured on departure, not at the time of a reload.
  const top = traversal ? state?.glyphTop : undefined
  return {
    ...route, key: state?.glyphVisit || newKey(),
    position: route.id === null && typeof top === "number" && Number.isFinite(top) ? { top } : undefined,
  }
}

function landOnDetail(latency: boolean) {
  window.scrollTo({ top: 0, behavior: "instant" })
  const title = document.querySelector("h1")
  if (title) {
    title.tabIndex = -1
    title.focus({ preventScroll: true })
  }
  if (!latency) return
  // A slow detail chunk can arrive after the route. Stop watching as soon
  // as it appears, the visitor moves, or the route is left.
  const reveal = () => {
    const area = document.getElementById("node-charts")
    if (!area) return false
    if (area.getBoundingClientRect().top > innerHeight * 0.45) {
      area.scrollIntoView({ block: "start", behavior: "instant" })
    }
    document.getElementById("node-tab-latency")?.focus({ preventScroll: true })
    return true
  }
  const main = document.getElementById("nodes")
  if (!main || reveal()) return
  const watch = new MutationObserver(() => { if (reveal()) stop() })
  const timer = window.setTimeout(stop, 5000)
  const events = ["wheel", "touchstart", "keydown", "pointerdown"]
  function stop() {
    watch.disconnect()
    clearTimeout(timer)
    for (const event of events) removeEventListener(event, stop)
  }
  watch.observe(main, { childList: true, subtree: true })
  for (const event of events) addEventListener(event, stop, { passive: true })
  return stop
}

// The committed page can lag behind the URL during a view transition.
// Use a separate arrival so replacing a tab never scrolls the detail page.
export function useNodeRoute(allowed: boolean) {
  const [route, setRoute] = useState(readVisit)
  const current = useRef(route)
  const shown = useRef(route)
  const last = useRef<ListPosition>({ top: 0 })
  const positions = useRef(new Map<string, ListPosition>())
  const transition = useRef<ViewTransition | null>(null)

  useLayoutEffect(() => {
    if (allowed) return
    positions.current.clear()
    last.current = { top: 0 }
    clearListSizes()
  }, [allowed])

  const navigate = useCallback((next: Visit, push: boolean) => {
    const from = current.current
    if (!push && next.key === from.key && next.id === from.id && next.tab === from.tab) return
    if (from.id === null && shown.current.key === from.key) {
      const saved = captureList(next.id)
      last.current = saved
      const entries = positions.current
      entries.delete(from.key)
      entries.set(from.key, saved)
      if (entries.size > 50) entries.delete(entries.keys().next().value!)
      if (push) history.replaceState({ ...history.state, glyphTop: saved.top }, "")
    }
    if (next.id === null) {
      next.position = (push ? last.current : positions.current.get(next.key) ?? next.position) ?? { top: 0 }
      next.focus = from.id
    }
    if (push) history.pushState({ glyphVisit: next.key, glyphTop: next.position?.top }, "", buildHashUrl(next.id, next.tab))
    else if (!history.state?.glyphVisit) history.replaceState({ ...history.state, glyphVisit: next.key }, "")
    current.current = next
    transition.current?.skipTransition()
    if (typeof document.startViewTransition !== "function" || matchMedia("(prefers-reduced-motion: reduce)").matches || document.hidden) {
      setRoute(next)
      return
    }
    document.documentElement.classList.add("route-swap")
    const swap = document.startViewTransition(() => {
      if (current.current === next) flushSync(() => setRoute(next))
    })
    transition.current = swap
    void swap.ready.catch(() => {})
    void swap.finished.catch(() => {}).finally(() => {
      if (transition.current !== swap) return
      transition.current = null
      document.documentElement.classList.remove("route-swap")
    })
  }, [])

  useLayoutEffect(() => {
    const previous = history.scrollRestoration
    history.scrollRestoration = "manual"
    history.replaceState({ ...history.state, glyphVisit: current.current.key }, "")
    const sync = () => navigate(readVisit(true), false)
    addEventListener("hashchange", sync)
    addEventListener("popstate", sync)
    return () => {
      removeEventListener("hashchange", sync)
      removeEventListener("popstate", sync)
      history.scrollRestoration = previous
      transition.current?.skipTransition()
      clearListSizes()
    }
  }, [navigate])

  useLayoutEffect(() => { shown.current = route }, [route])

  const setTab = useCallback((tab: DetailTab) => {
    const from = current.current
    if (from.id === null || from.tab === tab) return
    history.replaceState(history.state, "", buildHashUrl(from.id, tab))
    current.current = { ...from, tab }
    setRoute(current.current)
  }, [])

  const go = useCallback((id: string | null, tab: DetailTab = "resources") => {
    if (current.current.id === id) {
      if (id !== null && current.current.tab !== tab) setTab(tab)
      else window.scrollTo({ top: 0, behavior: "instant" })
      return
    }
    navigate({ key: newKey(), id, tab }, true)
  }, [navigate, setTab])

  return { route, go, setTab }
}

export function useArrival(route: Visit, ready: boolean) {
  const landed = useRef<string | null>(null)
  useLayoutEffect(() => {
    if (!ready || landed.current === route.key) return
    landed.current = route.key
    if (route.id !== null) return landOnDetail(route.tab === "latency")
    if (route.position) restoreList(route.position, route.focus ?? null)
  }, [route, ready])
}
