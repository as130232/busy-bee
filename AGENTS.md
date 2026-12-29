# Busy Bee 開發指南

> 最後更新：2026-12-29

## 文件分工

| 文件 | 放什麼 |
|------|--------|
| `AGENTS.md` | 規則、禁止事項、SOP（每次自動載入；`CLAUDE.md` 只 `@AGENTS.md`） |
| `docs/PRODUCT.md` | 產品需求、F-ID、Milestone、驗收條件 |
| `docs/PLAN.md` | Phase 任務清單、當前進度、Session Log |
| `docs/ARCHITECTURE.md` | 設計細節、ADR、資料流、程式碼範例 |

> 超過 5 行且含程式碼或大型表格 → 移入 ARCHITECTURE.md，此處留一行 reference。本檔需 < 200 行。

---

## 架構

Clean Architecture（對齊 sport-hub），依賴方向由外往內：interface / worker → application → domain ← infrastructure。
詳見 `docs/ARCHITECTURE.md`〈整體架構概覽〉〈模組依賴關係〉。

- 禁止 domain 層 import 任何外部套件或其他層
- Transaction boundary 一律在 application 層（WithTx），repository 禁止自行開 transaction

---

## Monorepo 邊界

| 目錄 | 內容 |
|------|------|
| `busy-bee-be/` | Go 後端（Gin + sqlc/pgx + in-process 佇列） |
| `busy-bee-fe/` | React PWA（Vite） |

---

## 新增功能流程（由底層往上）

> 需求不明確 → 先查 `docs/PRODUCT.md`；每步完成後更新 `docs/PLAN.md` 對應任務狀態。

1. `busy-bee-be/api/openapi.yaml` — 先定義 endpoint spec（OpenAPI first）
2. `pkg/consts/errcode/` — 新增業務錯誤碼（若有）
3. `domain/<feature>/` — entity / port interface
4. `infrastructure/<module>/` — interface 實作
5. `application/<feature>/` — use case
6. `interface/http/handler/<feature>/` — request / response / handler
7. `interface/http/server.go` — 掛載路由
8. `busy-bee-fe/src/services/api/` — 重新生成 TS client
9. 更新 `docs/PLAN.md`：標 ✅、填 commit hash、更新「當前焦點」

---

## 判斷要動哪個檔案

| 情況 | 只動哪裡 |
|------|---------|
| 換 STT / LLM 供應商 | `infrastructure/stt/` 或 `infrastructure/llm/`（不動 domain / application）。現行 STT = Deepgram（預設 nova-2，per-meeting 語言，語者分離）；中文設定坑與 diarization 決策見 `docs/ARCHITECTURE.md` ADR-011/014；低信心字詞標記與 nova-3 `keyterm` 見 ADR-015 |
| 新增業務錯誤碼 | `pkg/consts/errcode/` |
| DB schema 變更 | `db/migrations/` + `db/query/*.sql` + 重跑 `sqlc generate` |
| 新增 HTTP endpoint | `api/openapi.yaml` → handler → route |
| prompt 調整 | `infrastructure/llm/prompts/`（不動 client 邏輯） |
| AI 錄音校正（F-CORRECT） | 流程與規則在 `application/correction/`（切段/patch/行動項合併為純函式）；校正 prompt 在 `infrastructure/llm/prompts/correct_transcript.md`；使用者補充（`Guidance`）只能進校正 prompt，禁止送進摘要與行動項；見 `docs/ARCHITECTURE.md` ADR-016 |
| 即時會議（F-LIVE） | 後端 `application/live/`（無狀態，ADR-018）、會前資料 `application/meetingcontext/`；前端核心邏輯 `busy-bee-fe/src/live/`（不依賴 React，可單元測試）、頁面 `pages/LivePage.tsx`；即時 prompt 在 `infrastructure/llm/prompts/live_*.md` |
| 新增紀錄情境（如面試） | 新增 `prompts/summary_<scenario>.md` + 註冊 `gemini.go` 的 `scenarioPrompts` + `domain/meeting` 的 `Scenario` 常數與 CHECK migration（不動前端渲染器/管線，B-lite，見 `docs/ARCHITECTURE.md` ADR-012） |

---

## Response 規範

