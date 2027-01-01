import test, { before, after } from 'node:test';
import { readdir } from 'node:fs/promises';
import assert from 'node:assert/strict';

const databaseUrl = process.env.TROC_TEST_DATABASE_URL;
const liveTest = Boolean(databaseUrl);
let pool;
let fixtureUserIds = [];
let fixtureExchangeIds = [];
let fixtureListingIds = [];

before(async () => {
  if (!liveTest) return;
  const parsed = new URL(databaseUrl);
  const dbName = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  if (!/(^|[_-])test($|[_-])/i.test(dbName)) {
    throw new Error('SAFETY_STOP: TROC_TEST_DATABASE_URL must target a database whose name clearly contains test.');
  }
  const { Pool } = await import('pg');
  pool = new Pool({ connectionString: databaseUrl, max: 8, ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: true } : undefined });
  await pool.query('SELECT 1');
});

after(async () => {
  if (!pool) return;
  if (fixtureExchangeIds.length) await pool.query('DELETE FROM exchanges WHERE id = ANY($1::uuid[])', [fixtureExchangeIds]);
  if (fixtureListingIds.length) {
    await pool.query('DELETE FROM donations WHERE listing_id = ANY($1::uuid[])', [fixtureListingIds]);
    await pool.query('DELETE FROM free_loans WHERE listing_id = ANY($1::uuid[])', [fixtureListingIds]);
    await pool.query('DELETE FROM loans_for_service WHERE listing_id = ANY($1::uuid[])', [fixtureListingIds]);
    await pool.query('DELETE FROM listings WHERE id = ANY($1::uuid[])', [fixtureListingIds]);
  }
  if (fixtureUserIds.length) await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [fixtureUserIds]);
  await pool.end();
});

test('PostgreSQL live: runtime role cannot alter audit records or access migration bookkeeping', { skip: !liveTest }, async () => {
  const identity = await pool.query(`
    SELECT current_user AS role_name,
           rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls,
           has_schema_privilege(current_user, 'public', 'CREATE') AS can_create_in_public,
           has_table_privilege(current_user, 'public.troc_schema_migrations', 'SELECT') AS can_read_migrations,
           has_table_privilege(current_user, 'public.troc_schema_migrations', 'INSERT') AS can_insert_migrations,
           has_table_privilege(current_user, 'public.troc_schema_migrations', 'UPDATE') AS can_update_migrations,
           has_table_privilege(current_user, 'public.troc_schema_migrations', 'DELETE') AS can_delete_migrations
      FROM pg_roles
     WHERE rolname = current_user
  `);
  assert.equal(identity.rows.length, 1);
  const role = identity.rows[0];
  assert.equal(role.role_name, 'troc_runtime');
  for (const attribute of ['rolsuper', 'rolcreatedb', 'rolcreaterole', 'rolreplication', 'rolbypassrls', 'can_create_in_public',
    'can_read_migrations', 'can_insert_migrations', 'can_update_migrations', 'can_delete_migrations']) {
    assert.equal(role[attribute], false, `runtime role must not have ${attribute}`);
  }

  const functions = await pool.query(`
    SELECT has_function_privilege(current_user, 'public.reserve_exchange_listings(uuid)', 'EXECUTE') AS can_reserve,
           has_function_privilege(current_user, 'public.copy_notification_to_inbox()', 'EXECUTE') AS can_call_notification_trigger,
           has_function_privilege(current_user, 'public.troc_claim_exchange_listing()', 'EXECUTE') AS can_call_claim_trigger
  `);
  assert.equal(functions.rows[0].can_reserve, true);
  assert.equal(functions.rows[0].can_call_notification_trigger, false);
  assert.equal(functions.rows[0].can_call_claim_trigger, false);

  const audit = await pool.query(`
    SELECT table_name,
           has_table_privilege(current_user, format('public.%I', table_name), 'SELECT') AS can_select,
           has_table_privilege(current_user, format('public.%I', table_name), 'INSERT') AS can_insert,
           has_table_privilege(current_user, format('public.%I', table_name), 'UPDATE') AS can_update,
           has_table_privilege(current_user, format('public.%I', table_name), 'DELETE') AS can_delete
      FROM unnest(ARRAY[
        'admin_account_events', 'admin_free_loan_decisions', 'admin_role_events',
        'admin_loan_for_service_decisions', 'listing_photo_moderation_events', 'user_report_events'
      ]) AS table_name
  `);
  assert.equal(audit.rows.length, 6);
  for (const table of audit.rows) {
    assert.equal(table.can_select, true, `${table.table_name} must remain readable`);
    assert.equal(table.can_insert, true, `${table.table_name} must accept audit inserts`);
    assert.equal(table.can_update, false, `${table.table_name} must be append-only`);
    assert.equal(table.can_delete, false, `${table.table_name} must be append-only`);
  }
});

