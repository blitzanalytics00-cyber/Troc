-- TROC PostgreSQL runtime privileges.
-- Run as the database owner (neondb_owner) AFTER all numbered schema migrations.
-- This creates a NOLOGIN group role; create the LOGIN credential separately
-- through Neon with read_only access, then grant troc_app to that login role.
-- Never use neondb_owner as the application's DATABASE_URL account.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'troc_app') THEN
    EXECUTE 'CREATE ROLE troc_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS';
  END IF;
END $$;

DO $$ DECLARE r record; BEGIN
  SELECT rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls
    INTO r FROM pg_roles WHERE rolname = 'troc_app';
  IF r.rolcanlogin OR r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication OR r.rolbypassrls THEN
    RAISE EXCEPTION 'TROC_APP_ROLE_ATTRIBUTES_UNSAFE';
  END IF;
END $$;
DO $$ BEGIN
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO troc_app', current_database());
END $$;
GRANT USAGE ON SCHEMA public TO troc_app;

-- Application tables only. Migration bookkeeping stays owner-only.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  donation_events,
  donations,
  exchange_events,
  exchange_listing_transfers,
  exchange_listings,
  exchange_message_reads,
  exchange_messages,
  exchange_participants,
  exchange_terms_versions,
  exchanges,
  free_loan_events,
  free_loans,
  listing_active_claims,
  listing_favorites,
  listing_photos,
  listing_reservations,
  listings,
  loan_for_service_events,
  loans_for_service,
  notification_inbox,
  notification_outbox,
  notification_preferences,
  professional_accounts,
  profiles,
  saved_listing_searches,
  swap_listing_embeddings,
  swap_member_feedback,
  user_blocks,
  user_reports,
  user_sessions,
  users
TO troc_app;

-- Administrative decision records are append-only for the application role.
-- Remove historical broad grants before granting the intended append-only access.
REVOKE ALL PRIVILEGES ON TABLE
  admin_account_events,
  admin_free_loan_decisions,
  admin_role_events,
  admin_loan_for_service_decisions,
  listing_photo_moderation_events,
  user_report_events
FROM troc_app;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'troc_runtime') THEN
    EXECUTE 'REVOKE ALL PRIVILEGES ON TABLE admin_account_events, admin_free_loan_decisions, admin_role_events, admin_loan_for_service_decisions, listing_photo_moderation_events, user_report_events FROM troc_runtime';
  END IF;
END $$;
-- Runtime may read and insert audit events, but cannot rewrite or erase them.
GRANT SELECT, INSERT ON TABLE
  admin_account_events,
  admin_free_loan_decisions,
  admin_role_events,
  admin_loan_for_service_decisions,
  listing_photo_moderation_events,
  user_report_events
TO troc_app;
GRANT SELECT ON TABLE admin_audit_journal TO troc_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO troc_app;

-- This is the only application-owned SQL function called directly by the
-- repository. Other TROC functions are trigger functions and need no direct
-- EXECUTE grant from the runtime account.
REVOKE EXECUTE ON FUNCTION reserve_exchange_listings(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION reserve_exchange_listings(uuid) TO troc_app;
REVOKE EXECUTE ON FUNCTION copy_notification_to_inbox() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION enforce_listing_photo_limit() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION enqueue_exchange_event_notifications() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION troc_claim_exchange_listing() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION troc_release_exchange_listing_claim() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION troc_release_terminal_exchange_claims() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION troc_revoke_sessions_for_inactive_account() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION troc_validate_exchange_listing_assignment() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION enqueue_saved_search_listing_alerts() FROM PUBLIC;

-- Future tables receive no automatic runtime privileges: explicitly
-- remove earlier defaults as well as avoiding any new table grants.
-- Each migration must grant only the access required by its repositories.
ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner IN SCHEMA public
  REVOKE ALL ON TABLES FROM troc_app;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'troc_runtime') THEN
    EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner IN SCHEMA public REVOKE ALL ON TABLES FROM troc_runtime';
  END IF;
END $$;
ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO troc_app;
ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner IN SCHEMA public
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

-- If a Neon LOGIN role named troc_runtime already exists, attach it to the
-- group role. Create its password with Neon separately; do not store it here.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'troc_runtime') THEN
    EXECUTE 'GRANT troc_app TO troc_runtime';
    EXECUTE 'REVOKE ALL ON TABLE public.troc_schema_migrations FROM troc_runtime';
  END IF;
END $$;
REVOKE ALL ON TABLE public.troc_schema_migrations FROM troc_app;
