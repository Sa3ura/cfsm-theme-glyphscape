import { arrive } from "@/lib/arrive"
import { BEAT_FPS, cancelFrame, requestBeat } from "@/lib/beat"
import { chunk, persist } from "@/lib/chunk"
import type { Box, PondInstance } from "@/vendor/ascii-pond/pond.js"

/**
 * The koi pond at the head of the page: started on a canvas that fills that
 * stretch, recoloured with the page, and stirred when the palette changes.
 */

let instance: PondInstance | null = null

const root = document.documentElement

export const SCENE_FPS = BEAT_FPS

const COARSE = matchMedia("(pointer: coarse), (max-width: 39.9375rem)")

/**
 * The pixel density the character scenes are drawn at: 1x on a phone (a
 * finger for a pointer, or a narrow window), where the pond's canvas was
 * otherwise 780 by 2071 pixels, four times the work for glyphs that are
 * decoration behind the text. And 1x without a graphics card, where each frame
 * is painted and copied pixel by pixel by the processor. Read on each resize, so
 * a window that narrows drops to it too.
 */
export const sceneDpr = () => (COARSE.matches || cardless ? 1 : 2)

const CARDLESS_KEY = "glyphscape:cardless"
let cardless = (() => {
  try {
    return localStorage.getItem(CARDLESS_KEY) === "1"
  } catch {
    return false
  }
})()

/** Whether the last look found no graphics card: the globe then draws fewer dots. */
export const isCardless = () => cardless

/**
 * What the realm has found out about the graphics card (lib/realm.ts), kept for
 * the next visit: looking takes long enough that the pond does not do it itself.
 * Returns whether that is news.
 */
export function setCardless(value: boolean): boolean {
  if (value === cardless) return false
  cardless = value
  try {
    if (value) localStorage.setItem(CARDLESS_KEY, "1")
    else localStorage.removeItem(CARDLESS_KEY)
  } catch {
    // Then it is found out again on the next visit.
  }
  return true
}

/**
 * How long text changes in the head of the page wait to be measured after the
 * last measure: the hero's figures roll to each push over half a second, a
 * change every frame, and measuring each one (a forced layout and a pass over
 * every line of text, about a millisecond) came to several milliseconds every
 * second. A fish fading a quarter second late under a figure that grew by a
 * digit is not seen.
 */
export const TEXT_SETTLE_MS = 250

/**
 * Calls `measure` whenever the head of the page, `host`, may have moved what
 * lies over a scene: it changed size (the window, data arriving, a filter, the
 * globe's chips wrapping), something inside it scrolled sideways (the chips on
 * a phone), or a font arrived, all measured the next frame; or its text changed
 * (each push of figures), measured at most once per `TEXT_SETTLE_MS`, the last
 * change always included. The scenes sit inside `host` and scroll with it, so a
 * scroll of the page never moves the text against them and needs no measuring;
 * before, the pond re-measured on every frame of a scroll and the realm forced a
 * layout every second. While `host` is scrolled out of sight (the scenes then
 * draw nothing) nothing is measured: a change is only noted, and measured once
 * it comes back (the engines also measure as they come back into view, so this
 * one is a guard, not the only measure). The canvas's own size is the engines'
 * concern, followed by their own observers, so it is never held back here.
 * Returns what stops it.
 */
export function followLayout(host: Element, measure: () => void): () => void {
  let frame = 0
  let timer = 0
  let last = -Infinity
  let inView = true
  let missed = false
  const run = () => {
    frame = 0
    if (!inView) {
      missed = true
      return
    }
    last = performance.now()
    measure()
  }
  const soon = () => {
    if (!inView) {
      missed = true
      return
    }
    if (timer) {
      clearTimeout(timer)
      timer = 0
    }
    if (!frame) frame = requestAnimationFrame(run)
  }
  const later = () => {
    if (!inView) {
      missed = true
      return
    }
    if (frame || timer) return
    const wait = last + TEXT_SETTLE_MS - performance.now()
    if (wait <= 0) return soon()
    timer = window.setTimeout(() => {
      timer = 0
      soon()
    }, wait)
  }
  const sized = new ResizeObserver(soon)
  sized.observe(host)
  const changed = new MutationObserver((records) => {
    // Route changes can replace an entire header while keeping its size.
    // Measure those immediately, while continuing to throttle rolling digits.
    if (records.some(({ type, target }) => type === "childList" &&
      !(target instanceof Element && target.closest("[data-roll]")))) soon()
    else later()
  })
  changed.observe(host, { childList: true, subtree: true, characterData: true })
  const seen =
    typeof IntersectionObserver === "undefined"
      ? null
      : new IntersectionObserver((entries) => {
          const entry = entries[entries.length - 1]
          if (!entry) return
          inView = entry.isIntersecting
          if (!inView) return
          if (missed) {
            missed = false
            soon()
          }
        })
  seen?.observe(host)
  // Capture: a scroll event does not bubble, but an ancestor still sees it on the way down.
  host.addEventListener("scroll", soon, { capture: true, passive: true })
  document.fonts?.addEventListener("loadingdone", soon)
  return () => {
    sized.disconnect()
    changed.disconnect()
    seen?.disconnect()
    host.removeEventListener("scroll", soon, { capture: true })
    document.fonts?.removeEventListener("loadingdone", soon)
    if (frame) cancelAnimationFrame(frame)
    if (timer) clearTimeout(timer)
  }
}

type PondModule = typeof import("@/vendor/ascii-pond/pond.js")
const engine = chunk<PondModule>(() => import("@/vendor/ascii-pond/pond.js"))
export const loadPondEngine = engine.load