test('PostgreSQL live: runtime role can use the member-scoped favorites table', { skip: !liveTest }, async () => {
  const privileges = await pool.query(`
    SELECT has_table_privilege(current_user, 'public.listing_favorites', 'SELECT') AS can_select,
           has_table_privilege(current_user, 'public.listing_favorites', 'INSERT') AS can_insert,
           has_table_privilege(current_user, 'public.listing_favorites', 'DELETE') AS can_delete
  `);
  assert.deepEqual(privileges.rows[0], { can_select: true, can_insert: true, can_delete: true });
});

test('PostgreSQL live: every repository migration is recorded in the local migration inventory', { skip: !liveTest }, async () => {
  const migrationFiles = (await readdir(new URL('../database/migrations/', import.meta.url)))
    .filter(name => /^\d{3}_[a-z0-9_]+\.sql$/.test(name));
  const applied = await pool.query('SELECT version FROM troc_schema_migrations ORDER BY version');
  assert.deepEqual(applied.rows.map(row => row.version), migrationFiles.sort());
});

test('PostgreSQL live: concurrent claims allow exactly one exchange per listing', { skip: !liveTest }, async () => {
  const users = await Promise.all([0, 1, 2].map(async i => {
    const r = await pool.query("INSERT INTO users(email, password_hash, account_status) VALUES ($1, 'integration-fixture-hash', 'ACTIVE') RETURNING id", [`troc-live-${Date.now()}-${i}@example.invalid`]);
    fixtureUserIds.push(r.rows[0].id);
    return r.rows[0].id;
  }));
  const listing = (await pool.query(`INSERT INTO listings(owner_user_id, listing_type, title, description, category, city, status)
    VALUES ($1, 'GOODS', 'Integration listing', 'Temporary integration fixture', 'TEST', 'Casablanca', 'PUBLISHED') RETURNING id`, [users[0]])).rows[0].id;
  fixtureListingIds.push(listing);
  const exchanges = await Promise.all([users[1], users[2]].map(async (initiator, i) => {
    const e = (await pool.query("INSERT INTO exchanges(initiator_user_id, exchange_type, state) VALUES ($1, 'DIRECT', 'PROPOSED') RETURNING id", [initiator])).rows[0].id;
    await pool.query('INSERT INTO exchange_participants(exchange_id, user_id, participant_order) VALUES ($1, $2, 1), ($1, $3, 2)', [e, initiator, users[0]]);
    fixtureExchangeIds.push(e);
    return { exchangeId: e, recipientId: initiator };
  }));
  const outcomes = await Promise.allSettled(exchanges.map(({ exchangeId, recipientId }) =>
    pool.query('INSERT INTO exchange_listings(exchange_id, listing_id, offered_by_user_id, recipient_user_id) VALUES ($1, $2, $3, $4)', [exchangeId, listing, users[0], recipientId])
  ));
  assert.equal(outcomes.filter(x => x.status === 'fulfilled').length, 1);
  assert.equal(outcomes.filter(x => x.status === 'rejected').length, 1);
  const claim = await pool.query('SELECT count(*)::int AS count FROM listing_active_claims WHERE listing_id = $1', [listing]);
  assert.equal(claim.rows[0].count, 1);
});

test('PostgreSQL live: reservation failure rolls back all reservation writes', { skip: !liveTest }, async () => {
  const owner = (await pool.query("INSERT INTO users(email, password_hash, account_status) VALUES ($1, 'integration-fixture-hash', 'ACTIVE') RETURNING id", [`troc-rollback-${Date.now()}@example.invalid`])).rows[0].id;
  fixtureUserIds.push(owner);
  const e = (await pool.query("INSERT INTO exchanges(initiator_user_id, exchange_type, state) VALUES ($1, 'DIRECT', 'PROPOSED') RETURNING id", [owner])).rows[0].id;
  fixtureExchangeIds.push(e);
  await pool.query('INSERT INTO exchange_participants(exchange_id, user_id, participant_order) VALUES ($1, $2, 1)', [e, owner]);
  const l1 = (await pool.query(`INSERT INTO listings(owner_user_id, listing_type, title, description, category, city, status)
    VALUES ($1, 'GOODS', 'Rollback A', 'Fixture', 'TEST', 'Casablanca', 'PUBLISHED') RETURNING id`, [owner])).rows[0].id;
  fixtureListingIds.push(l1);
  const l2 = (await pool.query(`INSERT INTO listings(owner_user_id, listing_type, title, description, category, city, status)
    VALUES ($1, 'GOODS', 'Rollback B', 'Fixture', 'TEST', 'Casablanca', 'PUBLISHED') RETURNING id`, [owner])).rows[0].id;
  fixtureListingIds.push(l2);
  await pool.query('INSERT INTO exchange_listings(exchange_id, listing_id, offered_by_user_id, recipient_user_id) VALUES ($1, $2, $3, $5), ($1, $4, $3, $5)', [e, l1, owner, l2, owner]);
  await pool.query("UPDATE listings SET status = 'RESERVED' WHERE id = $1", [l2]);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await assert.rejects(client.query('SELECT reserve_exchange_listings($1)', [e]));
    await client.query('ROLLBACK');
  } finally { client.release(); }
  const reservations = await pool.query('SELECT count(*)::int AS count FROM listing_reservations WHERE exchange_id = $1', [e]);
  assert.equal(reservations.rows[0].count, 0);
  const firstStatus = await pool.query('SELECT status FROM listings WHERE id = $1', [l1]);
  assert.equal(firstStatus.rows[0].status, 'PUBLISHED');
});


