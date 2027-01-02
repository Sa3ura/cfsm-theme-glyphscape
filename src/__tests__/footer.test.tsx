// @vitest-environment jsdom
import { act, StrictMode } from "react"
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

async function mount(first: boolean | null, second: boolean | 401 = false, save: number | Promise<Response> = 200,
  manifest?: () => Promise<Response>, strict = false, primaryServers?: Promise<Response>) {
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
    if (url === manifestUrl && manifest) return manifest()
    const { origin, pathname } = new URL(url)
    const main = origin === bases[0]
    if (main && pathname === "/api/servers" && primaryServers) return primaryServers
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
  await act(async () => root.render(strict ? <StrictMode><App /></StrictMode> : <App />))
  return fetchMock
}

function unmount() {
  act(() => root.unmount())
  document.body.replaceChildren()
  document.querySelector('meta[name="apiBase"]')?.remove()
  resetSiteConfigCache()
  resetApiBasesCache()
}

afterEach(() => {
  vi.useRealTimers()
  unmount()
  localStorage.clear()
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
  enableAuto()
  const requests = await mount(true)
  await click("主题设置")
  expect(button("检查更新")).toBeUndefined()
  expect(button("自动检查")).toBeUndefined()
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

const prefsKey = "glyphscape:theme-update-prefs:" + bases[0]
const cacheKey = "glyphscape:theme-update-cache:" + bases[0]
const day = 86400000
const enableAuto = () => localStorage.setItem(prefsKey, JSON.stringify({ mode: "auto" }))
const release = async () => Response.json(newer)
const cachedRelease = () => JSON.parse(localStorage.getItem(cacheKey) ?? "{}")
const manifestCalls = (requests: Awaited<ReturnType<typeof mount>>) =>
  requests.mock.calls.filter(([url]) => url === manifestUrl)

it.each([
  ["snapshot", 401], ["snapshot", 403], ["save", 401], ["save", 403],
] as const)("invalidates the pending check before a %s %i commits its auth gate", async (source, status) => {
  mockThemeBuild()
  enableAuto()
  localStorage.setItem(STORAGE_KEYS.TURNSTILE_VERIFIED, "verified")
  let deny!: (res: Response) => void
  let finish!: (data: unknown) => void
  const denied = new Promise<Response>(resolve => { deny = resolve })
  const response = new Response()
  vi.spyOn(response, "json").mockImplementation(() => new Promise(resolve => { finish = resolve }))
  const requests = await mount(true, false, source === "save" ? denied : 200,
    async () => response, false, source === "snapshot" ? denied : undefined)
  if (source === "save") {
    await click("主题设置")
    await click("保存为全站默认设置")
  }
  const key = status === 401 ? STORAGE_KEYS.JWT_TOKEN : STORAGE_KEYS.TURNSTILE_VERIFIED
  const remove = Storage.prototype.removeItem
  // Complete the external response in the same React batch as the real HTTP denial.
  const cleared = new Promise<void>(resolve => {
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(function (this: Storage, name) {
      remove.call(this, name)
      if (name === key) resolve()
    })
  })
  await act(async () => {
    deny(new Response(null, { status }))
    await cleared
    finish(newer)
    await new Promise(resolve => setTimeout(resolve, 0))
  })
  expect(manifestCalls(requests)).toHaveLength(1)
  expect(cachedRelease().release).toBeUndefined()
  expect(button("主题有新版")).toBeUndefined()
  expect(button("上游有更新")).toBeUndefined()
})

const publishCache = (version: string, attemptedAt: number, notify = true) => {
  localStorage.setItem(cacheKey, JSON.stringify({
    attemptedAt, checkedAt: Date.now(), release: { version, publishedAt: newer.publishedAt },
  }))
  if (notify) window.dispatchEvent(new StorageEvent("storage", { key: cacheKey }))
}

it("leaves the first request to the tab that enabled auto, even before that tab records its attempt", async () => {
  mockThemeBuild()
  const requests = await mount(true, false, 200, release)
  await click("主题设置")
  await act(async () => {
    enableAuto()
    window.dispatchEvent(new StorageEvent("storage", { key: prefsKey }))
  })
  expect(button("自动检查")?.getAttribute("aria-checked")).toBe("true")
  expect(manifestCalls(requests)).toHaveLength(0)
  await act(async () => publishCache(newer.version, Date.now()))
  expect(button("主题有新版")).toBeDefined()
  expect(manifestCalls(requests)).toHaveLength(0)
})

it("picks up a different tab's completed check after sharing the attempt, without fetching", async () => {
  mockThemeBuild()
  enableAuto()
  const attemptedAt = Date.now()
  localStorage.setItem(cacheKey, JSON.stringify({ attemptedAt }))
  const requests = await mount(true)
  expect(button("主题有新版")).toBeUndefined()
  await act(async () => publishCache(newer.version, attemptedAt))
  expect(button("主题有新版")).toBeDefined()
  await click("主题设置")
  expect(document.body.textContent).toContain("有新版本 v99.1.0")
  expect(document.body.textContent).toContain("上次检查")
  await act(async () => publishCache(stableBuild.version, Date.now()))
  expect(button("主题有新版")).toBeUndefined()
  expect(document.body.textContent).toContain("已是最新正式版本")
  await click("仅手动")
  await act(async () => publishCache(newer.version, Date.now()))
  expect(button("主题有新版")).toBeUndefined()
  expect(manifestCalls(requests)).toHaveLength(0)
})

it.each([false, true])("preserves a later tab's successful result even if its storage event is delayed (%s)", async delayed => {
  mockThemeBuild()
  enableAuto()
  const start = 1800000000000
  const time = vi.spyOn(Date, "now").mockReturnValue(start)
  let finish!: (res: Response) => void
  const requests = await mount(true, false, 200, () => new Promise(resolve => { finish = resolve }))
  time.mockReturnValue(start + 100)
  await act(async () => publishCache(newer.version, start + 50, !delayed))
  const latest = cachedRelease()
  time.mockReturnValue(start + 200)
  await act(async () => finish(Response.json({ ...newer, version: stableBuild.version })))
  expect(cachedRelease()).toEqual(latest)
  expect(button("主题有新版")).toBeDefined()
  expect(manifestCalls(requests)).toHaveLength(1)
})

it("expires a visible automatic result on interaction without fetching while the page stays open", async () => {
  mockThemeBuild()
  enableAuto()
  const start = 1800000000000
  const time = vi.spyOn(Date, "now").mockReturnValue(start)
  const requests = await mount(true, false, 200, release)
  expect(button("主题有新版")).toBeDefined()
  time.mockReturnValue(start + day)
  await click("主题设置")
  expect(button("主题有新版")).toBeUndefined()
  expect(button("检查更新")).toBeDefined()
  expect(document.body.textContent).not.toContain("上次检查")
  expect(button("上游有更新")).toBeDefined()
  expect(manifestCalls(requests)).toHaveLength(1)
})

it.each(["off", "manual"])("does not flash an automatic result before a delayed %s preference event", async mode => {
  mockThemeBuild()
  enableAuto()
  let finish!: (res: Response) => void
  await mount(true, false, 200, () => new Promise(resolve => { finish = resolve }))
  localStorage.setItem(prefsKey, JSON.stringify({ mode }))
  await act(async () => finish(Response.json(newer)))
  expect(button("主题有新版")).toBeUndefined()
  expect(cachedRelease().release).toBeUndefined()
  await act(async () => { window.dispatchEvent(new StorageEvent("storage", { key: prefsKey })) })
  await click("主题设置")
  expect(button("检查更新")).toBeDefined()
})

it.each(["off", "ignore"])("uses the latest %s preference for a manual recheck before the storage event", async action => {
  mockThemeBuild()
  enableAuto()
  const requests = await mount(true, false, 200, release)
  await click("主题设置")
  let finish!: (response: Response) => void
  requests.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  await click("重新检查")
  localStorage.setItem(prefsKey, JSON.stringify(action === "off" ? { mode: "off" } : { mode: "auto", ignoredVersion: newer.version }))
  await act(async () => finish(Response.json(newer)))
  expect(button("主题有新版")).toBeUndefined()
  if (action === "off") expect(button("关闭提醒")?.getAttribute("aria-checked")).toBe("true")
  else expect(button("恢复提醒")).toBeDefined()
})

it("does not cancel a later local request when an earlier tab finishes first", async () => {
  mockThemeBuild()
  enableAuto()
  const start = 1800000000000
  const time = vi.spyOn(Date, "now").mockReturnValue(start)
  let finish!: (response: Response) => void
  const requests = await mount(true, false, 200, () => new Promise(resolve => { finish = resolve }))
  time.mockReturnValue(start + 100)
  await act(async () => publishCache(stableBuild.version, start - 100))
  expect(manifestCalls(requests)[0][1]?.signal?.aborted).toBe(false)
  await act(async () => finish(Response.json(newer)))
  expect(cachedRelease().release.version).toBe(newer.version)
  expect(cachedRelease().attemptedAt).toBe(start)
  expect(button("主题有新版")).toBeDefined()
})

it("opts in once, restores public metadata across refreshes and expires at 24h", async () => {
  mockThemeBuild()
  const time = vi.spyOn(Date, "now").mockReturnValue(1800000000000)
  const requests = await mount(true, true, 200, release)
  await click("主题设置")
  expect(button("仅手动")?.getAttribute("aria-checked")).toBe("true")
  expect(manifestCalls(requests)).toHaveLength(0)
  await click("自动检查")
  expect(manifestCalls(requests)).toHaveLength(1)
  expect(manifestCalls(requests)[0][1]).toMatchObject({ credentials: "omit", referrerPolicy: "no-referrer", redirect: "error" })
  expect(manifestCalls(requests)[0][1]?.headers).toBeUndefined()
  expect(cachedRelease()).toEqual({
    attemptedAt: Date.now(), checkedAt: Date.now(), release: { version: newer.version, publishedAt: newer.publishedAt },
  })
  expect(button("主题有新版")).toBeDefined()
  await click("保存为全站默认设置")
  const body = requests.mock.calls.find(([url]) => url.endsWith("/api/theme_options"))![1]?.body
  expect(String(body)).not.toMatch(/ignoredVersion|attemptedAt|99\.1\.0|theme-update|"mode":"auto"/)
  expect(manifestCalls(requests)).toHaveLength(1)
  unmount()
  time.mockReturnValue(1800000000000 + day - 1)
  expect(manifestCalls(await mount(true))).toHaveLength(0)
  expect(button("主题有新版")).toBeDefined()
  unmount()
  time.mockReturnValue(1800000000000 + day)
  const next = await mount(true, false, 200, async () => Response.json({ ...newer, version: "1.0.0" }), true)
  expect(manifestCalls(next)).toHaveLength(1)
  expect(button("主题有新版")).toBeUndefined()
  await click("主题设置")
  expect(document.body.textContent).toContain("已是最新正式版本")
})

it("ignores exactly one version, restores it without fetching, and keeps upstream independent", async () => {
  mockThemeBuild()
  enableAuto()
  const requests = await mount(true, false, 200, release)
  await click("主题设置")
  await click("忽略此版本")
  expect(button("主题有新版")).toBeUndefined()
  expect(button("上游有更新")).toBeDefined()
  expect(manifestCalls(requests)).toHaveLength(1)
  unmount()
  const again = await mount(true, false, 200, release)
  expect(button("主题有新版")).toBeUndefined()
  await click("主题设置")
  expect(document.body.textContent).toContain("已忽略 v99.1.0")
  await click("恢复提醒")
  expect(button("主题有新版")).toBeDefined()
  expect(manifestCalls(again)).toHaveLength(0)
  await click("忽略此版本")
  await click("重新检查")
  expect(button("主题有新版")).toBeUndefined()
  again.mockResolvedValueOnce(Response.json({ ...newer, version: "99.1.1" }))
  await click("重新检查")
  expect(button("主题有新版")).toBeDefined()
  expect(cachedRelease().release.version).toBe("99.1.1")
  await click("关闭提醒")
  expect(button("主题有新版")).toBeUndefined()
  await click("检查更新")
  expect(document.body.textContent).toContain("有新版本 v99.1.0")
  expect(button("主题有新版")).toBeUndefined()
  expect(button("忽略此版本")).toBeUndefined()
  await click("自动检查")
  expect(manifestCalls(again)).toHaveLength(3)
  expect(button("主题有新版")).toBeDefined()
  await click("重置本地")
  expect(localStorage.getItem(prefsKey)).toBeNull()
  expect(localStorage.getItem(cacheKey)).toBeNull()
  expect(button("主题有新版")).toBeUndefined()
  expect(button("仅手动")?.getAttribute("aria-checked")).toBe("true")
})

it("backs off on automatic failure, allows manual recovery and retains a good cache on manual failure", async () => {
  mockThemeBuild()
  enableAuto()
  const requests = await mount(true, false, 200, async () => new Response(null, { status: 503 }))
  expect(manifestCalls(requests)).toHaveLength(1)
  await click("主题设置")
  expect(document.body.textContent).not.toContain("暂时无法检查更新")
  expect(document.body.textContent).not.toContain("已是最新正式版本")
  expect(Object.keys(cachedRelease())).toEqual(["attemptedAt"])
  unmount()
  const again = await mount(true, false, 200, release)
  expect(manifestCalls(again)).toHaveLength(0)
  await click("主题设置")
  await click("检查更新")
  const cached = cachedRelease()
  expect(cached.release.version).toBe(newer.version)
  again.mockRejectedValueOnce(new Error("offline"))
  await click("重新检查")
  expect(document.body.textContent).toContain("暂时无法检查更新")
  expect(cachedRelease()).toEqual(cached)
})

it.each([[false, false], [false, true], [null, true]] as const)(
  "never restores or requests an administrator update for %s / %s", async (first, second) => {
    mockThemeBuild()
    enableAuto()
    const requests = await mount(first, second)
    expect(manifestCalls(requests)).toHaveLength(0)
    unmount()
    localStorage.setItem(cacheKey, JSON.stringify({ attemptedAt: Date.now(), checkedAt: Date.now(), release: newer }))
    await mount(first, second)
    await click("主题设置")
    expect(button("自动检查")).toBeUndefined()
    expect(button("主题有新版")).toBeUndefined()
    expect(document.body.textContent).not.toContain(newer.version)
  },
)

it("does not use the secondary site's preferences, ignore rule or cache", async () => {
  mockThemeBuild()
  localStorage.setItem(prefsKey.replace(bases[0], bases[1]), JSON.stringify({ mode: "auto", ignoredVersion: newer.version }))
  localStorage.setItem(cacheKey.replace(bases[0], bases[1]), JSON.stringify({ attemptedAt: Date.now(), checkedAt: Date.now(), release: newer }))
  const requests = await mount(true, true, 200, release)
  await click("主题设置")
  expect(button("仅手动")?.getAttribute("aria-checked")).toBe("true")
  expect(button("主题有新版")).toBeUndefined()
  await click("自动检查")
  expect(manifestCalls(requests)).toHaveLength(1)
  expect(button("主题有新版")).toBeDefined()
})

it.each(["仅手动", "关闭提醒", "重置本地", "storage", "silent", "401", "403"])(
  "prevents late automatic results after %s", async trigger => {
    mockThemeBuild()
    enableAuto()
    let finish!: (response: Response) => void
    const requests = await mount(true, false, Number(trigger) || 200, () => new Promise(resolve => { finish = resolve }))
    await click("主题设置")
    expect(button("检查中…")?.disabled).toBe(true)
    if (trigger === "storage") await act(async () => { window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEYS.JWT_TOKEN })) })
    else if (trigger === "silent") localStorage.setItem(STORAGE_KEYS.JWT_TOKEN, "changed")
    else await click(Number(trigger) ? "保存为全站默认设置" : trigger)
    if (trigger !== "silent") expect(manifestCalls(requests)[0][1]?.signal?.aborted).toBe(true)
    await act(async () => finish(Response.json(newer)))
    expect(button("主题有新版")).toBeUndefined()
    expect(cachedRelease().release).toBeUndefined()
    expect(manifestCalls(requests)).toHaveLength(1)
    if (trigger === "关闭提醒" || trigger === "仅手动") {
      await click("自动检查")
      expect(manifestCalls(requests)).toHaveLength(1)
    }
  },
)

