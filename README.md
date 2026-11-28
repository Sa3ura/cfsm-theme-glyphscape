# 字景 · cfsm-theme-glyphscape

为 **[CF-Server-Monitor](https://github.com/huilang-me/CF-Server-Monitor/)** 移植的「字景 · Glyphscape」状态页主题：保留页首可切换的 **锦鲤池塘** / **幽灵鬼域** 双字符场景、点阵地球仪、三网延迟色块条、双币种成本折算与详情页历史图表，并面向 CF-Server-Monitor 公开接口与 D1 配额策略完成原生重构。

## 特性亮点

- **双字符场景与丝滑配色切换**：支持「锦鲤池塘（暖纸 / 暖墨）」与「幽灵鬼域（阴天 / 长夜）」及一键收起；切换场景或深浅色时采用 View Transition 淡出与字符水波漪效果。
- **交互式点阵地球仪**：按国家/地区展示在线/离线脉动珠子，支持拖拽旋转及点击国家芯片筛选节点。
- **三网延迟色块与零额外历史轮询**：卡片底部的 20 格延迟条与丢包率严格消费 `/api/servers` 随包下发的 2 小时滑动窗口及 WS `batchUpdate` 增量更新，绝不从首页逐台拉取历史。
- **双币种成本与剩余价值**：支持总览月均支出、剩余价值与详情页折算（`CNY / USD`），可选从公共汇率接口按需刷新每日参考汇率。
- **严格保护 D1 额度**：
  - 仅调用 `/api/config`、`/api/servers`、`/api/server`、`/api/history/all`、`/api/ws`、`/api/theme_options`；
  - 零 `setInterval` REST 轮询，WS 实时推送 1 秒节流与增量合并，监听 `visibilitychange` 后台断连、回切补一次快照；遵守 `frontend_ws_timeout_minutes`；
  - 完整适配「公开/私有 × Turnstile 开/关」四种鉴权场景，管理入口直链 `/admin#/admin`；支持管理员通过页头设置弹窗保存 `POST /api/theme_options`。

## 安装到 CF-Server-Monitor

### 方式一：后台自定义主题 URL（同源部署）

1. 将本仓库推送到你的 GitHub（仓库内置 `.github/workflows/build.yml`，推送到 `main` / `master` 会自动构建并追加提交到 `dist` 分支，保留原 commit 说明）。
2. 在 GitHub 仓库的 **Settings → Actions → General → Workflow permissions** 开启 **Read and write permissions**（`contents: write`）。
3. 在 CF-Server-Monitor 管理后台 `/admin#/admin` → **外观设置 → 自定义主题 URL** 填入：
   ```text
   https://github.com/Sa3ura/cfsm-theme-glyphscape/tree/dist
   ```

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
- 锦鲤池塘引擎：[stqfdyr/ascii-pond](https://github.com/stqfdyr/ascii-pond)
- 幽灵鬼域引擎：[Ethan2258/ascii-ghost](https://github.com/Ethan2258/ascii-ghost)
