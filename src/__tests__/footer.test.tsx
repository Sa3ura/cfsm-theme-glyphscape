// @vitest-environment jsdom
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, expect, it, vi } from "vitest"
import { resetSiteConfigCache } from "@/lib/cfsmApi"
import { resetApiBasesCache } from "@/lib/cfsmConfig"
import { STORAGE_KEYS } from "@/lib/cfsmHttp"
import * as themeUpdate from "@/lib/themeUpdate"
import { version } from "../../package.json"

// Only update tests need a fixed release. Public version tests use the real build.
const stableBuild = {
  ...__GLYPHSCAPE_BUILD__, version: "1.0.0", channel: "stable" as const, repository: "Sa3ura/cfsm-theme-glyphscape",
}
function mockThemeBuild(overrides: Partial<typeof themeUpdate.themeBuild> = {}) {
  vi.spyOn(themeUpdate, "themeBuild", "get").mockReturnValue({ ...stableBuild, ...overrides })
}

const manifestUrl = "https://raw.githubusercontent.com/Sa3ura/cfsm-theme-glyphscape/release-meta/latest.json"
const newer = { version: "99.1.0", publishedAt: "2027-01-02T12:00:00Z", url: "https://untrusted.example" }

const bases = ["https://first.example", "https://second.example"]
let root: Root
const footer = () => document.querySelector("footer")!
const button = (label: string) => [...document.querySelectorAll("button")].find(b =>
  b.textContent === label || b.getAttribute("aria-label") === label)
const click = async (label: string) => {
  const target = button(label)
  expect(target, label).toBeDefined()
  await act(async () => target!.click())
}

async function mount(first: boolean | null, second: boolean | 401 = false, save: number | Promise<Response> = 200) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} })
  vi.stubGlobal("WebSocket", class { close() {} })
  const meta = document.createElement("meta")
  meta.name = "apiBase"
  meta.content = bases.join(",")
  document.head.append(meta)
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const { origin, pathname } = new URL(url)
    const main = origin === bases[0]
    if (pathname === "/api/config") {
      if (main && first === null) return new Response(null, { status: 503 })
      if (!main && second === 401) return new Response(null, { status: 401 })
      return Response.json({
        is_public: true, default_language: "zh", authorization: main ? first : second,
        turnstile_enabled: !!localStorage.getItem(STORAGE_KEYS.TURNSTILE_VERIFIED), verified: true,
        version: main ? "2.8.8 Beta4" : "2.7.0", last_workers_version: main ? "2.8.9" : "3.0.0",
        theme_options: { footer: "Yori · Status", pond: false, show_globe: false, show_price: false, live_rates: false },
      })
    }
    if (pathname === "/api/theme_options") {
      return typeof save === "number" ? Response.json(JSON.parse(String(init?.body)), { status: save }) : save
    }
    return Response.json({ servers: [] })
  })
  vi.stubGlobal("fetch", fetchMock)
  const { default: App } = await import("@/App")
  root = createRoot(document.body.appendChild(document.createElement("div")))
  await act(async () => root.render(<App />))
  return fetchMock
}

