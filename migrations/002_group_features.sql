-- Add the group description required by the application while preserving
-- existing rows during an upgrade.
ALTER TABLE study_groups
    ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT 'No description provided';
