# Busy Bee 開發計畫與進度追蹤

> 依 `docs/PRODUCT.md` 的 F-ID 與優先序切分 Phase，記錄任務狀態與進度。
> 最後更新：2026-12-27

---

## 當前焦點

**2026-12-29 Phase 49** 🔄 跨國會議即時化：「怎麼回」照辨識語言回答並附繁中、語氣選項、建議串流、會中切換辨識語言、會後英文用 nova-3。前後端單元測試通過（e86554c），待實機驗收 49.6。

**2026-12-27 Phase 46、47** 🔄 上線前穩定性與摘要編輯已接入前後端。PR #8 首輪前後端測試通過，更新 Go 1.27.5 與 x/net 修補版本後重跑檢查。待正式環境驗收，之後再評估 Phase 48。

**2026-12-27 Phase 38–45** 🔄 個人會議流程已接入前後端，已提交本機分支。下一步在測試環境驗證 migration 000020 至 000023、裝置收音、備份與外部服務。


**2026-12-07 Phase 37 bug 掃描修正**：程式完成，待部署後 iPhone 驗收（37.8）；37.9 已於 12/27 採納手動優先。功能建議已列於「功能建議（待評估）」。

**2026-11-30 Phase 36 AI 自動命名會議標題**：列表標題由 AI 依內容命名，情境改為 meta 列的標籤。程式完成，待部署後實際上傳驗收（36.3）。

**2026-11-21 Phase 34 即時會議日誌檢查修正已部署 production**（`a3f8e4a`；Go 升 1.27.4 修 GO-2026-6859）：麥克風中途中斷提醒＋重新連接、刪除會議清本機備份、已完成會議詳情頁不再反覆重抓、log 補 Cloud Logging severity。部署後做 34.5 驗收。

**2026-11-03 Phase 33 補強錄音沒錄到聲音（33.8、33.9）**：iPhone 錄音 39 分鐘只上傳 5 bytes（麥克風疑被占用，計時器照跑）。錄音中收不到聲音即提醒、空檔不上傳、Deepgram 400 不再重試。待部署後裝置端驗收（33.5）。

**2026-10-21 Phase 33 即時會議無聲排查與逐字稿修正工具已部署 production**（至 `f45447b`）。請重測即時會議（30.10）——若仍無聲，查 log `live.audio_diagnostics` 判斷原因（33.2）。

**2026-10-18 Phase 31 前端設計刷新、Phase 32 後端上線稽核修正已部署 production**（`0a8a723` 起，CI 含 govulncheck 全綠）。Phase 31 剩亮暗兩主題 × 手機／桌機的目視驗收（31.4）；Phase 32 剩 Android/iOS 推播訂閱實機確認（32.10）與 32.9 待決項目。

**Phase 30 即時會議助理（F-LIVE）已部署 production**（2026-10-15，`779c0eb`；Cloud Run 已改用 Deepgram secret v2）。

下一步：30.10 用真實 Google Meet 驗收（測試清單見 Phase 30）；之後 30.11 面試助理另開 spec。

並行待辦：29.12 未驗證項、各 Phase 留下的裝置端 e2e 人工驗收。

> 較早的焦點紀錄見 [archive/PLAN-FOCUS-HISTORY.md](archive/PLAN-FOCUS-HISTORY.md)。

---

## 狀態說明

| 符號 | 含義 |
|------|------|
| ✅ | 已完成 |
| 🔄 | 進行中 |
| ⬜ | 待實作 |
| ⏸ | 暫緩（等待前置依賴） |
| 🔁 | 重做中（原已 ✅ 但發現問題需要修復） |
| ❌ | 取消（保留紀錄，永不刪除） |

> 舊編號沿用，新編號照新格式。PRODUCT 舊驗收條件附的 commit hash 為歷史紀錄，之後 hash 只寫在 PLAN。

---

## 進度總覽

| 狀態 | 階段 | 里程碑 |
|------|------|--------|
| ✅ | Phase 1 — 後端骨架與基建 | M1-A |
| ✅ | Phase 2 — DB 與 Auth | M1-A |
| ✅ | Phase 3 — 前端骨架與登入 | M1-A |
| ✅ | Phase 4 — 部署管線 | M1-A |
| ✅ | Phase 5 — 上傳流程 | M1-B |
| ✅ | Phase 6 — 任務佇列與 STT | M1-B |
| ✅ | Phase 6R — 佇列簡化（移除 Redis） | M1-B |
| ✅ | Phase 7 — WebSocket 通知 | M1-B |
| ✅ | Phase 8 — 錄音 UI | M1-B |
| ✅ | Phase 9 — LLM 文件生成 | M2-A |
| ✅ | Phase 10 — 歷史與搜尋 | M2-A |
| 🔄 | Phase 11 — 提醒與推播 | M2-B |
| ✅ | Phase 12 — Production 完善 | M2-B |
| ✅ | Phase 13 — 擴充第一波（F-ACTION、F-EXPORT、深連結） | post-MVP |
| 🔄 | Phase 14 — 會議與行程管理（F-MANAGE）+ 邊角驗收 | post-MVP |
| 🔄 | Phase 15 — RAG 語意搜尋（pgvector + Gemini embedding） | post-MVP |
| ✅ | Phase 16 — 語者辨識 diarization（Deepgram）+ 講者改名 + 音檔播放 | post-MVP |
| 🔄 | Phase 17 — 紀錄情境化（F-SCENARIO：會議/閒聊模板 + 結構化摘要區塊） | post-MVP |
| 🔄 | Phase 18 — 行動項到期日 + 行事曆（F-ACTION 擴充） | post-MVP |
| 🔄 | Phase 19 — RAG 跨會議問答（F-QA） | post-MVP |
| 🔄 | Phase 20 — 摘要 ↔ 音檔時間戳跳轉（F-DIARIZE 擴充） | post-MVP |
| 🔄 | Phase 21 — 貼連結匯入（YouTube / Podcast / 直接音檔） | post-MVP |
| 🔄 | Phase 22 — 紀錄整理（情境/來源篩選 + 手動標籤，F-TAG） | post-MVP |
| 🔄 | Phase 23 — 分享匯入（剪貼簿 + ?import + Android 分享目標） | post-MVP |
| 🔄 | Phase 24 — AI 自動標籤（F-TAG 擴充） | post-MVP |
| 🔄 | Phase 25 — per-meeting STT 語言選擇（F-LANGUAGE） | post-MVP |
| 🔄 | Phase 26 — 收音不佳時的報告完整度（F-DOCGEN） | post-MVP |
| 🔄 | Phase 27 — AI 錄音重新校正（F-CORRECT） | post-MVP |
| 🔄 | Phase 28 — 摘要細節化 + 模型自動備援 | post-MVP |
| 🔄 | Phase 29 — 前端上線前稽核修正 | post-MVP |
| 🔄 | Phase 30 — 即時會議助理（F-LIVE） | post-MVP |
| 🔄 | Phase 31 — 前端設計刷新 | post-MVP |
| 🔄 | Phase 32 — 後端上線稽核修正 | post-MVP |
| 🔄 | Phase 33 — 即時會議無聲排查 + 逐字稿修正工具（F-LIVE、F-DIARIZE、F-CORRECT） | post-MVP |

> Phase 18–24 已 merge（`59ec949`）+ 部署（2026-07-27）；標 🔄 僅因各留最後一項裝置端 e2e 人工驗收待跑。

---

## Phase 1：後端骨架與基建
> 里程碑：M1-A | ✅ 完成於 2026-07-17
> 對應：N-3、N-4
> 建立 Go 專案骨架與橫向基建（apperr / config / response），對齊 sport-hub 模式。

| 狀態 | # | 項目 | 檔案 | 細節 | Commit |
|------|---|------|------|------|--------|
| ✅ | 1.1 | Monorepo 目錄與 go.mod | `busy-bee-be/go.mod` | Go 1.26；busy-bee-fe/ 佔位；已加入 project go.work | `8cec0df` |
| ✅ | 1.2 | apperr 與 errcode 基建 | `busy-bee-be/pkg/apperr/`, `busy-bee-be/pkg/consts/errcode/` | Code + Params + Cause；ClientMsg 不含 cause | `c0eb117` |
| ✅ | 1.3 | env config 載入 | `busy-bee-be/infrastructure/config/` | OS env > .env.{APP_ENV} > 預設值 | `a83ebde` |
| ✅ | 1.4 | Gin server + health check | `busy-bee-be/cmd/server/main.go`, `busy-bee-be/interface/http/server.go` | Recovery→RequestID→Logger；SIGTERM graceful shutdown 已實測 | `89cc7a9` |
| ✅ | 1.5 | response envelope | `busy-bee-be/interface/http/response/` | OK / Fail；unknown error 不外洩 cause | `0c0a732` |
| ✅ | 1.6 | Docker Compose 本地環境 | `docker-compose.yml` | PG16 + Redis7 healthcheck 通過；含 .env.example | `9fd11b5` |

---

## Phase 2：DB 與 Auth（F-AUTH）
> 里程碑：M1-A | ✅ 完成於 2026-07-17
> 資料庫接入與 Firebase 身份驗證，完成用戶同步。

| 狀態 | # | 項目 | 檔案 | 細節 | Commit |
|------|---|------|------|------|--------|
| ✅ | 2.1 | migrations 骨架 + users 表 | `busy-bee-be/db/migrations/` | embedded + cmd/migrate；up/down 實測可逆 | `0d560c1` |
| ✅ | 2.2 | sqlc 設定 + users query | `busy-bee-be/db/sqlc.yaml`, `busy-bee-be/db/query/users.sql` | upsert by firebase_uid；產出 sqlcgen | `fa9237f` |
| ✅ | 2.3 | pgx pool + WithTx helper | `busy-bee-be/infrastructure/db/` | commit/rollback/panic 皆有整合測試 | `d4978ef` |
| ✅ | 2.4 | Firebase auth middleware | `busy-bee-be/interface/http/middleware/auth.go` | TokenVerifier port；白名單 fail-closed、大小寫不敏感 | `460edd7` |
| ✅ | 2.5 | POST /users/sync | `busy-bee-be/interface/http/handler/user/` | Deps 注入組裝；200/401 煙霧測試通過 | `4a0c408` |
| ✅ | 2.6 | openapi.yaml 初版 | `busy-bee-be/api/openapi.yaml` | health + users/sync + Envelope schema | `ee6a642` |

---

## Phase 3：前端骨架與登入（F-AUTH）
> 里程碑：M1-A | ✅ 完成於 2026-07-17

| 狀態 | # | 項目 | 檔案 | 細節 | Commit |
|------|---|------|------|------|--------|
| ✅ | 3.1 | Vite React PWA scaffold | `busy-bee-fe/` | vite-plugin-pwa manifest + SW；dev proxy 到後端 | `41de695` |
| ✅ | 3.2 | Google 登入流程 | `busy-bee-fe/src/hooks/useAuth.tsx`, `busy-bee-fe/src/services/firebase.ts` | signInWithPopup + 後端 sync；403 登出並提示；實測通過 | `f9d77f4` |
| ✅ | 3.3 | API client 生成 | `busy-bee-fe/src/services/api/` | openapi-typescript 型別 + envelope 解析 ApiError | `82a3d0d` |
| ✅ | 3.4 | Dashboard shell + auth guard | `busy-bee-fe/src/pages/`, `busy-bee-fe/src/components/RequireAuth.tsx` | /login 公開、/ 受保護；session 恢復重同步 | `f9d77f4` |

---

## Phase 4：部署管線
> 里程碑：M1-A | ✅ 完成於 2026-07-19
> 對應：N-2、N-5
> production DB 採 Neon 免費方案（Singapore）。上線網址 https://busy-bee-502710.web.app；API https://busy-bee-api-897794325314.asia-east1.run.app。
> scale-to-zero（ADR-004 修訂）；main push = 自動測試 + 部署（WIF 零金鑰）。

