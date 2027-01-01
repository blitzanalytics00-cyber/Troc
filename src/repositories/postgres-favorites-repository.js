export function createPostgresFavoritesRepository(pool) {
  if (!pool || typeof pool.query !== 'function') throw new TypeError('A PostgreSQL-compatible pool is required');
  return {
    async addFavorite({ userId, listingId }) {
      const result = await pool.query(
        `INSERT INTO listing_favorites(user_id, listing_id)
         SELECT $1, l.id FROM listings l
         JOIN users owner ON owner.id=l.owner_user_id
         JOIN users member ON member.id=$1
         WHERE l.id=$2 AND l.owner_user_id<>$1 AND l.status='PUBLISHED'
           AND owner.account_status='ACTIVE' AND member.account_status='ACTIVE'
         ON CONFLICT(user_id, listing_id) DO UPDATE SET created_at=listing_favorites.created_at
         RETURNING listing_id, created_at`,
        [userId, listingId]
      );
      if (!result.rows[0]) throw new Error('FAVORITE_TARGET_NOT_FOUND');
      return { listingId: result.rows[0].listing_id, createdAt: result.rows[0].created_at };
    },
    async listFavorites(userId, { limit = 50, offset = 0 } = {}) {
      const safeLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 50));
      const safeOffset = Math.max(0, Number.parseInt(offset, 10) || 0);
      const result = await pool.query(
        `SELECT l.id, l.owner_user_id, l.listing_type, l.listing_mode, l.loan_service_description,
                l.title, l.description, l.wanted_title, l.wanted_description, l.category, l.city,
                l.estimated_value, l.currency, l.status, l.created_at, l.updated_at,
                f.created_at AS favorited_at
         FROM listing_favorites f
         JOIN listings l ON l.id=f.listing_id
         JOIN users owner ON owner.id=l.owner_user_id
         WHERE f.user_id=$1 AND l.status='PUBLISHED' AND owner.account_status='ACTIVE'
         ORDER BY f.created_at DESC, l.id
         LIMIT $2 OFFSET $3`,
        [userId, safeLimit, safeOffset]
      );
      return result.rows.map(r => ({
        id:r.id, ownerUserId:r.owner_user_id, listingType:r.listing_type,
        listingMode:r.listing_mode ?? 'EXCHANGE', loanServiceDescription:r.loan_service_description ?? null,
        title:r.title, description:r.description, offerDescription:r.description,
        wantedTitle:r.wanted_title ?? null, wantedDescription:r.wanted_description ?? null,
        category:r.category, city:r.city, estimatedValue:r.estimated_value, currency:r.currency,
        status:r.status, createdAt:r.created_at, updatedAt:r.updated_at, favoritedAt:r.favorited_at
      }));
    },
    async removeFavorite({ userId, listingId }) {
      const result = await pool.query('DELETE FROM listing_favorites WHERE user_id=$1 AND listing_id=$2 RETURNING listing_id', [userId, listingId]);
      return Boolean(result.rows[0]);
    }
  };
}
