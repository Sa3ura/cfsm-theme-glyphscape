import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { flushSync } from "react-dom"
import { PrivateAuthGate, TurnstileGate, WsTimeoutModal } from "@/components/AuthGates"
import { hasVisibleBilling } from "@/lib/nodeStatus"
import { LiveStatus } from "@/components/LiveStatus"
import { maxProbeLines, PingConfig, usePingRanks } from "@/components/CardPing"
import { EmptyState } from "@/components/EmptyState"
import { Footer } from "@/components/Footer"
import { BackIcon, DoorIcon, RippleIcon, SearchIcon } from "@/components/icons"
import { Regions } from "@/components/Regions"
import { Hero } from "@/components/Hero"
import { NodeHead } from "@/components/NodeCard"
import { NodeList } from "@/components/NodeList"
import { SceneStage } from "@/components/SceneStage"
import { SettingsMenu } from "@/components/SettingsMenu"
import { SceneMenu, ThemeMenu, type SceneChoice, type ThemeChoice } from "@/components/ThemeMenu"
import { TipLayer } from "@/components/Tip"
import { Card } from "@/components/ui/card"
import { useCfsmNodes, type Node } from "@/lib/api"
import { loadSiteConfigsOnce, resetSiteConfigCache, verifyTurnstileToken, type SiteConfigEntry } from "@/lib/cfsmApi"
import { getAdminEntryUrl, getApiBases } from "@/lib/cfsmConfig"
import { getJwtToken, STORAGE_KEYS } from "@/lib/cfsmHttp"
import {
  canCheckTheme, currentThemeCheck, fetchThemeRelease, readThemeCache, readThemePrefs, themeBuild, type ThemeCheck, type ThemeUpdatePrefs,
} from "@/lib/themeUpdate"
import { t, tk, useLanguage } from "@/lib/i18n"
import {
  clearLocalPrefs,
  DEFAULTS,
  hydrateConfig,
  persistConfigToServer,
  sanitizeConfig,
  writeLocalPrefs,
  type Config
} from "@/lib/config"
import { canSort, isSortKey, narrow, NO_FILTERS, type Filters } from "@/lib/filter"
import { applyPalette, applyScene, canCrossFade, transitionPalette, transitionScene } from "@/lib/palette"
import { chunk } from "@/lib/chunk"
import { loadPondEngine, preloadPond } from "@/lib/pond"
import { loadRealmEngine, preloadRealm } from "@/lib/realm"
import { useRates } from "@/lib/rates"
import { useArrival, useNodeRoute } from "@/lib/useNodeRoute"
import { HeroFrame, ListFrame } from "@/components/HomeFrame"
import { DetailFrame } from "@/components/DetailFrame"
import { sceneIcon, sceneOff } from "@/lib/sceneIcons"
import { resolveCustomSiteLogo, syncDocumentFavicon } from "@/lib/siteLogo"
import { cn } from "@/lib/utils"
import type { SiteConfig } from "@/types/cfsm"

const NO_NODES: Node[] = []

function syncTitle(nodeName: string | undefined, siteName: string) {
  document.title = [nodeName, siteName].filter(Boolean).join(" · ")
}

const detail = chunk(() => import("@/components/NodeDetail").then((m) => m.NodeDetail))
const prefetchDetail = detail.preload

function Detail(props: React.ComponentProps<typeof import("@/components/NodeDetail").NodeDetail>) {
  const [state, setState] = useState<"loading" | "ready" | "failed">(() => detail.ready() ? "ready" : "loading")
  useEffect(() => {
    if (state !== "loading") return
    let active = true
    void detail.load().then(
      () => { if (active) setState("ready") },
      () => { if (active) setState("failed") },
    )
    return () => { active = false }
  }, [state])
  const Page = detail.ready()
  if (Page) return <Page {...props} />
  if (state === "failed") {
    return <EmptyState alert title={t("加载节点详情失败")} action={{ label: t("重试"), onClick: () => setState("loading") }} />
  }
  return <DetailFrame tab={props.tab} node={props.node} allowLongHistory={props.allowLongHistory} />
}

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function storedJson(key: string): unknown {
  try {
    return JSON.parse(stored(key) ?? "null")
  } catch {
    return null
  }
}
function store(key: string, value: string) {
  tryStore(key, value)
}
function tryStore(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
    return true
  } catch {
    return false
  }
}
function removeStored(key: string) {
  try {
    localStorage.removeItem(key)
  } catch {
    // ignore storage errors
  }
}

const MOTION = matchMedia("(prefers-reduced-motion: reduce)")
const STACKED = matchMedia("(max-width: 1023px)")
function subscribeStacked(notify: () => void) {
  STACKED.addEventListener("change", notify)
  return () => STACKED.removeEventListener("change", notify)
}