| 狀態 | # | 項目 | 檔案 | 細節 | Commit |
|------|---|------|------|------|--------|
| ✅ | 4.1 | Dockerfile | `busy-bee-be/Dockerfile` | multi-stage、非 root、含 ffmpeg；交叉編譯避開 QEMU panic | `d1ed1ce, f4fb15d` |
| ✅ | 4.2 | Cloud Run 部署 + Secret Manager | — | Neon migration v3；三 secrets；min-instances=1 + no-cpu-throttling；runtime SA = busy-bee-storage（self signBlob） | `f4fb15d` |
| ✅ | 4.3 | Firebase Hosting 部署 | `busy-bee-fe/firebase.json` | /api rewrite → Cloud Run；WS 直連（VITE_WS_BASE）；bucket CORS 加 hosting domains | `f4fb15d` |
| ✅ | 4.4 | GitHub Actions CI/CD | `.github/workflows/deploy.yml` | WIF 零金鑰；PR 跑測試（真實 PG + ffmpeg）；main 自動 migration + 雙部署；首次執行全綠 | `88742a1` |

---

## Phase 5：上傳流程（F-UPLOAD）
> 里程碑：M1-B | ✅ 完成於 2026-07-18
> GCS signed URL 三段式直傳（詳見 ARCHITECTURE.md ADR-001）。
> 對應：F-UPLOAD、N-1

| 狀態 | # | 項目 | 檔案 | 細節 | Commit |
|------|---|------|------|------|--------|
| ✅ | 5.1 | meetings 表 migration + query | `busy-bee-be/db/migrations/`, `busy-bee-be/db/query/meetings.sql` | 狀態機 + 樂觀鎖 UpdateStatus + owner-only | `324273c` |
| ✅ | 5.2 | GCS infra | `busy-bee-be/infrastructure/gcs/` | IAM impersonation 簽名（零金鑰檔）；真實上傳整合測試 | `cb5496b` |
| ✅ | 5.3 | POST /meetings | `busy-bee-be/application/meeting/create.go` | 建記錄（scheduled）+ signed URL；content-type 白名單 | `30197a3` |
| ✅ | 5.4 | POST /meetings/{id}/complete-upload | `busy-bee-be/application/meeting/complete_upload.go` | 驗物件存在 → pending；冪等；ResolveUser middleware | `30197a3` |
| ✅ | 5.5 | GCS bucket CORS 設定 | — | bucket busy-bee-502710-audio（asia-east1）+ CORS，併入 5.2 | `cb5496b` |
| ✅ | 5.6 | 拖曳/選檔上傳 UI | `busy-bee-fe/src/components/UploadZone.tsx` | XHR 進度 + 失敗重試；上傳實測通過 | `a0876cf` |

---

## Phase 6：任務佇列與 STT（F-PIPELINE）
> 里程碑：M1-B | ✅ 完成於 2026-07-18
> e2e 驗證：真實上傳音訊 → Groq STT → completed，繁中逐字稿入庫。

| 狀態 | # | 項目 | 檔案 | 細節 | Commit |
|------|---|------|------|------|--------|
| ✅ | 6.1 | Asynq client/server 接入 | `busy-bee-be/infrastructure/queue/asynq.go` | TaskID 去重；已結束任務可重排（Inspector）；測試用獨立 Redis DB | `06c9930, e610142` |
| ✅ | 6.2 | process_meeting worker | `busy-bee-be/worker/process_meeting.go`, `busy-bee-be/application/meeting/process.go` | 分階段冪等狀態機；最後一次重試失敗才標 failed | `7368987` |
| ✅ | 6.3 | Groq Whisper client | `busy-bee-be/infrastructure/stt/client.go` | 串流 multipart；繁中 prompt 引導 | `b8608e7, e610142` |
| ✅ | 6.4 | ffmpeg 壓縮 fallback | `busy-bee-be/infrastructure/stt/compress.go` | 超限轉 16kbps mono mp3；真實 ffmpeg 測試 | `b8608e7` |
| ✅ | 6.5 | 冪等處理 | `busy-bee-be/application/meeting/process.go` | transcript 已存在跳過 STT（不重複扣費） | `7368987` |
| ✅ | 6.6 | retry 上限與 failed 處理 | `busy-bee-be/worker/process_meeting.go` | MaxRetry 3；error_message 入庫；cmd/enqueue 手動重排 | `b8608e7` |

---

## Phase 6R：佇列簡化（移除 Redis）
> 里程碑：M1-B | ✅ 完成於 2026-07-18
> 對應：F-PIPELINE、N-5
> ADR-010：記憶體佇列 + DB 復原掃描取代 Asynq/Redis；鎖定單 instance。e2e 驗證：關閉 Redis 容器後 Sweeper 自動復原 pending 會議完成 STT。

| 狀態 | # | 項目 | 檔案 | 細節 | Commit |
|------|---|------|------|------|--------|
| ✅ | 6R.1 | 記憶體佇列 | `busy-bee-be/infrastructure/queue/memory.go` | in-flight 去重、backoff retry、背壓、graceful drain；含 -race 測試 | `b64bcb2` |
| ✅ | 6R.2 | Sweeper 復原掃描 | `busy-bee-be/worker/sweeper.go` | 啟動 + 每 2 分鐘掃未完成會議重新入列 | `b64bcb2` |
| ✅ | 6R.3 | 清除 Redis 依賴 | `docker-compose.yml`, `busy-bee-be/cmd/server/main.go` | 移除 asynq/redis/cmd-enqueue；config 移除 RedisConfig | `b64bcb2` |

## Phase 7：WebSocket 通知（F-STATUS）
> 里程碑：M1-B | ✅ 完成於 2026-07-18
> ADR-002 修訂版：單機 in-process hub（ADR-010）。上傳後狀態即時流動實測通過。

| 狀態 | # | 項目 | 檔案 | 細節 | Commit |
|------|---|------|------|------|--------|
| ✅ | 7.1 | WS hub 連線管理 | `busy-bee-be/interface/http/ws/hub.go` | 多連線/用戶、慢連線丟訊息；race 測試 | `275ea01` |
| ✅ | 7.2 | WS 第一則訊息 JWT 驗證 | 同上 | 10s 逾時；白名單；驗證前零推送 | `275ea01` |
| ❌ | 7.3 | Redis Pub/Sub fan-out | — | 取消：ADR-010 單 instance，改 in-process notifier | — |
| ✅ | 7.4 | worker 發布狀態事件 | `busy-bee-be/application/meeting/process.go` | StatusNotifier port；含 failed 事件 | `275ea01` |
| ✅ | 7.5 | useWebSocket hook | `busy-bee-fe/src/hooks/useMeetingStatusSocket.ts` | 開連線帶新鮮 token；退避重連 | `60e25d8` |
| ✅ | 7.6 | Dashboard 即時狀態顯示 | `busy-bee-fe/src/pages/DashboardPage.tsx` | 事件即地更新列表 | `60e25d8` |

---

## Phase 8：錄音 UI（F-RECORD）

> 里程碑：M1-B
> M1-B 驗收：錄音/上傳後即時看到 transcribing → completed。

| 狀態 | # | 項目 | 檔案 | 細節 | Commit |
|------|---|------|------|------|--------|
| ✅ | 8.1 | useRecorder hook | `busy-bee-fe/src/hooks/useRecorder.ts` | mime 自動偵測；1s chunk；停止釋放麥克風 | `cc151fc` |
| ✅ | 8.2 | 錄音 UI | `busy-bee-fe/src/components/RecorderPanel.tsx` | 開始/暫停/繼續/捨棄；beforeunload 警告 | `cc151fc` |
| ✅ | 8.3 | 錄音接上傳流程 | 同上 | 結束即走直傳；失敗可重試 | `cc151fc` |
| ✅ | 8.4 | 瀏覽器相容性處理 | `busy-bee-fe/src/hooks/useRecorder.ts` | Safari mp4 fallback；權限拒絕明確指引 | `cc151fc` |

---

## Phase 9：LLM 文件生成（F-DOCGEN）
> 里程碑：M2-A | ✅ 完成於 2026-07-18
> e2e：真實 Gemini（gemini-3-flash-preview）生成 PRD + Tech Spec；防幻覺規則生效（未討論章節標註「會議未討論」）。

| 狀態 | # | 項目 | 檔案 | 細節 | Commit |
|------|---|------|------|------|--------|
| ✅ | 9.1 | artifacts 表 migration + query | `busy-bee-be/db/migrations/`, `busy-bee-be/db/query/artifacts.sql` | UNIQUE(meeting,type) 冪等 upsert | `369234b` |
| ✅ | 9.2 | Gemini client | `busy-bee-be/infrastructure/llm/gemini.go` | genai SDK；模型 env 可切換（預設 gemini-flash-latest） | `cfd2833` |
| ✅ | 9.3 | PRD prompt template | `busy-bee-be/infrastructure/llm/prompts/prd.md` | Q2 七章骨架 + 防幻覺鐵則；embedded | `cfd2833` |
| ✅ | 9.4 | Tech Spec prompt template | `busy-bee-be/infrastructure/llm/prompts/tech_spec.md` | 同上 | `cfd2833` |
| ✅ | 9.5 | worker 整合生成階段 | `busy-bee-be/application/meeting/process.go` | 逐文件冪等（retry 只補缺的） | `cfd2833` |
| ✅ | 9.6 | artifacts 查詢 API | `busy-bee-be/interface/http/handler/meeting/` | GET /meetings/{id}/artifacts；owner-only | `cfd2833` |

---

## Phase 10：歷史與搜尋（F-HISTORY、F-SEARCH）

> 里程碑：M2-A
> M2-A 驗收：完整會議 → 文件流程可用、可搜尋（MVP 上線）。

| 狀態 | # | 項目 | 檔案 | 細節 | Commit |
|------|---|------|------|------|--------|
| ✅ | 10.1 | meetings list/detail API | `busy-bee-be/application/meeting/list.go` | owner-only；列表不含 transcript | `5eeb122` |
| ✅ | 10.2 | ILIKE 搜尋 API | `busy-bee-be/db/query/meetings.sql` | title + transcript；跨用戶隔離整合測試 | `5eeb122` |
| ✅ | 10.3 | 列表/詳情 UI + Markdown 渲染 | `busy-bee-fe/src/pages/MeetingDetailPage.tsx` | PRD/TechSpec/逐字稿三頁籤；WS 事件自動刷新 | `16fcd89` |
| ✅ | 10.4 | 搜尋 UI | `busy-bee-fe/src/pages/DashboardPage.tsx` | 防抖 300ms | `16fcd89` |
| ✅ | 10.5 | 失敗會議顯示 + 手動 retry | 前後端 | failed→pending 樂觀鎖 + 重新入列 | `5eeb122, 16fcd89` |
| ✅ | 10.6 | 逐字稿去重修正 | `busy-bee-be/infrastructure/stt/client.go` | 分段組稿去除 Whisper 相鄰重複幻覺；實測驗證 | `2f8a98d` |

---

## Phase 11：提醒與推播（F-REMIND）
> 里程碑：M2-B | 🔄 程式完成，人工驗收中
> 後端發送已實測成功（reminder.sent delivered=1，掃描/防重複/1 分鐘提前皆正確）；通知「顯示」待用戶端環境排查（macOS 通知設定）。

| 狀態 | # | 項目 | 檔案 | 細節 | Commit |
|------|---|------|------|------|--------|
| ✅ | 11.1 | push_subscriptions 表 + 訂閱 API | `busy-bee-be/db/migrations/000004_*`, `busy-bee-be/interface/http/handler/push/` | reminded_at 防重複 + 部分索引 | `bb48b3a` |
| ✅ | 11.2 | VAPID key + web-push 發送 | `busy-bee-be/infrastructure/webpush/` | 私鑰 Secret Manager；410 Gone 清訂閱 | `bb48b3a` |
| ✅ | 11.3 | SW push handler + 前端訂閱 | `busy-bee-fe/src/sw.ts`, `busy-bee-fe/src/components/NotificationToggle.tsx` | injectManifest 自訂 SW；iOS 加入主畫面提示 | `47de677` |
| ✅ | 11.4 | scheduled meeting CRUD | `busy-bee-be/application/meeting/schedule.go` | 建立/編輯；編輯清 reminded_at；TDD | `bb48b3a` |
| ✅ | 11.5 | 提醒排程（掃描式） | `busy-bee-be/application/meeting/reminder.go`, `busy-bee-be/worker/reminder.go` | 每分鐘掃；暫時失敗重試、Gone 清除；TDD 4 例 | `bb48b3a` |