afterEach(() => {
  vi.useRealTimers()
  act(() => root.unmount())
  document.body.replaceChildren()
  document.querySelector('meta[name="apiBase"]')?.remove()
  localStorage.clear()
  resetSiteConfigCache()
  resetApiBasesCache()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it("shows public versions and credits, switches layout in place and resets without extra requests", async () => {
  const fetchMock = await mount(false)
  const initial = footer()
  expect(initial.textContent).toContain("Yori · Status")
  expect(initial.textContent).toContain("v2.8.8 Beta4")
  expect(button("v" + version)).toBeDefined()
  expect([...initial.querySelectorAll("a")].map(a => a.textContent)).toEqual(expect.arrayContaining([
    "Powered by CF-Server-Monitor", "cfsm-theme-glyphscape", "Glyphscape",
  ]))
  expect(initial.dataset.layout).toBe("centered")
  await click("主题设置")
  await click("左右分栏")
  expect(footer()).toBe(initial)
  expect(initial.dataset.layout).toBe("split")
  expect(button("左右分栏")?.getAttribute("aria-checked")).toBe("true")
  expect(JSON.parse(localStorage.getItem("glyphscape:local_prefs")!).footer_layout).toBe("split")
  await click("重置本地")
  expect(initial.dataset.layout).toBe("centered")
  expect(button("居中双行")?.getAttribute("aria-checked")).toBe("true")
  expect(fetchMock.mock.calls.map(([url]) => url).sort()).toEqual(
    bases.flatMap(base => [base + "/api/config", base + "/api/servers"]).sort(),
  )
})

it.each([false, null])("does not borrow admin access from a backup (primary %s)", async first => {
  mockThemeBuild()
  await mount(first, true)
  await click("主题设置")
  expect(button("保存为全站默认设置")).toBeUndefined()
  expect(button("检查更新")).toBeUndefined()
  expect(document.body.textContent).not.toContain("主题更新")
  expect(footer().textContent).toContain(first === null ? "v2.7.0" : "v2.8.8 Beta4")
  expect(footer().textContent).not.toMatch(/上游有更新|2\.8\.9|3\.0\.0/)
})

it("binds the upstream notice and the saved defaults to the authorized first site", async () => {
  const fetchMock = await mount(true, true)
  for (const [label, trigger] of [["上游有更新", "上游有更新"], ["主题版本", "v" + version]]) {
    const dialog = footer().querySelector<HTMLDialogElement>(`dialog[aria-label="${label}"]`)!
    // jsdom has no native modal implementation. Check the trigger targets the right dialog.
    dialog.showModal = vi.fn()
    await click(trigger)
    expect(dialog.showModal).toHaveBeenCalledOnce()
  }
  expect(fetchMock.mock.calls.map(([url]) => url).sort()).toEqual(
    bases.flatMap(base => [base + "/api/config", base + "/api/servers"]).sort(),
  )
  expect(button("上游有更新")).toBeDefined()
  expect(footer().textContent).toContain("v2.8.9")
  expect(footer().textContent).not.toContain("v3.0.0")
  await click("主题设置")
  await click("左右分栏")
  await click("保存为全站默认设置")
  const posts = fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")
  expect(posts).toHaveLength(1)
  expect(posts[0][0]).toBe(bases[0] + "/api/theme_options")
  expect(JSON.parse(String(posts[0][1]?.body)).theme_options).toMatchObject({ footer_layout: "split", footer: "Yori · Status" })
  await click("重置本地")
  expect(footer().dataset.layout).toBe("split")
  await act(async () => { window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEYS.JWT_TOKEN })) })
  expect(button("上游有更新")).toBeUndefined()
  expect(button("保存为全站默认设置")).toBeUndefined()
})

it.each([401, 403])("clears only the rejected credentials and explains how to recover after %i", async status => {
  localStorage.setItem(STORAGE_KEYS.JWT_TOKEN, "old-session")
  localStorage.setItem(STORAGE_KEYS.TURNSTILE_VERIFIED, "old-verification")
  localStorage.setItem(STORAGE_KEYS.TURNSTILE_TOKEN, "old-challenge")
  const requests = await mount(true, false, status)
  await click("主题设置")
  expect(button("上游有更新")).toBeDefined()
  await click("保存为全站默认设置")
  expect(button("上游有更新")).toBeUndefined()
  expect(button("保存为全站默认设置")).toBeUndefined()
  expect(localStorage.getItem(STORAGE_KEYS.JWT_TOKEN)).toBe(status === 401 ? null : "old-session")
  expect(localStorage.getItem(STORAGE_KEYS.TURNSTILE_VERIFIED)).toBe(status === 403 ? null : "old-verification")
  expect(localStorage.getItem(STORAGE_KEYS.TURNSTILE_TOKEN)).toBe(status === 403 ? null : "old-challenge")
  expect(document.body.textContent).toContain(status === 401 ? "登录已失效，请重新登录后刷新页面" : "安全验证已失效，请刷新页面重新验证")
  expect(requests).toHaveBeenCalledTimes(5)
})

