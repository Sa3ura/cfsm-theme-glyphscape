# Glyphscape · cfsm-theme-glyphscape

[简体中文](README.md) | [繁體中文](README.zh-TW.md) | **English**

![Glyphscape cover](docs/screenshots/cover.jpg)

Glyphscape is a status page theme for [CF-Server-Monitor](https://github.com/huilang-me/CF-Server-Monitor). The globe and node cards show availability, live transfer rates, latency and costs. Open a node to explore resource history, or select its latency panel to jump straight to the network chart.

## Quick start

In the CF-Server-Monitor admin panel, open **Appearance → Custom theme URL**, paste the following URL and save. Your existing Worker serves the theme without a local build.

```text
https://github.com/Sa3ura/cfsm-theme-glyphscape/tree/dist
```

- **Follow updates** with the `dist` branch URL above. Branch content can stay cached for about an hour.
- **Pin a build or roll back** by choosing a build from the [dist commit history](https://github.com/Sa3ura/cfsm-theme-glyphscape/commits/dist/). Replace the final `dist` in the URL with the full 40-character commit SHA. Choose a commit from the build branch. The `main` branch contains source code.

Open the homepage and check that nodes appear and transfer rates change as reports arrive. If you see an older version or a script returns 404, see Troubleshooting below.

## Screenshots

### Desktop

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/home-pond-light-overview.png" alt="Koi pond, light overview and node cards" /><br />
      <sub><b>Koi pond (light)</b>: live speed curve, dot-matrix globe and node cards with return routes, unlock badges, latency blocks and live-traffic fill</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/home-wraith-dark.png" alt="Ghost realm, dark homepage and latency charts" /><br />
      <sub><b>Ghost realm (dark)</b>: ghost backdrop, dark globe and homepage latency charts</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/settings-panel.png" alt="Display settings panel" /><br />
      <sub><b>Display settings</b>: language, probe ordering, no-latency modes and admin site-wide defaults</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/node-detail.png" alt="Node detail and resource charts" /><br />
      <sub><b>Node detail (Resources)</b>: uptime strip, CPU/memory and mirrored upload/download rate chart</sub>
    </td>
  </tr>
</table>

### Mobile

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/screenshots/mobile-pond-light.png" alt="Mobile light overview and scrollable region bar" /><br />
      <sub><b>Mobile overview (light)</b>: compact hero, live curve and swipeable region bar</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/mobile-wraith-dark.png" alt="Mobile dark cards and blurred offline card" /><br />
      <sub><b>Mobile cards &amp; offline state (dark)</b>: latency chart card and blurred offline overlay</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/mobile-node-detail.png" alt="Mobile node detail and latency chart" /><br />
      <sub><b>Mobile node detail (Latency)</b>: narrow-screen range picker, spike trimming and route legend</sub>
    </td>
  </tr>
</table>

## Homepage and node details

| Area | What you can do |
| --- | --- |
| Overview | Check online counts, offline and traffic alerts, live rates and monthly spend. Select a region to filter nodes. Swipe the region row on phones to see more. |
| Nodes | Switch between cards and a list, search, group and sort. Available sorts reflect the visible nodes and site settings. Copy a node link or open it in a new tab. |
| Offline cards | Metrics, transfer totals, service badges, routes and fees are blurred. The node name, downtime and last report stay readable. Nodes awaiting a first report have a separate message. |
| Latency | Choose 20-slot blocks, charts or values, arrange probes in one or two columns and reorder them. For nodes without probes, choose Auto, Tight, Fill or Ghost. Fill shows the node’s live traffic chart. |
| Resources | Upload appears above the zero line and download below. Charts show averages, peaks and gaps in reporting. Long names and rates wrap on narrow screens. |

### Live data and history

The homepage uses snapshots and WebSocket updates. **It never requests `/api/history/all`.** The speed chart grows from the first valid reading in the current page session, then rolls over the latest 10 minutes. Missing readings leave gaps, while measured zeros remain visible. A single node’s detail feed never substitutes for the whole fleet.

- **Homepage latency** uses the snapshot window when “Show Node Details on Home” is enabled. Otherwise, samples accumulate in memory from the live feed and start over on reload.
- **Detail charts** fetch history when you open a node, change the range or retry. WebSocket samples extend the 10-minute, 30-minute and 1-hour views. Ranges of 6 hours or more show server-side aggregates.
- **Connectivity** pauses when the tab is hidden. Returning refreshes the snapshot and reconnects. Nodes normally go offline after five minutes without reports. Use **Reconnect** after a disconnect or **Resume live** after the site’s session limit.

### Preferences and costs

Use the top-right buttons to switch between Light, Dark or System color modes and quickly toggle scenes. Open **Theme settings** to choose the koi pond, ghost realm or no scene, and adjust the globe, groups, search, sorting, latency style and probe order, and the CPU, memory or bandwidth highlight. The interface supports English, Simplified Chinese and Traditional Chinese. Visitor preferences stay in the current browser. Admins can choose **Save as site defaults**. Visitors can choose **Reset local** to restore those defaults.

The theme uses the site logo, favicon, default colors and language from the admin panel. It supports public and sign-in access with optional Turnstile verification. Ctrl-click, ⌘-click, Shift-click or middle-click a node to open its details in a new tab.

- **Monthly spend** converts recurring charges to monthly amounts in CNY or USD. Free plans and one-off purchases are excluded. Live exchange rates come from open.er-api.com and Frankfurter, with cached or built-in rates as a fallback.
- **Remaining value** uses the current price, billing cycle and days left. Visitors need both prices and expiry dates to be public. Admin access is evaluated per site in multi-site views. Traffic reset dates use UTC.

### Optional return routes and service availability

The [Sa3ura/CF-Server-Monitor fork](https://github.com/Sa3ura/CF-Server-Monitor) supplies these fields. The theme hides the corresponding sections when data is absent.

- **Return routes** reported by `route-check.sh` show carrier labels such as CN2 GIA, 9929 and CMIN2 for China Telecom, China Unicom and China Mobile. Per-node probe names fall back to site defaults.
- **Streaming and AI access** comes from `unlock-check.sh`. Cards show the better IPv4 or IPv6 result for services such as NF, D+, YT, GPT, Claude, Gemini and TikTok. Details list each protocol separately. Green means available, yellow means limited, gray strikethrough means unavailable and a dashed border means the check failed. Results older than seven days are flagged. Enable public display of unlock results for anonymous visitors.

## Troubleshooting

**Still seeing the old theme, a blank page or a script 404 after an update?**

Check that the [build workflow](https://github.com/Sa3ura/cfsm-theme-glyphscape/actions/workflows/build.yml) published to `dist`. Worker instances may briefly use different settings after a URL change. Wait two to three minutes and hard-refresh. If the issue persists, check the failed `/assets/` filename in the browser’s Network panel against the selected build. Record the request time, HTTP status and `CF-Ray`. You can pin the previous working `dist` commit if needed.

**Why are prices, expiry dates or traffic missing?**

Check the admin panel’s display options for prices, expiry dates and traffic quotas, then **Show prices and remaining** and **Show monthly spend** in Theme settings. Blank prices are hidden. Both `-1` and `0` mean free.

## Build and deploy your own copy

### GitHub Pages and multiple sites

1. Fork this repository. Under **Settings → Secrets and variables → Actions**, set `API_BASE` to one or more comma-separated Worker origins, for example `https://monitor.example.com,https://monitor2.example.com`. Omit paths and trailing slashes. Optional secrets are `TITLE`, `BACKGROUND_IMAGE`, `CSP_API` and `CSP_STATIC`.
2. Add the static site’s origin to `CORS_ALLOWED_ORIGINS` on every Worker. For a site at `https://example.github.io/monitor/`, use `https://example.github.io`.
3. Allow Actions to write repository contents. Push to `main` or `master`, or run the [build workflow](.github/workflows/build.yml) manually. Once `dist` exists, select its root directory under **Settings → Pages**.

### Local development

Use Node.js 22 to match CI. Set `VITE_DEV_PROXY_TARGET` to a test Worker. It defaults to `https://localhost:8787`. The dev server proxies `/api` (including WebSocket), `/flags` and `/os-icons`.

```bash
npm ci
npm run dev
```

Run these checks from the repository root before publishing.

```bash
npm run typecheck
npm test
npm run build
npm run validate:dist
```

For a cross-origin static build, replace `npm run build` with `npm run build:github-page`. Output consists of `index.html` and `assets/`. If Node.js 25 or later shadows the test environment’s `localStorage`, set `NODE_OPTIONS` to `--no-experimental-webstorage` before testing.

## Credits

- Backend: [huilang-me/CF-Server-Monitor](https://github.com/huilang-me/CF-Server-Monitor/)
- Original theme design and globe: [Ethan2258/monitor-theme-Glyphscape](https://github.com/Ethan2258/monitor-theme-Glyphscape) (MIT License)
- Koi pond engine: [stqfdyr/ascii-pond](https://github.com/stqfdyr/ascii-pond) (MIT License)
- Ghost realm engine: [Ethan2258/ascii-ghost](https://github.com/Ethan2258/ascii-ghost) (MIT License)

[MIT license](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md)