test('PostgreSQL live: exchange messages are participant-scoped and persisted', { skip: !liveTest }, async () => {
  const users = await Promise.all([0, 1, 2].map(async i => {
    const r = await pool.query("INSERT INTO users(email, password_hash, account_status) VALUES ($1, 'integration-fixture-hash', 'ACTIVE') RETURNING id", [`troc-message-${Date.now()}-${i}@example.invalid`]);
    fixtureUserIds.push(r.rows[0].id); return r.rows[0].id;
  }));
  const exchangeId = (await pool.query("INSERT INTO exchanges(initiator_user_id, exchange_type, state) VALUES ($1, 'DIRECT', 'NEGOTIATING') RETURNING id", [users[0]])).rows[0].id;
  fixtureExchangeIds.push(exchangeId);
  await pool.query('INSERT INTO exchange_participants(exchange_id,user_id,participant_order) VALUES($1,$2,1),($1,$3,2)', [exchangeId, users[0], users[1]]);
  const { createPostgresExchangeMessaging } = await import('../src/repositories/postgres-exchange-messaging.js');
  const messaging = createPostgresExchangeMessaging(pool);
  const sent = await messaging.sendExchangeMessage(exchangeId, users[0], 'PostgreSQL message integration');
  assert.equal(sent.body, 'PostgreSQL message integration');
  const received = await messaging.listExchangeMessages(exchangeId, users[1]);
  assert.equal(received.length, 1); assert.equal(received[0].senderUserId, users[0]);
  await assert.rejects(messaging.listExchangeMessages(exchangeId, users[2]), /NOT_A_PARTICIPANT/);
});

test('PostgreSQL live: committed messages emit scoped LISTEN/NOTIFY and durable read receipts', { skip: !liveTest }, async () => {
  const users = await Promise.all([0, 1, 2].map(async i => {
    const r = await pool.query("INSERT INTO users(email, password_hash, account_status) VALUES ($1, 'integration-fixture-hash', 'ACTIVE') RETURNING id", [`troc-realtime-${Date.now()}-${i}@example.invalid`]);
    fixtureUserIds.push(r.rows[0].id);
    return r.rows[0].id;
  }));
  const exchangeId = (await pool.query("INSERT INTO exchanges(initiator_user_id, exchange_type, state) VALUES ($1, 'DIRECT', 'NEGOTIATING') RETURNING id", [users[0]])).rows[0].id;
  fixtureExchangeIds.push(exchangeId);
  await pool.query('INSERT INTO exchange_participants(exchange_id,user_id,participant_order) VALUES($1,$2,1),($1,$3,2)', [exchangeId, users[0], users[1]]);

  const { createPostgresExchangeMessaging } = await import('../src/repositories/postgres-exchange-messaging.js');
  const messaging = createPostgresExchangeMessaging(pool);
  let resolveEvent;
  let rejectEvent;
  const eventPromise = new Promise((resolve, reject) => { resolveEvent = resolve; rejectEvent = reject; });
  const eventTimeout = setTimeout(() => rejectEvent(new Error('LISTEN_NOTIFY_TIMEOUT')), 5000);
  let unsubscribe;
  try {
    unsubscribe = await messaging.subscribeExchangeMessages(exchangeId, users[1], event => resolveEvent(event));
    const sent = await messaging.sendExchangeMessage(exchangeId, users[0], 'Committed live PostgreSQL message');
    const event = await eventPromise;
    clearTimeout(eventTimeout);
    assert.equal(event.exchangeId, exchangeId);
    assert.equal(event.messageId, sent.id);
    assert.equal(event.senderUserId, users[0]);

    const outbox = await pool.query(
      `SELECT user_id, event_type, payload FROM notification_outbox
       WHERE event_type='EXCHANGE_MESSAGE' AND payload->>'messageId'=$1`, [sent.id]
    );
    assert.equal(outbox.rows.length, 1);
    assert.equal(outbox.rows[0].user_id, users[1]);
    assert.equal(outbox.rows[0].payload.body, undefined, 'private message body must not enter push payload');

    const firstRead = await messaging.markExchangeMessagesRead(exchangeId, users[1], [sent.id]);
    assert.equal(firstRead.length, 1);
    assert.equal(firstRead[0].messageId, sent.id);
    const duplicateRead = await messaging.markExchangeMessagesRead(exchangeId, users[1], [sent.id]);
    assert.equal(duplicateRead.length, 0, 'repeated read acknowledgement must be idempotent');

    const receipts = await messaging.listExchangeMessageReads(exchangeId, users[0], sent.id);
    assert.equal(receipts.length, 1);
    assert.equal(receipts[0].userId, users[1]);
    await assert.rejects(messaging.listExchangeMessageReads(exchangeId, users[1], sent.id), /READ_RECEIPTS_FORBIDDEN/);
    await assert.rejects(messaging.markExchangeMessagesRead(exchangeId, users[2], [sent.id]), /NOT_A_PARTICIPANT/);
  } finally {
    clearTimeout(eventTimeout);
    await unsubscribe?.();
  }
});


