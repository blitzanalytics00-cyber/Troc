const SENDABLE_STATES = ['PROPOSED', 'NEGOTIATING', 'ACCEPTED', 'IN_PROGRESS', 'DISPUTED'];

async function lockParticipantPairs(client, participantIds) {
  const ids = [...new Set(participantIds)].sort();
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`${ids[i]}:${ids[j]}`]);
  }
}

export function createPostgresExchangeMessaging(pool) {
  if (!pool || typeof pool.query !== 'function' || typeof pool.connect !== 'function') throw new TypeError('POSTGRES_POOL_REQUIRED');
  return {
    async subscribeExchangeMessages(exchangeId, actorUserId, listener) {
      if (typeof listener !== 'function') throw new Error('MESSAGE_LISTENER_REQUIRED');
      const member = await pool.query(`SELECT 1 FROM exchange_participants ep JOIN users u ON u.id=ep.user_id WHERE ep.exchange_id=$1 AND ep.user_id=$2 AND u.account_status='ACTIVE'`, [exchangeId, actorUserId]);
      if (!member.rows[0]) {
        const exists = await pool.query('SELECT 1 FROM exchanges WHERE id=$1', [exchangeId]);
        throw new Error(exists.rows[0] ? 'NOT_A_PARTICIPANT' : 'EXCHANGE_NOT_FOUND');
      }
      const client = await pool.connect();
      let closed = false;
      const onNotification = message => {
        if (message.channel !== 'troc_exchange_messages') return;
        try {
          const event = JSON.parse(message.payload || '{}');
          if (event.exchangeId === exchangeId) listener(event);
        } catch { /* ignore malformed notifications */ }
      };
      try {
        client.on('notification', onNotification);
        await client.query('LISTEN troc_exchange_messages');
      } catch (error) {
        client.off?.('notification', onNotification);
        client.release();
        throw error;
      }
      return async () => {
        if (closed) return;
        closed = true;
        client.off?.('notification', onNotification);
        try { await client.query('UNLISTEN troc_exchange_messages'); } finally { client.release(); }
      };
    },

    async listExchangeMessages(exchangeId, actorUserId, { beforeId = null, limit = 50 } = {}) {
      const safeLimit = Math.max(1, Math.min(100, Number.parseInt(limit, 10) || 50));
      if (beforeId != null && (!/^\d{1,19}$/.test(String(beforeId)) || BigInt(beforeId) > 9223372036854775807n)) throw new Error('INVALID_MESSAGE_CURSOR');
      const member = await pool.query('SELECT 1 FROM exchange_participants WHERE exchange_id=$1 AND user_id=$2', [exchangeId, actorUserId]);
      if (!member.rows[0]) {
        const exists = await pool.query('SELECT 1 FROM exchanges WHERE id=$1', [exchangeId]);
        throw new Error(exists.rows[0] ? 'NOT_A_PARTICIPANT' : 'EXCHANGE_NOT_FOUND');
      }
      const result = await pool.query(
        `SELECT id, exchange_id AS "exchangeId", sender_user_id AS "senderUserId", body, created_at AS "createdAt"
         FROM exchange_messages WHERE exchange_id=$1 AND ($2::bigint IS NULL OR id<$2::bigint)
         ORDER BY id DESC LIMIT $3`, [exchangeId, beforeId, safeLimit]
      );
      return result.rows.reverse().map(row => ({ ...row, id: String(row.id) }));
    },

    async markExchangeMessagesRead(exchangeId, actorUserId, messageIds) {
      if (!Array.isArray(messageIds) || messageIds.length < 1 || messageIds.length > 100 || messageIds.some(id => !/^\d{1,19}$/.test(String(id)))) throw new Error('INVALID_MESSAGE_IDS');
      const member = await pool.query('SELECT 1 FROM exchange_participants WHERE exchange_id=$1 AND user_id=$2', [exchangeId, actorUserId]);
      if (!member.rows[0]) {
        const exists = await pool.query('SELECT 1 FROM exchanges WHERE id=$1', [exchangeId]);
        throw new Error(exists.rows[0] ? 'NOT_A_PARTICIPANT' : 'EXCHANGE_NOT_FOUND');
      }
      const found = await pool.query(
        `SELECT id FROM exchange_messages WHERE exchange_id=$1 AND id = ANY($2::bigint[]) AND sender_user_id <> $3`,
        [exchangeId, messageIds.map(String), actorUserId]
      );
      if (found.rows.length !== new Set(messageIds.map(String)).size) throw new Error('MESSAGE_NOT_FOUND');
      const result = await pool.query(
        `INSERT INTO exchange_message_reads(exchange_id,message_id,user_id)
         SELECT $1, m.id, $2 FROM exchange_messages m
         WHERE m.exchange_id=$1 AND m.id = ANY($3::bigint[]) AND m.sender_user_id <> $2
         ON CONFLICT (message_id,user_id) DO NOTHING
         RETURNING exchange_id AS "exchangeId", message_id AS "messageId", user_id AS "userId", read_at AS "readAt"`,
        [exchangeId, actorUserId, messageIds.map(String)]
      );
      return result.rows;
    },

    async listExchangeMessageReads(exchangeId, actorUserId, messageId) {
      const result = await pool.query(
        `SELECT m.sender_user_id AS "senderUserId" FROM exchange_messages m
         JOIN exchange_participants ep ON ep.exchange_id=m.exchange_id AND ep.user_id=$3
         WHERE m.exchange_id=$1 AND m.id=$2`, [exchangeId, messageId, actorUserId]
      );
      if (!result.rows[0]) {
        const exists = await pool.query('SELECT 1 FROM exchanges WHERE id=$1', [exchangeId]);
        if (!exists.rows[0]) throw new Error('EXCHANGE_NOT_FOUND');
        const member = await pool.query('SELECT 1 FROM exchange_participants WHERE exchange_id=$1 AND user_id=$2', [exchangeId, actorUserId]);
        if (!member.rows[0]) throw new Error('NOT_A_PARTICIPANT');
        throw new Error('MESSAGE_NOT_FOUND');
      }
      if (result.rows[0].senderUserId !== actorUserId) throw new Error('READ_RECEIPTS_FORBIDDEN');
      const reads = await pool.query(
        `SELECT exchange_id AS "exchangeId", message_id AS "messageId", user_id AS "userId", read_at AS "readAt"
         FROM exchange_message_reads WHERE exchange_id=$1 AND message_id=$2 ORDER BY read_at`, [exchangeId, messageId]
      );
      return reads.rows.map(row => ({ ...row, messageId: String(row.messageId) }));
    },

    async sendExchangeMessage(exchangeId, actorUserId, rawBody) {
      if (typeof rawBody !== 'string') throw new Error('INVALID_MESSAGE');
      const body = rawBody.trim();
      if (!body || body.length > 4000) throw new Error('INVALID_MESSAGE');
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const exchange = await client.query('SELECT state FROM exchanges WHERE id=$1 FOR UPDATE', [exchangeId]);
        if (!exchange.rows[0]) throw new Error('EXCHANGE_NOT_FOUND');
        const sender = await client.query("SELECT account_status FROM users WHERE id=$1 FOR SHARE", [actorUserId]);
        if (!sender.rows[0] || sender.rows[0].account_status !== 'ACTIVE') throw new Error('ACCOUNT_NOT_ACTIVE');
        const participants = await client.query('SELECT user_id FROM exchange_participants WHERE exchange_id=$1 ORDER BY user_id', [exchangeId]);
        const participantIds = participants.rows.map(row => row.user_id);
        if (!participantIds.includes(actorUserId)) throw new Error('NOT_A_PARTICIPANT');
        if (!SENDABLE_STATES.includes(exchange.rows[0].state)) throw new Error('MESSAGING_CLOSED');
        await lockParticipantPairs(client, participantIds);
        const blocked = await client.query(
          `SELECT 1 FROM user_blocks b
           WHERE b.blocker_user_id = ANY($1::uuid[]) AND b.blocked_user_id = ANY($1::uuid[]) LIMIT 1`, [participantIds]
        );
        if (blocked.rows[0]) throw new Error('PARTICIPANTS_BLOCKED');
        const result = await client.query(
          `INSERT INTO exchange_messages(exchange_id,sender_user_id,body)
           VALUES($1,$2,$3)
           RETURNING id, exchange_id AS "exchangeId", sender_user_id AS "senderUserId", body, created_at AS "createdAt"`,
          [exchangeId, actorUserId, body]
        );
        const saved = result.rows[0];
        // Enqueue one private notification per other participant in the same transaction.
        // Message content is deliberately excluded from the push payload.
        await client.query(
          `INSERT INTO notification_outbox(user_id,event_type,payload)
           SELECT ep.user_id, 'EXCHANGE_MESSAGE',
                  jsonb_build_object('exchangeId',($1::uuid)::text,'messageId',($2::bigint)::text,'senderUserId',($3::uuid)::text)
           FROM exchange_participants ep
           WHERE ep.exchange_id=$1 AND ep.user_id <> $3::uuid`,
          [exchangeId, saved.id, actorUserId]
        );
        // PostgreSQL delivers NOTIFY only after this transaction commits.
        await client.query(
          `SELECT pg_notify('troc_exchange_messages', json_build_object('exchangeId',$1::text,'messageId',$2::text,'senderUserId',$3::text)::text)`,
          [exchangeId, saved.id, actorUserId]
        );
        await client.query('COMMIT');
        const row = result.rows[0];
        return { ...row, id: String(row.id) };
      } catch (error) {
        try { await client.query('ROLLBACK'); } catch { /* preserve original error */ }
        throw error;
      } finally { client.release(); }
    }
  };
}
