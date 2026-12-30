/** Share a dynamic import between idle preload and mount. Only success is sticky. */
export function chunk<T>(fetchFile: () => Promise<T>) {
  let ready: T | undefined
  let request: Promise<T> | undefined
  const load = () => request ??= fetchFile().then(
    (part) => (ready = part),
    (error: unknown) => {
      request = undefined
      throw error
    },
  )
  return {
    load,
    ready: () => ready,
    // A speculative failure is retried by the consumer when it actually mounts.
    preload: () => { void load().catch(() => {}) },
  }
}

/** Retry decorative modules only while mounted and visible. No API requests. */
export function persist<T>(file: { load: () => Promise<T>; ready?: () => T | undefined }, mount: (part: T) => void, retryOnly = false) {
  // A view transition takes its snapshot immediately after the layout effects.
  // An already fetched engine must draw before that snapshot.
  const cached = file.ready?.()
  if (cached !== undefined) {
    try { mount(cached) } catch (error) { console.error("Scene initialization failed", error) }
    return () => {}
  }
  let stopped = false
  let pending = false
  let delay = 1000
  let timer: ReturnType<typeof setTimeout>
  function stop() {
    stopped = true
    clearTimeout(timer)
    window.removeEventListener("online", ask)
    document.removeEventListener("visibilitychange", ask)
  }
  function retry() {
    timer = setTimeout(ask, delay)
    delay = Math.min(60_000, delay * 2)
  }
  function ask() {
    if (stopped || pending || document.hidden) return
    clearTimeout(timer)
    pending = true
    void file.load().then((part) => {
      if (stopped) return
      stop()
      mount(part)
    }, (error: unknown) => {
      pending = false
      if (stopped) return
      if (delay === 1000) console.warn("Scene module unavailable", error)
      retry()
    }).catch((error: unknown) => console.error("Scene initialization failed", error))
  }
  window.addEventListener("online", ask)
  document.addEventListener("visibilitychange", ask)
  if (retryOnly) retry()
  else ask()
  return stop
}