test('PostgreSQL live: password change uses compare-and-swap and revokes sessions atomically', { skip: !liveTest }, async () => {
  const email = `troc-password-change-${Date.now()}@example.invalid`;
  const user = (await pool.query(
    "INSERT INTO users(email, password_hash, account_status) VALUES ($1, $2, 'ACTIVE') RETURNING id",
    [email, 'old-password-hash-fixture']
  )).rows[0];
  fixtureUserIds.push(user.id);
  const tokenHash = (await import('node:crypto')).randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
  const session = (await pool.query(
    'INSERT INTO user_sessions(user_id, token_hash, expires_at) VALUES ($1, $2, $3) RETURNING id',
    [user.id, tokenHash, expiresAt]
  )).rows[0];

  const { createPostgresAuthRepository } = await import('../src/repositories/postgres-auth-repository.js');
  const authRepository = createPostgresAuthRepository(pool);
  const now = new Date();

  const staleWrite = await authRepository.updatePasswordAndRevokeSessions(
    user.id, 'must-not-be-written', 'stale-password-hash', now
  );
  assert.equal(staleWrite, false, 'a stale password hash must not update the account');
  const unchanged = await pool.query(
    'SELECT password_hash FROM users WHERE id=$1', [user.id]
  );
  assert.equal(unchanged.rows[0].password_hash, 'old-password-hash-fixture');
  const stillActive = await pool.query(
    'SELECT revoked_at FROM user_sessions WHERE id=$1', [session.id]
  );
  assert.equal(stillActive.rows[0].revoked_at, null, 'a rejected update must not revoke sessions');

  const changed = await authRepository.updatePasswordAndRevokeSessions(
    user.id, 'new-password-hash-fixture', 'old-password-hash-fixture', now
  );
  assert.equal(changed, true);
  const finalState = await pool.query(
    `SELECT u.password_hash, s.revoked_at
       FROM users u JOIN user_sessions s ON s.user_id=u.id
      WHERE u.id=$1 AND s.id=$2`, [user.id, session.id]
  );
  assert.equal(finalState.rows[0].password_hash, 'new-password-hash-fixture');
  assert.ok(finalState.rows[0].revoked_at, 'successful password change must revoke the session');
});


test('PostgreSQL live: registration and session lifecycle persist through the auth repository', { skip: !liveTest }, async () => {
  const { createPostgresAuthRepository } = await import('../src/repositories/postgres-auth-repository.js');
  const authRepository = createPostgresAuthRepository(pool);
  const email = `troc-auth-lifecycle-${Date.now()}@example.invalid`;
  const user = await authRepository.createUser({ email, passwordHash: 'integration-password-hash' });
  fixtureUserIds.push(user.id);
  assert.equal(user.email, email);
  assert.equal(user.accountStatus, 'ACTIVE');

  const duplicate = await authRepository.createUser({ email, passwordHash: 'must-not-replace-existing' }).then(
    () => null,
    error => error
  );
  assert.equal(duplicate?.code, 'USER_EXISTS', 'duplicate email must be mapped to a stable domain error');
  const found = await authRepository.findUserByEmail(email);
  assert.equal(found.id, user.id);
  assert.equal(found.passwordHash, 'integration-password-hash');

  const tokenHash = (await import('node:crypto')).randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
  await authRepository.createSession({ userId: user.id, tokenHash, expiresAt });
  const now = new Date();
  const active = await authRepository.findActiveSession(tokenHash, now);
  assert.equal(active.id, user.id);
  assert.equal(active.accountStatus, 'ACTIVE');
  assert.equal((await authRepository.listUserSessions(user.id, now)).length, 1);

  await authRepository.revokeSession(tokenHash, now);
  assert.equal(await authRepository.findActiveSession(tokenHash, now), null);
  assert.equal((await authRepository.listUserSessions(user.id, now)).length, 0);
});


