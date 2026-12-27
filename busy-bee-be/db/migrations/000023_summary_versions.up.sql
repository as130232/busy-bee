ALTER TABLE meetings ADD COLUMN summary_pins text[] NOT NULL DEFAULT '{}';

CREATE TABLE summary_versions (
    meeting_id uuid NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    archived_at timestamptz NOT NULL DEFAULT now(),
    summary text NOT NULL,
    sections jsonb NOT NULL,
    pins text[] NOT NULL,
    PRIMARY KEY (meeting_id, user_id, archived_at)
);

-- 同一筆交易中的多段校正只保存第一次修改前的完整原稿。
CREATE FUNCTION archive_busybee_summary() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.status = 'completed'
       AND (OLD.summary, OLD.summary_sections, OLD.summary_pins)
           IS DISTINCT FROM (NEW.summary, NEW.summary_sections, NEW.summary_pins)
       AND (OLD.summary <> '' OR OLD.summary_sections <> '[]'::jsonb) THEN
        INSERT INTO summary_versions (meeting_id,user_id,summary,sections,pins)
        VALUES (OLD.id,OLD.user_id,OLD.summary,OLD.summary_sections,OLD.summary_pins)
        ON CONFLICT DO NOTHING;
        DELETE FROM summary_versions v
        WHERE v.meeting_id=OLD.id AND v.user_id=OLD.user_id
          AND v.archived_at IN (
              SELECT archived_at FROM summary_versions
              WHERE meeting_id=OLD.id AND user_id=OLD.user_id
              ORDER BY archived_at DESC OFFSET 20
          );
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER archive_summary BEFORE UPDATE OF summary,summary_sections,summary_pins ON meetings
FOR EACH ROW EXECUTE FUNCTION archive_busybee_summary();