it("skips automatic checks on a detail deep link until returning home", async () => {
  mockThemeBuild()
  enableAuto()
  vi.stubGlobal("scrollTo", vi.fn())
  vi.stubGlobal("CSS", { escape: (id: string) => id })
  history.replaceState(null, "", "#/server/123")
  try {
    const requests = await mount(true, false, 200, release)
    expect(manifestCalls(requests)).toHaveLength(0)
    await act(async () => {
      history.replaceState(null, "", "#/")
      window.dispatchEvent(new PopStateEvent("popstate"))
    })
    expect(manifestCalls(requests)).toHaveLength(1)
  } finally {
    history.replaceState(null, "", "/")
  }
})

it("restores the latest ignore preference with a cached release before the storage event", async () => {
  mockThemeBuild()
  enableAuto()
  publishCache(newer.version, Date.now(), false)
  vi.stubGlobal("scrollTo", vi.fn())
  vi.stubGlobal("CSS", { escape: (id: string) => id })
  history.replaceState(null, "", "#/server/123")
  try {
    const requests = await mount(true)
    localStorage.setItem(prefsKey, JSON.stringify({ mode: "auto", ignoredVersion: newer.version }))
    await act(async () => {
      history.replaceState(null, "", "#/")
      window.dispatchEvent(new PopStateEvent("popstate"))
    })
    expect(button("主题有新版")).toBeUndefined()
    await click("主题设置")
    expect(button("恢复提醒")).toBeDefined()
    expect(manifestCalls(requests)).toHaveLength(0)
  } finally {
    history.replaceState(null, "", "/")
  }
})