const DARK_MEDIA = matchMedia("(prefers-color-scheme: dark)")

function subscribeDark(notify: () => void) {
  DARK_MEDIA.addEventListener("change", notify)
  return () => DARK_MEDIA.removeEventListener("change", notify)
}

function useTheme(mode: Config["color_mode"] | null) {
  const [saved, setSaved] = useState(() => stored("theme"))
  const [remembered] = useState(() => stored("glyphscape:mode"))
  const system = useSyncExternalStore(subscribeDark, () => DARK_MEDIA.matches)
  const site = mode ?? remembered
  const dark = saved ? saved === "dark" : site === "dark" || (site !== "light" && system)

  useEffect(() => applyPalette(dark), [dark])
  useEffect(() => {
    if (mode) store("glyphscape:mode", mode)
  }, [mode])

  const choice: ThemeChoice = saved === "light" || saved === "dark" ? saved : "auto"
  return [
    dark,
    choice,
    (next: ThemeChoice, at: { x: number; y: number }) => {
      const value = next === "auto" ? null : next
      if (value) store("theme", value)
      else {
        try {
          localStorage.removeItem("theme")
        } catch {
          // ignore
        }
      }
      const nextDark = value ? value === "dark" : site === "dark" || (site !== "light" && system)
      transitionPalette(nextDark, at, () => flushSync(() => setSaved(value)))
    },
  ] as const
}

