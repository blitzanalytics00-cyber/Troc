-- Saved searches and idempotent alert fan-out for newly published listings.
BEGIN;

CREATE TABLE saved_listing_searches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 80),
  city text CHECK (city IS NULL OR char_length(trim(city)) BETWEEN 1 AND 100),
  category text CHECK (category IS NULL OR char_length(trim(category)) BETWEEN 1 AND 100),
  listing_type text CHECK (listing_type IS NULL OR listing_type IN ('GOODS','SERVICE')),
  listing_mode text CHECK (listing_mode IS NULL OR listing_mode IN ('EXCHANGE','DONATION','LOAN_FOR_SERVICE','LOAN_FREE')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (city IS NOT NULL OR category IS NOT NULL OR listing_type IS NOT NULL OR listing_mode IS NOT NULL)
);
CREATE INDEX saved_listing_searches_active_idx ON saved_listing_searches(is_active) WHERE is_active=true;
CREATE INDEX saved_listing_searches_user_idx ON saved_listing_searches(user_id, created_at DESC);

CREATE TABLE saved_search_alert_deliveries (
  saved_search_id uuid NOT NULL REFERENCES saved_listing_searches(id) ON DELETE CASCADE,
  listing_id uuid NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (saved_search_id, listing_id)
);
CREATE INDEX saved_search_alert_deliveries_user_idx ON saved_search_alert_deliveries(user_id, created_at DESC);

-- Alert fan-out is part of the listing insert transaction: a listing is never
-- committed without its matching in-app alert being durably queued.
CREATE OR REPLACE FUNCTION enqueue_saved_search_listing_alerts()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.status <> 'PUBLISHED' OR (TG_OP='UPDATE' AND OLD.status='PUBLISHED') THEN RETURN NEW; END IF;
  WITH matched AS (
    SELECT s.id AS search_id,s.user_id
    FROM saved_listing_searches s
    JOIN users search_owner ON search_owner.id=s.user_id AND search_owner.account_status='ACTIVE'
    WHERE s.is_active=true AND s.user_id<>NEW.owner_user_id
      AND (s.city IS NULL OR position(lower(trim(s.city)) in lower(NEW.city))>0)
      AND (s.category IS NULL OR position(lower(trim(s.category)) in lower(NEW.category))>0)
      AND (s.listing_type IS NULL OR s.listing_type=NEW.listing_type)
      AND (s.listing_mode IS NULL OR s.listing_mode=NEW.listing_mode)
  ), claimed AS (
    INSERT INTO saved_search_alert_deliveries(saved_search_id,listing_id,user_id)
    SELECT search_id,NEW.id,user_id FROM matched
    ON CONFLICT(saved_search_id,listing_id) DO NOTHING
    RETURNING user_id,saved_search_id
  )
  INSERT INTO notification_outbox(user_id,event_type,payload)
  SELECT user_id,'SAVED_SEARCH_MATCH',
    jsonb_build_object('savedSearchId',saved_search_id::text,'listingId',NEW.id::text,
      'listingTitle',NEW.title,'city',NEW.city,'category',NEW.category)
  FROM claimed;
  RETURN NEW;
END;
$$;

CREATE TRIGGER listing_saved_search_alert_fanout
AFTER INSERT OR UPDATE OF status ON listings
FOR EACH ROW EXECUTE FUNCTION enqueue_saved_search_listing_alerts();

COMMIT;
