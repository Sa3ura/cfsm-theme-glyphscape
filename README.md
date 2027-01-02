# 字景 · cfsm-theme-glyphscape

**简体中文** | [繁體中文](README.zh-TW.md) | [English](README.en.md)

![字景 · Glyphscape 封面](docs/screenshots/cover.jpg)

字景是适用于 [CF-Server-Monitor](https://github.com/huilang-me/CF-Server-Monitor) 的状态页主题。首页用点阵地球仪和节点卡片展示在线状态、实时网速、延迟与费用。点击节点可查看资源历史，点击延迟区域可直接查看网络延迟图。

## 快速安装

### 从主题商店安装（推荐）

在管理后台打开 [主题商店](https://github.com/huilang-me/CFSM-Theme-Store)，找到 **字景 · Glyphscape**，点击「加载版本」，选择构建并预览，确认后应用。商店从 `dist` 分支读取最近的构建，应用后固定到所选提交。升级时需重新选择构建。

### 手动安装

在 CF-Server-Monitor 管理后台进入 **主题商店 → 自定义主题 URL**，粘贴以下地址，点击「应用自定义」。使用现有的 Worker 即可，无需自行构建。

```text
https://github.com/Sa3ura/cfsm-theme-glyphscape/tree/dist
```

| 安装方式 | 更新方式 |
|---|---|
| 主题商店 | 固定到所选构建，手动选择新构建升级 |
| 上面的 `dist` 地址 | 跟随最新构建，分支内容可能缓存约 1 小时 |
| 固定提交 SHA | 始终使用指定构建，适合稳定运行和回退 |
| Release 成品包 | 下载指定正式版，自行部署和升级 |

在 [Releases](https://github.com/Sa3ura/cfsm-theme-glyphscape/releases) 查看正式版的固定安装地址或下载成品包。也可从 [dist 提交记录](https://github.com/Sa3ura/cfsm-theme-glyphscape/commits/dist/) 复制目标构建的完整 40 位提交 SHA，替换上方地址末尾的 `dist`。`main` 分支和版本标签存放源码，不能直接用作主题地址。

保存后打开站点首页，确认节点出现、网速随上报更新。切换版本后若遇到旧页面或脚本 404，请看下方「常见问题」。

## 界面预览

### 桌面端

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/home-pond-light-overview.png" alt="锦鲤池塘 · 浅色总览与节点卡片" /><br />
      <sub><b>锦鲤池塘（浅色）</b> — 页首实时网速曲线、点阵地球仪与节点卡片（回程徽标、解锁标签、色块延迟与补位流量图）</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/home-wraith-dark.png" alt="幽灵鬼域 · 深色主页与延迟曲线" /><br />
      <sub><b>幽灵鬼域（深色）</b> — 幽灵背景、暗色地球仪与首页三网延迟折线</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/settings-panel.png" alt="显示偏好设置面板" /><br />
      <sub><b>显示偏好面板</b> — 界面语言、线路排序、无三网卡片模式与管理员全站默认保存</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/node-detail.png" alt="节点详情与资源监控图表" /><br />
      <sub><b>节点详情页（资源）</b> — 在线率条、CPU / 内存与上下行镜像网络速率图</sub>
    </td>
  </tr>
</table>

### 移动端

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/screenshots/mobile-pond-light.png" alt="移动端浅色总览与可滑动地区栏" /><br />
      <sub><b>移动端总览（浅色）</b> — 紧凑页首、实时曲线与可横向滑动的地区栏</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/mobile-wraith-dark.png" alt="移动端深色卡片与离线模糊遮罩" /><br />
      <sub><b>移动端卡片与离线态（深色）</b> — 延迟折线卡片与离线节点模糊展示</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/mobile-node-detail.png" alt="移动端节点详情与网络延迟图" /><br />
      <sub><b>移动端详情页（网络延迟）</b> — 窄屏时段切换、削峰与回程徽标图例</sub>
    </td>
  </tr>
</table>

## 首页与节点详情

| 区域 | 使用方式 |
| --- | --- |
| 总览 | 查看在线数、离线与流量预警、实时上下行和月均支出。点击地区可筛选节点，手机上可横向滑动地区栏。 |
| 节点 | 支持卡片和列表、分组、搜索和排序。可用排序项随当前节点和站点显示设置变化。节点名称可复制链接或在新标签页打开。 |
| 离线卡片 | 资源、网速、累计流量、解锁标签、线路和费用一同模糊。名称、离线时长与最后上报时间保持清晰，尚未上报的节点单独提示。 |
| 网络延迟 | 可选 20 格色块、曲线或数值，支持单列、双列及探针排序。没有探针时可选自动、紧凑、补位或占位，补位会绘制该节点的实时网速。 |
| 资源详情 | 上行绘在零线上方，下行绘在下方。可查看均值、峰值和上报中断，窄屏下节点名称与速率可换行。 |

### 实时数据与历史窗口

首页通过节点快照和 WebSocket 更新，**不会请求 `/api/history/all`**。网速图从本次打开页面后的有效样本开始，满 10 分钟后按最近 10 分钟滚动。未上报的方向显示为缺失，实测的 `0` 会保留。进入单节点详情期间，首页不会把该节点的网速当作全站总量。

- **首页延迟**　后台开启「首页显示节点详情」时，首屏可使用快照附带的延迟窗口。关闭时使用当前页面收到的实时样本，刷新后重新累积。
- **详情图表**　打开节点、切换时段或手动重试时读取历史。10 分钟、30 分钟、1 小时视图用 WebSocket 接续更新，6 小时及以上视图显示后端聚合数据。
- **连接状态**　页面进入后台时暂停实时连接，返回后刷新快照并重连。节点停止上报约 5 分钟后判定离线。若页面提示连接断开，可点「立即重连」。达到站点会话上限后可点「恢复实时推送」。

### 主题设置与费用

右上角按钮可切换浅色、深色或跟随系统，也可快速切换场景。打开 **主题设置** 可进一步切换锦鲤池塘、幽灵鬼域或关闭场景，调整点阵地球仪、分组、搜索与排序、延迟样式与探针顺序，以及总览中的 CPU、内存或带宽峰值。支持简体中文、繁體中文和 English。访客偏好保存在当前浏览器，管理员可「保存为全站默认设置」，访客可用「重置本地」恢复站点默认值。

**底栏布局**默认居中双行，可在显示偏好中切换为左右分栏，窄屏下分栏会改为上下排列。自定义页脚文字保留在版本信息上方。点击主题版本号可查看发布渠道和可用的源码提交信息。固定安装或回退时仍需使用 `dist` 分支的提交 SHA。

底栏从现有站点配置读取后端版本，不额外请求版本接口。首站管理员在官方版本号更高时可以查看上游变更，自用分支是否需要合并请以实际代码为准。若首站配置不可用，底栏可显示备用站点的公开版本，但不会借用备用站点权限提示更新或保存全站设置。其他标签页切换登录凭证或保存返回 401、403 后，请在重新登录或验证后刷新页面，以重新确认管理权限。

主题正式版本取自 `package.json`，发布时同步更新 `package-lock.json`。修复、兼容性功能和不兼容变更分别递增补丁号、次版本号和主版本号。重复构建不自动升版。源码时间取自 Git 提交。无 Git 信息、无法确认工作区状态或本地构建源码存在未提交改动时，只显示主题版本和发布渠道，省略提交、时间及对应链接。

主题沿用后台设置的站点 Logo、浏览器图标、默认配色与语言，支持公开访问、登录访问及 Turnstile 验证。按住 Ctrl / ⌘ / Shift 点击节点，或用鼠标中键打开，可在新标签页查看详情。

- **月均支出**按计费周期折算，可选择 CNY 或 USD 为主要货币。免费和一次性付费节点不计入月均支出。启用实时汇率后会尝试 open.er-api.com 和 Frankfurter，获取失败时可使用缓存或内置参考汇率。
- **剩余价值**按当前价格、计费周期和剩余天数估算。访客需要站点同时公开价格和到期时间。多站点模式按节点所属站点判断管理员身份。流量重置日期按 UTC 标注。

### 主题更新

首站管理员可在右上角 **主题设置 → 主题更新** 中查看当前版本、检查正式版更新并管理提醒。

| 检查方式 | 行为 |
|---|---|
| 仅手动（默认） | 点击「检查更新」时获取最新正式版本 |
| 自动检查 | 进入首页时按需检查，使用 24 小时本地缓存，不会在后台定时轮询 |
| 关闭提醒 | 关闭自动检查和底栏提醒，仍可手动检查 |

查到新版本后，可在设置中查看更新说明。只有在提醒已开启且未忽略该版本时，底栏才会显示「主题有新版」。开启提醒时，可选择「忽略此版本」或「恢复提醒」。忽略某个版本不会影响后续更高版本的提醒。更新检查不会自动安装主题或修改后台配置，主题与后端的更新提醒相互独立。

**版本判断**　仅比较正式版本号。同一版本的不同构建不会因提交 SHA 或构建时间不同而触发提醒。当前版本高于最新正式版时不会提示降级。预发布版及无法确认官方来源的构建可通过「查看正式版本」访问发布页面。

**权限与隐私**　多站点部署以配置中的第一个站点为准，备用站点的管理员权限不能用于检查主题更新。普通访客不会发起更新检查。检查时从 GitHub 读取公开版本清单，不携带站点登录凭证或 Turnstile 验证信息。检查方式和忽略的版本会在同源标签页之间同步。仅在自动检查模式下，标签页才会共享检查结果缓存。这些数据只保存在当前浏览器，按首站地址隔离。

### 可选的回程线路与解锁检测

[Sa3ura/CF-Server-Monitor](https://github.com/Sa3ura/CF-Server-Monitor) 分支提供以下扩展数据。后端未提供时，主题会自动隐藏对应区域。

- **三网回程**　由 `route-check.sh` 上报，显示电信、联通、移动的回程线路，如 CN2 GIA、9929、CMIN2。支持单独设置节点的探针名称，未设置时沿用站点的默认探针名称。
- **流媒体 / AI 解锁**　由 `unlock-check.sh` 上报。卡片显示 NF、D+、YT、GPT、Claude、Gemini、TikTok 等服务的较佳结果，详情按 IPv4 和 IPv6 分列。绿色表示已解锁，黄色表示部分可用，灰色划线表示不可用，虚线框表示检测失败。超过 7 天会提示可能过时。匿名访问需在后台开启「公开显示解锁结果」。

## 常见问题

**为什么主题商店已有新构建，却没有更新提醒？**

商店展示 `dist` 的构建记录，更新检查依据 GitHub 正式版。同一版本可有多次构建。最初的 v1.0.0 成品包尚无检查功能，需要手动升级一次。

**开启自动检查后，为什么没有立即收到提醒？**

自动检查使用 24 小时本地缓存，公开清单也可能短暂缓存。可在「主题更新」中点击「检查更新」或「重新检查」主动确认。

**如何升级或回退到指定版本？**

在主题商店重新选择构建，或使用 [Releases](https://github.com/Sa3ura/cfsm-theme-glyphscape/releases) 中对应的固定安装地址。自行部署的用户可下载目标版本的成品包重新部署。

**更新后仍是旧版，或短暂出现空白页、脚本 404？**

先确认 [构建工作流](https://github.com/Sa3ura/cfsm-theme-glyphscape/actions/workflows/build.yml) 已成功发布到 `dist`。切换主题地址后，不同 Worker 实例可能短暂使用不同的配置。可先等 2～3 分钟再强制刷新。若仍有问题，检查浏览器「网络」中失败的 `/assets/` 文件名是否存在于目标构建，记录请求时间、状态码和 `CF-Ray`。必要时切回上一份可用的 `dist` 提交。

**为什么价格、到期时间或流量不显示？**

先检查管理后台「显示选项」里的价格、到期时间和流量配额开关，再检查主题设置里的「显示节点价格与剩余」和「显示总览月均支出」。价格留空时隐藏，`-1` 或 `0` 表示免费。

## 自行构建与部署

### GitHub Pages 与多站点

1. Fork 本仓库，在仓库 **Settings → Secrets and variables → Actions** 中设置 `API_BASE`，例如 `https://monitor.example.com,https://monitor2.example.com`。填写各 Worker 的源地址，不带路径和末尾斜杠。可选项有 `TITLE`、`BACKGROUND_IMAGE`、`CSP_API` 和 `CSP_STATIC`。
2. 在每个 Worker 的 `CORS_ALLOWED_ORIGINS` 中加入静态站点的源地址。例如站点位于 `https://example.github.io/monitor/`，应填写 `https://example.github.io`。
3. 确保 Actions 有仓库内容写入权限。推送到 `main` / `master` 或手动运行 [构建工作流](.github/workflows/build.yml)。生成 `dist` 分支后，在 **Settings → Pages** 中选择该分支的根目录。

### 本地开发与验证

建议使用 Node.js 22，与 CI 一致。设置 `VITE_DEV_PROXY_TARGET` 指向测试 Worker，默认值为 `https://localhost:8787`。开发服务器会代理 `/api`（含 WebSocket）、`/flags` 和 `/os-icons`。

```bash
npm ci
npm run dev
```

开发完成后，在项目根目录运行以下命令。

```bash
npm run typecheck
npm test
npm run build
npm run validate:dist
```

跨域静态部署时，用 `npm run build:github-page` 替代 `npm run build`。产物只包含 `index.html` 和 `assets/`。若 Node.js 25 及以上版本的内置 `localStorage` 影响测试，可在运行测试前将 `NODE_OPTIONS` 设为 `--no-experimental-webstorage`。

## 开源致谢

- 后端平台：[huilang-me/CF-Server-Monitor](https://github.com/huilang-me/CF-Server-Monitor/)
- 原主题设计与地球仪：[Ethan2258/monitor-theme-Glyphscape](https://github.com/Ethan2258/monitor-theme-Glyphscape)（MIT License）
- 锦鲤池塘引擎：[stqfdyr/ascii-pond](https://github.com/stqfdyr/ascii-pond)（MIT License）
- 幽灵鬼域引擎：[Ethan2258/ascii-ghost](https://github.com/Ethan2258/ascii-ghost)（MIT License）

[MIT 许可证](LICENSE) · [第三方组件声明](THIRD_PARTY_NOTICES.md)
