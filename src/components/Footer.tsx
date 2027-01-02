import { memo, useRef, type ReactNode, type Ref } from "react"
import { ChevronDown, ExternalLink, X } from "lucide-react"
import type { Config } from "@/lib/config"
import { t, type Lang } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { formatWorkerVersion, hasWorkerUpdate } from "@/lib/version"
import { releasesUrl, themeBuild as build, type ThemeRelease } from "@/lib/themeUpdate"

const hub = "https://github.com/huilang-me/CF-Server-Monitor/"
const theme = "https://github.com/Sa3ura/cfsm-theme-glyphscape"
const source = build.repository && `https://github.com/${build.repository}`
const link = "hover:text-foreground hover:underline underline-offset-4"

function VersionDetails({ title, trigger, className, children }: {
  title: string; trigger: ReactNode; className: string; children: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  return (
    <>
      <button type="button" aria-haspopup="dialog" className={cn("inline-flex cursor-pointer items-center gap-1 rounded-md focus-visible:ring-2 focus-visible:ring-ring", className)}
        onClick={() => dialog.current?.showModal()}>
        {trigger}
      </button>
      <dialog ref={dialog} aria-label={title} className="m-auto w-[min(22rem,calc(100%-2rem))] rounded-xl border bg-popover text-left text-sm text-foreground shadow-xl backdrop:bg-black/30"
        onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close() }}>
        <div className="p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-medium">{title}</h2>
            <button type="button" aria-label={t("关闭详情")} className="-m-2 cursor-pointer rounded-md p-2 text-muted-foreground hover:text-foreground"
              onClick={() => dialog.current?.close()}><X size={16} /></button>
          </div>
          {children}
        </div>
      </dialog>
    </>
  )
}

function DetailLink({ href, children }: { href: string; children: ReactNode }) {
  return <a className={cn(link, "inline-flex items-center gap-1")} href={href} target="_blank" rel="noreferrer">
    {children}<ExternalLink size={12} aria-hidden />
  </a>
}

export const Footer = memo(function Footer({ ref, layout, text, lang, version, latest, themeRelease }: {
  ref: Ref<HTMLElement>
  layout: Config["footer_layout"]
  text: string
  lang: Lang
  version?: string
  latest?: string | null
  themeRelease?: ThemeRelease
}) {
  const split = layout === "split"
  const current = formatWorkerVersion(version)
  const row = "flex flex-wrap items-center gap-x-2 gap-y-1"
  const details = "grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-muted-foreground [&_dd]:text-right [&_dd]:break-words [&_dd]:text-foreground"
  return (
    <footer ref={ref} data-layout={layout} className="mx-auto w-full max-w-[1320px] px-4 pb-10 text-center text-xs text-muted-foreground sm:px-6">
      {text.trim() && <p className="mb-4 [overflow-wrap:anywhere]">{text.trim()}</p>}
      {split ? <div className="mb-5 border-t" /> : (
        <div aria-hidden className="mb-3 flex items-center gap-4 before:flex-1 before:border-t after:flex-1 after:border-t">
          <svg width="30" height="16" viewBox="0 0 30 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
            <path d="M2 6q6-6 13-1t13 0M5 11q5-4 10 0t10-1" />
          </svg>
        </div>
      )}
      <div className={split ? "flex flex-col gap-4 text-left sm:flex-row sm:justify-between" : "space-y-1"}>
        <div className={cn(row, !split && "justify-center")}>
          <a className={link} href={hub} target="_blank" rel="noreferrer" title={current || "CF Server Monitor"}>
            Powered by CF-Server-Monitor
          </a>
          <div className={cn(row, split && "w-full", !split && "justify-center")}>
            {current && <span className="font-mono [overflow-wrap:anywhere]">{current}</span>}
            {hasWorkerUpdate(version, latest) && (
              <VersionDetails title={t("上游有更新")} className="bg-warn/10 px-2 py-1 text-warn hover:bg-warn/20"
                trigger={<><span className="size-1.5 rounded-full bg-current" />{t("上游有更新")}</>}>
                <dl className={details}>
                  <dt>{t("当前后端")}</dt><dd className="font-mono">{current}</dd>
                  <dt>{t("官方上游")}</dt><dd className="font-mono">{formatWorkerVersion(latest)}</dd>
                </dl>
                <div className="mt-4 border-t pt-3 text-xs">
                  <DetailLink href={hub + "commits/main/"}>{t("查看上游变更")}</DetailLink>
                </div>
              </VersionDetails>
            )}
          </div>
        </div>
        <div className={cn(row, split ? "sm:justify-end" : "justify-center")}>
          <a className={link} href={theme} target="_blank" rel="noreferrer">cfsm-theme-glyphscape</a>
          <VersionDetails title={t("主题版本")} className="py-1 font-mono hover:text-foreground"
            trigger={<>v{build.version}<ChevronDown size={12} aria-hidden /></>}>
            <dl className={details}>
              <dt>{t("主题版本")}</dt><dd className="font-mono">v{build.version}</dd>
              {build.commit && <><dt>{t("源码提交")}</dt><dd className="font-mono">{build.commit.slice(0, 7)}</dd></>}
              <dt>{t("发布渠道")}</dt><dd>{build.channel === "stable" ? t("正式版") : t("预发布版")}</dd>
              {build.sourceTime && <><dt>{t("源码时间")}</dt><dd>{new Date(build.sourceTime).toLocaleString(lang)}</dd></>}
            </dl>
            {source && <div className="mt-4 flex flex-wrap gap-4 border-t pt-3 text-xs">
              <DetailLink href={source + "/commit/" + build.commit}>{t("查看源码")}</DetailLink>
              <DetailLink href={source + "/commits/dist/"}>{t("构建记录")}</DetailLink>
            </div>}
          </VersionDetails>
          {themeRelease && (
            <VersionDetails title={t("主题有新版")} className="bg-warn/10 px-2 py-1 text-warn hover:bg-warn/20"
              trigger={<><span className="size-1.5 rounded-full bg-current" />{t("主题有新版")}</>}>
              <dl className={details}>
                <dt>{t("当前版本")}</dt><dd className="font-mono">v{build.version}</dd>
                <dt>{t("最新正式版")}</dt><dd className="font-mono">v{themeRelease.version}</dd>
                <dt>{t("发布日期")}</dt><dd>{new Date(themeRelease.publishedAt).toLocaleDateString(lang)}</dd>
              </dl>
              <div className="mt-4 space-y-2 border-t pt-3 text-xs">
                <p className="leading-relaxed text-muted-foreground">{t("可前往主题商店选择对应构建，或查看正式版安装说明。")}</p>
                <DetailLink href={releasesUrl + "/tag/v" + themeRelease.version}>{t("查看更新说明")}</DetailLink>
              </div>
            </VersionDetails>
          )}
          <span className={cn("whitespace-nowrap", split && "w-full sm:text-right")}>
            {!split && <span aria-hidden className="mr-2 opacity-50 max-sm:hidden">·</span>}
            {t("基于")} <a className={link} href="https://github.com/Ethan2258/monitor-theme-Glyphscape" target="_blank" rel="noreferrer">Glyphscape</a>
          </span>
        </div>
      </div>
    </footer>
  )
})
