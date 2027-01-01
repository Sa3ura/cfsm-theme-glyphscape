export function formatWorkerVersion(value: unknown): string {
  if (typeof value !== "string") return ""
  const text = value.trim().replace(/\s+/g, " ")
  if (!text || /^(?:v|null|undefined)$/i.test(text)) return ""
  return text.replace(/^v? ?(?=\d)/i, "v")
}

// CFSM uses e.g. "2.8.8 Beta4". Unknown fork suffixes have no reliable ordering.
function workerVersionParts(value: unknown): number[] | undefined {
  const match = /^v(\d+)\.(\d+)\.(\d+)(?:[ -]?(alpha|beta|rc)[ .-]?(\d+))?$/i.exec(formatWorkerVersion(value))
  if (!match) return
  const [, major, minor, patch, stage, sequence] = match
  const rank = stage ? ["alpha", "beta", "rc"].indexOf(stage.toLowerCase()) : 3
  const parts = [Number(major), Number(minor), Number(patch), rank, Number(sequence ?? 0)]
  if (parts.every(Number.isSafeInteger)) return parts
}

export function hasWorkerUpdate(current: unknown, latest: unknown): boolean {
  const local = workerVersionParts(current)
  const upstream = workerVersionParts(latest)
  if (!local || !upstream) return false
  for (let i = 0; i < local.length; i++) {
    if (local[i] !== upstream[i]) return local[i] < upstream[i]
  }
  return false
}