it.each([401, 403])("keeps the new session when an earlier save returns %i", async status => {
  let finish!: (response: Response) => void
  localStorage.setItem(STORAGE_KEYS.JWT_TOKEN, "old-session")
  localStorage.setItem(STORAGE_KEYS.TURNSTILE_VERIFIED, "old-verification")
  const requests = await mount(true, false, new Promise<Response>(resolve => { finish = resolve }))
  await click("主题设置")
  await click("保存为全站默认设置")
  await act(async () => {
    if (status === 401) {
      localStorage.setItem(STORAGE_KEYS.JWT_TOKEN, "new-session")
      window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEYS.JWT_TOKEN }))
    } else {
      localStorage.setItem(STORAGE_KEYS.TURNSTILE_VERIFIED, "new-verification")
      localStorage.setItem(STORAGE_KEYS.TURNSTILE_TOKEN, "new-challenge")
    }
    finish(new Response(null, { status }))
  })
  expect(localStorage.getItem(STORAGE_KEYS.JWT_TOKEN)).toBe(status === 401 ? "new-session" : "old-session")
  expect(localStorage.getItem(STORAGE_KEYS.TURNSTILE_VERIFIED)).toBe(status === 403 ? "new-verification" : "old-verification")
  if (status === 403) expect(localStorage.getItem(STORAGE_KEYS.TURNSTILE_TOKEN)).toBe("new-challenge")
  expect(document.body.textContent).not.toContain("已保存至服务端")
  expect(requests).toHaveBeenCalledTimes(5)
})

it("does not retain first-site authority when a second config request clears the shared JWT", async () => {
  localStorage.setItem(STORAGE_KEYS.JWT_TOKEN, "initial-session")
  const requests = await mount(true, 401)
  expect(localStorage.getItem(STORAGE_KEYS.JWT_TOKEN)).toBeNull()
  await click("主题设置")
  expect(button("上游有更新")).toBeUndefined()
  expect(button("保存为全站默认设置")).toBeUndefined()
  expect(footer().textContent).toContain("v2.8.8 Beta4")
  expect(requests).toHaveBeenCalledTimes(4)
})

it.each([null, "replacement"])("checks for a same-page login change before saving (%s)", async next => {
  localStorage.setItem(STORAGE_KEYS.JWT_TOKEN, "initial-session")
  const requests = await mount(true)
  await click("主题设置")
  if (next) localStorage.setItem(STORAGE_KEYS.JWT_TOKEN, next)
  else localStorage.removeItem(STORAGE_KEYS.JWT_TOKEN)
  await click("保存为全站默认设置")
  expect(requests).toHaveBeenCalledTimes(4)
  expect(button("上游有更新")).toBeUndefined()
  expect(button("保存为全站默认设置")).toBeUndefined()
  expect(localStorage.getItem(STORAGE_KEYS.JWT_TOKEN)).toBe(next)
})

it.each(["focus", "settings"])("hides stale authority before a save on %s", async trigger => {
  localStorage.setItem(STORAGE_KEYS.JWT_TOKEN, "initial-session")
  const requests = await mount(true)
  expect(button("上游有更新")).toBeDefined()
  localStorage.removeItem(STORAGE_KEYS.JWT_TOKEN)
  if (trigger === "focus") {
    await act(async () => { window.dispatchEvent(new Event("focus")) })
    expect(button("上游有更新")).toBeUndefined()
  }
  await click("主题设置")
  expect(button("保存为全站默认设置")).toBeUndefined()
  expect(button("上游有更新")).toBeUndefined()
  expect(requests).toHaveBeenCalledTimes(4)
})