test('PostgreSQL live: listing repository enforces ownership and public visibility', { skip: !liveTest }, async () => {
  const owner = (await pool.query("INSERT INTO users(email, password_hash, account_status) VALUES ($1, 'integration-fixture-hash', 'ACTIVE') RETURNING id", [`troc-listing-owner-${Date.now()}@example.invalid`])).rows[0].id;
  fixtureUserIds.push(owner);
  const other = (await pool.query("INSERT INTO users(email, password_hash, account_status) VALUES ($1, 'integration-fixture-hash', 'ACTIVE') RETURNING id", [`troc-listing-other-${Date.now()}@example.invalid`])).rows[0].id;
  fixtureUserIds.push(other);

  const { createPostgresListingRepository } = await import('../src/repositories/postgres-listing-repository.js');
  const listings = createPostgresListingRepository(pool);
  const input = {
    listingType: 'GOODS',
    title: 'Bicyclette de randonnée',
    description: 'Vélo entretenu, disponible pour un échange.',
    category: 'Sport',
    city: 'Casablanca',
    estimatedValue: 2500
  };
  const created = await listings.createListing(owner, input);
  fixtureListingIds.push(created.id);
  assert.equal(created.ownerUserId, owner);
  assert.equal(created.status, 'PUBLISHED');
  assert.equal(created.currency, 'MAD');

  assert.equal((await listings.getPublishedListingById(created.id)).id, created.id);
  assert.equal((await listings.getPublishedListingsByOwner(owner)).some(item => item.id === created.id), true);
  assert.equal((await listings.getPublishedListingsByOwner(other)).some(item => item.id === created.id), false);

  await assert.rejects(
    listings.updateListing(created.id, other, { ...input, title: 'Tentative de détournement' }),
    /LISTING_NOT_FOUND_OR_FORBIDDEN_OR_LOCKED/
  );
  const updated = await listings.updateListing(created.id, owner, { ...input, title: 'Vélo de randonnée révisé' });
  assert.equal(updated.title, 'Vélo de randonnée révisé');

  await listings.updateListingStatus(created.id, owner, 'ARCHIVED');
  assert.equal(await listings.getPublishedListingById(created.id), null);
  await assert.rejects(listings.updateListingStatus(created.id, other, 'PUBLISHED'), /LISTING_NOT_FOUND_OR_FORBIDDEN/);
});


test('PostgreSQL live: circular exchange reserves all three participant listings atomically', { skip: !liveTest }, async () => {
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const users = await Promise.all([0, 1, 2].map(async i => {
    const result = await pool.query(
      "INSERT INTO users(email, password_hash, account_status) VALUES ($1, 'integration-fixture-hash', 'ACTIVE') RETURNING id",
      [`troc-circular-reserve-${suffix}-${i}@example.invalid`]
    );
    fixtureUserIds.push(result.rows[0].id);
    return result.rows[0].id;
  }));

  const exchangeId = (await pool.query(
    "INSERT INTO exchanges(initiator_user_id, exchange_type, state) VALUES ($1, 'CIRCULAR', 'PROPOSED') RETURNING id",
    [users[0]]
  )).rows[0].id;
  fixtureExchangeIds.push(exchangeId);
  await pool.query(
    `INSERT INTO exchange_participants(exchange_id, user_id, participant_order)
     VALUES ($1, $2, 1), ($1, $3, 2), ($1, $4, 3)`,
    [exchangeId, users[0], users[1], users[2]]
  );

  const listingIds = await Promise.all(users.map(async (owner, i) => {
    const result = await pool.query(
      `INSERT INTO listings(owner_user_id, listing_type, title, description, category, city, status)
       VALUES ($1, 'GOODS', $2, 'Circular exchange fixture', 'TEST', 'Casablanca', 'PUBLISHED') RETURNING id`,
      [owner, `Circular listing ${i}`]
    );
    fixtureListingIds.push(result.rows[0].id);
    return result.rows[0].id;
  }));

  await pool.query(
    `INSERT INTO exchange_listings(exchange_id, listing_id, offered_by_user_id, recipient_user_id)
     VALUES ($1, $2, $3, $4), ($1, $5, $6, $7), ($1, $8, $9, $3)`,
    [exchangeId, listingIds[0], users[0], users[1], listingIds[1], users[1], users[2], listingIds[2], users[2]]
  );

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT reserve_exchange_listings($1)', [exchangeId]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  const reservations = await pool.query(
    'SELECT listing_id FROM listing_reservations WHERE exchange_id = $1 ORDER BY listing_id',
    [exchangeId]
  );
  assert.equal(reservations.rows.length, 3, 'all three listings must be reserved together');
  const statuses = await pool.query(
    'SELECT status FROM listings WHERE id = ANY($1::uuid[])',
    [listingIds]
  );
  assert.equal(statuses.rows.length, 3);
  assert.deepEqual(statuses.rows.map(row => row.status), ['RESERVED', 'RESERVED', 'RESERVED']);
  const events = await pool.query(
    "SELECT event_data FROM exchange_events WHERE exchange_id = $1 AND event_type = 'LISTINGS_RESERVED'",
    [exchangeId]
  );
  assert.equal(events.rows.length, 1);
  assert.equal(events.rows[0].event_data.count, 3);
});


