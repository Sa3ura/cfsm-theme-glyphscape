# 字景 · cfsm-theme-glyphscape

[简体中文](README.md) | **繁體中文** | [English](README.en.md)

![字景 · Glyphscape 封面](docs/screenshots/cover.jpg)

字景是適用於 [CF-Server-Monitor](https://github.com/huilang-me/CF-Server-Monitor) 的狀態頁主題。首頁透過點陣地球儀與節點卡片顯示上線狀態、即時網速、延遲與費用。點選節點可查看資源使用記錄，點選延遲區域可直接查看網路延遲圖。

## 快速安裝

在 CF-Server-Monitor 管理後台的 **外觀 → 自訂主題 URL** 貼上以下網址並儲存。使用現有的 Worker 即可，無需自行建置。

```text
https://github.com/Sa3ura/cfsm-theme-glyphscape/tree/dist
```

- **跟隨更新**　使用上方的 `dist` 分支網址。分支內容可能快取約 1 小時。
- **固定版本或還原舊版**　在 [dist 提交記錄](https://github.com/Sa3ura/cfsm-theme-glyphscape/commits/dist/) 中找到目標版本，複製完整的 40 位提交 SHA，將網址末尾的 `dist` 換成該 SHA。請使用建置分支的提交，`main` 存放的是原始碼。

儲存後開啟首頁，確認節點出現、網速隨回報更新。若切換版本後仍看到舊頁面或指令碼回傳 404，請參閱下方「常見問題」。

## 介面預覽

### 桌面端

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/home-pond-light-overview.png" alt="錦鯉池塘 · 淺色總覽與節點卡片" /><br />
      <sub><b>錦鯉池塘（淺色）</b> — 頁首即時網速曲線、點陣地球儀與節點卡片（回程徽標、解鎖標籤、色塊延遲與補位流量圖）</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/home-wraith-dark.png" alt="幽靈鬼域 · 深色首頁與延遲曲線" /><br />
      <sub><b>幽靈鬼域（深色）</b> — 幽靈背景、暗色地球儀與首頁三網延遲折線</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/settings-panel.png" alt="顯示偏好設定面板" /><br />
      <sub><b>顯示偏好面板</b> — 介面語言、線路排序、無三網卡片模式與管理員儲存全站預設</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/node-detail.png" alt="節點詳情與資源監控圖表" /><br />
      <sub><b>節點詳情頁（資源）</b> — 線上率條、CPU / 記憶體與上下行鏡像網路速率圖</sub>
    </td>
  </tr>
</table>

### 行動端

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/screenshots/mobile-pond-light.png" alt="行動端淺色總覽與可滑動地區列" /><br />
      <sub><b>行動端總覽（淺色）</b> — 緊湊頁首、即時曲線與可橫向滑動的地區列</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/mobile-wraith-dark.png" alt="行動端深色卡片與離線模糊遮罩" /><br />
      <sub><b>行動端卡片與離線態（深色）</b> — 延遲折線卡片與離線節點模糊顯示</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/mobile-node-detail.png" alt="行動端節點詳情與網路延遲圖" /><br />
      <sub><b>行動端詳情頁（網路延遲）</b> — 窄螢幕時段切換、削峰與回程徽標圖例</sub>
    </td>
  </tr>
</table>

## 首頁與節點詳情

| 區域 | 使用方式 |
| --- | --- |
| 總覽 | 查看上線數、離線與流量預警、即時上下行和月均支出。點選地區可篩選節點，手機上可橫向滑動地區列。 |
| 節點 | 支援卡片和列表、分組、搜尋與排序。可用的排序項目隨目前節點與站台顯示設定而變化。節點名稱可複製連結或在新分頁開啟。 |
| 離線卡片 | 資源、網速、累計流量、解鎖標籤、線路和費用一併模糊。名稱、離線時間與最後回報時間保持清晰，尚未回報的節點另有提示。 |
| 網路延遲 | 可選 20 格色塊、曲線或數值，支援單欄、雙欄及探針排序。沒有探針時可選自動、緊湊、補位或佔位，補位會繪製該節點的即時網速。 |
| 資源詳情 | 上行繪於零線上方，下行繪於下方。可查看平均值、峰值和回報中斷，窄螢幕下節點名稱與速率可換行。 |

### 即時資料與歷史區間

首頁透過節點快照與 WebSocket 更新，**不會請求 `/api/history/all`**。網速圖從本次開啟頁面後的有效樣本開始，滿 10 分鐘後持續顯示最近 10 分鐘。未回報的方向會留空，實測的 `0` 會保留。進入單一節點詳情期間，首頁不會把該節點的網速當作全站總量。

- **首頁延遲**　後台開啟「首頁顯示節點詳情」時，首次載入可使用快照附帶的延遲資料。關閉時使用目前頁面收到的即時樣本，重新整理後重新累積。
- **詳情圖表**　開啟節點、切換時段或手動重試時讀取歷史資料。10 分鐘、30 分鐘、1 小時的圖表透過 WebSocket 接續更新，6 小時以上顯示後端彙整的資料。
- **連線狀態**　分頁切到背景時暫停即時連線，返回後更新快照並重新連線。節點停止回報約 5 分鐘後判定離線。若頁面提示連線中斷，可點「立即重連」。達到站台的連線時限後可點「恢復即時推送」。

### 主題設定與費用

右上角按鈕可切換淺色、深色或跟隨系統，也可快速切換場景。開啟 **主題設定** 可進一步切換錦鯉池塘、幽靈鬼域或關閉場景，調整點陣地球儀、分組、搜尋與排序、延遲樣式與探針順序，以及總覽中的 CPU、記憶體或頻寬峰值。支援简体中文、繁體中文和 English。訪客偏好儲存在目前的瀏覽器，管理員可「儲存為全站預設設定」，訪客可用「重設本機」恢復站台預設值。

主題沿用後台設定的站台 Logo、瀏覽器圖示、預設配色與語言，支援公開存取、登入存取和 Turnstile 驗證。按住 Ctrl / ⌘ / Shift 點選節點，或使用滑鼠中鍵，即可在新分頁查看詳情。

- **月均支出**依計費週期換算，可選擇 CNY 或 USD 為主要貨幣。免費和一次性付費節點不計入月均支出。啟用即時匯率後會嘗試 open.er-api.com 和 Frankfurter，取得失敗時可使用快取或內建參考匯率。
- **剩餘價值**依目前價格、計費週期和剩餘天數估算。訪客需要站台同時公開價格和到期時間。多站台模式依節點所屬站台判斷管理員身分。流量重置日期以 UTC 標示。

### 選用的回程線路與解鎖檢測

[Sa3ura/CF-Server-Monitor](https://github.com/Sa3ura/CF-Server-Monitor) 分支提供以下擴充資料。後端未提供時，主題會自動隱藏對應區域。

- **三網回程**　由 `route-check.sh` 回報，顯示電信、聯通、移動的回程線路，如 CN2 GIA、9929、CMIN2。支援個別設定節點的探針名稱，未設定時沿用站台的預設探針名稱。
- **串流媒體 / AI 解鎖**　由 `unlock-check.sh` 回報。卡片顯示 NF、D+、YT、GPT、Claude、Gemini、TikTok 等服務的較佳結果，詳情依 IPv4 與 IPv6 分欄。綠色表示已解鎖，黃色表示部分可用，灰色刪除線表示無法使用，虛線框表示檢測失敗。超過 7 天會提示可能過時。匿名存取需在後台開啟「公開顯示解鎖結果」。

## 常見問題

**更新後仍是舊版，或短暫出現空白頁、指令碼 404？**

先確認 [建置工作流程](https://github.com/Sa3ura/cfsm-theme-glyphscape/actions/workflows/build.yml) 已成功發佈到 `dist`。切換主題網址後，不同 Worker 執行個體可能短暫使用不同設定。可先等 2～3 分鐘再強制重新整理。若問題持續，請在瀏覽器的「網路」面板中確認失敗的 `/assets/` 檔名是否存在於目標版本，記錄請求時間、狀態碼和 `CF-Ray`。必要時切回上一個可用的 `dist` 提交。

**為什麼價格、到期時間或流量沒有顯示？**

先檢查管理後台「顯示選項」中的價格、到期時間和流量配額開關，再檢查主題設定中的「顯示節點價格與剩餘」及「顯示總覽月均支出」。價格留空時隱藏，`-1` 或 `0` 表示免費。

## 自行建置與部署

### GitHub Pages 與多站台

1. Fork 本儲存庫，在 **Settings → Secrets and variables → Actions** 中設定 `API_BASE`，例如 `https://monitor.example.com,https://monitor2.example.com`。填入各 Worker 的來源網址，不含路徑和末尾斜線。選填項目有 `TITLE`、`BACKGROUND_IMAGE`、`CSP_API` 和 `CSP_STATIC`。
2. 在每個 Worker 的 `CORS_ALLOWED_ORIGINS` 加入靜態站台的來源網址。例如站台位於 `https://example.github.io/monitor/`，應填寫 `https://example.github.io`。
3. 確保 Actions 有儲存庫內容寫入權限。推送至 `main` / `master` 或手動執行 [建置工作流程](.github/workflows/build.yml)。產生 `dist` 分支後，在 **Settings → Pages** 中選擇該分支的根目錄。

### 本機開發與驗證

建議使用 Node.js 22，與 CI 一致。設定 `VITE_DEV_PROXY_TARGET` 指向測試 Worker，預設值為 `https://localhost:8787`。開發伺服器會代理 `/api`（含 WebSocket）、`/flags` 和 `/os-icons`。

```bash
npm ci
npm run dev
```

開發完成後，在專案根目錄執行以下指令。

```bash
npm run typecheck
npm test
npm run build
npm run validate:dist
```

跨網域靜態部署時，用 `npm run build:github-page` 取代 `npm run build`。建置產物只包含 `index.html` 與 `assets/`。若 Node.js 25 以上版本的內建 `localStorage` 影響測試，可在測試前將 `NODE_OPTIONS` 設為 `--no-experimental-webstorage`。

## 開源致謝

- 後端平台：[huilang-me/CF-Server-Monitor](https://github.com/huilang-me/CF-Server-Monitor/)
- 原主題設計與地球儀：[Ethan2258/monitor-theme-Glyphscape](https://github.com/Ethan2258/monitor-theme-Glyphscape)（MIT License）
- 錦鯉池塘引擎：[stqfdyr/ascii-pond](https://github.com/stqfdyr/ascii-pond)（MIT License）
- 幽靈鬼域引擎：[Ethan2258/ascii-ghost](https://github.com/Ethan2258/ascii-ghost)（MIT License）

[MIT 授權條款](LICENSE) · [第三方元件聲明](THIRD_PARTY_NOTICES.md)
