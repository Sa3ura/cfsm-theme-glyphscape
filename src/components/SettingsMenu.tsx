import { useEffect, useRef, useState } from "react"
import { SlidersHorizontal } from "lucide-react"
import type { Config } from "@/lib/config"

const BUTTON_CLS =
  "inline-flex size-10 items-center sm:size-8 justify-center rounded-full text-muted-foreground transition-colors outline-none hover:bg-secondary hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"

export function SettingsMenu({
  config,
  authorized,
  onUpdate,
  onSaveServer,
  onResetLocal,
}: {
  config: Config
  authorized: boolean
  onUpdate: (patch: Partial<Config>) => void
  onSaveServer: () => Promise<{ ok: boolean; message: string }>
  onResetLocal: () => void
}) {
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const boxRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    document.addEventListener("mousedown", onDown)
    document.addEventListener("keydown", onKey)
    return () => {
      document.removeEventListener("mousedown", onDown)
      document.removeEventListener("keydown", onKey)
    }
  }, [open])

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

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        aria-label="主题设置"
        data-tip="主题设置"
        aria-expanded={open}
        onClick={() => {
          setNotice(null)
          setOpen((v) => !v)
        }}
        className={BUTTON_CLS}
      >
        <SlidersHorizontal className="size-4" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="主题偏好"
          className="absolute top-full right-0 z-50 mt-2 max-h-[calc(100svh-5rem)] w-72 overflow-y-auto rounded-xl border bg-popover p-4 text-popover-foreground shadow-lg"
        >
          <div className="mb-3 flex items-center justify-between border-b pb-2">
            <span className="text-xs font-medium">字景 · 显示偏好</span>
            <button
              type="button"
              onClick={() => {
                onResetLocal()
                setNotice("已恢复服务端默认设置")
              }}
              className="text-[11px] text-muted-foreground hover:text-foreground"
            >
              重置本地
            </button>
          </div>

          <div className="space-y-2.5 text-xs">
            {(
              [
                ["show_summary", "显示页首总览"],
                ["show_globe", "显示点阵地球仪"],
                ["show_groups", "显示节点分组"],
                ["show_toolbar", "显示搜索与排序"],
                ["show_ping", "显示三网延迟"],
                ["show_price", "显示节点价格与剩余"],
                ["show_cost", "显示总览月均支出"],
                ["pond_feed", "池塘点击撒鱼食"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex cursor-pointer items-center justify-between gap-2">
                <span className="text-muted-foreground">{label}</span>
                <input
                  type="checkbox"
                  checked={config[key]}
                  onChange={(e) => onUpdate({ [key]: e.target.checked })}
                  className="size-3.5 accent-primary"
                />
              </label>
            ))}

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-muted-foreground">默认场景</span>
              <div className="flex gap-1 rounded-md bg-secondary p-0.5">
                {([["pond", "锦鲤"], ["wraith", "幽灵"], ["off", "关闭"]] as const).map(([val, lbl]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => onUpdate(val === "off" ? { pond: false } : { pond: true, scene: val })}
                    className={`rounded px-2 py-0.5 text-[11px] ${
                      sceneSetting === val ? "bg-card font-medium text-foreground shadow-xs" : "text-muted-foreground"
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">延迟样式</span>
              <div className="flex gap-1 rounded-md bg-secondary p-0.5">
                {([["blocks", "色块"], ["chart", "曲线"], ["compact", "数值"]] as const).map(([val, lbl]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => onUpdate({ ping_style: val })}
                    className={`rounded px-2 py-0.5 text-[11px] ${
                      config.ping_style === val ? "bg-card font-medium text-foreground shadow-xs" : "text-muted-foreground"
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">无三网卡片</span>
              <div className="flex gap-1 rounded-md bg-secondary p-0.5">
                {([["compact", "紧凑"], ["info", "补位"], ["placeholder", "占位"]] as const).map(([val, lbl]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => onUpdate({ empty_ping_mode: val })}
                    className={`rounded px-2 py-0.5 text-[11px] ${
                      config.empty_ping_mode === val ? "bg-card font-medium text-foreground shadow-xs" : "text-muted-foreground"
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">总览最高</span>
              <div className="flex gap-1 rounded-md bg-secondary p-0.5">
                {([["cpu", "CPU"], ["mem", "内存"], ["net", "带宽"]] as const).map(([val, lbl]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => onUpdate({ hero_peak: val })}
                    className={`rounded px-2 py-0.5 text-[11px] ${
                      config.hero_peak === val ? "bg-card font-medium text-foreground shadow-xs" : "text-muted-foreground"
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">主要货币</span>
              <div className="flex gap-1 rounded-md bg-secondary p-0.5">
                {(["CNY", "USD"] as const).map((cur) => (
                  <button
                    key={cur}
                    type="button"
                    onClick={() => onUpdate({ primary_currency: cur })}
                    className={`rounded px-2 py-0.5 text-[11px] ${
                      config.primary_currency === cur ? "bg-card font-medium text-foreground shadow-xs" : "text-muted-foreground"
                    }`}
                  >
                    {cur}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">锦鲤数量</span>
              <div className="flex gap-1 rounded-md bg-secondary p-0.5">
                {([["auto", "自动"], ["few", "少"], ["many", "多"]] as const).map(([val, lbl]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => onUpdate({ pond_fish: val })}
                    className={`rounded px-2 py-0.5 text-[11px] ${
                      config.pond_fish === val ? "bg-card font-medium text-foreground shadow-xs" : "text-muted-foreground"
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {authorized && (
            <div className="mt-3 border-t pt-3">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave()}
                className="inline-flex h-8 w-full items-center justify-center rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {saving ? "保存中…" : "保存为全站默认设置"}
              </button>
            </div>
          )}

          {notice && <p className="mt-2 text-center text-[11px] text-muted-foreground">{notice}</p>}
        </div>
      )}
    </div>
  )
}