test('PostgreSQL live: four-participant circular exchange reserves every listing after unanimous consent', { skip: !liveTest }, async () => {
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const users = await Promise.all([0, 1, 2, 3].map(async i => {
    const result = await pool.query(
      "INSERT INTO users(email, password_hash, account_status) VALUES ($1, 'integration-fixture-hash', 'ACTIVE') RETURNING id",
      [`troc-four-party-${suffix}-${i}@example.invalid`]
    );
    fixtureUserIds.push(result.rows[0].id);
    return result.rows[0].id;
  }));
  const listingIds = await Promise.all(users.map(async (owner, i) => {
    const result = await pool.query(
      `INSERT INTO listings(owner_user_id, listing_type, title, description, category, city, status)
       VALUES ($1, 'GOODS', $2, 'Four participant integration fixture', 'TEST', 'Casablanca', 'PUBLISHED') RETURNING id`,
      [owner, `Four-party listing ${i}`]
    );
    fixtureListingIds.push(result.rows[0].id);
    return result.rows[0].id;
  }));

  const { createPostgresExchangeWorkflow } = await import('../src/repositories/postgres-exchange-workflow.js');
  const workflow = createPostgresExchangeWorkflow(pool);
  const assignments = listingIds.map((listingId, i) => ({ listingId, offeredByUserId: users[i] }));
  const exchange = await workflow.createExchange(users[0], {
    participantIds: users,
    listings: assignments,
    terms: 'Four-party circular exchange integration test'
  });
  fixtureExchangeIds.push(exchange.id);
  assert.equal(exchange.exchangeType, 'CIRCULAR');
  assert.equal(exchange.participantIds.length, 4);

  for (const participantId of users.slice(1)) {
    const consent = await workflow.consentExchange(exchange.id, participantId, true);
    assert.equal(consent.state, participantId === users[3] ? 'ACCEPTED' : 'NEGOTIATING');
  }

  const reservations = await pool.query(
    'SELECT listing_id FROM listing_reservations WHERE exchange_id=$1 ORDER BY listing_id',
    [exchange.id]
  );
  assert.equal(reservations.rows.length, 4);
  const statuses = await pool.query('SELECT status FROM listings WHERE id=ANY($1::uuid[]) ORDER BY id', [listingIds]);
  assert.equal(statuses.rows.length, 4);
  assert.ok(statuses.rows.every(row => row.status === 'RESERVED'));
  const consentCount = await pool.query(
    'SELECT count(*)::int AS total, count(consented_at)::int AS consented FROM exchange_participants WHERE exchange_id=$1',
    [exchange.id]
  );
  assert.equal(consentCount.rows[0].total, 4);
  assert.equal(consentCount.rows[0].consented, 4);
});


test('PostgreSQL live: concurrent exchange creation cannot claim the same listing twice', { skip: !liveTest }, async () => {
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const users = await Promise.all([0, 1, 2].map(async i => {
    const result = await pool.query(
      "INSERT INTO users(email, password_hash, account_status) VALUES ($1, 'integration-fixture-hash', 'ACTIVE') RETURNING id",
      [`troc-contended-listing-${suffix}-${i}@example.invalid`]
    );
    fixtureUserIds.push(result.rows[0].id);
    return result.rows[0].id;
  }));
  const listingIds = await Promise.all(users.map(async (owner, i) => {
    const result = await pool.query(
      `INSERT INTO listings(owner_user_id, listing_type, title, description, category, city, status)
       VALUES ($1, 'GOODS', $2, 'Concurrent claim fixture', 'TEST', 'Casablanca', 'PUBLISHED') RETURNING id`,
      [owner, `Contended listing ${i}`]
    );
    fixtureListingIds.push(result.rows[0].id);
    return result.rows[0].id;
  }));
  const { createPostgresExchangeWorkflow } = await import('../src/repositories/postgres-exchange-workflow.js');
  const workflow = createPostgresExchangeWorkflow(pool);
  const attempts = await Promise.allSettled([
    workflow.createExchange(users[1], {
      participantIds: [users[1], users[0]],
      listings: [
        { listingId: listingIds[0], offeredByUserId: users[0] },
        { listingId: listingIds[1], offeredByUserId: users[1] }
      ], terms: 'Concurrent claim A'
    }),
    workflow.createExchange(users[2], {
      participantIds: [users[2], users[0]],
      listings: [
        { listingId: listingIds[0], offeredByUserId: users[0] },
        { listingId: listingIds[2], offeredByUserId: users[2] }
      ], terms: 'Concurrent claim B'
    })
  ]);
  const successes = attempts.filter(result => result.status === 'fulfilled');
  const failures = attempts.filter(result => result.status === 'rejected');
  for (const result of successes) fixtureExchangeIds.push(result.value.id);
  assert.equal(successes.length, 1, 'exactly one exchange may claim the shared listing');
  assert.equal(failures.length, 1);
  assert.match(String(failures[0].reason?.message), /LISTING_ALREADY_CLAIMED|LISTING_NOT_AVAILABLE/);

  const claims = await pool.query('SELECT exchange_id FROM listing_active_claims WHERE listing_id=$1', [listingIds[0]]);
  assert.equal(claims.rows.length, 1);
  assert.equal(claims.rows[0].exchange_id, successes[0].value.id);
  const unrelated = await pool.query(
    'SELECT status FROM listings WHERE id=ANY($1::uuid[]) AND id<>$2',
    [listingIds, listingIds[0]]
  );
  assert.equal(unrelated.rows.length, 2);
  assert.ok(unrelated.rows.every(row => row.status === 'PUBLISHED'));
});