it.each(["忽略此版本", "恢复提醒"])("does not undo another tab's mute when clicking %s", async action => {
  mockThemeBuild()
  enableAuto()
  const requests = await mount(true, false, 200, release)
  await click("主题设置")
  if (action === "恢复提醒") await click("忽略此版本")
  localStorage.setItem(prefsKey, JSON.stringify({ mode: "off" }))
  await click(action)
  expect(JSON.parse(localStorage.getItem(prefsKey)!)).toEqual(action === "恢复提醒"
    ? { mode: "off" } : { mode: "off", ignoredVersion: newer.version })
  expect(button("关闭提醒")?.getAttribute("aria-checked")).toBe("true")
  expect(button("主题有新版")).toBeUndefined()
  expect(manifestCalls(requests)).toHaveLength(1)
})

it("changes mode without overwriting an ignore preference saved by another tab", async () => {
  mockThemeBuild()
  const requests = await mount(true, false, 200, release)
  await click("主题设置")
  localStorage.setItem(prefsKey, JSON.stringify({ mode: "manual", ignoredVersion: newer.version }))
  await click("自动检查")
  expect(JSON.parse(localStorage.getItem(prefsKey)!)).toEqual({ mode: "auto", ignoredVersion: newer.version })
  expect(button("恢复提醒")).toBeDefined()
  expect(button("主题有新版")).toBeUndefined()
  expect(manifestCalls(requests)).toHaveLength(1)
})

