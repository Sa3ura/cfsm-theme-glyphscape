import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react"
import { ChevronDown, ChevronUp, SlidersHorizontal } from "lucide-react"
import type { Config } from "@/lib/config"
import { LANG_LABELS, LANGS, t, tk, type Lang } from "@/lib/i18n"
import { cn } from "@/lib/utils"

const BUTTON_CLS =
  "inline-flex size-10 items-center sm:size-8 justify-center rounded-full text-muted-foreground transition-colors outline-none hover:bg-secondary hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-expanded:bg-secondary aria-expanded:text-foreground"

/** Matches `settings-out` in index.css; the panel unmounts after it, or at once without motion. */
const CLOSE_MS = 150
const EASE_OUT = "cubic-bezier(0.16, 1, 0.3, 1)"

const reducedMotion = () =>
  typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches

export type CarrierOption = { key: string; name: string }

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
 */
function Segmented<T extends string>({
  label,
  value,
  items,
  onChange,
}: {
  label: string
  value: T
  items: readonly (readonly [T, string])[]
  onChange: (value: T) => void
}) {
  const index = Math.max(0, items.findIndex(([v]) => v === value))
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-muted-foreground">{label}</span>
      <div role="radiogroup" aria-label={label} className="relative grid auto-cols-fr grid-flow-col rounded-md bg-secondary p-0.5">
        <span
          aria-hidden
          className="settings-thumb absolute top-0.5 bottom-0.5 left-0.5 rounded bg-card shadow-xs"
          style={{ width: `calc((100% - 0.25rem) / ${items.length})`, transform: `translateX(${index * 100}%)` }}
        />
        {items.map(([val, lbl]) => (
          <button
            key={val}
            type="button"
            role="radio"
            aria-checked={value === val}
            onClick={() => onChange(val)}
            className={cn(
              "relative z-10 cursor-pointer rounded px-2 py-0.5 text-[11px] whitespace-nowrap transition-colors duration-200 outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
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

/**
 * The carriers in display order, moved with ↑ / ↓. Rows glide to their new place
 * (FLIP: measure before and after the reorder, then animate the difference away).
 */
function CarrierOrder({
  carriers,
  order,
  onChange,
}: {
  carriers: CarrierOption[]
  order: string
  onChange: (order: string) => void
}) {
  const wanted = order ? order.split(",") : []
  const rank = (k: string) => {
    const i = wanted.indexOf(k)
    return i < 0 ? wanted.length : i
  }
  const list = [...carriers].sort((a, b) => rank(a.key) - rank(b.key))
  const signature = list.map((c) => c.key).join(",")

  const rows = useRef(new Map<string, HTMLLIElement>())
  const tops = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    const animate = !reducedMotion()
    for (const [key, el] of rows.current) {
      const top = el.offsetTop
      const before = tops.current.get(key)
      if (animate && before !== undefined && before !== top && typeof el.animate === "function") {
        el.animate([{ transform: `translateY(${before - top}px)` }, { transform: "none" }], {
          duration: 280,
          easing: EASE_OUT,
        })
      }
      tops.current.set(key, top)
    }
  }, [signature])

  const move = (from: number, to: number) => {
    if (to < 0 || to >= list.length) return
    const keys = list.map((c) => c.key)
    ;[keys[from], keys[to]] = [keys[to], keys[from]]
    onChange(keys.join(","))
  }

  if (carriers.length < 2) return null

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="text-muted-foreground">{t("线路顺序")}</span>
        <button
          type="button"
          disabled={!order}
          onClick={() => onChange("")}
          className="cursor-pointer text-[11px] text-muted-foreground transition-opacity hover:text-foreground disabled:pointer-events-none disabled:opacity-0"
        >
          {t("恢复默认")}
        </button>
      </div>
      <ol className="relative space-y-1 rounded-md bg-secondary/60 p-1">
        {list.map((c, i) => (
          <li
            key={c.key}
            ref={(el) => {
              if (el) rows.current.set(c.key, el)
              else rows.current.delete(c.key)
            }}
            className="flex items-center gap-2 rounded bg-card px-2 py-1 shadow-xs"
          >
            <span className="tnum w-3 text-[10px] text-muted-foreground/70">{i + 1}</span>
            <span className="min-w-0 flex-1 truncate text-[11px]">{c.name}</span>
            <span className="flex shrink-0 items-center gap-0.5">
              {(
                [
                  [-1, ChevronUp, t("{name} 上移", { name: c.name })],
                  [1, ChevronDown, t("{name} 下移", { name: c.name })],
                ] as const
              ).map(([step, Icon, label]) => (
                <button
                  key={step}
                  type="button"
                  aria-label={label}
                  disabled={i + step < 0 || i + step >= list.length}
                  onClick={() => move(i, i + step)}
                  className="inline-flex size-5 cursor-pointer items-center justify-center rounded text-muted-foreground transition-[color,background-color,transform] outline-none hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 active:scale-90 disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent"
                >
                  <Icon className="size-3.5" />
                </button>
              ))}
            </span>
          </li>
        ))}
      </ol>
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

export function SettingsMenu({
  config,
  carriers,
  authorized,
  onUpdate,
  onSaveServer,
  onResetLocal,
  lang,
  onLang,
}: {
  config: Config
  carriers: CarrierOption[]
  authorized: boolean
  onUpdate: (patch: Partial<Config>) => void
  onSaveServer: () => Promise<{ ok: boolean; message: string }>
  onResetLocal: () => void
  /** The visitor's own language choice (`language_preference`), null when following the site. */
  lang: Lang | null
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
                  setNotice(t("已恢复服务端默认设置"))
                }}
                className="cursor-pointer text-[11px] text-muted-foreground hover:text-foreground"
              >
                {t("重置本地")}
              </button>
            </div>
          </Item>

          <div className="space-y-2.5 text-xs">
            <Item i={row++}>
              <div className="pb-1">
                <Segmented
                  label={t("界面语言")}
                  value={lang ?? "site"}
                  items={[["site", t("跟随站点")], ...LANGS.map((code) => [code, LANG_LABELS[code]] as const)]}
                  onChange={(val) => onLang(val === "site" ? null : val)}
                />
              </div>
            </Item>

            {(
              [
                ["show_summary", tk("显示页首总览")],
                ["show_globe", tk("显示点阵地球仪")],
                ["show_groups", tk("显示节点分组")],
                ["show_toolbar", tk("显示搜索与排序")],
                ["show_ping", tk("显示三网延迟")],
                ["show_price", tk("显示节点价格与剩余")],
                ["show_cost", tk("显示总览月均支出")],
                ["pond_feed", tk("池塘点击撒鱼食")],
              ] as const
            ).map(([key, label]) => (
              <Item key={key} i={row++}>
                <Switch checked={config[key]} label={t(label)} onChange={(next) => onUpdate({ [key]: next })} />
              </Item>
            ))}

            <Item i={row++}>
              <div className="pt-1">
                <Segmented
                  label={t("默认场景")}
                  value={sceneSetting}
                  items={[["pond", t("锦鲤")], ["wraith", t("幽灵")], ["off", t("关闭")]]}
                  onChange={(val) => onUpdate(val === "off" ? { pond: false } : { pond: true, scene: val })}
                />
              </div>
            </Item>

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

            <Item i={row++}>
              <CarrierOrder carriers={carriers} order={config.ping_order} onChange={(val) => onUpdate({ ping_order: val })} />
            </Item>

            <Item i={row++}>
              <Segmented
                label={t("无三网卡片")}
                value={config.empty_ping_mode}
                items={[["auto", t("自动")], ["compact", t("紧凑")], ["info", t("补位")], ["placeholder", t("占位")]]}
                onChange={(val) => onUpdate({ empty_ping_mode: val })}
              />
            </Item>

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

            <Item i={row++}>
              <Segmented
                label={t("锦鲤数量")}
                value={config.pond_fish}
                items={[["auto", t("自动")], ["few", t("少")], ["many", t("多")]]}
                onChange={(val) => onUpdate({ pond_fish: val })}
              />
            </Item>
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
              {notice}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
