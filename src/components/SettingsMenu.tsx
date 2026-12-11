import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react"
import { SlidersHorizontal } from "lucide-react"
import { ALL_PROBES, AUTO_PROBES, availableProbes, probeTerms } from "@/components/CardPing"
import type { Node as MonitorNode } from "@/lib/api"
import type { Config } from "@/lib/config"
import { LANG_LABELS, LANGS, t, tk, type Lang } from "@/lib/i18n"
import { cn } from "@/lib/utils"

const BUTTON_CLS =
  "inline-flex size-10 items-center sm:size-8 justify-center rounded-full text-muted-foreground transition-colors outline-none hover:bg-secondary hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-expanded:bg-secondary aria-expanded:text-foreground"

/** Matches `settings-out` in index.css; the panel unmounts after it, or at once without motion. */
const CLOSE_MS = 150

const reducedMotion = () =>
  typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches

/** On/off switch whose thumb slides across; the whole row is its label. */
function Switch({ checked, onChange, label }: { checked: boolean; onChange: (next: boolean) => void; label: string }) {
  return (
    <label className="group/row flex cursor-pointer items-center justify-between gap-2">
      <span className="text-muted-foreground transition-colors group-hover/row:text-foreground">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className="group/switch relative inline-flex h-4 w-7 shrink-0 cursor-pointer items-center rounded-full bg-foreground/15 transition-colors duration-200 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-checked:bg-primary"
      >
        <span
          aria-hidden
          className="absolute left-0.5 size-3 rounded-full bg-card shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-aria-checked/switch:translate-x-3"
        />
      </button>
    </label>
  )
}

/**
 * Single choice from a few short options. The highlight is one element that slides
 * to the chosen option (equal-width columns, so its offset is index × 100 %).
 * Inline controls share one minimum width so their left edges line up down the
 * panel; `stack` puts the label above a full-width control, for four options.
 */