/**
 * Fetches the pond's engine ahead of need: on idle after the page has loaded,
 * and as the scene menu opens, so switching to it does not wait on the
 * network. A failure here is left for the real start to report.
 */
export function preloadPond() {
  engine.preload()
}

/**
 * Synchronously resizes, re-measures and repaints the live pond canvas so a
 * route or scene view transition captures the exact new size with zero flash.
 */
export function syncPond() {
  if (!instance) return
  instance.resize()
  instance.measure()
  instance.renderer.render(instance.pond)
}

/**
 * The pond's palette follows the page's. Over `duration` milliseconds it blends:
 * the pond is switched at once underneath, and a still of it as it was lies on
 * top and fades away in the page's own ease, so the water changes colour with
 * the paper while the fish swim on. Only opacity moves, on the compositor.
 */
export function setPondTheme(dark: boolean, duration = 0) {
  if (!instance) return
  const { canvas } = instance
  let still: HTMLCanvasElement | null = null
  if (duration > 0 && canvas.isConnected && canvas.width && canvas.offsetParent) {
    still = document.createElement("canvas")
    still.width = canvas.width
    still.height = canvas.height
    still.getContext("2d")?.drawImage(canvas, 0, 0)
    still.className = canvas.className
    still.setAttribute("aria-hidden", "true")
    canvas.after(still)
  }
  instance.setTheme(!dark)
  if (!still) return
  const fade = still.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration, easing: "cubic-bezier(0.37, 0, 0.63, 1)", fill: "forwards",
  })
  const done = () => still?.remove()
  fade.finished.then(done, done)
}

/**
 * Rings on the water spreading from `at` (viewport pixels), as from a stone
 * dropped there: three, a beat apart, the first the strongest. They are drawn
 * by the pond itself, in its own glyphs, so they lap round the fish.
 */
export function stir(at: { x: number; y: number }) {
  if (!instance || matchMedia("(prefers-reduced-motion: reduce)").matches) return
  const { pond, canvas } = instance
  const box = canvas.getBoundingClientRect()
  const x = at.x - box.left, y = at.y - box.top
  // A point well clear of the water would only ruffle the edge of it.
  if (x < -200 || y < -200 || x > box.width + 200 || y > box.height + 200) return
  ;[1, 0.75, 0.5].forEach((strength, i) => {
    pond.ripples.push({ x, y, born: pond.time + i * 0.28, strength })
  })
}

/**
 * What lies on the water with nothing behind it (`data-pond-dim`): fish fade as
 * they pass under it, but are not steered away, as they are from
 * `data-pond-avoid`. Text fades them line by line, so the water beside a short
 * line stays clear; `data-pond-dim="box"` fades them under the whole block. In
 * the canvas's own pixels.
 */
function dimBoxes(canvas: HTMLCanvasElement): Box[] {
  const origin = canvas.getBoundingClientRect()
  const boxes: Box[] = []
  let range: Range | null = null
  for (const el of document.querySelectorAll("[data-pond-dim]")) {
    // `box`: the whole block, for a block dense enough that a fish anywhere
    // under it would be under something to read.
    if (el.getAttribute("data-pond-dim") === "box") {
      const r = el.getBoundingClientRect()
      if (r.width > 1 && r.height > 1) boxes.push({ left: r.left - origin.left, top: r.top - origin.top, right: r.right - origin.left, bottom: r.bottom - origin.top })
      continue
    }
    range ??= document.createRange()
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    for (let node; (node = walk.nextNode()); ) {
      if (!node.nodeValue?.trim()) continue
      range.selectNodeContents(node)
      for (const r of range.getClientRects()) {
        if (r.width > 1 && r.height > 1) {
          boxes.push({ left: r.left - origin.left, top: r.top - origin.top, right: r.right - origin.left, bottom: r.bottom - origin.top })
        }
      }
    }
  }
  return boxes
}

export type Fish = "auto" | "few" | "many"

/**
 * Starts the pond on `canvas`. Returns what stops it. The engine is fetched
 * here rather than with the page: the fish can arrive a moment after the
 * figures.
 */
export function startPond(canvas: HTMLCanvasElement, { feed, fish }: { feed: boolean; fish: Fish }): () => void {
  let stop = () => {}
  const late = !engine.ready()
  const cancelLoad = persist(engine, ({ mount }) => {
    const started = mount(canvas, {
      // The page decides, through setPondTheme; the pond does not follow the
      // system on its own.
      theme: root.classList.contains("dark") ? "dark" : "light",
      // A head of the page, not a whole pond: three koi and a youngster by
      // default, rather than the engine's count for a window this wide.
      species: [{ type: "koi", ...(fish === "few" ? { count: 2, young: 0 } : fish === "many" ? { count: 5, young: 2 } : { count: 3, young: 1 }) }],
      feed,
      // A click on anything that answers a click is not a throw of food.
      ignore: 'a, button, input, textarea, select, label, [role="button"], [data-slot="card"], [data-pond-ignore]',
      requestFrame: requestBeat,
      cancelFrame,
      maxDpr: sceneDpr,
      // Measured from followLayout below instead of on every scroll and every
      // thirtieth frame.
      autoMeasure: false,
    })
    const dim = started.renderer.setDimBoxes.bind(started.renderer)
    started.renderer.setDimBoxes = (boxes) => dim([...boxes, ...dimBoxes(canvas)])
    started.measure()
    started.renderer.render(started.pond)
    instance = started
    const unfollow = canvas.parentElement ? followLayout(canvas.parentElement, () => started.measure()) : () => {}
    stop = () => {
      if (instance === started) instance = null
      unfollow()
      started.destroy()
    }
    if (late) arrive(canvas)
  })
  return () => {
    cancelLoad()
    stop()
  }
}