---

## Phase 12：Production 完善
> 里程碑：M2-B | ✅ 完成於 2026-07-19
> 對應：N-2、N-3、N-4

> 里程碑：M2-B

| 狀態 | # | 項目 | 檔案 | 細節 | Commit |
|------|---|------|------|------|--------|
| ✅ | 12.1 | rate limiting middleware | `busy-bee-be/interface/http/middleware/ratelimit.go` | 每 IP 10rps/burst30；閒置清理；429 envelope | `383adc6` |
| ✅ | 12.2 | error state UI 梳理 | `busy-bee-fe/src/` | 列表載入失敗提示 + 重載；常見錯誤碼友善訊息 | `38a229d` |
| ✅ | 12.3 | Cloud Run 參數調整 | — | 併入 Phase 4：scale-to-zero + no-cpu-throttling（ADR-004 修訂） | 不明 |
| ✅ | 12.4 | README + .env.example 收尾 | `README.md`, `.env.example` | 架構亮點 + ADR 導覽 + 本地開發指南 | `88426d4` |

---

## Phase 13：擴充第一波（F-ACTION、F-EXPORT、深連結）
> 里程碑：post-MVP | ✅ 完成於 2026-07-20（人工驗收通過；深連結因推播顯示問題暫無法驗收）
> 計畫：`docs/superpowers/plans/2026-07-19-expansion-wave-1.md`
> 另含前端視覺重設計（Linear 式暗色風、Tailwind v4、行動優先）— commit `90c97a3`

| 狀態 | # | 項目 | 檔案 | 細節 | Commit |
|------|---|------|------|------|--------|
| ✅ | 13.0 | 前端視覺重設計 | `busy-bee-fe/` | 暗/亮雙主題、design tokens、大圓錄音鈕、bottom sheet；iPhone 實機驗收通過 | `90c97a3` |
| ✅ | 13.1 | action_items 表 + sqlc | `busy-bee-be/db/migrations/000005_*`, `db/query/action_items.sql` | artifacts 加 action_items 類型；up/down 驗證 | `76234b5` |
| ✅ | 13.2 | domain/actionitem + LLM 抽取 | `busy-bee-be/domain/actionitem/`, `infrastructure/llm/` | prompt + JSON 解析（TDD 4 例） | `85732dc` |
| ✅ | 13.3 | ProcessUC 抽取階段 | `busy-bee-be/application/meeting/process.go` | artifacts JSON 為冪等標記；TDD 4 例 | `3386d3f` |
| ✅ | 13.4 | 行動項 API | `busy-bee-be/application/actionitem/`, `interface/http/handler/actionitem/` | list/pending/toggle；owner 過濾；路由實測 401 | `a39b11b` |
| ✅ | 13.5 | FE 行動項 UI | `busy-bee-fe/src/components/ActionItemList.tsx` | Dashboard 待辦卡 + 詳情 tab | `94e3773` |
| ✅ | 13.6 | 文件匯出/分享 | `busy-bee-fe/src/components/ExportBar.tsx` | 複製 / 下載 .md / Web Share | `0077b01` |
| ✅ | 13.7 | 提醒推播深連結 | `busy-bee-be/application/meeting/reminder.go`, `busy-bee-fe/src/sw.ts` | 聚焦既有分頁 + 錄音鈕高亮 | `9cd5595` |

---

## Phase 14：會議與行程管理（F-MANAGE）+ 邊角驗收
> 里程碑：post-MVP | 🔄 程式完成，待人工驗收
> 會議改名、行程編輯/刪除、排程專屬詳情頁；F-RECORD / F-UPLOAD 邊角情境盤點後確認程式已具備，僅待驗收。

| 狀態 | # | 項目 | 檔案 | 細節 | Commit |
|------|---|------|------|------|--------|
| ✅ | 14.1 | 改名 + 刪除 API | `busy-bee-be/application/meeting/manage.go`, `db/query/meetings.sql` | PATCH /meetings/{id}（任何狀態）；DELETE（僅 scheduled）；ManageRepository 窄介面；TDD + repo 整合測試 | `3f6d23b` |
| ✅ | 14.2 | 前端管理 UI | `busy-bee-fe/src/pages/MeetingDetailPage.tsx`, `src/components/ScheduleForm.tsx` | 標題鉛筆改名；ScheduleSheet 共用編輯模式；排程詳情視圖（時間/提醒/編輯/刪除確認）；行程頁過濾上傳暫存 | `9a4b756` |
| ⬜ | 14.3 | 邊角情境人工驗收 | — | 錄音離頁警告 / 麥克風被拒 / 不支援瀏覽器 / 上傳中斷重試（程式皆已實作） | — |

---

## Phase 15：RAG 語意搜尋（pgvector + Gemini embedding）
> 里程碑：post-MVP | 🔄 程式完成，待人工驗收
> 對應：F-SEARCH
> Spec：`docs/superpowers/specs/2026-07-20-rag-semantic-search-design.md`
> 計畫：`docs/superpowers/plans/2026-07-20-rag-semantic-search.md`
> 語意搜尋先、問答留後；只索引逐字稿；hybrid 同框合併；對齊 ADR-006。
> 程式全數完成、全後端 build/vet/test 綠（含 chunk_repo 真實 PG 整合測試）、前端 typecheck/build 綠；待本地 e2e 人工驗收與 merge。

| 狀態 | # | 項目 | 檔案 | 細節 | Commit |
|------|---|------|------|------|--------|
| ✅ | 15.1 | pgvector 前置 + migration | `go.mod`, `docker-compose.yml`, `.github/workflows/`, `db/migrations/000006_*` | pgvector-go 依賴、compose/CI image 換 pgvector、transcript_chunks 表（hnsw cosine + CASCADE）；up/down 驗可逆 | `c6a0726, 8a9ed9d, d1d6fd8` |
| ✅ | 15.2 | domain/search + 切塊 | `domain/search/search.go`, `chunker.go` | Chunk/SearchResult entity、Embedder/ChunkRepository ports、SplitIntoChunks（TDD 4 例） | `4d2f0e4, 0e7c4b1` |
| ✅ | 15.3 | Gemini EmbedContent | `infrastructure/llm/embed.go` | 實作 Embedder，gemini-embedding-001 @ 768 維；編譯期斷言 | `6ad3863` |
| ✅ | 15.4 | chunk_repo pgvector | `infrastructure/db/chunk_repo.go` | 手寫 pgx + pgvector-go；Upsert（先刪後插）/SearchSimilar（DISTINCT ON + cosine `<=>` + owner 過濾）/DeleteByMeeting/MeetingsWithoutChunks；整合測試 4 例 | `29af47e` |
| ✅ | 15.5 | IndexUC | `application/search/index.go` | 切塊+逐塊 embed+upsert，冪等，空逐字稿跳過（TDD 2 例） | `a2acae7` |
| ✅ | 15.6 | SearchUC | `application/search/search.go` | hybrid 合併去重排序 + embed/向量失敗降級純字面（TDD 2 例） | `7e347f7` |
| ✅ | 15.7 | worker 索引觸發+回填 | `worker/indexer.go`, `application/meeting/process.go` | completed 後 best-effort 觸發、RunIndexBackfill 回填未索引會議（TDD 1 例） | `f641ba0` |
| ✅ | 15.8 | HTTP handler + wiring + 前端 | `interface/http/...`, `cmd/server/main.go`, `busy-bee-fe/...` | List search 非空走 SearchUC、回 matchSnippet/matchType；openapi + 重生 TS client；main.go wiring（handler TDD 2 例）；前端 MeetingList 顯示片段 | `4f5c7af, 3e1f969` |
| 🔄 | 15.9 | 人工驗收 + 部署 | — | 部署已完成（merge `805659b`；migration 000006 含 `CREATE EXTENSION vector` 已隨 CI 自動套用；prod serving `687d52f`，2026-07-22 實測）。僅剩 prod 裝置端 e2e：搜「定價」找到「價格策略」、owner 過濾、embedding 失敗降級純字面 | — |

---

## Phase 16：語者辨識 diarization（Deepgram）+ 講者改名 + 音檔播放
> 里程碑：post-MVP | 🔄 程式完成、本地 e2e 驗收通過，待 merge + 部署
> 對應：F-DIARIZE
> 需求：多人會議逐字稿分講者（預設 A/B/C），可改名（A→Ben），限單場會議內（非跨會議聲紋）。
> 設計：diarization 供應商藏在既有 `domain/meeting.STTClient` port 後，換供應商只動 `infrastructure/stt/`。詳見 `docs/ARCHITECTURE.md`。
> STT 供應商：**Deepgram nova-2 + zh-TW**（聲學分離）。踩坑：nova-3 + multi 對中文回傳空結果；Gemini 音訊做 diarization 會把一人誤拆多人（LLM 推測非聲學），皆已放棄。

| 狀態 | # | 項目 | 檔案 | 細節 | Commit |
|------|---|------|------|------|--------|
| ✅ | 16.1 | domain/port | `domain/meeting/stt.go`, `meeting.go` | `TranscriptSegment`、`TranscribeResult.Segments`、`FlattenSegments`（TDD）；`Meeting.TranscriptSegments/SpeakerNames`；`SaveTranscript` 加 segments、`ManageRepository.UpdateSpeakerNames` | `f53fb6c` |
| ✅ | 16.2 | DB schema | `db/migrations/000007_*`, `db/query/meetings.sql`, `infrastructure/db/meeting_repo.go` | 加 `transcript_segments`/`speaker_names` jsonb；sqlc；repo jsonb round-trip（整合測試） | `f53fb6c` |
| ✅ | 16.3 | STT 供應商 | `infrastructure/stt/deepgram.go`, `config`, `cmd/server/main.go` | Deepgram diarize=true、words 依 speaker 聚合成 A/B/C；`DEEPGRAM_*` config（含 keywords 術語加權）；wiring。Gemini/Groq client 保留未 wire | `f53fb6c` |
| ✅ | 16.4 | 改名 + 空結果保護 | `application/meeting/manage.go`, `process.go` | `UpdateSpeakerNames` use case（清洗+owner）；STT 空稿標失敗可重試、log 片段/講者數 | `f53fb6c` |
| ✅ | 16.5 | HTTP + 音檔播放端點 | `interface/http/...`, `application/meeting/audio.go`, `gcs/storage.go` | `PATCH /meetings/:id/speakers`；`GET /meetings/:id/audio-url`（`SignedDownloadURL`）；detail 回 segments/speakerNames；openapi | `f53fb6c` |
| ✅ | 16.6 | 前端 | `busy-bee-fe/.../MeetingDetailPage.tsx`, `MeetingList.tsx`, `index.css` | 分講者顯示（晶片配色+時間碼靠左，可點跳播）、改名 bottom-sheet、音檔播放器（±10s/進度條）、匯出用顯示名、列表時長「分秒」tag、返回回列表、標題跑馬燈 | `f53fb6c` |
| ✅ | 16.7 | merge + 部署 | — | merge `1da9020`；`DEEPGRAM_API_KEY` 已掛 Cloud Run（secret `busy-bee-deepgram-key:1`，runtime SA busy-bee-storage）；migration 000007 已隨 CI 自動套用；prod serving `687d52f`（2026-07-22 實測驗證） | `1da9020` |

---

## 依賴關係圖

```text
Phase 1（後端骨架）
  └─ Phase 2（DB 與 Auth）
       ├─ Phase 3（前端登入）
       │    └─ Phase 4（部署管線）
       │         └─ Phase 11（提醒與推播）
       └─ Phase 5（上傳流程）
            ├─ Phase 6（佇列與 STT）
            │    ├─ Phase 7（WS 通知）
            │    └─ Phase 9（LLM 生成）
            │         └─ Phase 10（歷史與搜尋）
            │              └─ Phase 12（Production 完善）
            └─ Phase 8（錄音 UI）

Phase 7 / 8 / 9 完成 Phase 6 後可平行進行
```

---

