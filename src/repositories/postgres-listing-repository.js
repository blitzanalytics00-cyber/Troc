import { validateListingInput } from '../domain/listing-policy.js';

// Requiert une identité d'utilisateur déjà authentifiée par la couche d'authentification.
export function createPostgresListingRepository(pool) {
  if (!pool || typeof pool.query !== 'function') throw new TypeError('A PostgreSQL-compatible pool is required');
  return {
    async createProfile(userId, profile) {
      if (!userId || !profile || typeof profile.displayName !== 'string' || profile.displayName.trim().length < 2 || profile.displayName.trim().length > 80 || (profile.bio != null && (typeof profile.bio !== 'string' || profile.bio.length > 1000)) || (profile.city != null && (typeof profile.city !== 'string' || profile.city.trim().length > 100)) || (profile.visibility != null && !['PUBLIC','PRIVATE'].includes(profile.visibility))) throw new Error('INVALID_PROFILE');
      const result = await pool.query(
        `INSERT INTO profiles(user_id, display_name, bio, city, visibility)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (user_id) DO UPDATE SET display_name = EXCLUDED.display_name,
           bio = EXCLUDED.bio, city = EXCLUDED.city, visibility = EXCLUDED.visibility, updated_at = now()
         RETURNING user_id, display_name, bio, city, visibility, created_at, updated_at`,
        [userId, profile.displayName.trim(), profile.bio ?? null, profile.city ?? null, profile.visibility ?? 'PUBLIC']
      );
      return mapProfile(result.rows[0]);
    },
    async getProfile(userId, viewerUserId = null) {
      const result = await pool.query(
        `SELECT user_id, display_name, bio, city, visibility, created_at, updated_at
         FROM profiles WHERE user_id = $1 AND (visibility = 'PUBLIC' OR user_id = $2)`, [userId, viewerUserId]
      );
      return result.rows[0] ? mapProfile(result.rows[0]) : null;
    },
    async getListing(listingId) {
      const result = await pool.query(`SELECT id, owner_user_id, listing_type, listing_mode, loan_service_description, title, description, wanted_title, wanted_description, category, city, estimated_value, currency, status, created_at, updated_at FROM listings WHERE id=$1`, [listingId]);
      return result.rows[0] ? mapListing(result.rows[0]) : null;
    },
    async countListingPhotos(listingId) {
      const result = await pool.query('SELECT count(*)::int AS count FROM listing_photos WHERE listing_id=$1', [listingId]);
      return result.rows[0].count;
    },
    async getNextListingPhotoPosition(listingId) {
      const result = await pool.query(`SELECT candidate AS position FROM generate_series(0,7) candidate WHERE NOT EXISTS (SELECT 1 FROM listing_photos p WHERE p.listing_id=$1 AND p.position=candidate) ORDER BY candidate LIMIT 1`, [listingId]);
      return result.rows[0]?.position ?? null;
    },
    async addListingPhoto(ownerUserId, listingId, photo) {
      const result = await pool.query(
        `INSERT INTO listing_photos(listing_id, object_key, position, content_type, byte_size, moderation_status)
         SELECT l.id, $3, $4, $5, $6, 'PENDING' FROM listings l
         WHERE l.id=$1 AND l.owner_user_id=$2 AND l.status IN ('DRAFT','PUBLISHED','ARCHIVED')
         RETURNING id, listing_id, content_type, byte_size, position, moderation_status, created_at`,
        [listingId, ownerUserId, photo.storageKey, photo.position, photo.contentType, photo.byteSize]
      );
      if (!result.rows[0]) throw new Error('LISTING_NOT_FOUND_OR_FORBIDDEN');
      const r=result.rows[0]; return { id:r.id, listingId:r.listing_id, contentType:r.content_type, byteSize:r.byte_size, position:r.position, moderationStatus:r.moderation_status, createdAt:r.created_at };
    },
    async listOwnerListingPhotos(ownerUserId, listingId) {
      const result = await pool.query(
        `SELECT p.id, p.listing_id, p.content_type, p.byte_size, p.position, p.moderation_status, p.created_at, e.created_at AS moderated_at, e.reason AS moderation_reason
         FROM listing_photos p JOIN listings l ON l.id=p.listing_id
         LEFT JOIN LATERAL (SELECT created_at, reason FROM listing_photo_moderation_events WHERE photo_id=p.id ORDER BY created_at DESC LIMIT 1) e ON true
         WHERE p.listing_id=$1 AND l.owner_user_id=$2 ORDER BY p.position, p.id`, [listingId, ownerUserId]
      );
      if (!result.rows.length) {
        const owned = await pool.query('SELECT 1 FROM listings WHERE id=$1 AND owner_user_id=$2', [listingId, ownerUserId]);
        if (!owned.rows[0]) return null;
      }
      return result.rows.map(r => ({ id:r.id, listingId:r.listing_id, contentType:r.content_type, byteSize:r.byte_size, position:r.position, moderationStatus:r.moderation_status, createdAt:r.created_at, moderatedAt:r.moderated_at, moderationReason:r.moderation_reason }));
    },
    async reorderListingPhotos(ownerUserId, listingId, photoIds) {
      if (!Array.isArray(photoIds) || photoIds.length > 8 || new Set(photoIds).size !== photoIds.length || photoIds.some(id => typeof id !== 'string' || !id)) throw new Error('INVALID_PHOTO_ORDER');
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const listing = await client.query('SELECT id FROM listings WHERE id=$1 AND owner_user_id=$2 FOR UPDATE', [listingId, ownerUserId]);
        if (!listing.rows[0]) { await client.query('ROLLBACK'); return null; }
        const current = await client.query('SELECT id FROM listing_photos WHERE listing_id=$1 ORDER BY position, id FOR UPDATE', [listingId]);
        const actual = current.rows.map(r => r.id);
        if (actual.length !== photoIds.length || actual.some(id => !photoIds.includes(id))) throw new Error('INVALID_PHOTO_ORDER');
        await client.query('UPDATE listing_photos SET position=position+8 WHERE listing_id=$1', [listingId]);
        for (let position=0; position<photoIds.length; position++) await client.query('UPDATE listing_photos SET position=$3 WHERE listing_id=$1 AND id=$2', [listingId, photoIds[position], position]);
        await client.query('COMMIT');
        return this.listOwnerListingPhotos(ownerUserId, listingId);
      } catch (error) { try { await client.query('ROLLBACK'); } catch {} throw error; }
      finally { client.release(); }
    },
    async deleteListingPhoto(ownerUserId, listingId, photoId) {
      const result = await pool.query(
        `DELETE FROM listing_photos p USING listings l WHERE p.id=$1 AND p.listing_id=$2 AND l.id=p.listing_id AND l.owner_user_id=$3 RETURNING p.object_key`,
        [photoId, listingId, ownerUserId]
      );
      return result.rows[0] ? { storageKey: result.rows[0].object_key } : null;
    },
    async listPendingListingPhotos({ limit = 30, offset = 0 } = {}) {
      const safeLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 30));
      const safeOffset = Math.max(0, Number.parseInt(offset, 10) || 0);
      const result = await pool.query(
        `SELECT p.id, p.listing_id, p.content_type, p.byte_size, p.position, p.created_at
         FROM listing_photos p WHERE p.moderation_status='PENDING'
         ORDER BY p.created_at, p.id LIMIT $1 OFFSET $2`, [safeLimit, safeOffset]
      );
      return result.rows.map(r => ({ id:r.id, listingId:r.listing_id, contentType:r.content_type, byteSize:r.byte_size, position:r.position, createdAt:r.created_at }));
    },
    async moderateListingPhoto({ photoId, moderatorUserId, decision, reason }) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const updated = await client.query(
          `UPDATE listing_photos SET moderation_status=$2 WHERE id=$1 AND moderation_status='PENDING'
           RETURNING id, listing_id, moderation_status`, [photoId, decision]
        );
        if (!updated.rows[0]) { await client.query('ROLLBACK'); return null; }
        await client.query(
          `INSERT INTO listing_photo_moderation_events(photo_id, moderator_user_id, decision, reason)
           VALUES ($1,$2,$3,$4)`, [photoId, moderatorUserId, decision, reason ?? null]
        );
        await client.query('COMMIT');
        const r=updated.rows[0]; return { id:r.id, listingId:r.listing_id, moderationStatus:r.moderation_status };
      } catch (error) { try { await client.query('ROLLBACK'); } catch {} throw error; }
      finally { client.release(); }
    },
    async getOwnerListingPhoto(ownerUserId, listingId, photoId) {
      const result = await pool.query(
        `SELECT p.object_key, p.content_type, p.byte_size FROM listing_photos p
         JOIN listings l ON l.id=p.listing_id
         WHERE p.id=$1 AND p.listing_id=$2 AND l.owner_user_id=$3`,
        [photoId, listingId, ownerUserId]
      );
      const r=result.rows[0]; return r ? { storageKey:r.object_key, contentType:r.content_type, byteSize:r.byte_size } : null;
    },
    async listPublicListingPhotos(listingId) {
      const result = await pool.query(
        `SELECT p.id, p.position, p.content_type FROM listing_photos p JOIN listings l ON l.id=p.listing_id JOIN users u ON u.id=l.owner_user_id
         WHERE p.listing_id=$1 AND p.moderation_status='APPROVED' AND l.status='PUBLISHED' AND u.account_status='ACTIVE' ORDER BY p.position, p.id`, [listingId]
      );
      return result.rows.map(r => ({ id:r.id, position:r.position, contentType:r.content_type }));
    },
    async getPublicListingPhoto(photoId) {
      const result = await pool.query(
        `SELECT p.object_key, p.content_type, p.byte_size FROM listing_photos p JOIN listings l ON l.id=p.listing_id JOIN users u ON u.id=l.owner_user_id
         WHERE p.id=$1 AND p.moderation_status='APPROVED' AND l.status='PUBLISHED' AND u.account_status='ACTIVE'`, [photoId]
      );
      const r=result.rows[0]; return r ? { storageKey:r.object_key, contentType:r.content_type, byteSize:r.byte_size } : null;
    },
    async createListing(ownerUserId, input) {
      const validation = validateListingInput(input);
      if (!validation.valid) throw new Error(validation.code);
      const result = await pool.query(
        `INSERT INTO listings(owner_user_id, listing_type, listing_mode, loan_service_description, title, description, wanted_title, wanted_description, category, city, estimated_value, currency, status)
         SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'MAD',$12 FROM users u WHERE u.id=$1 AND u.account_status='ACTIVE'
         RETURNING id, owner_user_id, listing_type, listing_mode, loan_service_description, title, description, wanted_title, wanted_description, category, city, estimated_value, currency, status, created_at, updated_at`,
        [ownerUserId, input.listingType, input.listingMode ?? 'EXCHANGE', input.loanServiceDescription?.trim() || null, input.title.trim(), input.description.trim(), input.wantedTitle?.trim() || null, input.wantedDescription?.trim() || null, input.category.trim(), input.city.trim(), input.estimatedValue ?? null, input.status ?? 'PUBLISHED']
      );
      if (!result.rows[0]) throw new Error('ACCOUNT_NOT_ACTIVE');
      return mapListing(result.rows[0]);
    },
    async getPublishedListingById(listingId) {
      const result = await pool.query(
        `SELECT l.id, l.owner_user_id, l.listing_type, l.listing_mode, l.loan_service_description, l.title, l.description, l.wanted_title, l.wanted_description, l.category, l.city, l.estimated_value, l.currency, l.status, l.created_at, l.updated_at
         FROM listings l JOIN users u ON u.id=l.owner_user_id WHERE l.id = $1 AND l.status = 'PUBLISHED' AND u.account_status='ACTIVE'`,
        [listingId]
      );
      return result.rows[0] ? mapListing(result.rows[0]) : null;
    },
    async getPublishedListingsByOwner(ownerUserId, { limit = 20, offset = 0 } = {}) {
      const safeLimit = Math.min(Math.max(Number.parseInt(limit, 10) || 20, 1), 50);
      const safeOffset = Math.max(Number.parseInt(offset, 10) || 0, 0);
      const result = await pool.query(
        `SELECT l.id, l.owner_user_id, l.listing_type, l.listing_mode, l.loan_service_description, l.title, l.description, l.wanted_title, l.wanted_description, l.category, l.city, l.estimated_value, l.currency, l.status, l.created_at, l.updated_at
         FROM listings l JOIN users u ON u.id=l.owner_user_id WHERE l.owner_user_id = $1 AND l.status = 'PUBLISHED' AND u.account_status='ACTIVE'
         ORDER BY l.created_at DESC, l.id LIMIT $2 OFFSET $3`,
        [ownerUserId, safeLimit, safeOffset]
      );
      return result.rows.map(mapListing);
    },
    async getOwnerListings(ownerUserId, { limit = 50, offset = 0 } = {}) {
      const safeLimit = Math.min(Math.max(Number.parseInt(limit, 10) || 50, 1), 50);
      const safeOffset = Math.max(Number.parseInt(offset, 10) || 0, 0);
      const result = await pool.query(
        `SELECT l.id, l.owner_user_id, l.listing_type, l.listing_mode, l.loan_service_description, l.title, l.description, l.wanted_title, l.wanted_description, l.category, l.city, l.estimated_value, l.currency, l.status, l.created_at, l.updated_at
         FROM listings l JOIN users u ON u.id=l.owner_user_id
         WHERE l.owner_user_id=$1 AND u.account_status='ACTIVE'
         ORDER BY l.updated_at DESC, l.created_at DESC, l.id LIMIT $2 OFFSET $3`,
        [ownerUserId, safeLimit, safeOffset]
      );
      return result.rows.map(mapListing);
    },
    async searchListings({ city, category, listingType, listingMode, limit = 20, offset = 0 } = {}) {
      const safeLimit = Math.min(Math.max(Number.parseInt(limit, 10) || 20, 1), 50);
      const safeOffset = Math.max(Number.parseInt(offset, 10) || 0, 0);
      const result = await pool.query(
        `SELECT l.id, l.owner_user_id, l.listing_type, l.listing_mode, l.loan_service_description, l.title, l.description, l.wanted_title, l.wanted_description, l.category, l.city, l.estimated_value, l.currency, l.status, l.created_at, l.updated_at,
                cover_photo.id AS cover_photo_id
         FROM listings l JOIN users u ON u.id=l.owner_user_id
         LEFT JOIN LATERAL (
           SELECT p.id FROM listing_photos p
           WHERE p.listing_id=l.id AND p.moderation_status='APPROVED'
           ORDER BY p.position ASC, p.created_at ASC, p.id ASC
           LIMIT 1
         ) cover_photo ON true
         WHERE l.status = 'PUBLISHED' AND u.account_status='ACTIVE'
           AND ($1::text IS NULL OR position(lower(trim($1)) in lower(l.city)) > 0)
           AND ($2::text IS NULL OR position(lower(trim($2)) in lower(l.category)) > 0)
           AND ($3::text IS NULL OR l.listing_type = $3)
           AND ($4::text IS NULL OR l.listing_mode = $4)
         ORDER BY l.created_at DESC, l.id LIMIT $5 OFFSET $6`,
        [city ?? null, category ?? null, listingType ?? null, listingMode ?? null, safeLimit, safeOffset]
      );
      return result.rows.map(mapListing);
    },
    async updateListing(listingId, ownerUserId, input) {
      const existing = await pool.query(
        `SELECT listing_mode, status FROM listings WHERE id=$1 AND owner_user_id=$2`,
        [listingId, ownerUserId]
      );
      const current = existing.rows[0];
      const keepLegacyMode = current?.listing_mode === 'LOAN_FOR_SERVICE' && (input.listingMode ?? 'EXCHANGE') === 'LOAN_FOR_SERVICE';
      const validation = validateListingInput(input, { allowLegacyLoanForService: keepLegacyMode });
      if (!validation.valid) throw new Error(validation.code);
      const result = await pool.query(
        `UPDATE listings l SET listing_type=$3, listing_mode=$4, loan_service_description=$5, title=$6, description=$7, wanted_title=$8, wanted_description=$9, category=$10, city=$11, estimated_value=$12, updated_at=now()
         WHERE id=$1 AND owner_user_id=$2 AND status IN ('DRAFT','PUBLISHED','ARCHIVED') AND EXISTS (SELECT 1 FROM users u WHERE u.id=l.owner_user_id AND u.account_status='ACTIVE')
         RETURNING id, owner_user_id, listing_type, listing_mode, loan_service_description, title, description, wanted_title, wanted_description, category, city, estimated_value, currency, status, created_at, updated_at`,
        [listingId, ownerUserId, input.listingType, input.listingMode ?? 'EXCHANGE', input.loanServiceDescription?.trim() || null, input.title.trim(), input.description.trim(), input.wantedTitle?.trim() || null, input.wantedDescription?.trim() || null, input.category.trim(), input.city.trim(), input.estimatedValue ?? null]
      );
      if (!result.rows[0]) throw new Error('LISTING_NOT_FOUND_OR_FORBIDDEN_OR_LOCKED');
      return mapListing(result.rows[0]);
    },
    async getSwapListingEmbeddings(listingIds) {
      if (!Array.isArray(listingIds) || listingIds.length === 0) return [];
      const ids = [...new Set(listingIds)].filter(id => typeof id === 'string' && id.length > 0);
      if (!ids.length) return [];
      const result = await pool.query(
        `SELECT listing_id, embedding_model, embedding_dimensions,
                offer_embedding::text AS offer_embedding,
                need_embedding::text AS need_embedding,
                content_fingerprint
         FROM swap_listing_embeddings WHERE listing_id = ANY($1::uuid[])`,
        [ids]
      );
      return result.rows;
    },
    async saveSwapListingEmbedding({ listingId, model, dimensions, offerEmbedding, needEmbedding, contentFingerprint }) {
      const result = await pool.query(
        `INSERT INTO swap_listing_embeddings
          (listing_id, embedding_model, embedding_dimensions, offer_embedding, need_embedding, content_fingerprint, generated_at, updated_at)
         VALUES ($1,$2,$3,$4::vector,$5::vector,$6,now(),now())
         ON CONFLICT (listing_id) DO UPDATE SET
          embedding_model=EXCLUDED.embedding_model,
          embedding_dimensions=EXCLUDED.embedding_dimensions,
          offer_embedding=EXCLUDED.offer_embedding,
          need_embedding=EXCLUDED.need_embedding,
          content_fingerprint=EXCLUDED.content_fingerprint,
          generated_at=now(), updated_at=now()
         RETURNING listing_id`,
        [listingId, model, dimensions, offerEmbedding, needEmbedding, contentFingerprint]
      );
      return Boolean(result.rows[0]);
    },
    async updateListingStatus(listingId, ownerUserId, status) {
      if (!['DRAFT', 'PUBLISHED', 'ARCHIVED'].includes(status)) throw new Error('INVALID_STATUS');
      const result = await pool.query(
        `UPDATE listings l SET status = $3, updated_at = now()
         WHERE l.id = $1 AND l.owner_user_id = $2 AND l.status IN ('DRAFT','PUBLISHED','ARCHIVED') AND EXISTS (SELECT 1 FROM users u WHERE u.id=l.owner_user_id AND u.account_status='ACTIVE')
         RETURNING id, owner_user_id, listing_type, listing_mode, loan_service_description, title, description, wanted_title, wanted_description, category, city, estimated_value, currency, status, created_at, updated_at`,
        [listingId, ownerUserId, status]
      );
      if (!result.rows[0]) throw new Error('LISTING_NOT_FOUND_OR_FORBIDDEN');
      return mapListing(result.rows[0]);
    }
  };
}
function mapProfile(r) { return { userId: r.user_id, displayName: r.display_name, bio: r.bio, city: r.city, visibility: r.visibility, createdAt: r.created_at, updatedAt: r.updated_at }; }
function mapListing(r) { return { id: r.id, ownerUserId: r.owner_user_id, listingType: r.listing_type, listingMode: r.listing_mode ?? 'EXCHANGE', loanServiceDescription: r.loan_service_description ?? null, title: r.title, description: r.description, offerDescription: r.description, wantedTitle: r.wanted_title ?? null, wantedDescription: r.wanted_description ?? null, category: r.category, city: r.city, estimatedValue: r.estimated_value, currency: r.currency, status: r.status, createdAt: r.created_at, updatedAt: r.updated_at, coverPhotoId: r.cover_photo_id ?? null }; }
