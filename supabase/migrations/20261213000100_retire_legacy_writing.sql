-- Apply after the legacy import, website cutover and create-writing retirement.
-- Fail closed: the one-off importer must verify and empty these sources first.
-- Supabase runs statements separately. Hold the locks through the checks and drops.
DO $$
BEGIN
  SET LOCAL lock_timeout = '5s';
  SET LOCAL statement_timeout = '60s';
  LOCK TABLE lis.writing, lis.writing_me_events_junction, lis.grooklets
    IN ACCESS EXCLUSIVE MODE;

  IF EXISTS (SELECT 1 FROM lis.writing)
    OR EXISTS (SELECT 1 FROM lis.writing_me_events_junction)
    OR EXISTS (SELECT 1 FROM lis.grooklets) THEN
    RAISE EXCEPTION 'Legacy writing must be verified and emptied before retirement';
  END IF;
  DROP TABLE lis.writing_me_events_junction;
  DROP TABLE lis.writing;
  DROP TABLE lis.grooklets;
  DROP VIEW lis.writing_types;

  NOTIFY pgrst, 'reload schema';
END
$$;