## Phase 17：紀錄情境化（F-SCENARIO）
> 里程碑：post-MVP | 🔄 程式完成，待裝置端驗收
> 把單一「會議」擴充為「紀錄」概念，錄音前選情境（會議/閒聊），AI 依情境產生結構化摘要區塊。設計取向 B-lite：情境只換 prompt 模板 + 輸出區塊定義，前端一套通用渲染器。詳見 `docs/ARCHITECTURE.md`「情境化擴充點」。

- 17.1 ✅ DB：migration 000009（`scenario` text + CHECK、`summary_sections` jsonb）、queries、sqlc
- 17.2 ✅ domain：`Scenario`/`ParseScenario`、`SummarySection`、`Summarizer` port、`Meeting`/`ScheduleParams` 加欄位
- 17.3 ✅ infra：`summary_meeting.md`/`summary_casual.md` prompt + `gemini.go` `Summarize()`（依情境選模板）
- 17.4 ✅ application：analyzing 階段改產結構化區塊（冪等）、移除 PRD/TechSpec 自動產生（保留供日後 on-demand）
- 17.5 ✅ API/handler：openapi + request/response 串接 scenario / summarySections
- 17.6 ✅ 前端：頁籤「會議」→「紀錄」、錄音前情境切換、清單情境標籤（標題前）、通用區塊渲染器、詳情頁整合、錄音標題依情境命名
- 17.7 ⬜ 裝置端 e2e 人工驗收 + merge/部署
- 17.8 ✅ 情境擴充「面試」（interview）：migration 000010（scenario CHECK 放寬）＋domain 常數/IsValid＋`summary_interview.md` prompt＋gemini 註冊＋openapi enum；前端 scenarioTheme 翠綠（emerald）＋label＋toggle 選項＋清單標籤配色（順帶把閒聊改天藍對齊錄音頁情境色）。後端 build/test 綠、前端 typecheck/lint 綠、本地 migration 000010 已套用（待裝置端 e2e）
- 17.9 ✅ 摘要區塊卡片化（對標競品 Aimture 版型）：`SummarySection.Items` `[]string`→`[]SummaryPoint{Text, Heading?, Speaker?}`＋容忍式 UnmarshalJSON（裸字串收斂）；meeting/interview 議題型區塊 prompt 改輸出 heading/text/speaker（casual 維持字串）；`SummarySections.tsx` 單一渲染器看資料決定樣式（有 heading→卡片＋講者徽章，否則條列），抽共用 `speakerColor.ts` 與逐字稿同色。TDD domain（三案）、後端 build/vet/test 綠、前端 typecheck/lint/build 綠

---

## Phase 18：行動項到期日 + 行事曆（F-ACTION 擴充）
> 里程碑：post-MVP | 🔄 程式完成，待裝置端驗收
> 把行動項的 `due_text`（原文如「下週五」）解析成真實日期，接上既有 Web Push 提醒；行動項可一鍵加入行事曆。對標競品「時程自動同步」。

- 18.1 ✅ 截止日解析：`action_items.md` prompt 加 `dueISO`（注入 `{{TODAY}}`=會議日期推算）＋domain `Extracted.DueISO`/`DueDate()`（TDD，解析成當日 09:00 UTC+8，固定時區避免容器缺 tzdata）
- 18.2 ✅ DB：migration 000011（`due_at`/`reminded_at` + 部分索引）、`InsertActionItem` 帶 due_at、`ListDueActionItemReminders`/`MarkActionItemReminded` 查詢、sqlc 重生成、repo mapping
- 18.3 ✅ 提醒：`ReminderUC` 擴充掃描到期行動項並推播「待辦提醒」（深連結 `/meetings/:id`），複用既有 push/sweeper（不新增常駐服務、scale-to-zero 不變）；`deliver` helper 抽共用（TDD 2 例：送達標記、暫時性失敗不標記）
- 18.4 ✅ API：`actionItemResponse` 加 `dueAt`、openapi ActionItem schema、重生 TS client
- 18.5 ✅ 行事曆 .ics（純前端，零後端成本）：`services/ics.ts` `buildICS`/`addToCalendar`（全日 VEVENT、RFC5545 轉義、`navigator.share` files 優先退回下載）＋`ActionItemList` 有 dueAt 顯示「加入行事曆」鈕
- 18.6 ⬜ 裝置端 e2e：真實錄音驗證 dueISO 解析正確、手動觸發 sweep 收到 Push、iOS 加入行事曆日期正確 + merge/部署
- 18.7 ✅ 詳情頁頁籤重構：新增「摘要」頁籤（原 hero 摘要卡改為第一個頁籤且預設選中）、頁籤移到標題/meta 下方 sticky；命名統一「行動項」→「待辦」（詳情頁 meta/頁籤/空狀態、Schedule 待辦卡）
- 18.9 ✅ 待辦就地編輯（比照逐字稿 ✏️）：domain `UpdateDescription` port + sqlc `UpdateActionItemDescription` + repo；`EditUC`（空描述擋 400、ErrNotFound→404，TDD 3 例）；PATCH `/action-items/:id` 改為 `Update`（帶 description 改內容 / 帶 done 改狀態）；前端 `editActionItem` client + `ActionItemList` 拆 `ActionItemRow` 加 ✏️ 就地編輯。另修錄音頁可左右滑（TabLayout main 補 `overflow-x-hidden`）
- 18.10 ✅ 待辦指派人：顯示端 assignee 經 speakerNames 解析（改名連動）並以講者色晶片呈現（修 orphaned 「B」排版）；新增待辦可指派成員（AddTodoForm select、InsertManual/AddUC/handler/openapi/client 帶 assignee，TDD 更新）；ActionItemRow 版面重排（描述＋✏️ 一行、指派晶片＋時限一行）
- 18.8 ✅ 手動新增待辦：migration 000012（`source` llm/manual + CHECK）、`DeleteActionItemsForMeeting` 只刪 llm（保護手動項不被重跑刪除）、domain `InsertManual` port、`AddUC`（owner 驗證 + 空描述擋 400，TDD 3 例）、`POST /meetings/:id/action-items` handler/route/openapi、前端 client `addMeetingActionItem` + 待辦頁 `AddTodoForm` 輸入框。後端 build/vet/test 全綠、前端 typecheck/lint/build 綠、本地 migration 000011/000012 已套用

---

## Phase 19：RAG 跨會議問答（F-QA）
> 里程碑：post-MVP | 🔄 已 merge（`59ec949`）+ 部署（2026-07-27），剩裝置端 e2e（19.8）
> 使用者用自然語言對本人全部會議提問，語意檢索相關片段 → LLM 生成帶 [n] 引用的答案（單次問答、無狀態、無新增資料表）。把 Phase 15 的 embedding 投資變現。八成重用既有基礎設施。

- 19.1 ✅ domain：`domain/search` 加 `Answerer` port、`QARetriever` port（ISP，與 ChunkRepository 分離）、`RetrievedChunk`/`QASource`/`QAResult` 型別
- 19.2 ✅ 檢索：`ChunkRepo.SearchSimilarForQA`（top-K 不做 DISTINCT ON、允許同會議多片段、JOIN meetings 取標題、`user_id` owner 過濾）
- 19.3 ✅ LLM：`GeminiClient.Answer` 實作 + `prompts/cross_meeting_qa.md`（僅依來源作答、[n] 標註、禁杜撰）；複用私有 `complete()`
- 19.4 ✅ use case：`application/search/QAUC`（embed → 檢索 → 濾門檻重編號 → 生成；**無相關片段不呼叫 LLM** 成本護欄），TDD 5 例（happy/濾門檻重編號/無結果不打 LLM/embed 錯/answerer 錯）
- 19.5 ✅ HTTP：`handler/qa`（依職責拆分 handler/request/response/ask）、`POST /api/v1/meetings/qa`、openapi first、問題長度 rune 截斷 500；handler 測試 4 例
- 19.6 ✅ 接線：`server.go` Deps + route、`main.go` `NewQAUC(llmClient, chunkRepo, llmClient)`
- 19.7 ✅ 前端：`askCrossMeetingQA` client + `AskPage`（textarea + 答案 [n] 內嵌連結 + 參考來源卡）、新增「問答」Tab、路由 `/ask`、重生 TS client。後端 build/test 全綠（27 packages）、前端 gen:api/typecheck/lint/build 綠
- 19.8 ⬜ 裝置端 e2e：對已索引會議提問→答案正確、[n] 連結可跳轉、無相關內容回提示且未打 LLM + merge/部署
- 19.9 ✅ 前端結果持久化：AskPage 用 react-markdown + prose 渲染（標題/段落/巢狀條列/粗體）、[n] 引用可點跳轉；最近一次問答存 localStorage（切頁/重整保留）、顯示建立時間、加「重新產生」鈕
- 19.10 ✅ 會議清單情境（列舉/時間型問題）：QAUC 除內容片段外，另把會議清單（標題/日期/摘要，取最近 40 場）餵給 LLM，並注入今日日期（UTC+8）供判讀「這週/上週」；`Answerer` 簽名加 `[]MeetingBrief`、prompt 分「會議清單」與「內容片段」兩來源；NoMatch 改為「內容與清單皆空」才成立，清單載入失敗則降級。修「這週開了什麼會議」等列舉問題答不出來。TDD 補 3 例（無片段有清單仍呼叫 LLM／皆空跳過 LLM／清單失敗降級）

---

## Phase 20：摘要 ↔ 音檔時間戳跳轉（F-DIARIZE 擴充）
> 里程碑：post-MVP | 🔄 已 merge（`59ec949`）+ 部署（2026-07-27），剩裝置端 e2e（20.6）
> 逐字稿→音檔跳轉本已具備（SegmentRow onSeek）；本階段補「摘要重點→音檔」：摘要產生時讓 LLM 為每個依據逐字稿的重點標 startMs，前端顯示可點時間戳跳到該音檔片段。

- 20.1 ✅ domain：`SummaryPoint` 加 `StartMs *int`（`startMs,omitempty`，JSONB 向後相容）；TDD 補解析測試（有/無 startMs）
- 20.2 ✅ 餵時間戳逐字稿：`process.go` 加 `timestampedTranscript`（每行 `[t=<毫秒>] 講者: 內容`，無片段退回純文字），Summarize 改吃此版本
- 20.3 ✅ prompt：4 個 summary_*.md 加「時間錨點」規則與範例——依據逐字稿的重點加 `startMs`（會議 decisions/topics、面試 qa_highlights/assessment、閒聊 key_points/conclusions、想法僅 idea_summary；想法的 AI 延伸區塊省略）
- 20.4 ✅ API：openapi `SummaryPoint.startMs`、重生 TS schema
- 20.5 ✅ 前端：`SummarySections` 加 `onSeek` + `TimeChip`（帶 startMs 的重點顯示可點 ▶ m:ss），`MeetingDetailPage` 傳入 `seekAudio`（與貼底 mini-player 共用 audio）
- 20.6 ⬜ 裝置端 e2e：錄新會議→摘要重點出現時間戳、點擊跳到音檔正確位置 + merge/部署（註：既有會議的摘要在此改動前產生、無 startMs，需新錄音或重新分析才會有）

---

## Phase 21：貼連結匯入（YouTube / Podcast / 直接音檔）
> 里程碑：post-MVP | 🔄 已 merge（`59ec949`）+ 部署（2026-07-27，Cloud Run image 已含 yt-dlp），剩裝置端 e2e（21.9）
> 對應：F-IMPORT
> 貼影片/音訊連結 → 後端抓取音訊放進 GCS → 接既有轉錄→摘要→待辦→索引管線（全部重用）。對準使用者「摘要線上影片」的真實用法。