- 所有 handler 回傳一律透過 `response` package，禁止直接呼叫 `c.JSON`（唯一例外：SSE 串流的成功回應，如 `/assist/stream`；串流開始前的錯誤仍用 `response.Fail`，見 ADR-021）
- 成功用 `response.OK`；失敗用 `response.Fail` 包裝 `apperr.New / Wrap`
- 外部錯誤的原始 cause 只進 log，禁止暴露給用戶端

---

## 錯誤碼規範

- 業務錯誤碼一律定義於 `pkg/consts/errcode/`，禁止魔術數字
- 包外部錯誤一律用 `apperr.Wrap`，禁止裸 `fmt.Errorf` 跨層傳遞

---

## 資料安全規範

- meetings / artifacts 查詢一律以 `user_id` 過濾，禁止無 owner 條件的業務查詢
- 禁止 log 用戶 token 與 transcript 全文（log 只記 meeting_id 等識別欄位）
- API keys（Groq / Gemini / VAPID private key）一律走 Secret Manager，禁止進 repo 或 log
- 伺服器依使用者提供的網址發請求（匯入、推播等）一律用 `infrastructure/netguard` 的 client 或先 `CheckHost`，禁止裸 `http.Client`（原因：SSRF，PLAN 32.1）
- 寫大型暫存檔（音檔落地 /tmp）須取得 `tempslot` 名額；/tmp 在 Cloud Run 算記憶體（PLAN 32.4）

---

## Worker 規範

- worker 每階段開始前必須檢查 meeting status 與產物是否已存在，已完成階段一律跳過（冪等，ADR-009）
- 狀態變更必須發布到 in-process notifier（F-STATUS 依賴此事件，ADR-010 單 instance）
- 新增 goroutine 必須有明確退出條件（context cancel 或 channel close），禁止裸 `go func()`
- 重試也不會成功的錯誤（如整段靜音）用 `domain/meeting.NonRetryable` 包裝，佇列直接標失敗，避免空轉重試（PLAN 33.1）

---

## WebSocket 規範

- WS 連線在第一則 JWT 驗證訊息通過前，禁止綁定 user、禁止推送任何資料（ADR-002）

---

## 命名規範

| 場景 | 正確 | 錯誤 |
|------|------|------|
| exported | `MeetingID` | `MeetingId` |
| unexported | `meetingID` | `meetingId` |
| JSON tag | `meetingId` | `meeting_id` |

---

## 測試規範

- 單元測試與目標檔同目錄，命名 `<file>_test.go`
- domain / application 層測試一律用 mock port interface，禁止連真實 DB / 外部 API
- 不得 commit `t.Skip` 或被註解掉的測試
- **整合測試**（需真實 DB / GCS ADC / ffmpeg）一律加檔頭 build tag `//go:build integration`，勿用 `t.Skip` 做環境判斷
- 預設 `go test ./...` **只跑單元測試、不含整合測試**；整合測試需 `go test -tags integration ./...` 並先備妥環境（`docker compose up -d`、GCS 憑證、ffmpeg）
- AI agent 預設只會自動跑單元測試；整合測試因依賴外部環境，需人工確認環境後以 `-tags integration` 執行

---

## 常用指令

```bash
docker compose up -d      # 本地 PostgreSQL
go run ./cmd/server       # busy-bee-be/：啟動 HTTP + worker
go test ./...             # 單元測試（快、無外部依賴）
go test -tags integration ./...  # 含整合測試（需 DB / GCS ADC / ffmpeg）
sqlc generate             # SQL 變更後重新產生
npm run dev               # busy-bee-fe/：前端開發
```

---

## 文件維護規則

- 規則、禁止事項、SOP 變動 → 更新 **AGENTS.md**
- 設計細節、ADR、流程圖 → 更新 **docs/ARCHITECTURE.md**（Phase 完成後移除「計畫中」標註）
- 任務完成、Phase 狀態改變 → 更新 **docs/PLAN.md**（標 ✅、填 commit hash、更新「當前焦點」）
- 需求確認、驗收條件變更 → 更新 **docs/PRODUCT.md**（Q 項有答案時標註答案與日期）
- 同一類型錯誤出現兩次 → 在 AGENTS.md 補對應的禁止規則
