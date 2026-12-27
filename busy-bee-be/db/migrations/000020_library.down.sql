DROP INDEX meetings_project_history;
DROP TABLE removed_live_usage;
DROP INDEX meetings_expiring_audio;
ALTER TABLE meetings DROP COLUMN temporary_live, DROP COLUMN suggested_title, DROP COLUMN project_id, DROP COLUMN title_edited, DROP COLUMN tags_edited,
    DROP COLUMN audio_expires_at, DROP COLUMN audio_deleting;
DROP TABLE user_libraries;