- 21.1 ✅ domain：`Meeting.SourceURL`、`AudioStorage.Upload`（後端寫 GCS）、`AudioFetcher` port（`FetchedAudio`）
- 21.2 ✅ DB：migration 000014（`meetings.source_url`）、`CreateMeeting` 帶 source_url、sqlc 重生、repo mapping；本地已套用（v14）
- 21.3 ✅ `infrastructure/fetch`：直接音檔/Podcast 走 HTTP（副檔名/HEAD content-type 判定），YouTube/其他走 yt-dlp（先取 metadata 擋超長→抽 m4a）；成本護欄 ≤90 分鐘、≤200MB；暫存檔 Close 時清理。單元測試（URL 驗證、標題推導、路由）
- 21.4 ✅ `infrastructure/gcs`：`Upload` 實作
- 21.5 ✅ `application/meeting`：`ImportUC`（建 pending + SourceURL → enqueue，TDD 3 例）；`process.go` 加 `fetchStage`（STT 前，冪等：GCS 有音檔則跳過；抓取後以來源標題 best-effort 更新會議名，`TitleRenamer` ISP，TDD 3 例）
- 21.6 ✅ HTTP：`POST /meetings/import` handler/route/openapi + `main.go` 接線（Fetcher/Renamer）
- 21.7 ✅ Dockerfile：`apk add yt-dlp`
- 21.8 ✅ 前端：`importMeeting` client + `ImportLinkForm`（貼 URL→匯入）置於錄音頁（上傳下方「或」分隔），重生 TS client。後端 build/vet/test 全綠（27 pkg）、前端 typecheck/lint/build 綠
- 21.9 ⬜ 裝置端 e2e：貼 Podcast/直接音檔連結（本地免 yt-dlp）與 YouTube（需 `brew install yt-dlp`）各驗一次→標題自動帶入、轉錄摘要正常、超長被擋 + merge/部署（部署後 Cloud Run image 已含 yt-dlp）

---

## Phase 22：紀錄整理（情境/來源篩選 + 手動標籤，F-TAG）
> 里程碑：post-MVP | 🔄 已 merge（`59ec949`）+ 部署（2026-07-27），剩裝置端 e2e（22.6）
> 紀錄變多後的分類：情境（會議/閒聊/面試/想法）與來源（錄音/匯入）用現成資料做篩選；再加使用者自訂標籤。

- 22.1 ✅ DB：migration 000015（`meetings.tags text[]`）、`UpdateMeetingTags` query、sqlc 重生、repo `UpdateTags` + mapping；本地已套用（v15）
- 22.2 ✅ domain：`Meeting.Tags`、`ManageRepository.UpdateTags`
- 22.3 ✅ 應用層：`ManageUC.SetTags`（清洗：去空白/截長 30/去重/上限 20，TDD 2 例）
- 22.4 ✅ HTTP：`PATCH /meetings/:id/tags` handler/route/openapi；meeting response 加 `tags` + `imported`（供前端篩選）
- 22.5 ✅ 前端：紀錄頁篩選列（情境晶片 + 錄音/匯入 + 標籤晶片，client-side 過濾）、詳情頁 `TagEditor`（就地加/刪標籤）、列表卡顯示「匯入」徽章與標籤、`updateMeetingTags` client、重生 TS。後端 vet/test 全綠、前端 typecheck/lint/build 綠
- 22.6 ⬜ 裝置端 e2e：加標籤→列表出現→按標籤/情境/來源篩選正確 + merge/部署

---

## Phase 23：分享匯入（剪貼簿 + ?import 參數 + Android 分享目標，F-IMPORT 擴充）
> 里程碑：post-MVP | 🔄 已 merge（`59ec949`）+ 部署（2026-07-27），剩裝置端 e2e（23.6）
> 降低匯入摩擦。iOS Safari 不支援標準 Web Share Target，故 iOS 走「剪貼簿貼上 + ?import 參數（可配 iOS 捷徑）」，Android 順手加 share_target。全部共用既有 `importMeeting`（純前端）。

- 23.1 ✅ `services/url.ts`：`extractURL`（從分享文字抽 http(s) 連結，容忍無協定）
- 23.2 ✅ `hooks/useShareImport.ts`：讀 `?import=` 或 share_target 的 `url`/`text` → 自動匯入 → 導向紀錄頁；清 query 防重複（handled ref）
- 23.3 ✅ `RecordPage` 掛 hook + 匯入中/失敗提示
- 23.4 ✅ `ImportLinkForm`：「貼上剪貼簿」按鈕（使用者手勢讀 clipboard → extractURL 填入，iOS 可行）
- 23.5 ✅ manifest `share_target`（action `/`、GET、url/text/title；Android/桌面 Chrome）
- 23.6 ⬜ 裝置端 e2e：`?import=<url>` 開啟自動匯入、剪貼簿貼上、Android 安裝後從 YouTube 分享 + iOS 捷徑教學（可選）+ merge/部署

---

## Phase 24：AI 自動標籤（F-TAG 擴充）
> 里程碑：post-MVP | 🔄 已 merge（`59ec949`）+ 部署（2026-07-27），剩裝置端 e2e（24.5）
> 摘要產生時 LLM 順便給 2～4 個主題標籤，自動歸類；與手動標籤共用同一 `tags` 欄位、可再編輯。

- 24.1 ✅ domain：`Summarizer.Summarize` 回傳改 `SummaryResult{Sections, Tags}`
- 24.2 ✅ LLM：4 個 summary_*.md 加最外層 `tags`（2～4 主題標籤）規則與範例；`GeminiClient.Summarize` 解析 tags
- 24.3 ✅ 應用層：`generateSummarySections` 存 sections 後 best-effort 寫 AI 標籤（`cleanAutoTags` 去空白/去重/上限 5）；`TagWriter` ISP dep（*MeetingRepo），此時尚無手動標籤故直接覆寫。TDD 1 例（清洗）
- 24.4 ✅ 接線：`main.go` ProcessDeps.TagWriter = meetingRepo；假 Summarizer 簽名更新。後端 build/test 全綠（前端無需改，tags 欄位既有）
- 24.5 ⬜ 裝置端 e2e：新錄音/匯入完成後自動出現標籤、可手動增刪、按標籤篩選 + merge/部署（既有紀錄需「重新處理」才長出）

---

## Phase 25：per-meeting STT 語言選擇（F-LANGUAGE）
> 里程碑：post-MVP | 🔄 程式完成，待裝置端 e2e + merge/部署
> 把 Deepgram STT 語言從全域 config 寫死 zh-TW 改成每筆會議可選：中文(zh-TW)/英文(en-US)/自動偵測(auto)。
> 已實測：`language=multi` 對純中文音訊會壞掉（幾乎丟失內容，ADR-011 踩坑至今未修，不採用）；`detect_language=true` 正確可用但中文輸出為簡體（需後製轉繁）、中英夾雜斷詞略遜於明確指定語言。詳見 `docs/ARCHITECTURE.md` ADR-014。

- 25.1 ✅ DB：migration 000016（`language` text + CHECK `zh-TW/en-US/auto`）、`CreateMeeting`/`CreateScheduledMeeting` query 加欄位、sqlc 重生、repo `Create`/`CreateScheduled`/`toDomainMeeting` 加轉換
- 25.2 ✅ domain：`Language`/`ParseLanguage`（TDD）、`Meeting`/`ScheduleParams` 加欄位、`STTClient.Transcribe` 簽名加 language 參數
- 25.3 ✅ infra：`infrastructure/stt/deepgram.go` 抽出 `buildDeepgramQuery`、auto 分支走 `detect_language=true`（不用 `language=multi`）+ 簡轉繁後製（新增 `github.com/longbridgeapp/opencc` 依賴，go:embed 內嵌詞典無外部檔案風險）；Groq/Gemini client 同步簽名（未 wire，忽略參數）
- 25.4 ✅ application：create/import/schedule 加 `Language` 輸入 + `ParseLanguage`；process.go 轉發 `m.Language` 給 STT；排程編輯不可改語言（比照 scenario）
- 25.5 ✅ API/handler：openapi（Meeting schema + 三個 create endpoint）+ request/response 串接 language；重生 TS client
- 25.6 ✅ 前端：新增 `LanguageSelect`（原生 select，中文/英文/自動偵測）；`RecordPage`/`ScheduleForm` 整合，語言比照情境傳遞給 Recorder/Upload/Import；`uploadAudio` 簽名收斂為 options 物件（`{scenario, language}`）
- 25.7 ⬜ 裝置端 e2e（中/英/自動偵測各一段音檔，確認自動偵測中文輸出為繁體）+ merge/部署

## Phase 26：收音不佳時的報告完整度（F-DOCGEN 品質強化）
> 里程碑：post-MVP | 🔄 程式完成，待真實低品質錄音驗證 + merge/部署
> 報告只依逐字稿生成，收音差時錯字會被當事實、漏字直接遺漏。詳見 `docs/ARCHITECTURE.md` ADR-015。

- 26.1 ✅ STT：Deepgram `confidence` < 0.6 的字詞於 `TranscriptSegment.MarkedText` 以「〔?…〕」標記（`Text` 不變、不對前端輸出）；auto 簡轉繁同步轉 MarkedText
- 26.2 ✅ application：摘要/行動項改吃 `AnalysisText()`（`timestampedTranscript` / 新增 `analysisTranscript`）；手動編輯段落清空 MarkedText
- 26.3 ✅ prompt：五個模板加 ASR 容錯規則（修正明顯同音錯字、不補事實、不清處加註「（語音不清，待確認）」）
- 26.4 ✅ nova-3 改送 `keyterm`（去權重後綴），nova-2 維持 `keywords`
- 26.6 ✅ LLM 成本：`gemini-3*` 一律設 `thinkingLevel=LOW`（`llm.generateConfig`）。實測 gemini-3-flash-preview 摘要 prompt：high 每次多 1.1k–2.2k thinking token、low 為 0，JSON 輸出正常
- 26.7 ✅ 中文模式英文片段接合（`k er net es` → `kernetes`）；實測 nova-3 vs nova-2：nova-3 中文明顯較準（小王/金流串接進度），zh-TW 與 auto 皆正常（空稿問題僅限 `language=multi`）；重噪音下兩者皆會漏內容
- 26.8 ✅ 模型 A/B（同一份帶錯字逐字稿）：3.1-flash-lite 完全不遵守「待確認」規則、3-flash-preview 與 3.5-flash-lite 皆遵守 → prod 改 `GEMINI_MODEL=gemini-3.5-flash-lite`（GA、較便宜）、`DEEPGRAM_MODEL=nova-3`
- 26.5 ⬜ 用真實嘈雜/小聲錄音比較前後報告，視結果調整門檻 0.6；確認 prod `DEEPGRAM_MODEL` 與 `DEEPGRAM_KEYWORDS` 實際值

## Phase 27：AI 錄音重新校正（F-CORRECT）
> 里程碑：post-MVP | 🔄 程式完成，待使用者 e2e + merge/部署
> 規格 `docs/superpowers/specs/2026-10-10-ai-transcript-correction-design.md`；計畫 `docs/superpowers/plans/2026-10-10-ai-transcript-correction.md`；ADR-016。

- 27.1 ✅ 段落 `manuallyEdited`/`originalText`、`UncertainRatio`、詳情 API `uncertainRatio` — `a5f9e19`
- 27.2 ✅ migration 000017（`transcript_corrections`、`action_items.edited` + 保守回填）、sqlc — `0e1a105`
- 27.3 ✅ `domain/correction` entity/ports、錯誤碼 40902–40905 — `98551b7`
- 27.4 ✅ 切段 `PlanChunks`、`ValidatePatches`、`ApplyPatches` — `25e53f4`
- 27.5 ✅ 行動項合併 `SplitActionItems`/`PlanMerge`、`ExtractExcluding` — `6dd6904`
- 27.6 ✅ `CorrectionRepo`（原子套用/還原，整合測試）— `b9730e6`
- 27.7 ✅ ffmpeg `CutClip`、`CompressToTempFile`、Gemini `CorrectChunk` + `prompts/correct_transcript.md` — `b9d13d4`
- 27.8 ✅ Start/Execute/Revert/Get use cases、WS `correctionStatus` — `d799f00`
- 27.9 ✅ 校正佇列 + sweeper（`NewSweeperFunc`）+ main 組裝 — `89bf706`
- 27.10 ✅ HTTP `GET/POST /meetings/{id}/correction`、`POST …/correction/revert` + OpenAPI — `15c6e26`
- 27.11 ✅ 前端 `CorrectionPanel`、段落「AI 已校正」標籤與原文 Sheet — `efa2627`
- 27.12 ⬜ 使用者裝置端 e2e（嘈雜錄音、還原、校正中手動編輯、行動項保留、≥ 40 分鐘長錄音）+ merge/部署

