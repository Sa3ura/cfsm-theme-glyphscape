import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const distDir = path.join(rootDir, 'dist')

function loadDotEnv() {
  const envPath = path.join(rootDir, '.env')
  if (!fs.existsSync(envPath)) return
  const content = fs.readFileSync(envPath, 'utf8')
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eqIdx = trimmed.indexOf('=')
    if (eqIdx === -1) continue
    const key = trimmed.slice(0, eqIdx).trim()
    let val = trimmed.slice(eqIdx + 1).trim()
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1)
    }
    if (!(key in process.env)) {
      process.env[key] = val
    }
  }
}

function escapeHtmlAttr(val) {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function escapeHtmlText(val) {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function normalizeOrigins(raw) {
  return String(raw || '')
    .split(',')
    .map(s => s.trim().replace(/\/+$/, ''))
    .filter(Boolean)
    .join(',')
}

loadDotEnv()

const apiBase = normalizeOrigins(process.env.API_BASE || '')
const title = String(process.env.TITLE || '').trim()
const backgroundImage = String(process.env.BACKGROUND_IMAGE || '').trim()
const cspApi = normalizeOrigins(process.env.CSP_API || '')
const cspStatic = normalizeOrigins(process.env.CSP_STATIC || '')

if (fs.existsSync(distDir)) {
  fs.rmSync(distDir, { recursive: true, force: true })
}

execSync('npx vite build', { cwd: rootDir, stdio: 'inherit' })

const indexPath = path.join(distDir, 'index.html')
if (!fs.existsSync(indexPath)) {
  throw new Error('dist/index.html not found after vite build')
}

let html = fs.readFileSync(indexPath, 'utf8')

if (title) {
  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtmlText(title)}</title>`)
}

const headInjections = []
if (apiBase) {
  headInjections.push(`    <meta name="apiBase" content="${escapeHtmlAttr(apiBase)}" />`)
}
if (cspApi) {
  headInjections.push(`    <meta name="cspApi" content="${escapeHtmlAttr(cspApi)}" />`)
}
if (cspStatic) {
  headInjections.push(`    <meta name="cspStatic" content="${escapeHtmlAttr(cspStatic)}" />`)
}
if (backgroundImage) {
  const safeUrl = backgroundImage.replace(/"/g, '\\"')
  headInjections.push(
    `    <style>body{background-image:url("${safeUrl}");background-size:cover;background-position:center;background-attachment:fixed;}</style>`
  )
}

if (headInjections.length > 0) {
  html = html.replace('</head>', `${headInjections.join('\n')}\n  </head>`)
}

fs.writeFileSync(indexPath, html, 'utf8')
console.log('Static GitHub Pages build complete:', { apiBase: apiBase || '(same-origin)', title: title || '(default)' })
