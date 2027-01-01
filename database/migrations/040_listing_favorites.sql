-- TROC: member-owned saved listings. Additive and safe to apply once to a development database.
BEGIN;
CREATE TABLE listing_favorites (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  listing_id uuid NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, listing_id),
  CHECK (user_id <> (SELECT owner_user_id FROM listings WHERE id = listing_id))
);
CREATE INDEX listing_favorites_user_created_idx ON listing_favorites(user_id, created_at DESC);
COMMIT;
