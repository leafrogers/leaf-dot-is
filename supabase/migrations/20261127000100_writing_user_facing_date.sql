-- Leaf-owned: a displayed date applies to all writing types.
ALTER TABLE lis.writing RENAME COLUMN note_date TO user_facing_date;

COMMENT ON COLUMN lis.writing.user_facing_date IS
    'Date displayed to readers, separate from publication state and time.';