test('PostgreSQL live: overlapping exchanges with reversed listing order acquire claims without deadlock', { skip: !liveTest }, async () => {
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const users = await Promise.all([0, 1].map(async i => {
    const result = await pool.query(
      "INSERT INTO users(email, password_hash, account_status) VALUES ($1, 'integration-fixture-hash', 'ACTIVE') RETURNING id",
      [`troc-reversed-lock-${suffix}-${i}@example.invalid`]
    );
    fixtureUserIds.push(result.rows[0].id);
    return result.rows[0].id;
  }));
  const listingIds = await Promise.all(users.map(async (owner, i) => {
    const result = await pool.query(
      `INSERT INTO listings(owner_user_id, listing_type, title, description, category, city, status)
       VALUES ($1, 'GOODS', $2, 'Reversed lock-order fixture', 'TEST', 'Casablanca', 'PUBLISHED') RETURNING id`,
      [owner, `Reversed lock listing ${i}`]
    );
    fixtureListingIds.push(result.rows[0].id);
    return result.rows[0].id;
  }));
  const { createPostgresExchangeWorkflow } = await import('../src/repositories/postgres-exchange-workflow.js');
  const workflow = createPostgresExchangeWorkflow(pool);
  const assignments = [
    { listingId: listingIds[0], offeredByUserId: users[0] },
    { listingId: listingIds[1], offeredByUserId: users[1] }
  ];
  const attempts = await Promise.allSettled([
    workflow.createExchange(users[0], { participantIds: users, listings: assignments, terms: 'Ascending listing input' }),
    workflow.createExchange(users[1], { participantIds: users, listings: [...assignments].reverse(), terms: 'Descending listing input' })
  ]);
  const successes = attempts.filter(result => result.status === 'fulfilled');
  const failures = attempts.filter(result => result.status === 'rejected');
  for (const result of successes) fixtureExchangeIds.push(result.value.id);
  assert.equal(successes.length, 1, 'only one proposal can claim the overlapping listing set');
  assert.equal(failures.length, 1);
  assert.match(String(failures[0].reason?.message), /LISTING_ALREADY_CLAIMED|LISTING_NOT_AVAILABLE/);
  const claims = await pool.query(
    'SELECT listing_id, exchange_id FROM listing_active_claims WHERE listing_id = ANY($1::uuid[]) ORDER BY listing_id',
    [listingIds]
  );
  assert.equal(claims.rows.length, 2);
  assert.ok(claims.rows.every(row => row.exchange_id === successes[0].value.id));
});


test('PostgreSQL live: donation workflow persists acceptance, handover and receipt without consideration', { skip: !liveTest }, async () => {
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const owner = (await pool.query("INSERT INTO users(email,password_hash,account_status) VALUES ($1,'integration-fixture-hash','ACTIVE') RETURNING id", [`troc-donation-owner-${suffix}@example.invalid`])).rows[0].id;
  const recipient = (await pool.query("INSERT INTO users(email,password_hash,account_status) VALUES ($1,'integration-fixture-hash','ACTIVE') RETURNING id", [`troc-donation-recipient-${suffix}@example.invalid`])).rows[0].id;
  fixtureUserIds.push(owner, recipient);
  const listing = (await pool.query(`INSERT INTO listings(owner_user_id,listing_type,listing_mode,title,description,category,city,status)
    VALUES ($1,'GOODS','DONATION','Donation integration fixture','No consideration, temporary test item','TEST','Casablanca','PUBLISHED') RETURNING id`, [owner])).rows[0].id;
  fixtureListingIds.push(listing);
  const { createPostgresDonationWorkflow } = await import('../src/repositories/postgres-donation-workflow.js');
  const workflow = createPostgresDonationWorkflow(pool);
  const donation = await workflow.createDonationRequest(recipient, listing);
  assert.equal(donation.state, 'REQUESTED');
  assert.equal((await workflow.actOnDonation(donation.id, owner, 'ACCEPT')).state, 'ACCEPTED');
  assert.equal((await workflow.actOnDonation(donation.id, owner, 'HAND_OVER')).state, 'HANDED_OVER');
  assert.equal((await workflow.actOnDonation(donation.id, recipient, 'CONFIRM_RECEIPT')).state, 'COMPLETED');
  const persisted = await pool.query('SELECT state FROM donations WHERE id=$1', [donation.id]);
  assert.equal(persisted.rows[0].state, 'COMPLETED');
  const listingState = await pool.query('SELECT status FROM listings WHERE id=$1', [listing]);
  assert.equal(listingState.rows[0].status, 'EXCHANGED');
});

