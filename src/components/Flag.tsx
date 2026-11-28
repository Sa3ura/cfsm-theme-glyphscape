import { useState } from "react"
import { cn } from "@/lib/utils"
import { getPublicAssetUrl } from "@/lib/cfsmConfig"

/** Country flag served from CF-Server-Monitor `/flags/{code}.svg`, hidden cleanly if missing. */
export function Flag({ code, apiBase, className }: { code: string; apiBase?: string; className?: string }) {
  const [failed, setFailed] = useState(false)
  const clean = String(code || "").trim().toLowerCase()
  if (!clean || failed) return null
  const src = getPublicAssetUrl(`flags/${encodeURIComponent(clean)}.svg`, apiBase)
  return (
    <img
      src={src}
      alt={code}
      data-tip={code.toUpperCase()}
      onError={() => setFailed(true)}
      className={cn("shrink-0 ring-1 ring-foreground/10", className ?? "h-3 w-4.5 rounded-[2px]")}
    />
  )
}

export const hasFlag = (code: string) => /^[A-Z]{2}$/i.test(String(code || "").trim())