it("restoring an old version does not clear a newer ignore rule in another tab", async () => {
  mockThemeBuild()
  enableAuto()
  const requests = await mount(true, false, 200, release)
  await click("主题设置")
  await click("忽略此版本")
  localStorage.setItem(prefsKey, JSON.stringify({ mode: "auto", ignoredVersion: "99.2.0" }))
  await click("恢复提醒")
  expect(JSON.parse(localStorage.getItem(prefsKey)!)).toEqual({ mode: "auto", ignoredVersion: "99.2.0" })
  expect(manifestCalls(requests)).toHaveLength(1)
})

it("falls back to manual if storage cannot record an attempt", async () => {
  mockThemeBuild()
  enableAuto()
  const set = Storage.prototype.setItem
  const quota = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key, value) {
    if (key === cacheKey) throw new Error("full")
    set.call(this, key, value)
  })
  const requests = await mount(true, false, 200, release)
  await click("主题设置")
  expect(button("仅手动")?.getAttribute("aria-checked")).toBe("true")
  expect(manifestCalls(requests)).toHaveLength(0)
  quota.mockRestore()
  await click("检查更新")
  expect(button("主题有新版")).toBeDefined()
  expect(localStorage.getItem(cacheKey)).toBeNull()
  expect(document.body.textContent).not.toContain("上次检查")
})


