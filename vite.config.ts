import path from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { FALLBACK_ICON_ATTR, KOI_ICON } from './src/lib/sceneIcons'
import { readBuildInfo } from './scripts/build-info.mjs'

const devProxyTarget = process.env.VITE_DEV_PROXY_TARGET || 'https://localhost:8787'

/**
 * Declares the theme's icon in the page itself. Without one, a browser asks
 * /favicon.ico on its own before the app runs, and behind Cloudflare Access that
 * can come back as the sign-in page's icon. The mark keeps it from being read as
 * the admin's favicon, which the hub writes over it.
 */
const defaultIcon = (): Plugin => ({
  name: 'glyphscape-default-icon',
  transformIndexHtml: () => [
    { tag: 'link', attrs: { rel: 'icon', href: KOI_ICON, [FALLBACK_ICON_ATTR]: '1' }, injectTo: 'head' },
  ],
})

export default defineConfig({
  base: './',
  define: { __GLYPHSCAPE_BUILD__: JSON.stringify(readBuildInfo(__dirname)) },
  publicDir: false,
  plugins: [react(), tailwindcss(), defaultIcon()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src')
    }
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    emptyOutDir: true,
    sourcemap: false,
    chunkSizeWarningLimit: 900
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: devProxyTarget,
        changeOrigin: true,
        secure: false,
        ws: true
      },
      '/flags': {
        target: devProxyTarget,
        changeOrigin: true,
        secure: false
      },
      '/os-icons': {
        target: devProxyTarget,
        changeOrigin: true,
        secure: false
      }
    }
  }
})
