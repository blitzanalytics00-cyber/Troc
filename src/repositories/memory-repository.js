import { randomUUID } from 'node:crypto';
// Development-only adapter. Never use for production.
export function createMemoryRepository(seed = {}) {
  const exchanges = new Map((seed.exchanges ?? []).map(item => [item.id, structuredClone(item)]));
  const users = new Map((seed.users ?? []).map(item => [item.id, structuredClone(item)]));
  const usersByEmail = new Map();
  const sessions = new Map();
  const profiles = new Map((seed.profiles ?? []).map(item => [item.userId, structuredClone(item)]));
  const notificationPreferences = new Map((seed.notificationPreferences ?? []).map(item => [item.userId, structuredClone(item)]));
  const notificationInbox = new Map((seed.notificationInbox ?? []).map(item => [item.id, structuredClone(item)]));
  const listings = new Map((seed.listings ?? []).map(item => [item.id, structuredClone(item)]));
  const reports = new Map();
  const reportEvents = [];
  const blocks = new Map();
  const listingPhotos = new Map((seed.listingPhotos ?? []).map(item => [item.id, structuredClone(item)]));
  const swapFeedback = new Map((seed.swapFeedback ?? []).map(item => [`${item.userId}:${item.listingId}`, structuredClone(item)]));
  const favorites = new Map((seed.favorites ?? []).map(item => [`${item.userId}:${item.listingId}`, structuredClone(item)]));
  const savedSearches = new Map((seed.savedSearches ?? []).map(item => [item.id, structuredClone(item)]));
  const enqueueMemorySavedSearchAlerts = listing => {
    for (const search of savedSearches.values()) {
      if (!search.isActive || search.userId === listing.ownerUserId ||
          (search.city && !listing.city.toLowerCase().includes(search.city.toLowerCase())) ||
          (search.category && !listing.category.toLowerCase().includes(search.category.toLowerCase())) ||
          (search.listingType && search.listingType !== listing.listingType) ||
          (search.listingMode && search.listingMode !== listing.listingMode)) continue;
      if ([...notificationInbox.values()].some(item => item.eventType === 'SAVED_SEARCH_MATCH' &&
          item.payload?.savedSearchId === search.id && item.payload?.listingId === listing.id)) continue;
      let nextId = 1; while (notificationInbox.has(String(nextId))) nextId++;
      const id = String(nextId);
      notificationInbox.set(id, { id, userId:search.userId, eventType:'SAVED_SEARCH_MATCH',
        payload:{ savedSearchId:search.id, listingId:listing.id, listingTitle:listing.title, city:listing.city, category:listing.category },
        createdAt:new Date().toISOString(), readAt:null });
    }
  };
  return {
    async createUserReport({ reporterUserId, targetType, targetId, category, description }) {
      if (!['LISTING','USER'].includes(targetType) || !['SCAM','PROHIBITED_CONTENT','HARASSMENT','SPAM','OTHER'].includes(category) || typeof description !== 'string' || description.trim().length < 10 || description.trim().length > 2000) throw new Error('INVALID_REPORT');
      if (targetType === 'LISTING') { const l=listings.get(targetId); if (!l || l.status !== 'PUBLISHED') throw new Error('REPORT_TARGET_NOT_FOUND'); if(l.ownerUserId===reporterUserId) throw new Error('CANNOT_REPORT_SELF'); }
      else if (!users.has(targetId) || targetId === reporterUserId) throw new Error(targetId === reporterUserId ? 'CANNOT_REPORT_SELF' : 'REPORT_TARGET_NOT_FOUND');
      const duplicate=[...reports.values()].some(r=>r.reporterUserId===reporterUserId && r.targetType===targetType && r.targetId===targetId && r.category===category && r.status==='PENDING');
      if (duplicate) throw new Error('DUPLICATE_REPORT');
      const item={id:`rpt_${reports.size+1}`,reporterUserId,targetType,targetId,category,description:description.trim(),status:'PENDING',createdAt:new Date().toISOString()}; reports.set(item.id,item); return {id:item.id,targetType:item.targetType,category:item.category,status:item.status,createdAt:item.createdAt};
    },
    async listAdminReports({status='PENDING',limit=30,offset=0}={}) {
      const safeLimit=Math.min(100,Math.max(1,Number.parseInt(limit,10)||30)); const safeOffset=Math.max(0,Number.parseInt(offset,10)||0);
      return [...reports.values()].filter(r=>!status||r.status===status).sort((a,b)=>a.createdAt.localeCompare(b.createdAt)).slice(safeOffset,safeOffset+safeLimit).map(r=>({...r}));
    },
    async reviewUserReport({reportId,moderatorUserId,decision,reason}) {
      const r=reports.get(reportId); if(!r||r.status!=='PENDING') return null;
      if(!['REVIEWED','DISMISSED','ACTION_TAKEN'].includes(decision)||typeof reason!=='string'||reason.trim().length<5||reason.trim().length>1000) throw new Error('INVALID_REPORT_REVIEW');
      r.status=decision; r.reviewedAt=new Date().toISOString(); reportEvents.push({reportId,moderatorUserId,decision,reason:reason.trim(),createdAt:r.reviewedAt}); return {id:r.id,status:r.status,reviewedAt:r.reviewedAt};
    },
    async blockUser(blockerUserId,blockedUserId) {
      if(blockerUserId===blockedUserId) throw new Error('CANNOT_BLOCK_SELF');
      if(!users.has(blockedUserId)) throw new Error('BLOCK_TARGET_NOT_FOUND');
      const key=`${blockerUserId}:${blockedUserId}`; if(!blocks.has(key)) blocks.set(key,{blockerUserId,blockedUserId,createdAt:new Date().toISOString()}); return {blockedUserId,createdAt:blocks.get(key).createdAt};
    },
    async unblockUser(blockerUserId,blockedUserId) { return blocks.delete(`${blockerUserId}:${blockedUserId}`); },
    async listUserBlocks(blockerUserId) { return [...blocks.values()].filter(b=>b.blockerUserId===blockerUserId).map(b=>({blockedUserId:b.blockedUserId,createdAt:b.createdAt})); },
    async isBlockedEitherDirection(userA,userB) { return blocks.has(`${userA}:${userB}`)||blocks.has(`${userB}:${userA}`); },
    // Shared exchange store: legacy repository methods and workflow methods must see identical records.
    workflowExchangeStore: exchanges,
    async listExchanges() { return [...exchanges.values()].map(item => structuredClone(item)); },
    async getListing(id) { const item = listings.get(id); return item ? structuredClone(item) : null; },
    claimFreeLoanListing(id, ownerUserId) { const item=listings.get(id); if(!item || item.ownerUserId!==ownerUserId || item.status!=='PUBLISHED' || item.listingMode!=='LOAN_FREE') return false; item.status='RESERVED'; item.updatedAt=new Date().toISOString(); return true; },
    releaseFreeLoanListing(id, ownerUserId) { const item=listings.get(id); if(!item || item.ownerUserId!==ownerUserId || item.status!=='RESERVED' || item.listingMode!=='LOAN_FREE') return false; item.status='PUBLISHED'; item.updatedAt=new Date().toISOString(); return true; },
    completeFreeLoanListing(id, ownerUserId) { const item=listings.get(id); if(!item || item.ownerUserId!==ownerUserId || item.status!=='RESERVED' || item.listingMode!=='LOAN_FREE') return false; item.status='PUBLISHED'; item.updatedAt=new Date().toISOString(); return true; },
    claimLoanListing(id, ownerUserId) { const item=listings.get(id); if(!item || item.ownerUserId!==ownerUserId || item.status!=='PUBLISHED' || item.listingMode!=='LOAN_FOR_SERVICE') return false; item.status='RESERVED'; item.updatedAt=new Date().toISOString(); return true; },
    releaseLoanListing(id, ownerUserId) { const item=listings.get(id); if(!item || item.ownerUserId!==ownerUserId || item.status!=='RESERVED') return false; item.status='PUBLISHED'; item.updatedAt=new Date().toISOString(); return true; },
    claimDonationListing(id, ownerUserId) { const item=listings.get(id); if(!item || item.ownerUserId!==ownerUserId || item.status!=='PUBLISHED' || item.listingMode!=='DONATION') return false; item.status='RESERVED'; item.updatedAt=new Date().toISOString(); return true; },
    completeDonationListing(id, ownerUserId) { const item=listings.get(id); if(!item || item.ownerUserId!==ownerUserId || item.status!=='RESERVED') return false; item.status='EXCHANGED'; item.updatedAt=new Date().toISOString(); return true; },
    async isUserActive(userId) { const user = users.get(userId); return !user || (user.accountStatus ?? 'ACTIVE') === 'ACTIVE'; },
    async countListingPhotos(listingId) { return [...listingPhotos.values()].filter(p => p.listingId === listingId).length; },
    async getNextListingPhotoPosition(listingId) { const used = new Set([...listingPhotos.values()].filter(p => p.listingId === listingId).map(p => p.position)); for (let i=0;i<8;i++) if (!used.has(i)) return i; return null; },
    async addListingPhoto(ownerUserId, listingId, photo) {
      const listing = listings.get(listingId);
      if (!listing || listing.ownerUserId !== ownerUserId || !['DRAFT','PUBLISHED','ARCHIVED'].includes(listing.status)) throw new Error('LISTING_NOT_FOUND_OR_FORBIDDEN');
      if ([...listingPhotos.values()].some(p => p.listingId === listingId && p.position === photo.position)) throw new Error('PHOTO_POSITION_CONFLICT');
      const item = { id: `pho_${listingPhotos.size + 1}`, listingId, storageKey: photo.storageKey, contentType: photo.contentType, byteSize: photo.byteSize, position: photo.position, moderationStatus: 'PENDING', createdAt: new Date().toISOString() };
      listingPhotos.set(item.id, item); return { id: item.id, listingId, contentType: item.contentType, byteSize: item.byteSize, position: item.position, moderationStatus: item.moderationStatus, createdAt: item.createdAt };
    },
    async listOwnerListingPhotos(ownerUserId, listingId) {
      const listing = listings.get(listingId);
      if (!listing || listing.ownerUserId !== ownerUserId) return null;
      return [...listingPhotos.values()].filter(p => p.listingId === listingId).sort((a,b) => a.position-b.position).map(p => ({ id:p.id, listingId:p.listingId, contentType:p.contentType, byteSize:p.byteSize, position:p.position, moderationStatus:p.moderationStatus, createdAt:p.createdAt, moderatedAt:p.moderatedAt ?? null, moderationReason:p.moderationReason ?? null }));
    },
    async reorderListingPhotos(ownerUserId, listingId, photoIds) {
      const listing = listings.get(listingId);
      if (!listing || listing.ownerUserId !== ownerUserId) return null;
      const current = [...listingPhotos.values()].filter(p => p.listingId === listingId);
      if (!Array.isArray(photoIds) || photoIds.length !== current.length || new Set(photoIds).size !== current.length || current.some(p => !photoIds.includes(p.id))) throw new Error('INVALID_PHOTO_ORDER');
      photoIds.forEach((id, position) => { listingPhotos.get(id).position = position; });
      return this.listOwnerListingPhotos(ownerUserId, listingId);
    },
    async deleteListingPhoto(ownerUserId, listingId, photoId) {
      const listing = listings.get(listingId); const photo = listingPhotos.get(photoId);
      if (!listing || listing.ownerUserId !== ownerUserId || !photo || photo.listingId !== listingId) return null;
      listingPhotos.delete(photoId); return { storageKey: photo.storageKey };
    },
    async getOwnerListingPhoto(ownerUserId, listingId, photoId) {
      const listing = listings.get(listingId); const photo = listingPhotos.get(photoId);
      if (!listing || listing.ownerUserId !== ownerUserId || !photo || photo.listingId !== listingId) return null;
      return { storageKey: photo.storageKey, contentType: photo.contentType, byteSize: photo.byteSize };
    },
    async listPublicListingPhotos(listingId) {
      const listing = listings.get(listingId);
      if (!listing || listing.status !== 'PUBLISHED' || !(await this.isUserActive(listing.ownerUserId))) return [];
      return [...listingPhotos.values()].filter(p => p.listingId === listingId && p.moderationStatus === 'APPROVED').sort((a,b) => a.position-b.position || a.id.localeCompare(b.id)).map(p => ({ id:p.id, position:p.position, contentType:p.contentType }));
    },
    async getPublicListingPhoto(photoId) {
      const photo = listingPhotos.get(photoId); if (!photo || photo.moderationStatus !== 'APPROVED') return null;
      const listing = listings.get(photo.listingId); if (!listing || listing.status !== 'PUBLISHED' || !(await this.isUserActive(listing.ownerUserId))) return null;
      return { storageKey: photo.storageKey, contentType: photo.contentType, byteSize: photo.byteSize };
    },
    async listPendingListingPhotos({ limit = 30, offset = 0 } = {}) {
      const safeLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 30));
      const safeOffset = Math.max(0, Number.parseInt(offset, 10) || 0);
      return [...listingPhotos.values()].filter(p => p.moderationStatus === 'PENDING').sort((a,b) => a.createdAt.localeCompare(b.createdAt)).slice(safeOffset, safeOffset + safeLimit).map(p => ({ id:p.id, listingId:p.listingId, contentType:p.contentType, byteSize:p.byteSize, position:p.position, createdAt:p.createdAt }));
    },
    async moderateListingPhoto({ photoId, moderatorUserId, decision, reason }) {
      const photo = listingPhotos.get(photoId); if (!photo || photo.moderationStatus !== 'PENDING') return null;
      photo.moderationStatus = decision; photo.moderatedAt = new Date().toISOString(); photo.moderatedBy = moderatorUserId; photo.moderationReason = reason ?? null;
      return { id:photo.id, listingId:photo.listingId, moderationStatus:photo.moderationStatus, moderatedAt:photo.moderatedAt, moderationReason:photo.moderationReason };
    },
    async addFavorite({ userId, listingId }) {
      const listing = listings.get(listingId);
      if (!listing || listing.ownerUserId === userId || listing.status !== 'PUBLISHED' || !(await this.isUserActive(listing.ownerUserId))) throw new Error('FAVORITE_TARGET_NOT_FOUND');
      const key = `${userId}:${listingId}`;
      const item = favorites.get(key) ?? { userId, listingId, createdAt: new Date().toISOString() };
      favorites.set(key, item);
      return { listingId, createdAt: item.createdAt };
    },
    async listFavorites(userId, { limit = 50, offset = 0 } = {}) {
      const safeLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 50));
      const safeOffset = Math.max(0, Number.parseInt(offset, 10) || 0);
      return [...favorites.values()].filter(item => item.userId === userId).sort((a,b) => b.createdAt.localeCompare(a.createdAt)).slice(safeOffset, safeOffset + safeLimit).map(item => {
        const listing = listings.get(item.listingId);
        return listing?.status === 'PUBLISHED' ? { ...structuredClone(listing), favoritedAt: item.createdAt } : null;
      }).filter(Boolean);
    },
    async removeFavorite({ userId, listingId }) { return favorites.delete(`${userId}:${listingId}`); },
    async listSavedSearches(userId) {
      return [...savedSearches.values()].filter(item => item.userId === userId).sort((a,b) => b.createdAt.localeCompare(a.createdAt)).map(item => structuredClone(item));
    },
    async createSavedSearch(userId, input) {
      const clean = value => value == null || value === '' ? null : typeof value === 'string' ? value.trim() : undefined;
      const value = { name:clean(input?.name), city:clean(input?.city), category:clean(input?.category), listingType:clean(input?.listingType), listingMode:clean(input?.listingMode) };
      if (typeof value.name !== 'string' || value.name.length < 2 || value.name.length > 80 ||
          (value.city !== null && (typeof value.city !== 'string' || value.city.length > 100)) ||
          (value.category !== null && (typeof value.category !== 'string' || value.category.length > 100)) ||
          (value.listingType !== null && !['GOODS','SERVICE'].includes(value.listingType)) ||
          (value.listingMode !== null && (!['EXCHANGE','DONATION','LOAN_FOR_SERVICE','LOAN_FREE'].includes(value.listingMode))) ||
          (!value.city && !value.category && !value.listingType && !value.listingMode)) throw new Error('INVALID_SAVED_SEARCH');
      const now = new Date().toISOString();
      const item = { id:randomUUID(), userId, ...value, isActive:true, createdAt:now, updatedAt:now };
      savedSearches.set(item.id,item); return structuredClone(item);
    },
    async updateSavedSearch(userId, searchId, input) {
      const old=savedSearches.get(searchId); if(!old || old.userId!==userId) return null;
      const replacement=await this.createSavedSearch(userId,input); savedSearches.delete(replacement.id);
      const item={...old,...replacement,id:searchId,createdAt:old.createdAt,updatedAt:new Date().toISOString()};
      savedSearches.set(searchId,item); return structuredClone(item);
    },
    async setSavedSearchActive(userId, searchId, isActive) {
      const item=savedSearches.get(searchId); if(!item || item.userId!==userId) return null;
      item.isActive=isActive; item.updatedAt=new Date().toISOString(); return structuredClone(item);
    },
    async deleteSavedSearch(userId, searchId) {
      const item=savedSearches.get(searchId); if(!item || item.userId!==userId) return false;
      return savedSearches.delete(searchId);
    },
    async setSwapFeedback({ userId, listingId, feedback }) {
      if (!['INTERESTED','NOT_INTERESTED','HIDE_LISTING'].includes(feedback)) throw new Error('INVALID_SWAP_FEEDBACK');
      const listing = listings.get(listingId);
      if (!listing || listing.ownerUserId === userId || listing.status !== 'PUBLISHED' || (listing.listingMode ?? 'EXCHANGE') !== 'EXCHANGE') throw new Error('SWAP_FEEDBACK_TARGET_NOT_FOUND');
      const item = { userId, listingId, feedback, updatedAt: new Date().toISOString() };
      swapFeedback.set(`${userId}:${listingId}`, item);
      return { listingId, feedback, updatedAt: item.updatedAt };
    },
    async listSwapFeedback(userId) {
      return [...swapFeedback.values()].filter(item => item.userId === userId).map(item => ({ listingId: item.listingId, feedback: item.feedback, updatedAt: item.updatedAt }));
    },
    async deleteSwapFeedback({ userId, listingId }) { return swapFeedback.delete(`${userId}:${listingId}`); },
    async getPublishedListingById(id) { const item = listings.get(id); return item?.status === 'PUBLISHED' && (await this.isUserActive(item.ownerUserId)) ? structuredClone(item) : null; },
    async setListingStatus(id, ownerUserId, status) { const item = listings.get(id); if (!item || item.ownerUserId !== ownerUserId) throw new Error('LISTING_NOT_FOUND_OR_FORBIDDEN'); item.status = status; item.updatedAt = new Date().toISOString(); return structuredClone(item); },
    async createListing(ownerUserId, input) {
      const { validateListingInput } = await import('../domain/listing-policy.js');
      if (!(await this.isUserActive(ownerUserId))) throw new Error('ACCOUNT_NOT_ACTIVE');
      const check = validateListingInput(input); if (!check.valid) throw new Error(check.code);
      const id = `lst_${listings.size + 1}`;
      const item = { id, ownerUserId, listingType: input.listingType, listingMode: input.listingMode ?? 'EXCHANGE', loanServiceDescription: input.loanServiceDescription?.trim() || null, title: input.title.trim(), description: input.description.trim(), category: input.category.trim(), city: input.city.trim(), estimatedValue: input.estimatedValue ?? null, currency: 'MAD', status: input.status ?? 'PUBLISHED', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
      listings.set(id, item);
      if (item.status === 'PUBLISHED') enqueueMemorySavedSearchAlerts(item);
      return structuredClone(item);
    },
    async searchListings(filters = {}) {
      const { city, category, listingType, listingMode, limit = 20, offset = 0 } = filters;
      return (await Promise.all([...listings.values()].filter(x => x.status === 'PUBLISHED').map(async x => (await this.isUserActive(x.ownerUserId)) ? x : null))).filter(Boolean).filter(x => (!city || x.city.toLowerCase().includes(String(city).trim().toLowerCase())) && (!category || x.category.toLowerCase().includes(String(category).trim().toLowerCase())) && (!listingType || x.listingType === listingType) && (!listingMode || (x.listingMode ?? 'EXCHANGE') === listingMode)).sort((a,b) => b.createdAt.localeCompare(a.createdAt)).slice(Math.max(0, Number(offset)||0), Math.max(0, Number(offset)||0) + Math.min(50, Math.max(1, Number(limit)||20))).map(item => { const cover = [...listingPhotos.values()].filter(photo => photo.listingId === item.id && photo.moderationStatus === 'APPROVED').sort((a,b) => a.position - b.position || String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? '')) || a.id.localeCompare(b.id))[0]; return { ...structuredClone(item), coverPhotoId: cover?.id ?? null }; });
    },
    async getPublishedListingsByOwner(ownerUserId, { limit = 20, offset = 0 } = {}) {
      const safeLimit = Math.min(50, Math.max(1, Number.parseInt(limit, 10) || 20));
      const safeOffset = Math.max(0, Number.parseInt(offset, 10) || 0);
      if (!(await this.isUserActive(ownerUserId))) return [];
      return [...listings.values()].filter(item => item.ownerUserId === ownerUserId && item.status === 'PUBLISHED')
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(safeOffset, safeOffset + safeLimit).map(item => structuredClone(item));
    },
    async getOwnerListings(ownerUserId, { limit = 50, offset = 0 } = {}) {
      const safeLimit = Math.min(50, Math.max(1, Number.parseInt(limit, 10) || 50));
      const safeOffset = Math.max(0, Number.parseInt(offset, 10) || 0);
      if (!(await this.isUserActive(ownerUserId))) return [];
      return [...listings.values()].filter(item => item.ownerUserId === ownerUserId)
        .sort((a, b) => b.updatedAt?.localeCompare(a.updatedAt ?? '') || b.createdAt.localeCompare(a.createdAt))
        .slice(safeOffset, safeOffset + safeLimit).map(item => structuredClone(item));
    },
    async updateListing(id, ownerUserId, input) {
      const { validateListingInput } = await import('../domain/listing-policy.js');
      const item = listings.get(id); if (!item || item.ownerUserId !== ownerUserId) throw new Error('LISTING_NOT_FOUND_OR_FORBIDDEN');
      if (!(await this.isUserActive(ownerUserId))) throw new Error('ACCOUNT_NOT_ACTIVE');
      if (['RESERVED','EXCHANGED','REMOVED'].includes(item.status)) throw new Error('LISTING_LOCKED');
      const check = validateListingInput(input, { allowLegacyLoanForService: (item.listingMode ?? 'EXCHANGE') === 'LOAN_FOR_SERVICE' && (input.listingMode ?? 'EXCHANGE') === 'LOAN_FOR_SERVICE' }); if (!check.valid) throw new Error(check.code);
      const updated = { ...item, listingType: input.listingType, listingMode: input.listingMode ?? 'EXCHANGE', loanServiceDescription: input.loanServiceDescription?.trim() || null, title: input.title.trim(), description: input.description.trim(), category: input.category.trim(), city: input.city.trim(), estimatedValue: input.estimatedValue ?? null, updatedAt: new Date().toISOString() };
      listings.set(id, updated); return structuredClone(updated);
    },
    async updateListingStatus(id, ownerUserId, status) {
      const item = listings.get(id); if (!item || item.ownerUserId !== ownerUserId) throw new Error('LISTING_NOT_FOUND_OR_FORBIDDEN');
      if (!(await this.isUserActive(ownerUserId))) throw new Error('ACCOUNT_NOT_ACTIVE');
      if (!['DRAFT','PUBLISHED','ARCHIVED'].includes(status)) throw new Error('INVALID_STATUS');
      if (['RESERVED','EXCHANGED','REMOVED'].includes(item.status)) throw new Error('LISTING_LOCKED');
      const previousStatus = item.status;
      const updated = { ...item, status, updatedAt: new Date().toISOString() }; listings.set(id, updated);
      if (status === 'PUBLISHED' && previousStatus !== 'PUBLISHED') enqueueMemorySavedSearchAlerts(updated);
      return structuredClone(updated);
    },
    async getExchange(id) { const item = exchanges.get(id); return item ? structuredClone(item) : null; },
    async saveExchange(item) { exchanges.set(item.id, structuredClone(item)); return structuredClone(item); },
    async createProfile(userId, profile) {
      if (!userId || !profile || typeof profile.displayName !== 'string' || profile.displayName.trim().length < 2 || profile.displayName.trim().length > 80) throw new Error('INVALID_PROFILE');
      if (profile.bio != null && (typeof profile.bio !== 'string' || profile.bio.length > 1000)) throw new Error('INVALID_PROFILE');
      if (profile.city != null && (typeof profile.city !== 'string' || profile.city.trim().length > 100)) throw new Error('INVALID_PROFILE');
      if (profile.visibility != null && !['PUBLIC','PRIVATE'].includes(profile.visibility)) throw new Error('INVALID_PROFILE');
      const old = profiles.get(userId);
      const now = new Date().toISOString();
      const item = { userId, displayName: profile.displayName.trim(), bio: profile.bio?.trim() || null, city: profile.city?.trim() || null, visibility: profile.visibility ?? old?.visibility ?? 'PUBLIC', createdAt: old?.createdAt ?? now, updatedAt: now };
      profiles.set(userId, item); return structuredClone(item);
    },
    async getProfile(userId, viewerUserId = null) {
      const item = profiles.get(userId);
      if (!item || (item.visibility !== 'PUBLIC' && item.userId !== viewerUserId)) return null;
      return structuredClone(item);
    },
    async listNotifications(userId, { limit = 20, offset = 0, unreadOnly = false, category = 'ALL' } = {}) {
      const safeLimit = Math.min(50, Math.max(1, Number.parseInt(limit, 10) || 20));
      const safeOffset = Math.max(0, Number.parseInt(offset, 10) || 0);
      return [...notificationInbox.values()].filter(item => {
        if (item.userId !== userId || (unreadOnly && item.readAt)) return false;
        const payload = item.payload && typeof item.payload === 'object' ? item.payload : {};
        const event = String(payload.event || item.eventType || '').toUpperCase();
        if (category === 'TRANSFERS') return ['LISTING_HANDED_OVER','LISTING_RECEIVED'].includes(event) || (event.startsWith('FREE_LOAN_') && !event.includes('DISPUT')); 
        if (category === 'DISPUTES') return event.includes('DISPUT');
        if (category === 'MESSAGES') return String(item.eventType || '').toUpperCase().includes('MESSAGE');
        if (category === 'OTHER') return !['LISTING_HANDED_OVER','LISTING_RECEIVED'].includes(event) && !event.startsWith('FREE_LOAN_') && !event.includes('DISPUT') && !String(item.eventType || '').toUpperCase().includes('MESSAGE');
        return true;
      })
        .sort((a,b) => String(b.createdAt).localeCompare(String(a.createdAt)) || String(b.id).localeCompare(String(a.id)))
        .slice(safeOffset, safeOffset + safeLimit).map(item => structuredClone(item));
    },
    async markNotificationRead(userId, notificationId) {
      const item = notificationInbox.get(String(notificationId));
      if (!item || item.userId !== userId) return false;
      item.readAt ??= new Date().toISOString();
      return true;
    },
    async markAllNotificationsRead(userId) {
      const now = new Date().toISOString(); let count = 0;
      for (const item of notificationInbox.values()) if (item.userId === userId && !item.readAt) { item.readAt = now; count++; }
      return count;
    },
    async countUnreadNotifications(userId) {
      return [...notificationInbox.values()].filter(item => item.userId === userId && !item.readAt).length;
    },
    async getNotificationPreferences(userId) {
      const saved = notificationPreferences.get(userId) ?? {};
      return { userId, messages: saved.messages ?? true, exchangeUpdates: saved.exchangeUpdates ?? true, communityUpdates: saved.communityUpdates ?? false, marketing: saved.marketing ?? false, security: true };
    },
    async updateNotificationPreferences(userId, input) {
      const allowed = ['messages','exchangeUpdates','communityUpdates','marketing'];
      if (!input || Object.keys(input).some(key => !allowed.includes(key)) || allowed.some(key => typeof input[key] !== 'boolean')) throw new Error('INVALID_NOTIFICATION_PREFERENCES');
      if (!users.has(userId)) throw new Error('ACCOUNT_NOT_FOUND');
      const value = { userId, ...Object.fromEntries(allowed.map(key => [key, input[key]])), updatedAt: new Date().toISOString() };
      notificationPreferences.set(userId, value);
      return { ...value, security: true };
    },
    async createUser({ email, passwordHash }) {
      if (usersByEmail.has(email)) { const e = new Error('USER_EXISTS'); e.code = 'USER_EXISTS'; throw e; }
      const user = { id: `usr_${users.size + 1}`, email, passwordHash, accountStatus: 'ACTIVE', role: 'MEMBER' };
      users.set(user.id, user); usersByEmail.set(email, user.id); return structuredClone(user);
    },
    async setMemberAccountStatus({ targetUserId, actorUserId, status, reason }) {
      if (!['ACTIVE','SUSPENDED'].includes(status)) throw new Error('INVALID_ACCOUNT_STATUS_ACTION');
      if (targetUserId === actorUserId) throw new Error('CANNOT_CHANGE_OWN_ACCOUNT_STATUS');
      const target = users.get(targetUserId);
      if (!target) throw new Error('ACCOUNT_NOT_FOUND');
      if (target.role === 'ADMIN') throw new Error('ADMIN_ACCOUNT_STATUS_REQUIRES_DBA');
      const expected = status === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED';
      if ((target.accountStatus ?? 'ACTIVE') !== expected) throw new Error('ACCOUNT_STATUS_CONFLICT');
      target.accountStatus = status;
      if (!seed.adminAccountEvents) seed.adminAccountEvents = [];
      seed.adminAccountEvents.push({ targetUserId, actorUserId, action: status === 'SUSPENDED' ? 'SUSPENDED' : 'REACTIVATED', reason, createdAt: new Date().toISOString() });
      if (status !== 'ACTIVE') for (const session of sessions.values()) if (session.userId === targetUserId) session.revoked = true;
      return { userId: targetUserId, accountStatus: status };
    },
    async findUserByEmail(email) { const id = usersByEmail.get(email); return id ? structuredClone(users.get(id)) : null; },
    async findUserById(userId) { const user = users.get(userId); return user ? structuredClone(user) : null; },
    async updatePasswordAndRevokeSessions(userId, passwordHash, expectedPasswordHash) { const user=users.get(userId); if(!user || user.accountStatus!=='ACTIVE' || user.passwordHash!==expectedPasswordHash) return false; user.passwordHash=passwordHash; for(const session of sessions.values()) if(session.userId===userId) session.revoked=true; return true; },
    async createSession({ userId, tokenHash, expiresAt }) { sessions.set(tokenHash, { id: randomUUID(), userId, tokenHash, expiresAt, createdAt: new Date().toISOString(), revoked: false }); },
    async findActiveSession(tokenHash, now) {
      const s = sessions.get(tokenHash); if (!s || s.revoked || new Date(s.expiresAt) <= now) return null;
      const u = users.get(s.userId); return u && u.accountStatus === 'ACTIVE' ? structuredClone(u) : null;
    },
    async revokeSession(tokenHash) { const s = sessions.get(tokenHash); if (s) s.revoked = true; },
    async listUserSessions(userId, now) {
      return [...sessions.values()].filter(s => s.userId === userId && !s.revoked && new Date(s.expiresAt) > now).map(s => ({ id:s.id, createdAt:s.createdAt, expiresAt:new Date(s.expiresAt).toISOString() }));
    },
    async revokeUserSession(userId, sessionId) {
      for (const s of sessions.values()) if (s.userId === userId && s.id === sessionId && !s.revoked) { s.revoked = true; return true; }
      return false;
    },
    async revokeAllSessions(userId) {
      let count = 0;
      for (const session of sessions.values()) if (session.userId === userId && !session.revoked) { session.revoked = true; count++; }
      return count;
    }
  };
}
