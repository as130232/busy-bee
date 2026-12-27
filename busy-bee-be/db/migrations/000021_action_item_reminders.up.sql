ALTER TABLE action_items
    ADD COLUMN remind_before_min integer NOT NULL DEFAULT 0
    CHECK (remind_before_min IN (0, 60, 1440, 4320));