it("keeps cookie-only administrator access when a backup is anonymous", async () => {
  const requests = await mount(true, false)
  expect(button("上游有更新")).toBeDefined()
  await click("主题设置")
  await click("保存为全站默认设置")
  const posts = requests.mock.calls.filter(([, init]) => init?.method === "POST")
  expect(posts).toHaveLength(1)
  expect(posts[0][1]?.credentials).toBe("include")
  expect(posts[0][1]?.headers).not.toHaveProperty("Authorization")
  expect(document.body.textContent).toContain("已保存至服务端")
})

it("ignores a successful save and returned verification after a silent session change", async () => {
  let finish!: (response: Response) => void
  localStorage.setItem(STORAGE_KEYS.JWT_TOKEN, "initial-session")
  await mount(true, false, new Promise<Response>(resolve => { finish = resolve }))
  await click("主题设置")
  await click("左右分栏")
  await click("保存为全站默认设置")
  await act(async () => {
    localStorage.setItem(STORAGE_KEYS.JWT_TOKEN, "replacement")
    localStorage.setItem(STORAGE_KEYS.TURNSTILE_VERIFIED, "new-verification")
    finish(Response.json({ success: true, theme_options: { footer_layout: "split" }, turnstile_verified: "old-verification" }))
  })
  expect(localStorage.getItem(STORAGE_KEYS.TURNSTILE_VERIFIED)).toBe("new-verification")
  expect(button("上游有更新")).toBeUndefined()
  expect(button("保存为全站默认设置")).toBeUndefined()
  expect(document.body.textContent).not.toContain("已保存至服务端")
  await click("重置本地")
  expect(footer().dataset.layout).toBe("centered")
})

it("ignores a late success when another tab signs out during a save", async () => {
  let finish!: (response: Response) => void
  await mount(true, false, new Promise<Response>(resolve => { finish = resolve }))
  await click("主题设置")
  await click("左右分栏")
  await click("保存为全站默认设置")
  await act(async () => {
    window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEYS.JWT_TOKEN }))
    finish(Response.json({ success: true, theme_options: { footer_layout: "split" } }))
  })
  expect(button("上游有更新")).toBeUndefined()
  expect(document.body.textContent).not.toContain("已保存至服务端")
  await click("重置本地")
  expect(footer().dataset.layout).toBe("centered")
})

it("does not clear a restored login if the session changed while saving", async () => {
  let finish!: (response: Response) => void
  localStorage.setItem(STORAGE_KEYS.JWT_TOKEN, "restored")
  await mount(true, false, new Promise<Response>(resolve => { finish = resolve }))
  await click("主题设置")
  await click("保存为全站默认设置")
  await act(async () => {
    localStorage.removeItem(STORAGE_KEYS.JWT_TOKEN)
    window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEYS.JWT_TOKEN }))
    localStorage.setItem(STORAGE_KEYS.JWT_TOKEN, "restored")
    finish(new Response(null, { status: 401 }))
  })
  expect(localStorage.getItem(STORAGE_KEYS.JWT_TOKEN)).toBe("restored")
  expect(button("保存为全站默认设置")).toBeUndefined()
})

it("rechecks the session after the save response body finishes loading", async () => {
  let finish!: (data: unknown) => void
  const response = new Response()
  const json = vi.spyOn(response, "json").mockImplementation(() => new Promise(resolve => { finish = resolve }))
  await mount(true, false, Promise.resolve(response))
  await click("主题设置")
  await click("保存为全站默认设置")
  expect(json).toHaveBeenCalledOnce()
  await act(async () => {
    localStorage.setItem(STORAGE_KEYS.TURNSTILE_VERIFIED, "renewed")
    finish({ success: true, theme_options: { footer_layout: "split" }, turnstile_verified: "obsolete" })
  })
  expect(localStorage.getItem(STORAGE_KEYS.TURNSTILE_VERIFIED)).toBe("renewed")
  expect(document.body.textContent).toContain("登录或验证状态已变化，请刷新页面后重试")
  await click("重置本地")
  expect(footer().dataset.layout).toBe("centered")
})