## Phase 28：摘要細節化 + 模型自動備援
> 里程碑：post-MVP | 🔄 待使用者驗收
> 對應：F-DOCGEN
> 見 `docs/ARCHITECTURE.md` ADR-017。

- 28.1 ✅ `GeminiClient` 主模型 404/NOT_FOUND 自動改用 `GEMINI_FALLBACK_MODEL`（預設 gemini-3.5-flash）；預設主模型固定 gemini-3-flash-preview
- 28.2 ✅ 會議 prompt：具體性規則 + `details` / `open_questions` 區塊 + 放寬字數；閒聊/面試套用具體性規則
- 28.3 ✅ prod `GEMINI_MODEL` 改回 gemini-3-flash-preview（使用者執行 gcloud，revision `busy-bee-api-00054-d69`）
- 28.4 ⬜ 使用者以原 40 分鐘會議重跑 AI 校正驗收；閒聊/面試以真實錄音確認

---

## Phase 29：前端上線前稽核修正
> 里程碑：post-MVP | 🔄 待裝置端驗收
> 對應：N-3、N-6
> 來源：2026-10-13 `/frontend-launch-audit`（分支 `fix/fe-audit`）。

- 29.1 ✅ F1 錄音檔名改用本地時間（原 `toISOString` 為 UTC，標題少 8 小時）`1116665`
- 29.2 ✅ 錄音位元率固定 32 kbps（省上傳/GCS；200MB ≈ 13 小時）`ab43313`
- 29.3 ✅ F2 分享/捷徑 `?import=` 不再自動匯入，改預填貼連結視窗由使用者確認（外部連結可觸發付費處理）`02dff5f`
- 29.4 ✅ F3 上傳前檢查 200MB 上限 `14041c0`
- 29.5 ✅ F4 API 請求逾時（30 秒；問答 90 秒）與斷網可讀錯誤 `da5b313`
- 29.6 ✅ F5 登出/授權失效清除本機問答紀錄 `fc20ff3`
- 29.7 ✅ F6 允許縮放（WCAG 1.4.4），手機輸入框 16px 防 iOS 聚焦放大 `45ee350`
- 29.8 ✅ F7 AI 校正「還原」加確認視窗 `fc191a0`
- 29.9 ✅ F8/F9 推播點擊只導向本站、移除 SW 除錯 log `18ac261`
- 29.10 ✅ F10 AuthProvider 拆檔（lint 零警告）`da50ddf`
- 29.11 ✅ F11 排程提醒：scale-to-zero 下不另設 Cloud Scheduler，接受 instance 喚醒後才補發（2026-10-13 使用者決策：省成本）
- 29.12 ⬜ 未驗證項：正式網址安全標頭（`firebase.json` 未設 headers）、Firebase API key 網域限制、`npm audit`、iOS/Android 實機走查、Lighthouse/axe、前端錯誤監控

---

## Phase 30：即時會議助理（F-LIVE）
> 里程碑：post-MVP | 🔄 已部署（`779c0eb`），待實機驗收
> 設計：`docs/superpowers/specs/2026-10-15-live-meeting-assistant-design.md`、ADR-018

- 30.1 ✅ 設計 spec（使用者確認：Meet 先行、Teams 留洞、A/C/D 功能、省錢版＋麥克風開關、會前資料、錄音救回）`a634051`
- 30.2 ✅ Task 0 實測：nova-3 zh-TW 串流可用（繁體輸出）、nova-2 串流不可用；本地 Deepgram 金鑰權限不足無法 grant（見 30.9）；SSE 經 Hosting 未證實 → 提問改一般請求
- 30.3 ✅ 資料層：migration 000018（`live` 狀態、`live_notes`/`live_seconds`/`live_started_at`、`meeting_contexts`、`users.live_mic_transcription`）＋整合測試 `d5f4e87`
- 30.4 ✅ 後端 API：開始、短效金鑰、心跳用量上限、即時重點、提問、結束；會前資料 CRUD（PDF 由 Gemini 轉文字）；偏好；OpenAPI `ab663f8`
- 30.5 ✅ 前端：`src/live/`（音訊來源、PCM 串流 client、重點排程、IndexedDB 備份、session、救回）＋ LivePage、設定開關、排程/詳情整合 `d6fd75f`
- 30.6 ✅ 會前資料帶入會後流程（整批 STT 術語、摘要、行動項、AI 校正）`d9d2de4`
- 30.7 ✅ 真實 Gemini 冒煙測試：即時重點 1.8 秒、提問 4.6 秒（正確標來源、查無依據時明說）
- 30.8 ✅ 文件：PRODUCT F-LIVE、ADR-018、CLAUDE.md
- 30.9 ✅ **部署前**：Deepgram 主金鑰需 Member 以上權限（現有金鑰 grant 回 403）→ 於 Deepgram console 建新金鑰並更新 Secret Manager `DEEPGRAM_API_KEY`（或另設專用金鑰）
- 30.10 ⬜ 實機驗收：真實 Meet 30 分鐘以上、多人發言、分頁關閉救回、麥克風開關各一場；確認即時延遲與費用
- 30.11 🔄 面試與一般會議可使用會前資料、即時回答建議與中英翻譯。履歷專屬介面尚未排程。

---

## Phase 31：前端設計刷新
> 里程碑：post-MVP | 🔄 待目視驗收
> 對應：N-6（亮色對比、焦點環、縮放後版面）

- 31.1 ✅ A 設計系統：`accent-fg`/`danger`/`success`/`warning` token；btn-primary 改深字配琥珀底；`text-title/heading/body/caption/micro` 字級；`.btn`/`.input` focus-visible；`btn-danger`；`scenarioTheme` 補 `chip`/`dot` 並移除重複配色 `407af63`
- 31.2 ✅ B 版面收斂：TopBar 顯示頁名（分頁定義抽到 `navTabs.ts`）、TabBar 作用中膠囊底；詳情頁 AI 校正／會前資料／刪除收進「⋯」選單、meta 與標籤合併一行、分頁列可橫捲＋匯出貼右；CorrectionPanel 只在有狀態時顯示；錄音鈕去旋轉光點、聲納 3→2 層；情境切換與語言選單同高 `57d916c`
- 31.3 ✅ C 體驗細節：MeetingList 每列固定三行＋日期分組；紀錄頁單排篩選＋篩選 Sheet；`EmptyState`；問答範例問題與骨架；設定分組＋主題三段（跟隨系統）；`dateGroupLabel`/`formatShortDateTime`（含測試）`e2a070b`
- 31.4 ⬜ 實機目視驗收：390px／1280px × 亮／暗，逐頁（錄音、紀錄、詳情、問答、行程、設定、登入）；鍵盤 Tab 走主要流程

---

## Phase 32：後端上線稽核修正
> 里程碑：post-MVP | 🔄 待部署後確認
> 對應：N-3、N-2
> 來源：2026-10-18 `/backend-launch-audit`（分支 `fix/launch-audit`）；無 migration。

- 32.1 ✅ B1 SSRF：新增 `infrastructure/netguard`（連線時檢查實際 IP，轉址也檢查）；貼連結匯入呼叫 yt-dlp 前先擋內網 host；推播端點限 FCM／Mozilla／Apple／WNS `6e4ef53`
- 32.2 ✅ B2 限流移到 Auth 之後、以 Firebase UID 為 key（Gin 預設信任所有 proxy，偽造 X-Forwarded-For 可換額度）`ad21b82`
- 32.3 ✅ B3 全域 body 上限 1MB（會前資料上傳依檔案上限），超過回 413／41302 `98fd5f8`
- 32.4 ✅ B4 大檔暫存共用名額（/tmp 在 Cloud Run 算記憶體）；壓縮後立刻刪原始輸入 `d9d230d`
- 32.5 ✅ B5 白名單只認 `email_verified=true`（HTTP 與 WebSocket）`7dd172b`
- 32.6 ✅ B6 推播訂閱刪除須比對 user_id；log 改記 subscription_id `260b260`
- 32.7 ✅ B7 正式環境漏設 `FRONTEND_ORIGINS` 啟動即 log `config.insecure`；正式環境已由使用者設定 `5b0f922`
- 32.8 ✅ B8 http.Server `ReadHeaderTimeout`／`IdleTimeout`；基底映像釘 digest＋Dependabot；CI 加 govulncheck（不擋部署）`f83b0ba`／`8d32349`／`e39f966`；govulncheck 抓到的模組漏洞已升級（x/net、grpc、otel、quic-go 等），`go` 指令對齊正式 image 的 1.26.9 `0a8a723`；CI setup-go 啟用模組快取 `2988435`；套用 Dependabot PR #1–#4（golang 1.27-alpine、alpine 3.24、Actions 大版本、Go 依賴群組），`go` 指令改 1.27.2 對齊 image（本機 Go 1.27.2 單元＋DB/STT 整合測試、govulncheck 0 漏洞、image 實建 ffmpeg 8.1 壓縮與 yt-dlp 2026.08.19 皆通過）
- 32.9 ⬜ 未做（待決）：yt-dlp 改 pip 釘版（alpine 3.24 後 apk 版已到 2026.08.19，是否仍需釘版與 deno 待 YouTube 實測）、golangci-lint 進 CI、Neon 備份還原演練、各供應商預算警示、Cloud Run 與 Neon 跨區
- 32.10 🔄 部署後確認：`/version` 回 `0a8a723`、啟動 log 無 `config.insecure`、govulncheck job 綠燈（皆 2026-10-18 確認）；剩 Android/iOS 推播訂閱實機確認

---

## Phase 33：即時會議無聲排查 + 逐字稿修正工具
> 里程碑：post-MVP | 🔄 程式完成，待部署與裝置端驗收
> 對應：F-LIVE、F-DIARIZE、F-CORRECT
> 來源：2026-11-03 iPhone 錄音只上傳 5 bytes（33.8、33.9）；2026-10-21 使用者實測即時會議「選完分頁音訊後一直轉」——日誌顯示第一場 92 秒錄音全程 -90 dB（完全無聲）→ STT 空稿被重試 3 次約 8 分鐘才失敗；另回報英文縮寫辨識錯誤（DVA → DBA）無法一次修正。migration 000019。

- 33.1 ✅ STT 轉不出任何文字時不重試，直接標失敗並提示檢查收音（`NonRetryable` / `ErrNoSpeech`）`0da4d69`
- 33.2 ✅ 即時會議持續 15 秒收不到聲音時提醒，並隨心跳回報瀏覽器端音訊狀態（log `live.audio_diagnostics`）`faeada3`
- 33.3 ✅ 逐字稿尋找與取代（`POST /meetings/:id/transcript/replace`，dryRun 預覽；可一併取代摘要與行動項）`78b015e`
- 33.4 ✅ AI 校正前選填補充：錯字對照先套用、補充說明只給校正 prompt、不進報告（`transcript_corrections.guidance`）`d010cb2`
- 33.5 ⬜ 部署後裝置端驗收：重測即時會議（分享有聲音的 Meet 分頁，看提醒與 log）、尋找與取代 DBA→DVA、帶補充的 AI 校正；iPhone 錄音中開通話，看是否跳出「沒有收到麥克風的聲音」
- 33.7 ✅ govulncheck 抓到 crypto/x509 漏洞（GO-2026-6809，go1.27.2）：基底映像與 `go` 指令升到 1.27.3 `f45447b`
- 33.8 ✅ Deepgram 回 400 不再重試；音檔無法解析（損毀、空檔）標 `ErrUnreadableAudio` 並顯示對應原因 `d3013b4`
- 33.9 ✅ 錄音中音軌被靜音或 10 秒收不到聲音資料即提醒；結束時音檔小於 1 KB 不上傳並提示重錄（`useRecorder`，首度補上 hook 測試）`（見本 commit）`
- 33.6 ✅ 個人與專案詞彙表已實作，單獨重新產生正式摘要見 Phase 47。

