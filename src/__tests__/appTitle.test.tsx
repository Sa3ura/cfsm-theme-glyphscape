// @vitest-environment jsdom
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, expect, it, vi } from "vitest"
import { resetSiteConfigCache } from "@/lib/cfsmApi"
import { resetApiBasesCache } from "@/lib/cfsmConfig"
import { buildHashUrl } from "@/lib/route"

let root: Root
const sites = ["https://first.example", "https://second.example"]

async function mount(html: string, multi = false) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  document.title = html
  if (multi) {
    const meta = document.createElement("meta")
    meta.name = "apiBase"
    meta.content = sites.join(",")
    document.head.append(meta)
  }
  const { default: App } = await import("@/App")
  const host = document.createElement("div")
  root = createRoot(host)
  await act(async () => root.render(<App />))
  const titles = () => [document.title, host.querySelector("header button")?.textContent]
  return { host, titles }
}

afterEach(() => {
  act(() => root.unmount())
  resetSiteConfigCache()
  resetApiBasesCache()
  vi.unstubAllGlobals()
  document.querySelector('meta[name="apiBase"]')?.remove()
  history.replaceState(null, "", "/")
  document.title = ""
})

it.each([
  ["Injected & Co", "Injected & Co", "Injected & Co", "Injected & Co"],
  ["Injected & Co", "Configured", "Injected & Co", "Configured"],
  ["Injected & Co", "", "Injected & Co", "Injected & Co"],
  ["Injected & Co", "   ", "Injected & Co", "Injected & Co"],
  ["Injected & Co", 123, "Injected & Co", "Injected & Co"],
  ["Injected & Co", "  Configured  ", "Injected & Co", "Configured"],
  ["", "   ", "CF Server Monitor", "CF Server Monitor"],
  ["", "", "CF Server Monitor", "CF Server Monitor"],
])("keeps the page and tab titles in sync from HTML %j to config %j", async (html, configured, pending, ready) => {
  let respond!: (response: Response) => void
  const config = new Promise<Response>(resolve => { respond = resolve })
  vi.stubGlobal("fetch", (url: string) => url.endsWith("/api/config") ? config : Response.error())
  const { titles } = await mount(html)
  expect(titles()).toEqual([pending, pending])
  await act(async () => respond(Response.json({ site_title: configured, is_public: false })))
  expect(titles()).toEqual([ready, ready])
})

it("keeps the injected title until the first site fails, then uses the second site", async () => {
  let fail!: (response: Response) => void
  const first = new Promise<Response>(resolve => { fail = resolve })
  vi.stubGlobal("fetch", (url: string) => {
    if (url === sites[0] + "/api/config") return first
    if (url === sites[1] + "/api/config") return Response.json({ site_title: "Backup", is_public: false })
    return Response.error()
  })
  const { titles } = await mount("Injected", true)
  expect(titles()).toEqual(["Injected", "Injected"])
  await act(async () => fail(new Response(null, { status: 503 })))
  expect(titles()).toEqual(["Backup", "Backup"])
})

it("keeps the primary title while switching tabs, same-ID nodes on different sites and home", async () => {
  vi.stubGlobal("scrollTo", vi.fn())
  vi.stubGlobal("CSS", { escape: (id: string) => id })
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal("WebSocket", class { close() {} })
  vi.stubGlobal("fetch", async (url: string) => {
    const { origin, pathname } = new URL(url)
    const first = origin === sites[0]
    const node = { id: "1", name: first ? "Tokyo" : "Osaka", last_updated: Date.now() }
    if (pathname === "/api/config") return Response.json({
      site_title: first ? "Primary" : "Secondary", is_public: true,
      theme_options: { pond: false, show_globe: false, show_price: false },
    })
    if (pathname === "/api/servers") return Response.json({ servers: [node] })
    if (pathname === "/api/server") return Response.json(node)
    return Response.json([])
  })
  const { host, titles } = await mount("Injected", true)
  const selectedTabs = () => Array.from(host.querySelectorAll('[role="tab"][aria-selected="true"]'), tab => tab.id)
  const visit = async (hash: string) => {
    await act(async () => {
      history.replaceState(null, "", hash)
      window.dispatchEvent(new HashChangeEvent("hashchange"))
    })
    return titles()
  }
  expect(titles()).toEqual(["Primary", "Primary"])
  expect(await visit(buildHashUrl(sites[1] + "::1"))).toEqual(["Osaka · Primary", "Primary"])
  await act(async () => vi.dynamicImportSettled())
  expect(selectedTabs()).toEqual(["node-tab-resources"])
  expect(await visit(buildHashUrl(sites[1] + "::1", "latency"))).toEqual(["Osaka · Primary", "Primary"])
  expect(selectedTabs()).toEqual(["node-tab-latency"])
  expect(await visit(buildHashUrl(sites[0] + "::1"))).toEqual(["Tokyo · Primary", "Primary"])
  expect(await visit(buildHashUrl(null))).toEqual(["Primary", "Primary"])
})