it.each([
  { version: "1.1.0-rc.1", channel: "prerelease" as const },
  { version: "1.0.0+local" },
  { repository: "another/cfsm-theme-glyphscape" },
  { repository: "" },
])("offers only the releases link without extra requests for %j", async overrides => {
  mockThemeBuild(overrides)
  const requests = await mount(true)
  await click("主题设置")
  expect(button("检查更新")).toBeUndefined()
  expect(button("主题有新版")).toBeUndefined()
  const link = [...document.querySelectorAll<HTMLAnchorElement>('[role="dialog"] a')].find(a => a.textContent === "查看正式版本")
  expect(link?.href).toBe("https://github.com/Sa3ura/cfsm-theme-glyphscape/releases")
  expect(requests.mock.calls.map(([url]) => url).sort()).toEqual(
    bases.flatMap(base => [base + "/api/config", base + "/api/servers"]).sort(),
  )
})

it("only checks on demand, without passing site credentials or persisting the result", async () => {
  mockThemeBuild()
  localStorage.setItem(STORAGE_KEYS.JWT_TOKEN, "site-session")
  localStorage.setItem(STORAGE_KEYS.TURNSTILE_VERIFIED, "verification")
  const requests = await mount(true, true)
  await click("主题设置")
  expect(requests).toHaveBeenCalledTimes(4)
  expect(button("主题有新版")).toBeUndefined()
  const before = JSON.stringify(localStorage)
  requests.mockResolvedValueOnce(Response.json(newer))
  await click("检查更新")
  expect(requests).toHaveBeenCalledTimes(5)
  const [url, init] = requests.mock.calls[4]
  expect(url).toBe(manifestUrl)
  expect(init).toMatchObject({ credentials: "omit", referrerPolicy: "no-referrer", redirect: "error" })
  expect(init?.method ?? "GET").toBe("GET")
  expect(init?.headers).toBeUndefined()
  expect(init?.body).toBeUndefined()
  expect(JSON.stringify(localStorage)).toBe(before)
  expect(document.body.textContent).toContain("有新版本 v99.1.0")
  const dialog = footer().querySelector<HTMLDialogElement>('dialog[aria-label="主题有新版"]')!
  dialog.showModal = vi.fn()
  await click("主题有新版")
  expect(dialog.showModal).toHaveBeenCalledOnce()
  expect(dialog.textContent).toContain("v" + stableBuild.version)
  expect(dialog.querySelector("a")!.href).toBe("https://github.com/Sa3ura/cfsm-theme-glyphscape/releases/tag/v99.1.0")
  expect(button("上游有更新")).toBeDefined()
  await click("左右分栏")
  await click("保存为全站默认设置")
  expect(requests.mock.calls.slice(5).map(([url]) => url)).toEqual([
    bases[0] + "/api/theme_options", ...bases.map(base => base + "/api/servers"),
  ])
  expect(requests.mock.calls[5][1]?.body).not.toContain("99.1.0")
  expect(button("主题有新版")).toBeDefined()
  await act(async () => { window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEYS.JWT_TOKEN })) })
  expect(button("主题有新版")).toBeUndefined()
  expect(document.body.textContent).not.toContain("99.1.0")
})

it("supports cookie-only admins and replaces an older result on manual recheck", async () => {
  mockThemeBuild()
  const requests = await mount(true)
  await click("主题设置")
  requests.mockResolvedValueOnce(Response.json(newer))
  await click("检查更新")
  for (const [remote, message] of [[stableBuild.version, "已是最新正式版本"], ["0.0.0", "当前版本高于最新正式版"]]) {
    requests.mockResolvedValueOnce(Response.json({ ...newer, version: remote }))
    await click("重新检查")
    expect(document.body.textContent).toContain(message)
    expect(button("主题有新版")).toBeUndefined()
  }
  expect(requests).toHaveBeenCalledTimes(7)
})

