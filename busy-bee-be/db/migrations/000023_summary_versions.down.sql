DROP TRIGGER archive_summary ON meetings;
DROP FUNCTION archive_busybee_summary();
DROP TABLE summary_versions;
ALTER TABLE meetings DROP COLUMN summary_pins;
