-- Apply before deploying the capture/type-read handlers that use these RPCs.
-- SQL-standard bodies bind to relations, so the next migration can rename them.
CREATE FUNCTION lis.capture_entries(events jsonb) RETURNS void
LANGUAGE sql SECURITY INVOKER SET search_path = ''
BEGIN ATOMIC
  INSERT INTO lis.me_events (title, title_parent, timestamp, type_id,
    spoons_during, tension_during, inertia_during, mood_during, sensory_overwhelm_during)
  SELECT title, title_parent, timestamp, type_id,
    spoons_during, tension_during, inertia_during, mood_during, sensory_overwhelm_during
  FROM jsonb_to_recordset(events) AS event(
    title text, title_parent text, timestamp timestamptz, type_id smallint,
    spoons_during smallint, tension_during smallint, inertia_during smallint,
    mood_during smallint, sensory_overwhelm_during smallint)
  ON CONFLICT (title, title_parent, timestamp, type_id) DO UPDATE SET
    spoons_during = EXCLUDED.spoons_during,
    tension_during = EXCLUDED.tension_during,
    inertia_during = EXCLUDED.inertia_during,
    mood_during = EXCLUDED.mood_during,
    sensory_overwhelm_during = EXCLUDED.sensory_overwhelm_during;
END;

CREATE FUNCTION lis.read_entry_types()
RETURNS TABLE(id smallint, type text, type_short text, grouping_threshold smallint, verb text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
BEGIN ATOMIC
  SELECT id, type, type_short, grouping_threshold, verb FROM lis.me_event_types;
END;

REVOKE ALL ON FUNCTION lis.capture_entries(jsonb), lis.read_entry_types() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION lis.capture_entries(jsonb), lis.read_entry_types() TO service_role;

COMMENT ON FUNCTION lis.capture_entries(jsonb) IS
  'Capture metadata only. Recapture never replaces authored content or footnotes.';

NOTIFY pgrst, 'reload schema';