it.each([401, 403, 500, 200])("isolates external errors (%i) from CFSM credentials", async status => {
  mockThemeBuild()
  localStorage.setItem(STORAGE_KEYS.JWT_TOKEN, "site-session")
  localStorage.setItem(STORAGE_KEYS.TURNSTILE_VERIFIED, "verification")
  const requests = await mount(true)
  await click("主题设置")
  requests.mockResolvedValueOnce(new Response("invalid", { status }))
  await click("检查更新")
  expect(document.body.textContent).toContain("暂时无法检查更新，请稍后重试")
  expect(button("主题有新版")).toBeUndefined()
  expect(button("保存为全站默认设置")).toBeDefined()
  expect(localStorage.getItem(STORAGE_KEYS.JWT_TOKEN)).toBe("site-session")
  expect(localStorage.getItem(STORAGE_KEYS.TURNSTILE_VERIFIED)).toBe("verification")
  expect(requests).toHaveBeenCalledTimes(5)
})

it("rejects a changed JWT before the click reaches the window listener", async () => {
  mockThemeBuild()
  const requests = await mount(true)
  await click("主题设置")
  localStorage.setItem(STORAGE_KEYS.JWT_TOKEN, "replacement")
  await click("检查更新")
  expect(requests).toHaveBeenCalledTimes(4)
  expect(button("检查更新")).toBeUndefined()
})

it("keeps one pending check across a successful save on the same site", async () => {
  mockThemeBuild()
  const requests = await mount(true)
  await click("主题设置")
  await click("左右分栏")
  let finish!: (response: Response) => void
  requests.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  await click("检查更新")
  const signal = requests.mock.calls.find(([url]) => url === manifestUrl)?.[1]?.signal
  await click("保存为全站默认设置")
  expect(document.body.textContent).toContain("已保存至服务端")
  expect(signal?.aborted).toBe(false)
  expect(button("检查中…")?.disabled).toBe(true)
  expect(button("主题有新版")).toBeUndefined()
  await act(async () => finish(Response.json(newer)))
  expect(button("主题有新版")).toBeDefined()
  expect(document.body.textContent).toContain("有新版本 v99.1.0")
  expect(button("重新检查")?.disabled).toBe(false)
  expect(requests.mock.calls.filter(([url]) => url === manifestUrl)).toHaveLength(1)
})

it.each(["storage", "silent", "save"])("discards a pending check on session loss via %s", async trigger => {
  mockThemeBuild()
  const requests = await mount(true, false, 403)
  await click("主题设置")
  let finish!: (response: Response) => void
  requests.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  const check = button("检查更新")!
  await act(async () => { check.click(); check.click() })
  expect(button("检查中…")?.disabled).toBe(true)
  expect(requests).toHaveBeenCalledTimes(5)
  if (trigger === "save") await click("保存为全站默认设置")
  else if (trigger === "storage") await act(async () => { window.dispatchEvent(new StorageEvent("storage", { key: null })) })
  else localStorage.setItem(STORAGE_KEYS.JWT_TOKEN, "replacement")
  if (trigger !== "silent") expect(requests.mock.calls[4][1]?.signal?.aborted).toBe(true)
  await act(async () => finish(Response.json(newer)))
  expect(document.body.textContent).not.toContain("99.1.0")
  expect(button("检查更新")).toBeUndefined()
  expect(button("上游有更新")).toBeUndefined()
})

it("times out once, permits an explicit retry and cancels it on unmount", async () => {
  mockThemeBuild()
  const requests = await mount(true)
  await click("主题设置")
  vi.useFakeTimers()
  requests.mockImplementation((_url, init) => new Promise((_resolve, reject) => {
    init!.signal!.addEventListener("abort", () => reject(new Error("aborted")))
  }))
  await click("检查更新")
  await act(async () => vi.advanceTimersByTimeAsync(10000))
  expect(requests).toHaveBeenCalledTimes(5)
  expect(document.body.textContent).toContain("暂时无法检查更新，请稍后重试")
  await click("重新检查")
  await act(async () => root.render(null))
  expect(requests.mock.calls[5][1]?.signal?.aborted).toBe(true)
})