it("reuses a manual request when automatic checks are enabled in flight", async () => {
  mockThemeBuild()
  const start = 1800000000000
  const clock = vi.spyOn(Date, "now").mockReturnValue(start)
  let finish!: (response: Response) => void
  const requests = await mount(true, false, 200, () => new Promise(resolve => { finish = resolve }))
  await click("主题设置")
  await click("检查更新")
  clock.mockReturnValue(start + 100)
  await click("自动检查")
  expect(manifestCalls(requests)).toHaveLength(1)
  expect(cachedRelease()).toEqual({ attemptedAt: start })
  await act(async () => finish(Response.json(newer)))
  expect(button("主题有新版")).toBeDefined()
  expect(cachedRelease().release.version).toBe(newer.version)
})

it.each(["/", "#/server/123"])("shares a manual check adopted by auto on %s with the next homepage", async route => {
  mockThemeBuild()
  vi.stubGlobal("scrollTo", vi.fn())
  history.replaceState(null, "", route)
  const first = await mount(true, false, 200, () => new Promise(() => {}))
  try {
    await click("主题设置")
    await click("检查更新")
    await click("自动检查")
    expect(manifestCalls(first)).toHaveLength(1)
  } finally {
    history.replaceState(null, "", "/")
  }
  unmount()
  const second = await mount(true, false, 200, release)
  expect(manifestCalls(second)).toHaveLength(0)
})

