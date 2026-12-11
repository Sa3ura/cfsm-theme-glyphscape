import { StrictMode } from "react"
import { createRoot } from "react-dom/client"

import "@fontsource-variable/geist-mono/wght.css"

import App from "./App.tsx"
import "./index.css"
import { FALLBACK_ICON_ATTR, sceneIcon, sceneOff } from "./lib/sceneIcons.ts"
import { getInitialInjectedLogo } from "./lib/siteLogo.ts"

getInitialInjectedLogo()

// Apply initial palette & scene class synchronously before first paint (CSP-safe replacement for external boot.js)
;(function bootstrapPalette() {
  try {
    const root = document.documentElement
    const theme = localStorage.getItem("theme")
    const siteMode = localStorage.getItem("glyphscape:mode")
    const sysDark = typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches
    const dark = theme ? theme === "dark" : siteMode === "dark" || (siteMode !== "light" && sysDark)
    if (dark) root.classList.add("dark")

    const pondOff = localStorage.getItem("glyphscape:pond") === "off"
    const pickedScene = localStorage.getItem("glyphscape:scene")
    const siteScene = localStorage.getItem("glyphscape:scene-site")
    const scene = pickedScene === "pond" || pickedScene === "wraith" ? pickedScene : siteScene
    // As App reads it while the site's config is on its way.
    const off = sceneOff(!pondOff, true, true, siteScene)
    if (!off && scene === "wraith") root.classList.add("wraith")

    // The page arrives with the koi icon; a remembered scene has its own from the start.
    const icon = document.querySelector(`link[${FALLBACK_ICON_ATTR}="1"]`)
    if (icon) icon.setAttribute("href", sceneIcon(off ? "off" : scene))
  } catch {
    // ignore restricted storage
  }
})()

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