function Segmented<T extends string>({
  label,
  value,
  items,
  onChange,
  stack = false,
}: {
  label: string
  value: T
  items: readonly (readonly [T, string])[]
  onChange: (value: T) => void
  stack?: boolean
}) {
  // A value none of the items holds highlights nothing.
  const index = items.findIndex(([v]) => v === value)
  return (
    <div className={stack ? "space-y-1.5" : "flex items-center justify-between gap-2"}>
      <span className={cn("text-muted-foreground", stack ? "block" : "min-w-0 truncate")}>{label}</span>
      <div
        role="radiogroup"
        aria-label={label}
        className={cn("relative grid shrink-0 auto-cols-fr grid-flow-col rounded-md bg-secondary p-0.5", stack ? "w-full" : "min-w-42")}
      >
        <span
          aria-hidden
          className={cn("settings-thumb absolute top-0.5 bottom-0.5 left-0.5", index < 0 && "opacity-0")}
          style={{ width: `calc((100% - 0.25rem) / ${items.length})`, transform: `translateX(${Math.max(0, index) * 100}%)` }}
        >
          {/* Inset 1px more inside its column (3px from the track in all), with the track's
              radius less that gap so the corners follow the track's curve. */}
          <span className="absolute inset-px rounded-[calc(var(--radius-md)-3px)] bg-card shadow-xs" />
        </span>
        {items.map(([val, lbl]) => (
          <button
            key={val}
            type="button"
            role="radio"
            aria-checked={value === val}
            onClick={() => onChange(val)}
            className={cn(
              "relative z-10 cursor-pointer rounded-sm px-1.5 py-0.5 text-[11px] whitespace-nowrap transition-colors duration-200 outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
              value === val ? "font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {lbl}
          </button>
        ))}
      </div>
    </div>
  )
}

const CHIP_CLS =
  "relative cursor-pointer rounded-sm px-1.5 py-0.5 text-[11px] whitespace-nowrap transition-colors duration-200 outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
const CHIP_ON = "bg-card font-medium text-foreground shadow-xs"
const CHIP_OFF = "text-muted-foreground hover:text-foreground"

/**
 * Which probes the cards draw: Auto (the first four, as before), All, or any of
 * them picked one by one. Stored in `ping_probes` as keys in the backend's order,
 * or `*` for all; a hand-written list of names still shows what it matches.
 */
function ProbePicker({
  value,
  probes,
  layout,
  onChange,
}: {
  value: string
  probes: { key: string; name: string }[]
  layout: Config["ping_layout"]
  onChange: (value: string) => void
}) {
  const terms = probeTerms(value)
  const all = terms.includes(ALL_PROBES)
  const auto = terms.length === 0
  const keys = probes.map((p) => p.key)
  const named = new Set(
    terms.flatMap((term) => probes.filter((p) => p.key === term.toLowerCase() || p.name === term).map((p) => p.key)),
  )
  const chosen = new Set(auto ? keys.slice(0, AUTO_PROBES) : all ? keys : keys.filter((k) => named.has(k)))

  const toggle = (key: string) => {
    const next = new Set(chosen)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    const list = keys.filter((k) => next.has(k))
    // Nothing picked goes back to Auto rather than leaving the cards bare.
    onChange(list.length ? list.join(",") : "")
  }

  const label = t("显示线路")
  return (
    <div className="space-y-1.5">
      <span className="block text-muted-foreground">{label}</span>
      <div role="group" aria-label={label} className="flex flex-wrap gap-0.5 rounded-md bg-secondary p-0.5">
        {([["", t("自动"), auto], [ALL_PROBES, t("全部"), all]] as const).map(([val, lbl, on]) => (
          <button key={val || "auto"} type="button" aria-pressed={on} onClick={() => onChange(val)} className={cn(CHIP_CLS, on ? CHIP_ON : CHIP_OFF)}>
            {lbl}
          </button>
        ))}
        <span aria-hidden className="mx-0.5 my-1 w-px bg-border" />
        {probes.map((p) => (
          <button
            key={p.key}
            type="button"
            role="checkbox"
            aria-checked={chosen.has(p.key)}
            onClick={() => toggle(p.key)}
            className={cn(CHIP_CLS, chosen.has(p.key) ? (auto || all ? "bg-card/60 text-foreground" : CHIP_ON) : CHIP_OFF)}
          >
            {p.name}
          </button>
        ))}
      </div>
      {chosen.size > AUTO_PROBES && layout === "rows" && (
        <p className="text-[11px] text-muted-foreground/80">{t("{n} 条线路会让卡片变高，双列更省空间", { n: chosen.size })}</p>
      )}
    </div>
  )
}

/** One row of the panel, fading in a beat after the one above it. */
function Item({ i, children }: { i: number; children: ReactNode }) {
  return (
    <div className="settings-item" style={{ "--i": i } as CSSProperties}>
      {children}
    </div>
  )
}

/** The title over a group of related rows, ruled off from the group above. */
function Heading({ i, children }: { i: number; children: ReactNode }) {
  return (
    <Item i={i}>
      <h3 className="mt-1 border-t pt-3 text-[10px] font-medium tracking-wider text-muted-foreground/70">{children}</h3>
    </Item>
  )
}

type SwitchKey = { [K in keyof Config]: Config[K] extends boolean ? K : never }[keyof Config]

export function SettingsMenu({
  config,
  nodes,
  authorized,
  onUpdate,
  onSaveServer,
  onResetLocal,
  lang,
  langForeign = false,
  onLang,
}: {
  config: Config
  /** The nodes on the page, for the probes the line picker offers. */
  nodes: readonly MonitorNode[]
  authorized: boolean
  onUpdate: (patch: Partial<Config>) => void
  onSaveServer: () => Promise<{ ok: boolean; message: string }>
  onResetLocal: () => void
  /** The visitor's own language choice (`language_preference`), null when following the site. */
  lang: Lang | null
  /** The visitor's language is one the admin panel has and this theme shows as English: no choice is highlighted. */
  langForeign?: boolean
  onLang: (lang: Lang | null) => void
}) {
  // "closing" keeps the panel mounted while it plays its way out.
  const [phase, setPhase] = useState<"closed" | "open" | "closing">("closed")
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const open = phase === "open"

  const close = useCallback(() => {
    setPhase((p) => (p === "open" ? (reducedMotion() ? "closed" : "closing") : p))
  }, [])

  useEffect(() => {
    if (phase !== "closing") return
    // A timer rather than animationend alone: a hidden tab may never fire it.
    const t = window.setTimeout(() => setPhase("closed"), CLOSE_MS)
    return () => window.clearTimeout(t)
  }, [phase])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) close()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close()
    }
    document.addEventListener("mousedown", onDown)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onDown)
      document.removeEventListener("keydown", onKey)
    }
  }, [open, close])

  const sceneSetting: "pond" | "wraith" | "off" = !config.pond ? "off" : config.scene
  // Worked out only while the panel shows; the nodes change every second.
  const probes = phase === "closed" ? [] : availableProbes(nodes)

  const handleSave = async () => {
    setSaving(true)
    setNotice(null)
    try {
      const res = await onSaveServer()
      setNotice(res.message)
    } finally {
      setSaving(false)
    }
  }

  let row = 0
  const switches = (list: readonly (readonly [SwitchKey, string])[]) =>
    list.map(([key, label]) => (
      <Item key={key} i={row++}>
        <Switch checked={config[key]} label={t(label)} onChange={(next) => onUpdate({ [key]: next })} />
      </Item>
    ))

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        aria-label={t("主题设置")}
        data-tip={open ? undefined : t("主题设置")}
        aria-expanded={open}
        onClick={() => {
          if (open) close()
          else {
            setNotice(null)
            setPhase("open")
          }
        }}
        className={BUTTON_CLS}
      >
        <SlidersHorizontal className={cn("size-4 transition-transform duration-300", open && "rotate-180")} />
      </button>

      {phase !== "closed" && (
        <div
          role="dialog"
          aria-label={t("主题偏好")}
          data-closing={phase === "closing" ? "" : undefined}
          className="settings-panel absolute top-full right-0 z-50 mt-2 max-h-[calc(100svh-5rem)] w-72 overflow-y-auto rounded-xl border bg-popover p-4 text-popover-foreground shadow-lg"
        >
          <Item i={row++}>
            <div className="mb-3 flex items-center justify-between border-b pb-2">
              <span className="text-xs font-medium">{t("字景 · 显示偏好")}</span>
              <button
                type="button"
                onClick={() => {
                  onResetLocal()
                  setNotice(tk("已恢复服务端默认设置"))
                }}
                className="cursor-pointer text-[11px] text-muted-foreground hover:text-foreground"
              >
                {t("重置本地")}
              </button>
            </div>
          </Item>

          <div className="space-y-2.5 text-xs">
            <Item i={row++}>
              <Segmented
                stack
                label={t("界面语言")}
                value={(langForeign ? "" : (lang ?? "site")) as Lang | "site"}
                items={[["site", t("跟随站点")], ...LANGS.map((code) => [code, LANG_LABELS[code]] as const)]}
                onChange={(val) => onLang(val === "site" ? null : val)}
              />
            </Item>

            <Heading i={row++}>{t("页面")}</Heading>
            {switches([
              ["show_summary", tk("显示页首总览")],
              ["show_globe", tk("显示点阵地球仪")],
              ["show_groups", tk("显示节点分组")],
              ["show_toolbar", tk("显示搜索与排序")],
              ["show_price", tk("显示节点价格与剩余")],
              ["show_cost", tk("显示总览月均支出")],
            ])}
            <Item i={row++}>
              <Segmented
                label={t("总览最高")}
                value={config.hero_peak}
                items={[["cpu", "CPU"], ["mem", t("内存")], ["net", t("带宽")]]}
                onChange={(val) => onUpdate({ hero_peak: val })}
              />
            </Item>
            <Item i={row++}>
              <Segmented
                label={t("主要货币")}
                value={config.primary_currency}
                items={[["CNY", "CNY"], ["USD", "USD"]]}
                onChange={(val) => onUpdate({ primary_currency: val })}
              />
            </Item>

            <Heading i={row++}>{t("三网延迟")}</Heading>
            {switches([["show_ping", tk("显示三网延迟")]])}
            <Item i={row++}>
              <Segmented
                label={t("延迟样式")}
                value={config.ping_style}
                items={[["blocks", t("色块")], ["chart", t("曲线")], ["compact", t("数值")]]}
                onChange={(val) => onUpdate({ ping_style: val })}
              />
            </Item>
            <Item i={row++}>
              <Segmented
                label={t("延迟排列")}
                value={config.ping_layout}
                items={[["rows", t("单列")], ["grid", t("双列")]]}
                onChange={(val) => onUpdate({ ping_layout: val })}
              />
            </Item>
            {probes.length > 0 && (
              <Item i={row++}>
                <ProbePicker value={config.ping_probes} probes={probes} layout={config.ping_layout} onChange={(val) => onUpdate({ ping_probes: val })} />
              </Item>
            )}
            <Item i={row++}>
              <Segmented
                stack
                label={t("无三网卡片")}
                value={config.empty_ping_mode}
                items={[["auto", t("自动")], ["compact", t("紧凑")], ["info", t("补位")], ["placeholder", t("占位")]]}
                onChange={(val) => onUpdate({ empty_ping_mode: val })}
              />
            </Item>

            <Heading i={row++}>{t("场景")}</Heading>
            <Item i={row++}>
              <Segmented
                label={t("默认场景")}
                value={sceneSetting}
                items={[["pond", t("锦鲤")], ["wraith", t("幽灵")], ["off", t("关闭")]]}
                onChange={(val) => onUpdate(val === "off" ? { pond: false } : { pond: true, scene: val })}
              />
            </Item>
            <Item i={row++}>
              <Segmented
                label={t("锦鲤数量")}
                value={config.pond_fish}
                items={[["auto", t("自动")], ["few", t("少")], ["many", t("多")]]}
                onChange={(val) => onUpdate({ pond_fish: val })}
              />
            </Item>
            {switches([["pond_feed", tk("池塘点击撒鱼食")]])}
          </div>

          {authorized && (
            <Item i={row++}>
              <div className="mt-3 border-t pt-3">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSave()}
                  className="inline-flex h-8 w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground transition-[opacity,transform] hover:opacity-90 active:scale-[0.98] disabled:opacity-50"
                >
                  {saving && (
                    <span aria-hidden className="size-3 animate-spin rounded-full border-2 border-current border-r-transparent" />
                  )}
                  {saving ? t("保存中…") : t("保存为全站默认设置")}
                </button>
              </div>
            </Item>
          )}

          {notice && (
            <p key={notice} className="settings-notice mt-2 text-center text-[11px] text-muted-foreground">
              {t(notice)}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