test('PostgreSQL live: free-loan workflow completes return of the same item without service or payment', { skip: !liveTest }, async () => {
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const lender = (await pool.query("INSERT INTO users(email,password_hash,account_status) VALUES ($1,'integration-fixture-hash','ACTIVE') RETURNING id", [`troc-free-loan-lender-${suffix}@example.invalid`])).rows[0].id;
  const borrower = (await pool.query("INSERT INTO users(email,password_hash,account_status) VALUES ($1,'integration-fixture-hash','ACTIVE') RETURNING id", [`troc-free-loan-borrower-${suffix}@example.invalid`])).rows[0].id;
  fixtureUserIds.push(lender, borrower);
  const listing = (await pool.query(`INSERT INTO listings(owner_user_id,listing_type,listing_mode,title,description,category,city,status)
    VALUES ($1,'GOODS','LOAN_FREE','Free loan integration fixture','Temporary item loan with no service owed','TEST','Casablanca','PUBLISHED') RETURNING id`, [lender])).rows[0].id;
  fixtureListingIds.push(listing);
  const { createPostgresFreeLoanWorkflow } = await import('../src/repositories/postgres-free-loan-workflow.js');
  const workflow = createPostgresFreeLoanWorkflow(pool);
  const loan = await workflow.createFreeLoanRequest(borrower, listing, { loanDueAt: new Date(Date.now() + 7 * 86400000).toISOString() });
  assert.equal(loan.state, 'REQUESTED');
  assert.equal((await workflow.actOnFreeLoan(loan.id, lender, 'ACCEPT')).state, 'ACCEPTED');
  assert.equal((await workflow.actOnFreeLoan(loan.id, lender, 'HAND_OVER_ITEM')).state, 'ITEM_HANDED_OVER');
  assert.equal((await workflow.actOnFreeLoan(loan.id, borrower, 'REPORT_ITEM_RETURN')).state, 'ITEM_RETURNED_PENDING_CONFIRMATION');
  assert.equal((await workflow.actOnFreeLoan(loan.id, lender, 'CONFIRM_ITEM_RETURN')).state, 'COMPLETED');
  const persisted = await pool.query('SELECT state FROM free_loans WHERE id=$1', [loan.id]);
  assert.equal(persisted.rows[0].state, 'COMPLETED');
  const listingState = await pool.query('SELECT status FROM listings WHERE id=$1', [listing]);
  assert.equal(listingState.rows[0].status, 'PUBLISHED');
});

test('PostgreSQL live: loan-for-service workflow records service and item return as separate obligations', { skip: !liveTest }, async () => {
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const lender = (await pool.query("INSERT INTO users(email,password_hash,account_status) VALUES ($1,'integration-fixture-hash','ACTIVE') RETURNING id", [`troc-service-loan-lender-${suffix}@example.invalid`])).rows[0].id;
  const borrower = (await pool.query("INSERT INTO users(email,password_hash,account_status) VALUES ($1,'integration-fixture-hash','ACTIVE') RETURNING id", [`troc-service-loan-borrower-${suffix}@example.invalid`])).rows[0].id;
  fixtureUserIds.push(lender, borrower);
  const service = 'Aide au transport et rangement';
  const listing = (await pool.query(`INSERT INTO listings(owner_user_id,listing_type,listing_mode,loan_service_description,title,description,category,city,status)
    VALUES ($1,'GOODS','LOAN_FOR_SERVICE',$2,'Service loan integration fixture','Temporary item loan against the agreed service','TEST','Casablanca','PUBLISHED') RETURNING id`, [lender, service])).rows[0].id;
  fixtureListingIds.push(listing);
  const { createPostgresLoanWorkflow } = await import('../src/repositories/postgres-loan-workflow.js');
  const workflow = createPostgresLoanWorkflow(pool);
  const loanDueAt = new Date(Date.now() + 7 * 86400000).toISOString();
  const serviceDueAt = new Date(Date.now() + 10 * 86400000).toISOString();
  const loan = await workflow.createLoanRequest(borrower, listing, { serviceDescription: service, loanDueAt, serviceDueAt });
  assert.equal(loan.state, 'REQUESTED');
  assert.equal((await workflow.actOnLoan(loan.id, lender, 'ACCEPT')).state, 'ACCEPTED');
  assert.equal((await workflow.actOnLoan(loan.id, lender, 'HAND_OVER_ITEM')).state, 'ITEM_HANDED_OVER');
  assert.equal((await workflow.actOnLoan(loan.id, borrower, 'REPORT_ITEM_RETURN')).state, 'ITEM_RETURNED_PENDING_CONFIRMATION');
  assert.equal((await workflow.actOnLoan(loan.id, lender, 'CONFIRM_ITEM_RETURN')).state, 'ITEM_RETURNED');
  assert.equal((await workflow.actOnLoan(loan.id, borrower, 'REPORT_SERVICE_DONE')).state, 'SERVICE_REPORTED');
  assert.equal((await workflow.actOnLoan(loan.id, lender, 'CONFIRM_SERVICE_DONE')).state, 'COMPLETED');
  const persisted = await pool.query('SELECT state,service_description FROM loans_for_service WHERE id=$1', [loan.id]);
  assert.equal(persisted.rows[0].state, 'COMPLETED');
  assert.equal(persisted.rows[0].service_description, service);
  const listingState = await pool.query('SELECT status FROM listings WHERE id=$1', [listing]);
  assert.equal(listingState.rows[0].status, 'PUBLISHED');
});
