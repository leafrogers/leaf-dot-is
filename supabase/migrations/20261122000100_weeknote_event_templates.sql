-- Leaf-owned weeknote storage. Other writing retains its existing format.
ALTER TABLE lis.writing
    ADD COLUMN note_date timestamptz,
    ADD COLUMN prismic_id text UNIQUE,
    ADD COLUMN body_format text CHECK (body_format IN ('weeknote-template'));

ALTER TABLE lis.writing_me_events_junction
    ADD COLUMN position integer CHECK (position > 0),
    ADD COLUMN section text;

CREATE UNIQUE INDEX writing_event_position
    ON lis.writing_me_events_junction (writing_id, position)
    WHERE position IS NOT NULL;

-- Both original foreign keys enforce the same relationship. Replace them with
-- one cascading key so deleting an event also removes its weeknote links.
ALTER TABLE lis.writing_me_events_junction
    DROP CONSTRAINT writing_me_events_junction_me_events_id_fkey,
    DROP CONSTRAINT writing_me_events_junction_me_events_id_fkey1,
    ADD CONSTRAINT writing_me_events_junction_me_events_id_fkey
        FOREIGN KEY (me_events_id) REFERENCES lis.me_events(id) ON DELETE CASCADE;

COMMENT ON COLUMN lis.writing.body IS
    'Format selected by body_format. Weeknote templates contain <!--weeknote-event:N--> slots, where N is the junction position. Missing links render nothing.';
COMMENT ON COLUMN lis.writing.note_date IS
    'Original displayed weeknote date, separate from publication state and time.';
COMMENT ON COLUMN lis.writing.prismic_id IS
    'Original Prismic document ID for repeatable migration; NULL for native writing.';