## Phase 34：即時會議日誌檢查修正
> 里程碑：post-MVP | 🔄 已部署 production，待驗收（34.5）
> 對應：F-LIVE、F-STATUS、F-CORRECT
> 來源：2026-11-21 檢查 11/04、11/18 兩場即時會議的 production log。11/18（20 分鐘）主流程正常，但 06:27 `live.audio_diagnostics` 顯示 `mic_track=ended`（麥克風中途斷掉，使用者沒有收到提示）；11/04 那場刪除後本機備份殘留，11/18 又跳出救回提示（DELETE 404）；已完成會議的詳情頁開著，會後 19 小時被重抓約 50 次、6 次冷啟動；app log 沒有 severity，`severity>=ERROR` 查不到。

- 34.1 ✅ 麥克風音軌 `ended` → 提醒＋「重新連接麥克風」（接回混音錄音、換掉麥克風辨識）；立即回報 `live.audio_diagnostics` `reason=mic_ended` `bf4ec57`
- 34.2 ✅ 刪除會議時一併清 IndexedDB 即時錄音備份 `1e3f9ed`
- 34.3 ✅ 已完成／失敗且沒有校正進行中的詳情頁不連 WS、回前景不 resync（`useMeetingStatusSocket` 新增 `enabled`；重新啟用時補抓一次） `1e3f9ed`
- 34.4 ✅ slog 頂層 `level` 改輸出 `severity`（WARN→WARNING），Cloud Logging 可用 severity 篩選 `a073f8c`
- 34.7 ✅ govulncheck 抓到 net/http 漏洞（GO-2026-6859，go1.27.3）：`go.mod` 與基底映像 digest 升到 1.27.4（見本 commit）
- 34.5 ⬜ 部署後驗收：即時會議中斷開藍牙耳機或拔掉麥克風，應看到提醒，重新連接後恢復；log 有 `reason=mic_ended` 且 `severity=WARNING`；已完成會議詳情頁開著切換分頁，不再出現重抓
- 34.6 ⬜ 觀察：即時重點前三次 6–8.6 秒，之後約 3 秒（11/18），多累積幾場再判斷要不要處理

## Phase 35：分享改善（.md 檔、錄音檔）＋ 錄音頁黑塊
> 里程碑：post-MVP | 🔄 程式完成（分支 `feat/share-files`），待 merge、部署與 iPhone 驗收
> 對應：F-EXPORT、F-RECORD
> 來源：2026-11-21 使用者回報 iPhone AirDrop 逐字稿到 Mac 出現「未設定應用程式來打開 URL A:…」（原本以純文字分享，開頭「A:」被 macOS 當成 URL scheme）；希望也能分享錄音檔給 AI agent 分析；錄音中畫面左上出現黑色方塊。

- 35.1 ✅ 匯出列「分享」改以 `.md` 檔分享（`navigator.share({ files })`），不支援時改為下載；共用 `services/shareFile.ts`（見本 commit）
- 35.2 ✅ 詳情頁「⋯」新增「分享錄音檔」：先下載（顯示進度），再點「分享」／「下載」（iOS 的 share 必須在點按當下呼叫）；副檔名依 Content-Type（m4a／webm）（見本 commit）
- 35.3 ✅ 錄音頁背景光暈改用放射漸層，不再用大面積 blur 濾鏡（疑為 iOS Safari 繪製出黑色方塊的原因）（見本 commit）
- 35.4 ⬜ iPhone 驗收：AirDrop 逐字稿到 Mac 收到 .md 檔；分享錄音檔可 AirDrop 並播放；錄音中黑色方塊不再出現

## Phase 36：AI 自動命名會議標題 ＋ 列表情境標籤
> 里程碑：post-MVP | 🔄 程式完成，待部署與驗收
> 對應：F-SCENARIO、F-SEARCH（列表辨識度）
> 來源：2026-11-30 使用者回報列表標題只有「會議錄音＋日期」，難以分辨是哪一場；日期與類型應做成標籤，不佔標題。

- 36.1 ✅ 摘要 prompt（四個情境）同一次呼叫多回傳 `title`（8～20 字、不含日期與情境字樣）；分析階段以 AI 標題改名（best-effort、匯入會議保留來源標題；使用者不滿意可自行修改）（見本 commit）
- 36.2 ✅ 列表改版：移除情境色點、meta 列顯示情境標籤（沿用詳情頁 `chip` 配色）；時間移到標題列右側（未完成改顯示狀態），標題加粗（見本 commit）
- 36.3 ⬜ 部署後驗收：錄音、上傳、即時會議各一次，確認標題具體可辨；YouTube 匯入保留原標題
- 36.4 ✅ iOS 主畫面 App 開啟時底部分頁偏高（`100dvh` 少算 black-translucent 狀態列）→ `TabLayout` 改 `fixed inset-0`；彈出面板遇鍵盤被遮住 → `Sheet` 依 visualViewport 上移（見本 commit）
- 36.5 🔄 尋找與取代「摘要有改、逐字稿沒改」：log 顯示該次逐字稿 0 處（字只存在於 AI 整理過的摘要）。已加預覽提醒「逐字稿裡找不到」（見本 commit）；比對放寬方式待使用者提供實例

## Phase 37：系統 bug 掃描修正
> 里程碑：post-MVP | 🔄 程式完成，待部署與 iPhone 驗收
> 來源：2026-12-07 唯讀掃描（背景 agent）回報 8 項，逐一對照程式確認後修正。

- 37.1 ✅ 錄音中切分頁會卸載錄音頁、遺失錄音且麥克風未釋放 → `recordingGuard` 全域旗標，分頁列／頭像點擊時攔截並提醒；卸載安全網停止錄音、釋放麥克風（見本 commit）
- 37.2 ✅ 列表處理完成仍顯示舊標題／標籤 → `useMeetings` 收到 completed 事件時重抓（見本 commit）
- 37.3 ✅ 列表搜尋舊回應蓋掉新結果 → 載入序號只採用最新回應（見本 commit）
- 37.4 ✅ 詳情頁任何操作失敗都換成整頁紅字且無出口 → 拆成 `error`（首次載入失敗，加「回紀錄列表／重新載入」）與 `notice`（可關閉提示）；背景重載失敗保留畫面（見本 commit）
- 37.5 ✅ 處理中改標題，PATCH 回來用舊 meeting 物件蓋回 → 改函式更新（見本 commit）
- 37.6 ✅ 音檔簽名網址 15 分鐘過期後播放無反應 → 播放出錯且網址已取得超過 1 分鐘時重抓並從原位置續播（見本 commit）
- 37.7 ✅ 重新處理（failed → pending）未發布狀態事件（違反 Worker 規範）→ `RetryUC` 注入 notifier（見本 commit）
- 37.8 ⬜ 部署後驗收：錄音中點其他分頁被擋下；等處理完成列表自動換成 AI 標題；詳情頁放 20 分鐘後仍可播放
- 37.9 ✅ 保留排程、即時與手動標題，允許採用 AI 建議。AI 不覆寫手動標籤。

---

## Phase 38–45：會議輔助與個人專案（2026-12-27）

- 38 ✅ 本機一般錄音救回、詞彙管理、記住修正、低信心段落、雙路音量與語言降級提醒。
- 39 ✅ Chrome 迷你窗、快捷提問、會中標記、斷線與收音狀態。
- 40 ✅ 按需即時中英文翻譯、回覆、追問、風險、解釋、會末檢查。已新增帶 owner 檢查及冷卻的 AI API。
- 41 ✅ 搜尋與講者篩選、回顧卡、選段問答、發言統計和待辦缺漏分析。
- 42 ✅ 專案背景與詞彙、限定範圍的多輪跨會議問答、來源時間連結。
- 43 ✅ 專案決議歷史與比較、會前準備、待辦期限與提前提醒。
- 44 ✅ 會後文件模板、可編輯的外部工具草稿，使用者主動複製或分享。
- 45 🔄 桌機分享音訊、手機麥克風、僅即時模式、保留偏好與到期清理。實機與外部服務驗收待辦如下。
- 45.1 ⬜ 測試資料庫升級 19 → 20 → 21 → 22 → 23，確認降版、版本衝突、本人限定、校正與刪音競態、到期重試及刪會議後的用量。測試 DB、ADC 與 ffmpeg 環境人工確認後執行整合測試。
- 45.2 ⬜ Chrome 測 Meet、Teams、Zoom、Discord 分頁與系統分享、迷你窗和 30–90 分鐘多人會議。檢查斷線、拔耳機、切換分頁、標記、語言、翻譯費用和來源正確性。
- 45.3 ⬜ iOS 與 Android 確認一般／即時錄音、鎖屏、權限中斷、同帳號救回、跨帳號隔離、暫存模式、推播和行事曆。
- 45.4 ⬜ 真實供應商驗收個人術語、文件、跨場引用、草稿分享，確認舊會議相容性後部署。

## Phase 46、47：上線前穩定性與摘要編輯（2026-12-27）

- 46.1 ✅ 審查錄音中斷、救回、長錄音記憶體與後端資料競態。
- 46.2 ✅ 手機介面、前端錯誤診斷與個人 AI 用量及預算提示。
- 46.3 ✅ CI 納入 Vitest、資料庫 19→23 降升版測試。PR #8 首輪 DB 與 STT 整合測試通過。
- 47.1 ✅ 摘要草稿、指令與局部重寫，不動待辦與逐字稿。
- 47.2 ✅ 原文定位、儲存及管理自訂模板、歷史比較與還原。
- 47.3 ✅ 併發與帳號隔離單元測試、文件、型別與靜態檢查。Chromium 模擬 320／390／1280px 寬度操作摘要草稿、歷史及還原，未連線真實服務。
- 46–47 ⬜ 部署後實機驗收沿用 45.1–45.4，含長錄音耗電、AI 延遲和實際費用。
- 48 ⏸ 個人工作助理，待實測回饋後再排程。

## Phase 49：跨國會議即時化（2026-12-29）

> 起因：英文會議實測時，回覆建議慢、只有英文，「怎麼回」與「英文回答」重疊；開會中無法切換辨識語言。ADR-021。

- 49.1 ✅ 「英文回答」併入「怎麼回」：回覆語言跟著目前辨識語言（en-US → 英文並附「中文：」翻譯），後端仍接受舊的 reply-en。
- 49.2 ✅ 回覆語氣：正式、輕鬆、婉拒、爭取時間，點了就送出。
- 49.3 ✅ `POST /meetings/{id}/assist/stream` SSE 串流；reply 只送最近 3000 字、gemini-3 flash 用 minimal thinking；串流未收到文字就失敗時退回 `/assist`。
- 49.4 ✅ 會中切換辨識語言（`live/token?language=`，不寫回會議）；字幕翻譯批次延遲 750→400 ms。
- 49.5 ✅ 會後 en-US 轉錄固定用 nova-3（中文維持設定模型）。
- 49.6 ⬜ 實機驗收：英文會議按「怎麼回」1–2 秒內開始出字；會中切換語言後字幕正確；Cloud Run 上 SSE 未被緩衝。

### 部署前後驗收

完整步驟見[手機、桌機與既有資料驗收清單](ACCEPTANCE-37-47.md)。

- ⬜ 合併前確認正式資料庫可還原的備份與時間點。先回退程式時保留新版欄位，避免直接降版移除模板、提醒、計量或摘要歷史。
- ⬜ 升級後用一場舊會議確認原摘要、已完成待辦及音檔可讀，在一場測試會議編輯與保留一區、改寫另一區、跳轉原文、套用模板與還原版本。
- ⬜ iPhone 先錄兩分鐘測中斷救回，再測長會議、鎖屏、耳機與來電。設定頁人工核對費率、用量、診斷紀錄與帳單。

## 功能建議追蹤
> 來源：2026-12-07 討論。使用者決定先寫入 PLAN，之後再挑選排入 Phase。

| 建議 | 解決什麼 | 可沿用的現有基礎 |
|------|---------|----------------|
| ✅ 個人與專案詞彙 | 已接入辨識與校正 | Phase 38、42 |
| 🔄 相關會議串連 | 已有會前摘要與專案歷史，未將待辦內容加進排程推播 | Phase 43 |
| ✅ 講者名稱候選 | 沿用同帳號手動輸入的名稱 | Phase 41 |
| **每週回顧推播**：每週一推播本週會議數、未完成行動項 | 待辦不被遺忘 | 推播、`PendingActionItems` |
| ✅ 行動項到期提醒 | 新增提前時間與手動設定期限 | Phase 18、43 |