export default function App() {
  const [configLoading, setConfigLoading] = useState(true)
  const [configError, setConfigError] = useState<string | null>(null)
  const [sites, setSites] = useState<SiteConfigEntry[]>([])
  const [authRequired, setAuthRequired] = useState(false)
  const [turnstileRequired, setTurnstileRequired] = useState(false)
  const [wsTimedOut, setWsTimedOut] = useState(false)
  const [wsPausedByTimeout, setWsPausedByTimeout] = useState(false)

  const [config, setConfig] = useState<Config>(() => sanitizeConfig(DEFAULTS))

  const [themeAccessRevoked, setThemeAccessRevoked] = useState(false)
  const configJwt = useRef("")
  const applySiteEntries = useCallback((entries: SiteConfigEntry[], jwt: string) => {
    // A second config response can clear the shared JWT without a storage event.
    // An unchanged empty JWT is valid for a cookie-authenticated administrator.
    configJwt.current = jwt
    if (jwt !== getJwtToken()) setThemeAccessRevoked(true)
    setSites(entries)
    const primary = entries.find((e) => e.config)?.config ?? null
    if (!primary) {
      const errEntry = entries.find((e) => e.error)
      setConfigError(errEntry?.error || tk("无法连接到 CF-Server-Monitor 后端"))
      return
    }
    setConfigError(null)
    setConfig(hydrateConfig(primary))

    const authorized = entries.some((e) => Boolean(e.config?.authorization))
    const allPublic = entries.every((e) => e.config?.is_public !== false)
    const needsAuth = !allPublic && !authorized
    const needsTurnstile = entries.some(
      (e) => Boolean(e.config?.turnstile_enabled) && !e.config?.verified && !e.config?.authorization
    )
    setAuthRequired(needsAuth)
    setTurnstileRequired(needsTurnstile)
  }, [])

  const initConfigs = useCallback(async () => {
    setConfigLoading(true)
    setConfigError(null)
    try {
      const jwt = getJwtToken()
      const entries = await loadSiteConfigsOnce()
      applySiteEntries(entries, jwt)
    } catch (err) {
      setConfigError(err instanceof Error ? err.message : tk("加载站点配置失败"))
    } finally {
      setConfigLoading(false)
    }
  }, [applySiteEntries])

  useEffect(() => {
    void initConfigs()
    const runIdle = () => {
      prefetchDetail()
      preloadPond()
      preloadRealm()
    }
    if (typeof requestIdleCallback === "function") {
      const id = requestIdleCallback(runIdle, { timeout: 1500 })
      return () => cancelIdleCallback(id)
    }
    const timer = setTimeout(runIdle, 600)
    return () => clearTimeout(timer)
  }, [initConfigs])

  const primaryConfig: SiteConfig | null = useMemo(
    () => sites.find((e) => e.config)?.config ?? null,
    [sites],
  )
  // Capture the HTML title before a node detail can add its own prefix.
  const [initialTitle] = useState(() => document.title.trim() || "CF Server Monitor")
  const configuredTitle = typeof primaryConfig?.site_title === "string" ? primaryConfig.site_title.trim() : ""
  const siteTitle = configuredTitle || initialTitle
  // Follows the admin panel's language. Hero and the list are keyed on it so their
  // memoised components re-read `t`; everything else re-renders with App.
  const { lang, pref: langPref, foreign: langForeign, choose: chooseLang } = useLanguage(primaryConfig?.default_language)
  const authorized = useMemo(
    () => sites.some((e) => Boolean(e.config?.authorization)),
    [sites],
  )
  const turnstileSiteKey = useMemo(
    () => sites.find((e) => e.config?.turnstile_site_key)?.config?.turnstile_site_key ?? "",
    [sites],
  )

  const handleTurnstileVerified = useCallback(async (token: string) => {
    const jwt = getJwtToken()
    const entries = await verifyTurnstileToken(token)
    applySiteEntries(entries, jwt)
  }, [applySiteEntries])

  // Invalidate the check synchronously, before React commits the new auth gate.
  const activeAdmin = useRef<SiteConfigEntry | null>(null)
  const handleUnauthorized = useCallback(() => {
    activeAdmin.current = null
    resetSiteConfigCache()
    setAuthRequired(true)
  }, [])

  const handleForbidden = useCallback(() => {
    activeAdmin.current = null
    resetSiteConfigCache()
    setTurnstileRequired(true)
  }, [])

  const handleWsTimeout = useCallback(() => {
    setWsTimedOut(true)
    setWsPausedByTimeout(true)
  }, [])

  const canFetchServers = !configLoading && !configError && !!primaryConfig && !authRequired && !turnstileRequired
  // A fallback can supply public display data, never authority to write to the first base.
  const themeAdmin = canFetchServers && !themeAccessRevoked && sites[0]?.baseUrl === getApiBases()[0] &&
    sites[0].config?.authorization === true ? sites[0] : null
  useLayoutEffect(() => {
    activeAdmin.current = themeAdmin
    return () => { activeAdmin.current = null }
  }, [themeAdmin])
  const revokeThemeAccess = useCallback(() => {
    activeAdmin.current = null
    configJwt.current = ""
    resetSiteConfigCache()
    setThemeAccessRevoked(true)
  }, [])
  const [lastCheck, setThemeCheck] = useState<ThemeCheck>({ status: "idle" })
  const themeCheck = currentThemeCheck(lastCheck)
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== STORAGE_KEYS.JWT_TOKEN) return
      revokeThemeAccess()
    }
    // Same-document storage changes have no storage event. Check on interaction,
    // without polling or reading localStorage on every live metrics render.
    const checkSession = () => {
      if (!activeAdmin.current) return
      if (configJwt.current !== getJwtToken()) return revokeThemeAccess()
      setThemeCheck(currentThemeCheck)
    }
    window.addEventListener("storage", onStorage)
    window.addEventListener("focus", checkSession)
    window.addEventListener("click", checkSession)
    return () => {
      window.removeEventListener("storage", onStorage)
      window.removeEventListener("focus", checkSession)
      window.removeEventListener("click", checkSession)
    }
  }, [revokeThemeAccess])

  const [updatePrefs, setUpdatePrefs] = useState<ThemeUpdatePrefs>({ mode: "manual" })
  const pendingCheck = useRef<{ controller: AbortController; startedAt: number } | null>(null)
  // Saving defaults replaces the config object without changing the admin site.
  const adminBase = themeAdmin?.baseUrl
  const prefsKey = "glyphscape:theme-update-prefs:" + adminBase
  const cacheKey = "glyphscape:theme-update-cache:" + adminBase
  const cancelCheck = useCallback(() => {
    pendingCheck.current?.controller.abort()
    pendingCheck.current = null
  }, [])
  useLayoutEffect(() => {
    setThemeCheck({ status: "idle" })
    if (!adminBase || !canCheckTheme(themeBuild)) {
      setUpdatePrefs({ mode: "manual" })
      return
    }
    setUpdatePrefs(readThemePrefs(storedJson(prefsKey)))
    return cancelCheck
  }, [adminBase, prefsKey, cancelCheck])

  function applyUpdatePrefs(next: ThemeUpdatePrefs | null) {
    // Switching to auto can reuse a manual request already in flight.
    if (!next || (next.mode !== updatePrefs.mode && !(next.mode === "auto" && pendingCheck.current))) {
      cancelCheck()
      setThemeCheck({ status: "idle" })
    }
    setUpdatePrefs(next ?? { mode: "manual" })
  }

  // Compare request start times, not completion order. A storage event can arrive
  // after our own response, so also check the shared result just before writing.
  function applySharedResult(startedAt?: number) {
    const cache = readThemeCache(storedJson(cacheKey), themeBuild.version)
    if (!cache.release || (startedAt !== undefined && (cache.attemptedAt ?? 0) <= startedAt)) return false
    cancelCheck()
    setThemeCheck({ ...cache.release, checkedAt: cache.checkedAt })
    return true
  }
  useEffect(() => {
    if (!adminBase || !canCheckTheme(themeBuild)) return
    const syncUpdate = (event: StorageEvent) => {
      if (event.key !== prefsKey && event.key !== cacheKey) return
      if (activeAdmin.current?.baseUrl !== adminBase) return
      if (configJwt.current !== getJwtToken()) return revokeThemeAccess()
      const data = storedJson(prefsKey)
      const prefs = readThemePrefs(data)
      if (event.key === prefsKey) applyUpdatePrefs(data ? prefs : null)
      // The tab that enabled automatic checks owns the request. Other tabs only
      // restore a completed result, even if the preference arrives before the attempt.
      if (prefs.mode === "auto" && applySharedResult(pendingCheck.current?.startedAt)) setUpdatePrefs(prefs)
    }
    window.addEventListener("storage", syncUpdate)
    return () => window.removeEventListener("storage", syncUpdate)
  }, [adminBase, prefsKey, cacheKey, updatePrefs.mode, revokeThemeAccess])

  function changeUpdatePrefs(patch: Partial<ThemeUpdatePrefs> | null) {
    if (!themeAdmin || activeAdmin.current !== themeAdmin) return
    if (configJwt.current !== getJwtToken()) return revokeThemeAccess()
    // A different tab may have changed the other field before its storage event arrives.
    const latest = readThemePrefs(storedJson(prefsKey))
    if (patch && "ignoredVersion" in patch && !patch.ignoredVersion && latest.ignoredVersion !== updatePrefs.ignoredVersion) {
      return applyUpdatePrefs(latest)
    }
    let next = patch && { ...latest, ...patch }
    if (!next) {
      removeStored(prefsKey)
      removeStored(cacheKey)
    } else if (!tryStore(prefsKey, JSON.stringify(next))) {
      // Do not revive an old opt-in on reload when storage is full.
      removeStored(prefsKey)
      if (next.mode === "auto") next = { ...next, mode: "manual" }
    }
    applyUpdatePrefs(next)
    if (patch?.mode === "auto" && next?.mode === "auto" && updatePrefs.mode !== "auto" && (open === null || pendingCheck.current)) {
      void checkThemeUpdate(true)
    }
  }

  async function checkThemeUpdate(automatic = false) {
    if (!themeAdmin || activeAdmin.current !== themeAdmin || !canCheckTheme(themeBuild)) return
    if (configJwt.current !== getJwtToken()) return revokeThemeAccess()
    const startedAt = pendingCheck.current?.startedAt ?? Date.now()
    if (automatic) {
      const prefs = readThemePrefs(storedJson(prefsKey))
      if (prefs.mode !== "auto") return
      const cache = readThemeCache(storedJson(cacheKey), themeBuild.version)
      if (cache.release || cache.attemptedAt) {
        if (pendingCheck.current) return
        setUpdatePrefs(prefs)
        setThemeCheck(cache.release ? { ...cache.release, checkedAt: cache.checkedAt } : { status: "idle" })
        return
      }
      // An in-flight manual check can serve as this automatic attempt, too.
      if (!tryStore(cacheKey, JSON.stringify({ attemptedAt: startedAt }))) {
        changeUpdatePrefs({ mode: "manual" })
        return
      }
    }
    if (pendingCheck.current) return
    const controller = new AbortController()
    pendingCheck.current = { controller, startedAt }
    setThemeCheck({ status: "checking" })
    const failure: ThemeCheck = { status: automatic ? "idle" : "error" }
    const timer = window.setTimeout(() => {
      if (pendingCheck.current?.controller !== controller) return
      controller.abort()
      finish(failure)
    }, 5000)
    let result: ThemeCheck
    try {
      result = await fetchThemeRelease(themeBuild.version, controller.signal)
    } catch {
      result = failure
    } finally {
      window.clearTimeout(timer)
    }
    finish(result)

    function finish(result: ThemeCheck) {
      if (pendingCheck.current?.controller !== controller) return
      pendingCheck.current = null
      if (activeAdmin.current?.baseUrl !== adminBase) return
      if (configJwt.current !== getJwtToken()) return revokeThemeAccess()
      const savedPrefs = storedJson(prefsKey)
      const prefs = readThemePrefs(savedPrefs)
      if (automatic && prefs.mode !== "auto") {
        setUpdatePrefs(prefs)
        setThemeCheck({ status: "idle" })
        return
      }
      if (savedPrefs) setUpdatePrefs(prefs)
      // An automatic failure can use any fresh success, even from an earlier request.
      const fallback = automatic && result.status === "idle"
      if (prefs.mode === "auto" && applySharedResult(fallback ? undefined : startedAt)) return
      if ("version" in result && prefs.mode === "auto") {
        const { version, publishedAt } = result
        const checkedAt = Date.now()
        if (tryStore(cacheKey, JSON.stringify({ attemptedAt: startedAt, checkedAt, release: { version, publishedAt } }))) {
          result = { ...result, checkedAt }
        } else {
          changeUpdatePrefs({ mode: "manual" })
        }
      }
      setThemeCheck(result)
    }
  }

  const { route, go, setTab: setDetailTab } = useNodeRoute(canFetchServers)
  const { id: open, tab: detailTab } = route
  useEffect(() => {
    if (adminBase && open === null) void checkThemeUpdate(true)
  }, [adminBase, open])

  const { nodes, error, wsDown, resumeWs, retryWs, reloadNow, retryLoad } = useCfsmNodes({
    ready: canFetchServers,
    sites,
    primaryConfig,
    openNodeId: open,
    wsPausedByTimeout,
    onAuthError: handleUnauthorized,
    onTurnstileError: handleForbidden,
    onWsTimeout: handleWsTimeout,
    lang,
  })

  useArrival(route, canFetchServers && nodes !== null)

  const [dark, themeChoice, pickTheme] = useTheme(configLoading ? null : config.color_mode)
  const [shown, setShown] = useState(() => stored("glyphscape:pond") !== "off")
  const [pickedScene, setPickedScene] = useState(() => stored("glyphscape:scene"))
  const [siteScene] = useState(() => stored("glyphscape:scene-site"))
  const scene: "pond" | "wraith" =
    pickedScene === "pond" || pickedScene === "wraith"
      ? pickedScene
      : configLoading && siteScene === "wraith"
        ? "wraith"
        : config.scene

  useEffect(() => {
    if (!configLoading) store("glyphscape:scene-site", config.pond ? config.scene : "off")
  }, [configLoading, config.pond, config.scene])

  const pickScene = (choice: SceneChoice) => {
    const commit = () => {
      store("glyphscape:pond", choice === "off" ? "off" : "on")
      setShown(choice !== "off")
      if (choice !== "off") {
        store("glyphscape:scene", choice)
        setPickedScene(choice)
      }
    }
    const prepare = () =>
      choice === "wraith" ? loadRealmEngine() : choice === "pond" ? loadPondEngine() : undefined
    if (!transitionScene(choice === "wraith" && config.pond, prepare, () => flushSync(commit))) commit()
  }

  const activeScene: SceneChoice = sceneOff(shown, configLoading, config.pond, siteScene) ? "off" : scene
  const [layout, setLayout] = useState<"cards" | "table">(() => (stored("glyphscape:view") === "table" ? "table" : "cards"))
  useEffect(() => store("glyphscape:view", layout), [layout])

  const stacked = useSyncExternalStore(subscribeStacked, () => STACKED.matches)
  const listRef = useRef<HTMLElement>(null)
  const footRef = useRef<HTMLElement>(null)
  const listTop = useRef<{ scene: SceneChoice; top: number } | null>(null)
  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    const top = list.getBoundingClientRect().top + scrollY
    const was = listTop.current
    listTop.current = { scene: activeScene, top }
    if (!was || was.scene === activeScene || Math.abs(was.top - top) < 1) return
    if (MOTION.matches || canCrossFade()) return
    const from = `translateY(${was.top - top}px)`
    for (const el of [list, footRef.current]) {
      el?.animate([{ transform: from }, { transform: "none" }], { duration: 560, easing: "cubic-bezier(0.37, 0, 0.63, 1)" })
    }
  }, [activeScene, open, layout, configLoading, !!nodes, lang, stacked])

  const sceneSeen = useRef(false)
  useEffect(() => {
    applyScene(activeScene === "wraith", sceneSeen.current)
    sceneSeen.current = true
  }, [activeScene])

  const sceneIconHref = sceneIcon(activeScene)
  const customLogoHref = resolveCustomSiteLogo(primaryConfig)
  const hasCustomLogo = Boolean(customLogoHref)
  const [logoFailed, setLogoFailed] = useState(false)
  useEffect(() => setLogoFailed(false), [customLogoHref])
  const headerLogoHref = !logoFailed && customLogoHref ? customLogoHref : sceneIconHref
  useEffect(
    () => syncDocumentFavicon(customLogoHref ?? sceneIconHref, hasCustomLogo),
    [customLogoHref, sceneIconHref, hasCustomLogo],
  )

  const rates = useRates(!configLoading && config.live_rates)

  // The most latency lines any card draws (after the probe filter). A number, so the
  // 1 s WS refresh of `nodes` leaves the ping settings below alone unless it moves.
  const probeLines = useMemo(
    () => config.show_ping && open === null ? maxProbeLines(nodes ?? [], config.ping_probes) : 0,
    [nodes, config.show_ping, config.ping_probes, open],
  )

  const pingSettings = useMemo(
    () => ({
      show: config.show_ping,
      probes: config.ping_probes,
      layout: config.ping_layout,
      hours: primaryConfig?.latency_window?.hours ?? 2,
      style: config.ping_style,
      // `auto` only fills the slot when some card actually has latency to line up with.
      emptyMode:
        config.empty_ping_mode === "auto"
          ? probeLines > 0 ? "info" as const : "compact" as const
          : config.empty_ping_mode,
      ghostLines: probeLines || 3,
    }),
    [config.show_ping, config.ping_probes, config.ping_layout, config.ping_style, config.empty_ping_mode, probeLines, primaryConfig?.latency_window?.hours],
  )

  const [filters, setFilters] = useState<Filters>(() => {
    const sort = stored("glyphscape:sort")
    return { ...NO_FILTERS, sort: isSortKey(sort) ? sort : "default" }
  })
  useEffect(() => store("glyphscape:sort", filters.sort), [filters.sort])

  const sorted = useMemo(
    () => open !== null ? NO_NODES : [...(nodes ?? [])].sort((a, b) => a.sort - b.sort || a.id.localeCompare(b.id)),
    [nodes, open],
  )
  const selected = open === null ? undefined : nodes?.find((n) => n.id === open) ?? nodes?.find((n) => n.rawId === open)
  const effectiveSort = canSort(sorted, filters.sort, config.show_price, config.show_ping) ? filters.sort : "default"
  const effectiveGroup = config.show_groups ? filters.group : null
  const pingRanks = usePingRanks(sorted, effectiveSort === "ping" && open === null, pingSettings)
  const query = useDeferredValue(filters.query)
  const view = useMemo(
    () => narrow(sorted, { ...filters, group: effectiveGroup, sort: effectiveSort, query }, pingRanks),
    [sorted, filters, effectiveGroup, effectiveSort, query, pingRanks],
  )
  const overview = useMemo(
    () => (query ? narrow(sorted, { ...filters, group: effectiveGroup, sort: effectiveSort, query: "" }, pingRanks).shown : view.shown),
    [sorted, filters, effectiveGroup, effectiveSort, query, pingRanks, view.shown],
  )
  const splitRegions = config.show_globe && stacked && view.inGroup.some((n) => n.country)
  const pickRegion = useCallback((region: string | null) => setFilters((f) => ({ ...f, region })), [])

  const pickFromGlobe = useCallback((region: string | null) => {
    pickRegion(region)
    listRef.current?.focus({ preventScroll: true })
    listRef.current?.scrollIntoView({ block: "start" })
  }, [pickRegion])

  useEffect(() => {
    if (!config.show_groups && filters.group !== null) {
      setFilters((f) => ({ ...f, group: null }))
      return
    }
    if (open === null && nodes && config.show_groups && (view.group !== filters.group || view.region !== filters.region)) {
      setFilters({ ...filters, group: view.group, region: view.region })
    }
  }, [open, nodes, config.show_groups, view.group, view.region, filters])

  useEffect(() => syncTitle(selected?.name, siteTitle), [selected?.name, siteTitle])

  const updateLocalConfig = useCallback((patch: Partial<Config>) => {
    if (patch.scene !== undefined || patch.pond !== undefined) {
      removeStored("glyphscape:scene")
      removeStored("glyphscape:pond")
      setPickedScene(null)
      setShown(true)
    }
    setConfig((prev) => {
      const next = sanitizeConfig({ ...prev, ...patch })
      writeLocalPrefs(next)
      return next
    })
  }, [])

  const handleSaveServerConfig = useCallback(async () => {
    const changed = tk("登录或验证状态已变化，请刷新页面后重试")
    const revoke = (message: string) => {
      revokeThemeAccess()
      return { ok: false, message }
    }
    const isCurrent = () => themeAdmin === activeAdmin.current
    if (!themeAdmin || !isCurrent()) return { ok: false, message: changed }
    if (configJwt.current !== getJwtToken()) return revoke(changed)
    const res = await persistConfigToServer(config, themeAdmin.config, themeAdmin.baseUrl, isCurrent, cancelCheck)
    if (!isCurrent()) return { ok: false, message: changed }
    if (res.stale) return revoke(changed)
    if (res.status === 401) return revoke(tk("登录已失效，请重新登录后刷新页面"))
    if (res.status === 403) return revoke(tk("安全验证已失效，请刷新页面重新验证"))
    if (configJwt.current !== getJwtToken()) return revoke(changed)
    if (res.status === 200 && res.data) {
      const savedOpts = res.data.theme_options
      setSites((prev) =>
        prev.map((entry) =>
          entry.config && entry === themeAdmin
            ? { ...entry, config: { ...entry.config, theme_options: savedOpts } }
            : entry,
        ),
      )
      return { ok: true, message: tk("已保存至服务端") }
    }
    return { ok: false, message: res.error || tk("保存失败（需要管理员权限）") }
  }, [config, themeAdmin, revokeThemeAccess, cancelCheck])

  const handleResetLocalConfig = useCallback(() => {
    clearLocalPrefs()
    removeStored("glyphscape:scene")
    removeStored("glyphscape:pond")
    setPickedScene(null)
    setShown(true)
    setConfig(hydrateConfig(primaryConfig))
  }, [primaryConfig])

  const headRef = useRef<HTMLDivElement>(null)

  const resumeLive = () => {
    setWsTimedOut(false)
    setWsPausedByTimeout(false)
    void reloadNow()
    resumeWs()
  }

  if (configError && !primaryConfig) {
    return (
      <div className="relative isolate grid min-h-svh place-items-center p-6">
        <EmptyState alert title={t("状态页加载失败")} action={{ label: t("重试"), onClick: () => void initConfigs() }}>
          {t(configError)}
        </EmptyState>
      </div>
    )
  }

  const primary = config.primary_currency
  const notice = config.notice.trim()
  const adminUrl = getAdminEntryUrl(getApiBases()[0])

  return (
    <PingConfig value={pingSettings}>
      <div className="flex min-h-svh flex-col">
        {configLoading && <span role="status" className="sr-only">{t("加载中…")}</span>}
        <TipLayer />
        <WsTimeoutModal
          open={wsTimedOut}
          onContinue={resumeLive}
          onStayStatic={() => {
            setWsTimedOut(false)
          }}
        />
        {canFetchServers && (
          <LiveStatus down={wsDown} paused={wsPausedByTimeout && !wsTimedOut} onRetry={retryWs} onResume={resumeLive} />
        )}

        {open === null && canFetchServers && (
          <a
            href="#nodes"
            onClick={(e) => {
              e.preventDefault()
              const list = document.getElementById("nodes")
              list?.focus({ preventScroll: true })
              list?.scrollIntoView({ block: "start" })
            }}
            className="sr-only rounded-full border bg-popover px-4 py-2 text-sm shadow-sm outline-none focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            {t("跳到节点列表")}
          </a>
        )}

        <div ref={headRef} className={cn("scene-band relative isolate", activeScene === "wraith" && "tall-scene")}>
          {canFetchServers && (
            <SceneStage hostRef={headRef} scene={activeScene} feed={config.pond_feed} fish={config.pond_fish} />
          )}
          <header className="relative z-20 mx-auto flex w-full max-w-[1320px] items-center gap-1 px-4 py-4 max-sm:px-3 max-sm:py-2 sm:px-6">
            <button
              data-pond-avoid=""
              data-pond-dim="box"
              data-sky-dim=""
              className="mr-auto flex min-w-0 items-center gap-2.5 max-sm:gap-1.5 font-semibold transition-opacity hover:opacity-70"
              onClick={() => go(null)}
            >
              <img
                src={headerLogoHref}
                alt=""
                onError={hasCustomLogo && !logoFailed ? () => setLogoFailed(true) : undefined}
                className="size-5 shrink-0 rounded-[4px] object-contain"
              />
              <span className="truncate text-[15px]">{siteTitle}</span>
            </button>
            <div data-pond-avoid="" data-pond-dim="box" data-sky-dim="" className="flex shrink-0 items-center gap-1 max-sm:gap-0">
              <a
                href={adminUrl}
                className="inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-sm whitespace-nowrap max-sm:gap-1 max-sm:px-1.5 max-[350px]:w-10 max-[350px]:justify-center sm:h-8 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              >
                <DoorIcon className="size-4" />
                <span className="max-[350px]:sr-only">{authorized ? t("后台") : t("登录")}</span>
              </a>
              <span className="mx-1 h-4 w-px bg-border max-sm:hidden" aria-hidden />
              {config.pond && canFetchServers && (
                <SceneMenu choice={shown ? scene : "off"} scene={scene} onPick={pickScene} />
              )}
              <ThemeMenu choice={themeChoice} onPick={pickTheme} />
              {canFetchServers && (
                <SettingsMenu
                  config={config}
                  nodes={nodes ?? NO_NODES}
                  authorized={!!themeAdmin}
                  themeUpdate={themeAdmin ? {
                    check: themeCheck, onCheck: () => void checkThemeUpdate(), prefs: updatePrefs, onChange: changeUpdatePrefs,
                  } : undefined}
                  onUpdate={updateLocalConfig}
                  onSaveServer={handleSaveServerConfig}
                  onResetLocal={() => {
                    handleResetLocalConfig()
                    if (themeAdmin) changeUpdatePrefs(null)
                  }}
                  lang={langPref}
                  langForeign={langForeign}
                  onLang={chooseLang}
                />
              )}
            </div>
          </header>

          {canFetchServers && notice && (
            <div className="relative mx-auto w-full max-w-[1320px] px-4 sm:px-6">
              <Card className="items-start gap-2.5 bg-card px-4 py-3 text-sm">
                <RippleIcon className="mt-0.5 size-4 shrink-0 text-marker" />
                <p className="min-w-0 leading-relaxed break-words whitespace-pre-wrap">{notice}</p>
              </Card>
            </div>
          )}

          {(configLoading || canFetchServers) && (
            open !== null ? (
              (selected || (!nodes && !error)) && <NodeHead key={lang} node={selected} onBack={() => go(null)} />
            ) : !nodes ? (
              !error && <HeroFrame summary={config.show_summary} globe={config.show_globe && !stacked} cost={config.show_price && config.show_cost} />
            ) : (
              <Hero
                key={lang}
                nodes={overview}
                scope={view.inGroup}
                region={view.region}
                onRegion={pickRegion}
                onOpen={go}
                summary={config.show_summary}
                globe={config.show_globe && !stacked}
                onPrefetch={prefetchDetail}
                cost={config.show_price && config.show_cost && sorted.some(hasVisibleBilling)}
                rates={rates}
                primary={primary}
                peak={config.hero_peak}
              />
            )
          )}
        </div>

        {/* Keyed on the language, like Hero above: their memoised parts re-read `t` on a switch.
            The header is not, so the settings panel stays open while the language changes. */}
        <main key={lang} ref={listRef} id="nodes" tabIndex={-1} className={cn("mx-auto w-full max-w-[1320px] flex-1 scroll-mt-4 space-y-5 px-4 pb-10 outline-none sm:px-6", open === null && "max-sm:space-y-3")}>
          {authRequired ? (
            <PrivateAuthGate apiBase={getApiBases()[0]} />
          ) : turnstileRequired ? (
            <TurnstileGate
              siteKey={turnstileSiteKey}
              dark={dark}
              onVerified={handleTurnstileVerified}
            />
          ) : !nodes && error ? (
            <div className="py-10">
              <EmptyState alert title={t("加载节点列表失败")} action={{ label: t("重试"), onClick: () => void retryLoad() }}>
                {error !== tk("加载节点列表失败") && t(error)}
              </EmptyState>
            </div>
          ) : (
            <>
              {error && <p className="text-sm text-destructive">{t(error)}</p>}

              {open !== null ? (
                !nodes ? (
                  <Card className="flex-col bg-card p-4 sm:p-6">
                    <DetailFrame tab={detailTab} allowLongHistory={authorized} />
                  </Card>
                ) : selected ? (
                  <Card className="flex-col bg-card p-4 sm:p-6">
                    <Detail
                      node={selected}
                      allowLongHistory={Boolean(selected.siteConfig?.authorization)}
                      price={config.show_price}
                      rates={rates}
                      primary={primary}
                      turnstileEnabled={Boolean(primaryConfig?.turnstile_enabled)}
                      onUnauthorized={handleUnauthorized}
                      onForbidden={handleForbidden}
                      tab={detailTab}
                      onTab={setDetailTab}
                    />
                  </Card>
                ) : (
                  <div className="py-10">
                    <EmptyState icon={SearchIcon} title={t("找不到这个节点")} action={{ label: t("返回全部节点"), onClick: () => go(null), icon: BackIcon }}>
                      {t("它可能已被删除，或当前无权查看。")}
                    </EmptyState>
                  </div>
                )
              ) : !nodes ? (
                <ListFrame view={layout} regions={config.show_globe && stacked} toolbar={config.show_toolbar} ping={config.show_ping} price={config.show_price} />
              ) : (
                <>
                  {splitRegions && <Regions nodes={view.inGroup} selected={view.region} onPick={pickRegion} globe={false} />}
                  <NodeList
                    nodes={sorted}
                    groups={view.groups}
                    ungrouped={view.ungrouped}
                    group={view.group}
                    shown={view.shown}
                    counts={view.counts}
                    filters={filters}
                    effectiveSort={effectiveSort}
                    onFilters={setFilters}
                    onOpen={go}
                    onPrefetch={prefetchDetail}
                    toolbar={config.show_toolbar}
                    showGroups={config.show_groups}
                    price={config.show_price}
                    ping={config.show_ping}
                    rates={rates}
                    primary={primary}
                    view={layout}
                    onView={setLayout}
                  />
                  {splitRegions && (
                    <Regions
                      nodes={view.inGroup}
                      selected={view.region}
                      chips={false}
                      onPick={pickFromGlobe}
                    />
                  )}
                </>
              )}
            </>
          )}
        </main>

        <Footer ref={footRef} layout={config.footer_layout} text={config.footer} lang={lang}
          themeRelease={themeAdmin && updatePrefs.mode !== "off" && themeCheck.status === "newer" &&
            themeCheck.version !== updatePrefs.ignoredVersion ? themeCheck : undefined}
          version={primaryConfig?.version} latest={themeAdmin?.config?.last_workers_version} />
      </div>
    </PingConfig>
  )
}
