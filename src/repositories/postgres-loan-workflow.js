import { randomUUID } from 'node:crypto';
import { createLoanForService, transitionLoanForService, resolveLoanForServiceDispute } from '../domain/loan-for-service-workflow.js';

export function createPostgresLoanWorkflow(pool) {
  if (!pool || typeof pool.query !== 'function' || typeof pool.connect !== 'function') throw new TypeError('A PostgreSQL-compatible pool is required');
  return {
    async createLoanRequest(borrowerUserId, listingId, input = {}) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const found = await client.query(
          `SELECT l.id, l.owner_user_id, l.listing_mode, l.loan_service_description
           FROM listings l JOIN users u ON u.id=l.owner_user_id
           WHERE l.id=$1 AND l.status='PUBLISHED' AND u.account_status='ACTIVE' FOR UPDATE OF l`, [listingId]
        );
        const listing = found.rows[0];
        if (!listing || listing.listing_mode !== 'LOAN_FOR_SERVICE') throw new Error('LOAN_LISTING_UNAVAILABLE');
        if (listing.owner_user_id === borrowerUserId) throw new Error('INVALID_LOAN_PARTICIPANTS');
        if (input.serviceDescription?.trim() !== listing.loan_service_description?.trim()) throw new Error('LOAN_SERVICE_MUST_MATCH_LISTING');
        const loan = createLoanForService({ id: randomUUID(), listingId, lenderUserId: listing.owner_user_id, borrowerUserId, serviceDescription: listing.loan_service_description, loanDueAt: input.loanDueAt, serviceDueAt: input.serviceDueAt });
        await client.query(
          `INSERT INTO loans_for_service(id,listing_id,lender_user_id,borrower_user_id,service_description,loan_due_at,service_due_at,state)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
          [loan.id, loan.listingId, loan.lenderUserId, loan.borrowerUserId, loan.serviceDescription, loan.loanDueAt, loan.serviceDueAt, loan.state]
        );
        await client.query(`INSERT INTO loan_for_service_events(loan_id,actor_user_id,event_type) VALUES($1,$2,'LOAN_REQUESTED')`, [loan.id, borrowerUserId]);
        await client.query(`INSERT INTO notification_outbox(user_id,event_type,payload) VALUES($1,'LOAN_FOR_SERVICE_UPDATED',jsonb_build_object('loanId',$2::text,'event','LOAN_REQUESTED','actorUserId',$3::text))`, [loan.lenderUserId, loan.id, borrowerUserId]);
        await client.query('COMMIT');
        return loan;
      } catch (error) { try { await client.query('ROLLBACK'); } catch {} throw error; }
      finally { client.release(); }
    },

    async listAdminDisputedLoans({ limit = 30, offset = 0 } = {}) {
      const safeLimit=Math.max(1,Math.min(100,Number.parseInt(limit,10)||30));
      const safeOffset=Math.max(0,Number.parseInt(offset,10)||0);
      const result=await pool.query(`
        SELECT l.id,l.listing_id AS "listingId",l.lender_user_id AS "lenderUserId",l.borrower_user_id AS "borrowerUserId",
          l.state,l.dispute_reason AS reason,l.dispute_previous_state AS "previousState",
          e.actor_user_id AS "openedByUserId",e.created_at AS "openedAt",
          COALESCE(h.events,'[]'::json) AS events
        FROM loans_for_service l
        JOIN LATERAL (SELECT actor_user_id,created_at FROM loan_for_service_events WHERE loan_id=l.id AND event_type='LOAN_DISPUTED' ORDER BY created_at DESC,id DESC LIMIT 1) e ON true
        LEFT JOIN LATERAL (SELECT json_agg(json_build_object('type',event_type,'actorUserId',actor_user_id,'at',created_at) ORDER BY created_at,id) AS events FROM loan_for_service_events WHERE loan_id=l.id) h ON true
        WHERE l.state='DISPUTED' ORDER BY e.created_at DESC,l.id LIMIT $1 OFFSET $2`,[safeLimit,safeOffset]);
      return result.rows;
    },
    async listAdminLoanDecisions({ limit=30, offset=0 } = {}) {
      const safeLimit=Math.max(1,Math.min(100,Number.parseInt(limit,10)||30));
      const safeOffset=Math.max(0,Number.parseInt(offset,10)||0);
      const result=await pool.query(`SELECT loan_id AS "loanId",admin_user_id AS "adminUserId",decision,reason,previous_state AS "previousState",resulting_state AS "resultingState",created_at AS "createdAt" FROM admin_loan_for_service_decisions ORDER BY created_at DESC,id DESC LIMIT $1 OFFSET $2`,[safeLimit,safeOffset]);
      return result.rows;
    },
    async resolveAdminLoanDispute(id,adminUserId,decision,reason) {
      const client=await pool.connect();
      try {
        await client.query('BEGIN');
        const result=await client.query('SELECT * FROM loans_for_service WHERE id=$1 FOR UPDATE',[id]);
        const row=result.rows[0]; if(!row) throw new Error('LOAN_NOT_FOUND');
        const events=await client.query('SELECT actor_user_id,event_type,reason,created_at FROM loan_for_service_events WHERE loan_id=$1 ORDER BY created_at,id',[id]);
        const current=mapLoan(row,events.rows);
        const updated=resolveLoanForServiceDispute(current,{adminUserId,decision,reason});
        if(decision==='CLOSE_BEFORE_HANDOVER' && current.disputePreviousState==='ACCEPTED') {
          const released=await client.query(`UPDATE listings SET status='PUBLISHED',updated_at=now() WHERE id=$1 AND owner_user_id=$2 AND listing_mode='LOAN_FOR_SERVICE' AND status='RESERVED' RETURNING id`,[current.listingId,current.lenderUserId]);
          if(!released.rows[0]) throw new Error('LOAN_LISTING_NOT_RELEASABLE');
        }
        const event=updated.events.at(-1);
        await client.query(`UPDATE loans_for_service SET state=$2,dispute_reason=NULL,dispute_previous_state=NULL,updated_at=now() WHERE id=$1`,[id,updated.state]);
        await client.query(`INSERT INTO loan_for_service_events(loan_id,actor_user_id,event_type,reason) VALUES($1,$2,$3,$4)`,[id,adminUserId,event.type,reason.trim()]);
        await client.query(`INSERT INTO admin_loan_for_service_decisions(loan_id,admin_user_id,decision,reason,previous_state,resulting_state) VALUES($1,$2,$3,$4,$5,$6)`,[id,adminUserId,decision,reason.trim(),current.disputePreviousState,updated.state]);
        for(const userId of [current.lenderUserId,current.borrowerUserId]) await client.query(`INSERT INTO notification_outbox(user_id,event_type,payload) VALUES($1,'LOAN_FOR_SERVICE_UPDATED',jsonb_build_object('loanId',$2::text,'event',$3::text))`,[userId,id,event.type]);
        await client.query('COMMIT'); return updated;
      } catch(error) { try { await client.query('ROLLBACK'); } catch {} throw error; }
      finally { client.release(); }
    },
    async getLoan(id) {
      return fetchLoan(pool, id);
    },

    async listMyLoans(userId) {
      const result = await pool.query(`${LOAN_SELECT} WHERE l.lender_user_id=$1 OR l.borrower_user_id=$1 ORDER BY l.created_at DESC,l.id`, [userId]);
      return Promise.all(result.rows.map(row => hydrateLoan(pool, row)));
    },

    async actOnLoan(id, actorUserId, action, reason) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await client.query(`SELECT * FROM loans_for_service WHERE id=$1 FOR UPDATE`, [id]);
        const row = result.rows[0];
        if (!row) throw new Error('LOAN_NOT_FOUND');
        const current = mapLoan(row, []);
        const updated = transitionLoanForService(current, { actorUserId, action, reason });
        if (action === 'ACCEPT') {
          const reserved = await client.query(
            `UPDATE listings SET status='RESERVED',updated_at=now()
             WHERE id=$1 AND owner_user_id=$2 AND listing_mode='LOAN_FOR_SERVICE' AND status='PUBLISHED' RETURNING id`,
            [current.listingId, current.lenderUserId]
          );
          if (!reserved.rows[0]) throw new Error('LOAN_LISTING_UNAVAILABLE');
        }
        if (action === 'CANCEL' && current.state === 'ACCEPTED') {
          const released = await client.query(`UPDATE listings SET status='PUBLISHED',updated_at=now() WHERE id=$1 AND owner_user_id=$2 AND status='RESERVED' RETURNING id`, [current.listingId, current.lenderUserId]);
          if (!released.rows[0]) throw new Error('LOAN_LISTING_UNAVAILABLE');
        }
        await client.query(
          `UPDATE loans_for_service SET state=$2,item_handed_over_at=$3,item_return_reported_at=$4,item_returned_at=$5,service_reported_at=$6,completed_at=$7,dispute_reason=$8,dispute_previous_state=$9,updated_at=now() WHERE id=$1`,
          [id, updated.state, updated.itemHandedOverAt, updated.itemReturnReportedAt, updated.itemReturnedAt, updated.serviceReportedAt, updated.completedAt, updated.disputeReason, updated.disputePreviousState ?? current.disputePreviousState ?? null]
        );
        if (updated.state === 'COMPLETED') {
          const released = await client.query(`UPDATE listings SET status='PUBLISHED',updated_at=now()
            WHERE id=$1 AND owner_user_id=$2 AND listing_mode='LOAN_FOR_SERVICE' AND status='RESERVED' RETURNING id`,
            [current.listingId, current.lenderUserId]);
          if (!released.rows[0]) throw new Error('LOAN_LISTING_NOT_RELEASABLE');
        }
        const event = updated.events.at(-1);
        await client.query(`INSERT INTO loan_for_service_events(loan_id,actor_user_id,event_type,reason) VALUES($1,$2,$3,$4)`, [id, actorUserId, event.type, reason ?? null]);
        const otherUserId = actorUserId === current.lenderUserId ? current.borrowerUserId : current.lenderUserId;
        await client.query(`INSERT INTO notification_outbox(user_id,event_type,payload) VALUES($1,'LOAN_FOR_SERVICE_UPDATED',jsonb_build_object('loanId',$2::text,'event',$3::text,'actorUserId',$4::text))`, [otherUserId, id, event.type, actorUserId]);
        await client.query('COMMIT');
        return await fetchLoan(pool, id);
      } catch (error) { try { await client.query('ROLLBACK'); } catch {} throw error; }
      finally { client.release(); }
    }
  };
}

const LOAN_SELECT = `SELECT l.id,l.listing_id,l.lender_user_id,l.borrower_user_id,l.service_description,l.loan_due_at,l.service_due_at,l.state,l.item_handed_over_at,l.item_return_reported_at,l.item_returned_at,l.service_reported_at,l.completed_at,l.dispute_reason,l.dispute_previous_state,l.created_at FROM loans_for_service l`;

async function fetchLoan(pool, id) {
  const result = await pool.query(`${LOAN_SELECT} WHERE l.id=$1`, [id]);
  return result.rows[0] ? hydrateLoan(pool, result.rows[0]) : null;
}
async function hydrateLoan(pool, row) {
  const events = await pool.query(`SELECT actor_user_id,event_type,created_at FROM loan_for_service_events WHERE loan_id=$1 ORDER BY created_at,id`, [row.id]);
  return mapLoan(row, events.rows);
}
function mapLoan(r, events) {
  return {
    id:r.id, listingId:r.listing_id, lenderUserId:r.lender_user_id, borrowerUserId:r.borrower_user_id,
    serviceDescription:r.service_description, loanDueAt:asIso(r.loan_due_at), serviceDueAt:asIso(r.service_due_at), state:r.state,
    itemHandedOverAt:asIsoOrNull(r.item_handed_over_at), itemReturnReportedAt:asIsoOrNull(r.item_return_reported_at),
    itemReturnedAt:asIsoOrNull(r.item_returned_at), serviceReportedAt:asIsoOrNull(r.service_reported_at),
    completedAt:asIsoOrNull(r.completed_at), disputeReason:r.dispute_reason ?? null, disputePreviousState:r.dispute_previous_state ?? null,
    events:events.map(e=>({actorUserId:e.actor_user_id,type:e.event_type,at:asIso(e.created_at)}))
  };
}
function asIso(value) { return new Date(value).toISOString(); }
function asIsoOrNull(value) { return value == null ? null : asIso(value); }
