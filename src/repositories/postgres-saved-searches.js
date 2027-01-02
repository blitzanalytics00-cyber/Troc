// Persistent saved-search management and idempotent matching-alert fan-out.
export function createPostgresSavedSearchRepository(pool) {
  if (!pool || typeof pool.query !== 'function') throw new TypeError('POSTGRES_POOL_REQUIRED');
  const map = row => ({
    id: row.id, name: row.name, city: row.city, category: row.category,
    listingType: row.listing_type, listingMode: row.listing_mode,
    isActive: row.is_active, createdAt: row.created_at, updatedAt: row.updated_at
  });
  const normalize = input => {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('INVALID_SAVED_SEARCH');
    const clean = value => value == null || value === '' ? null : typeof value === 'string' ? value.trim() : undefined;
    const name = clean(input.name);
    const city = clean(input.city), category = clean(input.category);
    const listingType = clean(input.listingType), listingMode = clean(input.listingMode);
    if (typeof name !== 'string' || name.length < 2 || name.length > 80 ||
        (city !== null && (typeof city !== 'string' || city.length > 100)) ||
        (category !== null && (typeof category !== 'string' || category.length > 100)) ||
        (listingType !== null && !['GOODS','SERVICE'].includes(listingType)) ||
        (listingMode !== null && (!['EXCHANGE','DONATION','LOAN_FOR_SERVICE','LOAN_FREE'].includes(listingMode))) ||
        (!city && !category && !listingType && !listingMode)) throw new Error('INVALID_SAVED_SEARCH');
    return { name, city, category, listingType, listingMode };
  };
  return {
    async listSavedSearches(userId) {
      const result = await pool.query(
        'SELECT id,name,city,category,listing_type,listing_mode,is_active,created_at,updated_at FROM saved_listing_searches WHERE user_id=$1 ORDER BY created_at DESC,id',
        [userId]
      );
      return result.rows.map(map);
    },
    async createSavedSearch(userId, input) {
      const v = normalize(input);
      const result = await pool.query(
        `INSERT INTO saved_listing_searches(user_id,name,city,category,listing_type,listing_mode)
         VALUES($1,$2,$3,$4,$5,$6)
         RETURNING id,name,city,category,listing_type,listing_mode,is_active,created_at,updated_at`,
        [userId,v.name,v.city,v.category,v.listingType,v.listingMode]
      );
      return map(result.rows[0]);
    },
    async updateSavedSearch(userId, searchId, input) {
      const v = normalize(input);
      const result = await pool.query(
        `UPDATE saved_listing_searches SET name=$3,city=$4,category=$5,listing_type=$6,listing_mode=$7,updated_at=now()
         WHERE id=$1 AND user_id=$2
         RETURNING id,name,city,category,listing_type,listing_mode,is_active,created_at,updated_at`,
        [searchId,userId,v.name,v.city,v.category,v.listingType,v.listingMode]
      );
      return result.rows[0] ? map(result.rows[0]) : null;
    },
    async setSavedSearchActive(userId, searchId, isActive) {
      const result = await pool.query(
        'UPDATE saved_listing_searches SET is_active=$3,updated_at=now() WHERE id=$1 AND user_id=$2 RETURNING id,name,city,category,listing_type,listing_mode,is_active,created_at,updated_at',
        [searchId,userId,isActive]
      );
      return result.rows[0] ? map(result.rows[0]) : null;
    },
    async deleteSavedSearch(userId, searchId) {
      const result = await pool.query('DELETE FROM saved_listing_searches WHERE id=$1 AND user_id=$2 RETURNING id',[searchId,userId]);
      return result.rowCount === 1;
    },
  };
}
