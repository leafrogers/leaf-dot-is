-- The website reads through its server connection. Keep RLS access closed
-- to client roles, including for drafts and their associated items.
SET LOCAL lock_timeout = '5s';

CREATE POLICY deny_direct_access ON lis.curations
  FOR ALL TO PUBLIC USING (false) WITH CHECK (false);

CREATE POLICY deny_direct_access ON lis.curation_sections
  FOR ALL TO PUBLIC USING (false) WITH CHECK (false);

CREATE POLICY deny_direct_access ON lis.curation_items
  FOR ALL TO PUBLIC USING (false) WITH CHECK (false);
