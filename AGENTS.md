# project-scheduler

開發工作排程器：設計、後端、前端、QA 四階段排程，部署在 GitHub Pages。已做的決策與待確認事項記在 `docs/decisions.md`。

## 常用指令

- `pnpm dev`：開發伺服器。網址在 `/project-scheduler/` 底下，不是根目錄。
- `pnpm test`：同一組測試在 `Asia/Taipei` 與 `America/Los_Angeles` 各跑一次。日期換算只在 UTC+8 正確的 bug，要靠第二次才抓得到，不要拿掉其中一個。
- `pnpm build`：先跑 `vue-tsc -b` 型別檢查再打包，CI 沒有另外跑 typecheck。
- `pnpm lint`（`--deny-warnings`，警告也會失敗）、`pnpm fmt:check`。

## 改了 A 就要改 B

- `vite.config.ts` 的 `base` 必須等於 repo 名稱：GitHub Pages 的專案網站掛在 `/<repo>/` 底下，repo 改名時兩邊一起改。
- Pages 的來源是 GitHub Actions（`.github/workflows/pages.yml`），只有 push 到 main 才部署。根目錄的 `index.html` 是 Vite 的入口，直接發佈分支的話網站會壞掉。
- localStorage 的 key 是 `project-scheduler:v1`（`src/domain/storage.ts` 的 `STORAGE_KEY`）。改 `SchedulerState` 的結構時，`restoreState` 要能讀舊格式；不能相容就換 key。否則使用者存的資料會被當成壞資料，退回預設值。
- 顏色、圓角與字型只在 `src/style.css` 的 `@theme` token 改，元件只寫語意名稱（`bg-surface`、`text-ink`），不寫 Tailwind 調色盤色名。`tests/tokens.test.ts` 會擋色名並檢查文字對比：新增文字色與底色的組合時，把它加進那支測試的 `TEXT_PAIRS`。
- 排程結果不存進 storage，每次都由狀態重新計算：只要改排程演算法，使用者重新整理後就會看到新結果。

## 環境與工具

- TypeScript 鎖在 5.9：`vue-tsc` 依賴 TypeScript 5 的 JS API，7.x 是原生改寫版，`vue-tsc` 不能用。
- 這是公開 repo：範例資料、測試資料與 commit 訊息，都不放公司內部的專案名稱、人名或活動名稱。公司共同的休假日放在 `src/domain/holidays.ts` 的 `COMPANY_DAYS_OFF`，只寫日期與「公司活動日」這類通用名稱。