it("preserves a fresh success when adopting an in-flight manual check", async () => {
  mockThemeBuild()
  publishCache(newer.version, Date.now(), false)
  const before = cachedRelease()
  let finish!: (response: Response) => void
  const requests = await mount(true, false, 200, () => new Promise(resolve => { finish = resolve }))
  await click("主题设置")
  await click("检查更新")
  await click("自动检查")
  expect(button("检查中…")?.disabled).toBe(true)
  expect(cachedRelease()).toEqual(before)
  await act(async () => finish(Response.json({ ...newer, version: "99.2.0" })))
  expect(cachedRelease().release.version).toBe("99.2.0")
  expect(manifestCalls(requests)).toHaveLength(1)
})

it.each(["error", "timeout"])("adopts another tab's earlier success after automatic %s without retrying", async reason => {
  mockThemeBuild()
  enableAuto()
  vi.useFakeTimers()
  let finish!: (response: Response) => void
  const earlier = Date.now() - 100
  const requests = await mount(true, false, 200, () => new Promise(resolve => { finish = resolve }))
  await click("主题设置")
  await act(async () => publishCache(newer.version, earlier))
  expect(button("检查中…")?.disabled).toBe(true)
  const cached = cachedRelease()
  if (reason === "timeout") await act(async () => vi.advanceTimersByTimeAsync(5001))
  else await act(async () => finish(new Response(null, { status: 503 })))
  expect(button("主题有新版")).toBeDefined()
  expect(document.body.textContent).toContain("有新版本 v99.1.0")
  expect(cachedRelease()).toEqual(cached)
  expect(manifestCalls(requests)).toHaveLength(1)
})

