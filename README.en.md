# Glyphscape · cfsm-theme-glyphscape

[简体中文](README.md) | [繁體中文](README.zh-TW.md) | **English**

A port of the Glyphscape status-page theme to **[CF-Server-Monitor](https://github.com/huilang-me/CF-Server-Monitor/)**. It keeps the header's switchable **koi pond** and **ghost realm** ASCII scenes, the dot-matrix globe, homepage latency in several styles (blocks, chart, values), cost in two currencies and history charts on the detail page, and is rebuilt around CF-Server-Monitor's public API and D1 quota rules.

## Screenshots

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/home-pond-light.png" alt="Koi pond, light overview" /><br />
      <sub><b>Koi pond (light)</b>: header overview, dot-matrix globe and node grid</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/home-wraith-dark.png" alt="Ghost realm, dark homepage latency charts" /><br />
      <sub><b>Ghost realm (dark)</b>: ghost backdrop and homepage latency charts</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/settings-panel.png" alt="Display settings panel" /><br />
      <sub><b>Display settings</b>: visitors adjust their own view, admins save site-wide defaults</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/node-detail.png" alt="Node detail and latency charts" /><br />
      <sub><b>Node detail</b>: per-probe latency lines, spike trimming and zoomable time windows</sub>
    </td>
  </tr>
</table>

## Features

- **Two ASCII scenes and smooth theme switching**: koi pond (warm paper / warm ink), ghost realm (overcast / long night) or off. Admins can set the site-wide default scene from the settings menu. Switching scene or light/dark mode uses a View Transition fade and a ripple across the characters.
- **Homepage latency in several styles, with no extra history polling**:
  - **Blocks** (a 20-slot latency bar), **Chart** (a mini SVG line per route) or **Values**, laid out in **1 col** or **2 col** (a 2×2 grid). Route types such as CN2 GIA, 9929 and CMIN2 are shown as badges; when the backend also reports outbound routes and they differ from the return routes, each is marked Out / Ret.
  - With "Show Node Details on Home" on in the admin panel, the first paint shows the last 2 hours. With it off, the lines build up in memory from WebSocket `batchUpdate` pushes. The homepage never polls `/api/history/all`.
- **Cards without latency probes**: **Auto** (default: Fill when some node shows latency, otherwise Tight), **Tight** (the card closes up), **Fill** (draws the node's own live upload/download chart instead) or **Ghost** (an empty skeleton in the current style).
- **Offline cards**: an offline node's figures are blurred into a skeleton, with "Offline N min" and the time it was last seen on top. Nodes not yet connected are marked separately.
- **Card and table views**. The header can show the node with the highest **CPU, memory or bandwidth**.
- **Three UI languages**: Simplified Chinese, Traditional Chinese and English. The language follows, in order, the one the visitor picked in the admin panel (the two stay in sync), the site's default language and the browser. The admin panel's Japanese, Indonesian, French and Spanish show in English for now.
- **Follows the admin settings**: the site logo and favicon uploaded in the admin panel, the default color scheme and language, and the price, expiration and traffic quota switches under "Display Options". Supports the 1-second throttled WebSocket stream, pausing on `visibilitychange`, and all four access combinations (`is_public × turnstile_enabled`).
- **Cost in two currencies and an interactive dot-matrix globe**:
  - Nodes are grouped by country or region, with online and offline states highlighted.
  - Monthly spend and remaining value are converted to `CNY` and `USD`. Every currency symbol the admin panel offers (`$`, `¥`, `€`, `A$`, `¥JPY`, `₩`…) and every billing cycle from monthly to five years is recognised.
  - Rates update daily, first from the sources the hub's CSP allows by default (open.er-api.com, Frankfurter), at most once an hour; when every source fails, built-in rates are used.

## Install on CF-Server-Monitor

### Option 1: custom theme URL in the admin panel (same origin)

1. In the CF-Server-Monitor admin panel, `/admin#/admin` → **Appearance → Custom Theme URL**, enter:
   ```text
   https://github.com/Sa3ura/cfsm-theme-glyphscape/tree/dist
   ```
   > The Worker caches a branch URL for 1 hour. To pick up a new build at once, use the `dist` commit SHA URL each build creates (`https://github.com/Sa3ura/cfsm-theme-glyphscape/tree/<commit SHA>`).
2. If you fork this repository, pushing to `main` or `master` runs `.github/workflows/build.yml`, which builds and commits to the `dist` branch. Enable **Read and write permissions** under **Settings → Actions → General → Workflow permissions** first.

### Option 2: static hosting on GitHub Pages (cross-origin)

1. Under **Settings → Pages**, set the source branch to **`dist`**.
2. Under **Settings → Secrets and variables → Actions**, add these secrets:
   - `API_BASE`: your Worker origin (several sites comma-separated, no trailing `/`)
   - `TITLE` / `BACKGROUND_IMAGE` / `CSP_API` / `CSP_STATIC` (optional)
3. On each source site's Cloudflare Worker, add the environment variable `CORS_ALLOWED_ORIGINS` (bare origins, comma-separated).

## FAQ

- **I set a price in the admin panel, but the homepage shows no price, expiration or traffic.**
  Check that "Show Price", "Show Expiration" and "Show Traffic Quota" are on under **Settings → Display Options** in the admin panel; this theme and the hub's own frontend both follow them. Then check "Show prices and remaining" in the theme's settings panel. A node with no price shows none; a price of `-1` or `0` shows as "Free".
- **I changed a setting in the admin panel, but the homepage did not change.**
  The hub caches the server list for about 2 minutes. Reload a little later.
- **I still see the old theme after an update.**
  The Worker caches a branch URL for 1 hour. A commit SHA URL takes effect at once.
- **The homepage latency lines start over after a reload.**
  With "Show Node Details on Home" off in the admin panel, homepage latency builds up only in the open page's memory. Turn it on to show the last 2 hours on first paint.

## Local development

```bash
npm install
npm run dev          # dev server; /api, /flags and /os-icons proxy to VITE_DEV_PROXY_TARGET
npm run typecheck    # TypeScript type check
npm test             # unit and compliance tests
npm run build        # production build (dist/ holds only index.html and assets/)
npm run validate:dist
```

> On Node 25 and later, the built-in `localStorage` breaks the tests. Run them with `NODE_OPTIONS=--no-experimental-webstorage npm test` (CI uses Node 22 and is unaffected).

## Credits

- Backend: [huilang-me/CF-Server-Monitor](https://github.com/huilang-me/CF-Server-Monitor/)
- Original theme design and globe: [Ethan2258/monitor-theme-Glyphscape](https://github.com/Ethan2258/monitor-theme-Glyphscape) (MIT License)
- Koi pond engine: [stqfdyr/ascii-pond](https://github.com/stqfdyr/ascii-pond) (MIT License)
- Ghost realm engine: [Ethan2258/ascii-ghost](https://github.com/Ethan2258/ascii-ghost) (MIT License)
