-- Explicit opt-in. Apply as postgres in a transaction after review.
-- Requires existing pg_cron, pg_net, and CRON_SECRET and lis_crawler_url in Vault.
-- Does not invoke the crawler. Do not include in local reset or seed scripts.
DO $integration$
DECLARE
  crawler_url text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM vault.decrypted_secrets
    WHERE name = 'CRON_SECRET' AND starts_with(decrypted_secret, 'sb_secret_')
  ) THEN
    RAISE EXCEPTION 'CRON_SECRET must contain the modern automation key';
  END IF;

  SELECT decrypted_secret INTO crawler_url
  FROM vault.decrypted_secrets
  WHERE name = 'lis_crawler_url';

  IF crawler_url IS NULL OR crawler_url !~ '^https://[a-z0-9-]+[.]supabase[.]co/functions/v1/crawl-me-events$' THEN
    RAISE EXCEPTION 'lis_crawler_url must be an HTTPS Supabase crawler endpoint';
  END IF;

  PERFORM cron.schedule(
    'run-me-event-crawler',
    '*/5 * * * *',
    format($command$
      SELECT net.http_get(
        url := %L,
        headers := jsonb_build_object(
          'apiKey',
          (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'CRON_SECRET')
        ),
        timeout_milliseconds := 5000
      );
    $command$, crawler_url)
  );
END
$integration$;
