CREATE TABLE user_libraries (
    user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    version int NOT NULL CHECK (version > 0),
    content jsonb NOT NULL
);
ALTER TABLE meetings
    ADD COLUMN temporary_live boolean NOT NULL DEFAULT false,
    ADD COLUMN project_id text NOT NULL DEFAULT '',
    ADD COLUMN suggested_title text NOT NULL DEFAULT '',
    -- 舊資料無法判斷手動改名或清空標籤，保守保留，避免重試處理時被 AI 覆寫。
    ADD COLUMN title_edited boolean NOT NULL DEFAULT true,
    ADD COLUMN tags_edited boolean NOT NULL DEFAULT true,
    ADD COLUMN audio_expires_at timestamptz,
    ADD COLUMN audio_deleting boolean NOT NULL DEFAULT false;
ALTER TABLE meetings
    ALTER COLUMN title_edited SET DEFAULT false,
    ALTER COLUMN tags_edited SET DEFAULT false;
CREATE INDEX meetings_expiring_audio ON meetings(audio_expires_at) WHERE audio_gcs_path <> '';

-- 僅保存依台北月份彙總的已刪會議用量，無會議 ID 與內容。
CREATE TABLE removed_live_usage (
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    month_start timestamptz NOT NULL,
    seconds bigint NOT NULL,
    PRIMARY KEY(user_id, month_start)
);
CREATE INDEX meetings_project_history ON meetings(user_id, project_id, created_at DESC) WHERE project_id <> '';
