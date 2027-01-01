-- Saved searches and idempotent alert fan-out for newly published listings.
BEGIN;

CREATE TABLE saved_listing_searches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 80),
  city text CHECK (city IS NULL OR char_length(trim(city)) BETWEEN 1 AND 100),
  category text CHECK (category IS NULL OR char_length(trim(category)) BETWEEN 1 AND 80),
  listing_type text CHECK (listing_type IS NULL OR listing_type IN ('GOODS','SERVICES')),
  listing_mode text,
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

COMMIT;
