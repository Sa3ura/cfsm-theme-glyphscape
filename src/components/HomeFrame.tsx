import { Card } from "@/components/ui/card"
import type { View } from "@/components/Toolbar"
import { cn } from "@/lib/utils"

// Share the responsive shell with the real overview, including the extra sky
// below it in the wraith scene. No server data is needed to reserve this space.
export const heroLayout = (summary: boolean, globe: boolean) => cn(
  "relative mx-auto grid w-full max-w-[1320px] items-center gap-x-10 gap-y-3 px-4 pt-4 pb-8 max-sm:pt-2 max-sm:pb-4 sm:gap-y-10 sm:px-6 sm:pb-12 lg:pt-6 lg:pb-14 xl:gap-x-16 [.tall-scene_&]:pb-16 [.tall-scene_&]:min-[30rem]:pb-20 [.tall-scene_&]:sm:pb-28 [.tall-scene_&]:lg:pb-36 [.tall-scene_&]:xl:pb-32",
  summary && globe && "lg:grid-cols-[minmax(0,1fr)_auto]",
)
export const CARD_GRID = "grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
export const GLOBE_BOX = "mx-auto aspect-square w-full max-w-[9.5rem] sm:max-w-[17rem] lg:max-w-[19rem]"

export function GlobeFrame() {
  return (
    <div aria-hidden className={cn(GLOBE_BOX, "p-3.5")}>
      <div className="size-full rounded-full border border-foreground/10 bg-foreground/[0.025]" />
    </div>
  )
}

function Blank({ className }: { className: string }) {
  return <div className={cn("rounded-md bg-foreground/[0.07]", className)} />
}

export function HeroFrame({ summary, globe, cost }: {
  summary: boolean
  globe: boolean
  cost: boolean
}) {
  if (!summary && !globe) return <div className="h-24" />
  return (
    <section aria-hidden data-scene-overview="" data-no-globe={globe ? undefined : ""} className={heroLayout(summary, globe)}>
      {summary && (
        <div data-pond-avoid="" className="min-w-0">
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            <Blank className="h-7 w-36" />
            <Blank className="h-5 w-44 self-center" />
          </div>
          <div className="mt-4 grid grid-cols-2 gap-4 sm:mt-7">
            {[0, 1].map((i) => (
              <div key={i}>
                <Blank className="h-4 w-16" />
                <Blank className="mt-1.5 h-[clamp(1.375rem,7vw,1.875rem)] w-3/4 max-w-40 sm:h-9 md:h-12" />
              </div>
            ))}
          </div>
          <div className="mt-3 flex h-14 items-center sm:mt-4 sm:h-20">
            <div className="w-full border-t border-dashed" />
          </div>
          <Blank className="mx-auto mt-1.5 h-4 w-32" />
          <div className="mt-5 grid grid-cols-2 gap-4 sm:mt-8">
            <Blank className="h-16 w-4/5 max-[24rem]:h-25 lg:max-xl:h-25" />
            <Blank className="h-16 w-3/5" />
          </div>
          {cost && <Blank className="mt-2 h-4 w-2/3 max-w-64 sm:mt-5" />}
        </div>
      )}
      {globe && (
        <div data-pond-avoid="" className="flex min-w-0 flex-col items-center gap-4 lg:w-[28.5rem]">
          <GlobeFrame />
          <Blank className="h-7 w-4/5" />
        </div>
      )}
    </section>
  )
}

export function ListFrame({ view, regions, toolbar, ping, price }: {
  view: View
  regions: boolean
  toolbar: boolean
  ping: boolean
  price: boolean
}) {
  return (
    <>
      {regions && <div aria-hidden className="mx-auto flex h-15 max-w-md items-start gap-2 pt-0.5 sm:h-7">
        {[0, 1, 2, 3].map((i) => <Blank key={i} className="h-9 flex-1 sm:h-7" />)}
      </div>}
      <div aria-hidden className="flex flex-wrap items-center gap-2">
        <Blank className="h-9 w-20 sm:h-7" />
        {toolbar && <Blank className="h-10 w-full sm:ml-auto sm:h-[34px] sm:w-80" />}
      </div>
      {view === "table" ? (
        <Card aria-hidden className="node-table-container flex-col bg-card">
          <div className="node-table" data-ping={ping || undefined} data-traffic="">
            <div className="node-table-header border-b px-4 py-2.5">
              <Blank className="h-4 w-16" />
            </div>
            {[0, 1, 2, 3].map((i) => (
              <div className="node-table-row border-b px-4 py-3 last:border-b-0" key={i}>
                {["node", "status", "cpu", "mem", "disk", "speed", "ping", "traffic", "billing"].map((cell) =>
                  (ping || cell !== "ping") && (
                    <div data-cell={cell} key={cell} className="flex h-12 w-full min-w-0 flex-col justify-center gap-2">
                      <Blank className="h-3 w-2/3" />
                      <Blank className="h-2 w-1/2" />
                    </div>
                  ),
                )}
              </div>
            ))}
          </div>
        </Card>
      ) : (
        <div aria-hidden className={CARD_GRID}>
          {[0, 1, 2, 3].map((i) => (
            <Card key={i} className="flex-col gap-3 bg-card p-4">
              <Blank className="h-5 w-3/5" />
              <Blank className="h-3 w-2/5" />
              <Blank className="h-36" />
              {ping && <Blank className="h-24" />}
              {price && <Blank className="h-4 w-1/2" />}
            </Card>
          ))}
        </div>
      )}
    </>
  )
}