---

## Session Log

| 日期 | 完成事項 | Commit |
|------|---------|--------|
| 2026-12-27 | Phase 47 摘要編輯、版本、原文定位、模板。前端 57 個檔案 294 項測試、型別、lint、PWA 建置及後端 40 個套件、go vet 通過。資料庫整合測試已編譯，含 000023，待 CI 與實機。 | 3238d56 |
| 2026-12-27 | Phase 46 穩定性、診斷、計量與 CI，前端 273 項測試通過。 | 198c736 |
| 2026-12-27 | Phase 38–45 實作。已更新 OpenAPI、sqlc、TS client。後端 40 個套件單元測試及 go vet 通過，前端 50 個測試檔、249 項測試、型別檢查、lint 和 PWA 建置通過。migration 000020、000021 尚未套用，環境驗收見 45.1–45.4 | 15a9376 |
| 2026-12-07 | **bug 掃描修正（Phase 37）**：背景 agent 唯讀掃描回報 8 項，核對後修 7 項（錄音切頁遺失、列表標題不更新、搜尋競態、詳情頁錯誤死路、改名舊物件、音檔網址過期、重新處理未發事件）；功能建議寫入 PLAN 待評估。後端 `go test ./...`、前端 155 測試、typecheck、lint、build 全綠（`localData.test.ts` 既有失敗） | 見本 commit |
| 2026-12-05 | **iOS 版面修正**：底部分頁開啟偏高、輸入面板被鍵盤遮住；查 log 確認取代逐字稿 0 處的原因（36.5 待補資訊）。前端 143 測試通過（`localData.test.ts` 既有失敗） | 見本 commit |
| 2026-11-30 | **AI 自動命名（Phase 36）**：摘要同次產出標題並改名（不增加 LLM 呼叫、不改 DB/API），列表情境改為標籤；後端 `go test ./...`、前端 build 全綠（`localData.test.ts` 的 localStorage 失敗為既有問題，與本次無關） | 見本 commit |
| 2026-11-21 | **分享改善（Phase 35）**：逐字稿／摘要改以 .md 檔分享（修 AirDrop 被當成 URL）、新增分享錄音檔、錄音頁光暈改漸層修 iOS 黑塊；前端 142 測試、typecheck、lint、build 全綠 | 見本 commit |
| 2026-11-21 | **即時會議日誌檢查（Phase 34）**：檢查 11/04、11/18 兩場的 Cloud Run log，修正麥克風中斷無提示、刪除會議殘留本機備份、已完成詳情頁反覆重抓造成冷啟動、log 缺 severity 四項；前端 135 測試、typecheck、lint、後端 `go test ./...` 全綠 | `a073f8c`、`bf4ec57`、`1e3f9ed` |
| 2026-11-03 | **套用 Dependabot PR #5**（iam 1.15.1、storage 1.70.0、genai 1.77.0）：cherry-pick 到最新 main，單元測試、govulncheck（0 項）、GCS 整合測試、新版 genai 實打 Gemini 皆通過；本機 Docker 未啟動，DB 整合測試與 image 建置交由 CI。另：firebase-tools 15.34.2 部署前查 serviceusage 造成 403，workflow 鎖定 15.34.0 | `b4e54dd`、見本 commit |
| 2026-11-03 | **Phase 33 補強（33.8、33.9）**：使用者 16:00 iPhone 錄音轉檔失敗——日誌與 GCS 顯示 39 分鐘錄音只上傳 5 bytes（空 webm 結尾），Deepgram 回 400 後仍重試 4 次。同機 10/13–10/28 六次上傳皆正常，判斷為麥克風被占用（計時器照跑）。三項補強皆 TDD；後端全綠、前端 129 測試全綠 | `d3013b4` 起 |
| 2026-10-21 | **Phase 33**：依 log 與實際錄音音量（全程 -90 dB）確認即時會議卡住是錄到無聲、非權限問題；使用者同意三項依序做：無聲偵測與空稿不重試、尋找與取代、AI 校正補充（補充不進報告）。皆 TDD；後端單元＋DB 整合、前端 122 測試全綠 | `0da4d69..d010cb2` |
| 2026-10-18 | **套用 Dependabot PR #1–#4**：在 worktree cherry-pick 四個 PR（無衝突、無降版），`go` 指令改 1.27.2 讓 CI 測試與正式 image 同版；本機單元、DB/STT 整合、govulncheck、image 實建與工具煙霧測試皆通過 | 見 Phase 32.8 |
| 2026-10-18 | **Phase 32 收尾**：govulncheck 首跑紅燈——stdlib 項目是 CI 用舊版 Go 的誤報（正式 image 為 1.26.9），模組漏洞屬實並升級；CI setup-go 啟用模組快取。部署後確認 `/version`、啟動 log、govulncheck 皆通過 | `0a8a723`、`2988435` |
| 2026-10-18 | **Phase 32 後端上線稽核修正**：`/backend-launch-audit` 結論「尚無法確認可發布」（無阻斷；缺備份還原與依賴掃描證據），使用者授權修 B1–B8，全數 TDD。因另一個 session 共用工作目錄切換分支，後端 commit 曾落在 `feat/fe-design-refresh`，已 cherry-pick 回 `fix/launch-audit` 後依序合併文件升級、稽核修正、Phase 31 | `6e4ef53..e39f966` |
| 2026-10-18 | **Phase 31 前端設計刷新**：以設計師角度審查全部頁面（結論：底子佳、收斂＋補系統即可），使用者選 A+B+C 全做、主按鈕深字配琥珀底。另一個 session 共用工作目錄並切換分支，導致原分支 `feat/fe-design-refresh` 混入後端 commit → 改在 worktree 從 main 開 `feat/fe-design` 並 cherry-pick 三個前端 commit。前端 111 測試全綠 | `407af63..e2a070b` |
| 2026-10-15 | **Phase 30 即時會議助理程式完成**：brainstorming 拆子專案（A 即時會議／B 面試助理）→ spec → 實測 Deepgram 串流（nova-3 zh-TW 可用）→ 後端資料層/API/會前資料/會後帶入、前端 live 模組與頁面（皆 TDD）。後端全綠、前端 108 測試全綠。發現 Deepgram 金鑰需 Member 權限才能簽短效金鑰 | `a634051..d9d2de4` |
| 2026-10-13 | **Phase 29 前端稽核修正**：`/frontend-launch-audit` 找出 10 項（無阻斷），全數修正並附測試；確認 WS 閒置/背景會斷線不阻擋 scale-to-zero；F11 排程提醒選擇不加 Cloud Scheduler。前端 60 測試全綠 | — |
| 2026-10-12 | **Phase 28 摘要細節化 + 模型備援**：使用者回報報告過度簡略 → 以 prod 實際 40 分鐘會議 A/B（模型 × thinking、各 2 次）確認主因為 3.5-flash-lite；改回 3-flash-preview + 404 自動備援；會議 prompt 改為保留可執行細節並新增兩區塊（實測 ~560 → ~1670 字）。後端全綠 | — |
| 2026-10-10 | **Phase 27 AI 錄音重新校正程式完成**：brainstorming → spec → plan → inline 執行 12 tasks（TDD）。新增 `transcript_corrections` 表與獨立校正佇列/sweeper；逐段（~12 分鐘、重疊 30 秒、帶上文）Gemini 聽音訊修正、patch 驗證（越界/鎖定/長度比）、校正期間人工編輯優先、行動項保留規則、整份還原；前端校正面板與「AI 已校正」標籤。後端 vet/test + integration 全綠、前端全綠。剩使用者 e2e + merge/部署 | `a5f9e19..efa2627` |
| 2026-10-10 | **Phase 26 收音不佳時的報告完整度程式完成**：Deepgram 低信心字詞「〔?…〕」標記（`MarkedText`，僅供 LLM）＋摘要/行動項改吃標記版＋五個 prompt 加 ASR 容錯與「待確認」規則＋nova-3 改用 `keyterm`。多模態（音檔直送 Gemini）評估後暫不做（ADR-015）。後端 vet/test 全綠。剩真實低品質錄音驗證（26.5）+ merge/部署 | — |
| 2026-09-30 | **降 Cloud Run 閒置費用**：8 月 Cloud Run 159.5 TWD 主因＝以執行個體計費（`cpu-throttling=false`）＋前端 WS 斷線 1s 自動重連（Cloud Run 300s timeout 切斷後立即重連），分頁/PWA 開著 instance 就永不縮到 0。`useMeetingStatusSocket` 改為閒置斷線：背景 >60s 或可見但無操作 >10 分 → 關 WS 且不重連；回前景/有操作 → 重連並 `onResync` 重載補漏事件（`useMeetings`/`useMeetingDetail` 已接）。新增 8 例 hook 測試；前端 test/typecheck 綠。待部署前端後觀察 billable_instance_time | — |
| 2026-09-19 | **Phase 25 per-meeting STT 語言選擇程式完成**：實測 Deepgram 真實 API 確認 `language=multi` 對純中文音訊仍壞（ADR-011 踩坑未修），改採 `detect_language=true` 自動偵測（正確可用）+ OpenCC 簡轉繁後製（`longbridgeapp/opencc`，go:embed 無外部檔案風險）。domain `Language`/`ParseLanguage`（TDD）→ migration 000016 → `STTClient.Transcribe` 加 language 參數（三實作同步）→ application/handler/openapi 串接 → 前端 `LanguageSelect` + `RecordPage`/`ScheduleForm` 整合、`uploadAudio` 簽名收斂為 options 物件。後端 build/vet/test 全綠、前端 typecheck/lint/test/build 全綠。剩裝置端 e2e（25.7）+ merge/部署 | — |
| 2026-07-29 | **修正 iOS 錄音休眠中斷 + 結束鈕卡死**：`useRecorder` 加 Screen Wake Lock（錄音中防螢幕閒置休眠、`visibilitychange` 回前景重取）；`stop()` 對已被系統停成 inactive 的 recorder 也能用既有 chunks 收尾（不再卡死、不整段丟失）；新增 `interrupted` 狀態（系統中斷時停計時器、`RecorderPanel` 顯示提示仍可上傳已錄部分）。前端無測試框架，驗證＝typecheck/lint/build 綠；剩真機 e2e。平台限制：手動鎖屏/來電仍會中斷（PWA 無法背景錄音），僅能兜底保片段 | `main` |
| 2026-07-27 | **Phase 19–24 merge + 部署 production**：一批六項深化功能（RAG 跨會議問答、摘要↔音檔時間戳、貼連結匯入、情境/來源篩選+手動標籤、分享匯入、AI 自動標籤）ff-only 併入 main 並 push；CI 自動套用 migration 000014/000015、Cloud Run image 含 yt-dlp。合併後刪除三條分支（`feat/phase-19-24-...`、`fix/worker-reliability-and-hardening`、`refactor/post-audit-cleanup`），本地僅剩 main。剩各 Phase 最後一項裝置端 e2e 人工驗收 | `59ec949` |
| 2026-07-25 | **iPhone 推播打通（實機驗收）**：測試推播 + 排程會議提醒皆收到（Apple 201）。根因＝VAPID JWT sub 雙重 mailto 前綴 → Apple 403 BadJwtToken（Chrome/FF 容忍、僅 iOS 失敗）；改傳原始 email + 回歸測試。連帶：403/404/410 一律清除失效訂閱（解殭屍訂閱洪水/429）。移除診斷 log | `0825a80, 6620e75` |

> 較早紀錄（31 列）見 [archive/SESSION-LOG-2026.md](archive/SESSION-LOG-2026.md)。

---

## 驗證方式（每個 Phase 完成後）

後端（busy-bee-be/）：

1. `go build ./...` — 無編譯錯誤
2. `go vet ./...` — 無警告
3. `go test ./...` — 所有測試通過
4. `docker compose up -d` + 啟動 server + `curl :8080/health` — 服務正常啟動

前端（busy-bee-fe/）：

1. `npm run typecheck` — 無 TypeScript 錯誤
2. `npm run lint` — 無新增 lint 警告
3. `npm run build` — production build 成功
