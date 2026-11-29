# 字景 · cfsm-theme-glyphscape

为 **[CF-Server-Monitor](https://github.com/huilang-me/CF-Server-Monitor/)** 移植的「字景 · Glyphscape」状态页主题：保留页首可切换的 **锦鲤池塘** / **幽灵鬼域** 双字符场景、点阵地球仪、首页多样式三网延迟展示（色块 / 折线 / 数值）、双币种成本折算与详情页历史图表，并面向 CF-Server-Monitor 公开接口与 D1 配额策略完成原生重构。

## 界面预览

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/home-pond-light.png" alt="锦鲤池塘 · 浅色总览" /><br />
      <sub><b>锦鲤池塘（浅色）</b> — 页首总览、点阵地球仪与节点网格</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/home-wraith-dark.png" alt="幽灵鬼域 · 深色主页延迟曲线" /><br />
      <sub><b>幽灵鬼域（深色）</b> — 幽灵背景与首页三网延迟折线</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/settings-panel.png" alt="显示偏好设置面板" /><br />
      <sub><b>显示偏好面板</b> — 支持访客本地调节与管理员全站默认保存</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/node-detail.png" alt="节点详情与网络延迟图表" /><br />
      <sub><b>节点详情页</b> — 多探针延迟折线、削峰与时间窗口缩放</sub>
    </td>
  </tr>
</table>

## 特性亮点

- **双字符场景与丝滑配色切换**：支持「锦鲤池塘（暖纸 / 暖墨）」「幽灵鬼域（阴天 / 长夜）」与「关闭」，管理员可在设置菜单指定全站默认场景；切换场景或深浅色时采用 View Transition 淡出与字符水波漪效果。
- **首页延迟多样式与零额外历史轮询**：支持 **色块**（20 格延迟条）、**曲线**（多线路迷你 SVG 折线图）与 **数值** 三种首页展示样式；后端开启「三网详情」时首屏直接渲染近 2 小时窗口，关闭时在前端内存通过 WebSocket `batchUpdate` 实时累积绘制，绝不从首页轮询 `/api/history/all`。
- **无三网卡片灵活排版 & 总览最高指标**：
  - 未配置三网探针的节点卡片支持 **紧凑**（自然收口无空洞）、**补位**（展示 IPv4/6、Swap、内核、连接/处理器信息）与 **占位** 三种对齐模式。
  - 页首状态栏支持配置展示 **CPU / 内存 / 带宽（上行、下行分列）** 最高节点。
- **后台设置深度联动**：同步管理端上传的站点 Logo / Favicon、默认配色、语言、隐藏节点分组开关，以及完整支持 1 秒节流 WS 实时推送、`visibilitychange` 省流休眠和 4 种访问鉴权组合（`is_public × turnstile_enabled`）。
- **双币种成本与交互式点阵地球仪**：按国家/地区聚合节点并高亮在线/离线状态，支持月均支出与剩余价值（`CNY / USD`）折算及详情页历史曲线交互。

## 安装到 CF-Server-Monitor

### 方式一：后台自定义主题 URL（同源部署）

1. 在 CF-Server-Monitor 管理后台 `/admin#/admin` → **外观设置 → 自定义主题 URL** 填入：
   ```text
   https://github.com/Sa3ura/cfsm-theme-glyphscape/tree/dist
   ```
   > 如需立即绕过 Cloudflare Worker 1 小时分支缓存，可使用每次构建生成的完整 `dist` 分支 commit SHA URL。
2. 如你 Fork 本仓库二次开发，推送到 `main` / `master` 后会自动触发 `.github/workflows/build.yml` 构建并追加提交到 `dist` 分支（需在仓库 **Settings → Actions → General → Workflow permissions** 开启 **Read and write permissions**）。

### 方式二：GitHub Pages 纯静态跨域部署

1. 在 GitHub 仓库 **Settings → Pages** 中将托管分支设为 **`dist`**。
2. 在仓库 **Settings → Secrets and variables → Actions** 中配置 Secrets：
   - `API_BASE`：你的 Worker origin（多站点逗号分隔，不含尾部 `/`）
   - `TITLE` / `BACKGROUND_IMAGE` / `CSP_API` / `CSP_STATIC`（选填）
3. 在每个源站 Cloudflare Worker 的环境变量中添加 `CORS_ALLOWED_ORIGINS`（纯 origin、逗号分隔）。

## 本地开发与验证

```bash
npm install
npm run dev          # 本地开发（/api、/flags、/os-icons 代理至 VITE_DEV_PROXY_TARGET）
npm run typecheck    # TypeScript 类型检查
npm test             # 单元测试与合规校验
npm run build        # 生产构建（dist/ 仅含 index.html 与 assets/）
npm run validate:dist
```

## 开源致谢

- 后端平台：[huilang-me/CF-Server-Monitor](https://github.com/huilang-me/CF-Server-Monitor/)
- 原主题设计与地球仪：[Ethan2258/monitor-theme-Glyphscape](https://github.com/Ethan2258/monitor-theme-Glyphscape)（MIT License）
- 锦鲤池塘引擎：[stqfdyr/ascii-pond](https://github.com/stqfdyr/ascii-pond)（MIT License）
- 幽灵鬼域引擎：[Ethan2258/ascii-ghost](https://github.com/Ethan2258/ascii-ghost)（MIT License）