it("honors another tab disabling reminders while a request is in flight", async () => {
  mockThemeBuild()
  enableAuto()
  let finish!: (response: Response) => void
  const requests = await mount(true, false, 200, () => new Promise(resolve => { finish = resolve }))
  await act(async () => {
    localStorage.setItem(prefsKey, JSON.stringify({ mode: "off" }))
    window.dispatchEvent(new StorageEvent("storage", { key: prefsKey }))
  })
  expect(manifestCalls(requests)[0][1]?.signal?.aborted).toBe(true)
  await act(async () => finish(Response.json(newer)))
  expect(button("主题有新版")).toBeUndefined()
  expect(cachedRelease().release).toBeUndefined()
  await click("主题设置")
  expect(button("关闭提醒")?.getAttribute("aria-checked")).toBe("true")
})

it("does not show an error or retry after an automatic timeout", async () => {
  mockThemeBuild()
  const requests = await mount(true)
  await click("主题设置")
  vi.useFakeTimers()
  requests.mockImplementationOnce((_url, init) => new Promise((_resolve, reject) => {
    init!.signal!.addEventListener("abort", () => reject(new Error("aborted")))
  }))
  await click("自动检查")
  await act(async () => vi.advanceTimersByTimeAsync(10000))
  expect(manifestCalls(requests)).toHaveLength(1)
  expect(manifestCalls(requests)[0][1]?.signal?.aborted).toBe(true)
  expect(button("检查更新")?.disabled).toBe(false)
  expect(document.body.textContent).not.toContain("暂时无法检查更新")
  expect(cachedRelease().release).toBeUndefined()
})

it("ignores corrupt preferences and cache data without leaking a preset ignore rule", async () => {
  mockThemeBuild()
  localStorage.setItem(prefsKey, "{bad")
  localStorage.setItem(cacheKey, "[bad")
  const requests = await mount(true, false, 200, release)
  await click("主题设置")
  expect(button("仅手动")?.getAttribute("aria-checked")).toBe("true")
  await click("自动检查")
  expect(button("主题有新版")).toBeDefined()
  expect(manifestCalls(requests)).toHaveLength(1)
})


it.each([false, true])("does not publish a late result after timeout (session changed: %s)", async changed => {
  mockThemeBuild()
  let finish!: (response: Response) => void
  const requests = await mount(true, false, 200, () => new Promise(resolve => { finish = resolve }))
  await click("主题设置")
  vi.useFakeTimers()
  await click("自动检查")
  if (changed) localStorage.setItem(STORAGE_KEYS.JWT_TOKEN, "changed")
  await act(async () => vi.advanceTimersByTimeAsync(5001))
  expect(manifestCalls(requests)[0][1]?.signal?.aborted).toBe(true)
  expect(Boolean(button("上游有更新"))).toBe(!changed)
  await act(async () => finish(Response.json(newer)))
  expect(button("主题有新版")).toBeUndefined()
  expect(cachedRelease().release).toBeUndefined()
})

it("drops a stale auto preference if switching to manual cannot be saved", async () => {
  mockThemeBuild()
  enableAuto()
  await mount(true, false, 200, release)
  await click("主题设置")
  const quota = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("full") })
  await click("仅手动")
  quota.mockRestore()
  unmount()
  await mount(true)
  await click("主题设置")
  expect(button("仅手动")?.getAttribute("aria-checked")).toBe("true")
  expect(button("主题有新版")).toBeUndefined()
})
