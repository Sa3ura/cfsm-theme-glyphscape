import { useEffect, useState } from "react"

import type { Rates } from "@/lib/cost"

const SOURCES: { url: string; read: (body: unknown) => { date: string; perCny: Record<string, number> } }[] = [
  {
    url: "https://latest.currency-api.pages.dev/v1/currencies/cny.min.json",
    read: (b) => { const j = b as { date: string; cny: Record<string, number> }; return { date: j.date, perCny: j.cny } },
  },
  {
    url: "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/cny.min.json",
    read: (b) => { const j = b as { date: string; cny: Record<string, number> }; return { date: j.date, perCny: j.cny } },
  },
  {
    url: "https://api.frankfurter.dev/v1/latest?base=CNY",
    read: (b) => { const j = b as { date: string; rates: Record<string, number> }; return { date: j.date, perCny: j.rates } },
  },
]

const BUILT_IN: Rates = {
  date: "2026-11-11",
  live: false,
  cny: {
    USD: 6.674, EUR: 7.45, HKD: 0.8507, JPY: 0.04203, GBP: 8.909, SGD: 5.207, KRW: 0.005005, AUD: 4.59,
    CAD: 4.699, TWD: 0.2033, MYR: 1.638, THB: 0.1986, RUB: 0.08021, INR: 0.07124, CHF: 8.079, NZD: 3.744,
    VND: 0.0002604, PHP: 0.1057, IDR: 0.0003677, TRY: 0.1329, AED: 1.817, BRL: 1.195, SEK: 0.6759,
    NOK: 0.7024, PLN: 1.695, ZAR: 0.4042, MXN: 0.3591,
  },
}

const KEY = "glyphscape:rates"
const FRESH = 6 * 3600_000

const today = () => new Date().toLocaleDateString("sv-SE")
const dayBefore = (date: string) => new Date(new Date(`${date}T12:00:00`).getTime() - 86400_000).toLocaleDateString("sv-SE")

function cached(): (Rates & { at: number }) | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null")
    return saved && typeof saved.at === "number" && saved.cny?.USD > 0 ? saved : null
  } catch {
    return null
  }
}

function current(saved: Rates & { at: number }): boolean {
  const now = today()
  return Date.now() - saved.at < FRESH
    && new Date(saved.at).toLocaleDateString("sv-SE") === now
    && saved.date >= dayBefore(now)
}

async function ask(source: (typeof SOURCES)[number]): Promise<Rates> {
  const res = await fetch(source.url, { signal: AbortSignal.timeout(8000), credentials: "omit", cache: "no-store" })
  if (!res.ok) throw new Error(String(res.status))
  const { date, perCny } = source.read(await res.json())
  const cny: Record<string, number> = {}
  for (const [code, per] of Object.entries(perCny)) {
    if (typeof per === "number" && per > 0 && /^[a-z]{3}$/i.test(code)) cny[code.toUpperCase()] = 1 / per
  }
  if (!(cny.USD > 0)) throw new Error("no USD")
  return { cny, date: String(date).slice(0, 10), live: true }
}

async function fetchRates(): Promise<Rates | null> {
  const answers = await Promise.allSettled(SOURCES.map(ask))
  const got = answers.flatMap((a) => (a.status === "fulfilled" ? [a.value] : []))
  return got.reduce<Rates | null>((best, r) => (!best || r.date > best.date ? r : best), null)
}

export function useRates(live: boolean): Rates {
  const [rates, setRates] = useState<Rates>(() => (live && cached()) || BUILT_IN)
  useEffect(() => {
    if (!live) {
      setRates(BUILT_IN)
      return
    }
    let active = true
    let asking = false
    const refresh = async () => {
      const saved = cached()
      if (saved && current(saved)) {
        if (active) setRates(saved)
        return
      }
      if (asking) return
      asking = true
      const next = await fetchRates()
      asking = false
      if (!active || !next) return
      const keep = saved && saved.date > next.date ? { ...saved, at: Date.now() } : { ...next, at: Date.now() }
      setRates(keep)
      try {
        localStorage.setItem(KEY, JSON.stringify(keep))
      } catch {
        // ignore storage restrictions
      }
    }
    const onVisible = () => {
      if (!document.hidden) void refresh()
    }
    void refresh()
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      active = false
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [live])
  return rates
}
