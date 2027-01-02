const TYPES = new Set(['GOODS', 'SERVICE']);
const MODES = new Set(['EXCHANGE', 'DONATION', 'LOAN_FOR_SERVICE', 'LOAN_FREE']);
const STATUSES = new Set(['DRAFT', 'PUBLISHED', 'ARCHIVED']);

export function validateListingInput(input) {
  if (!input || typeof input !== 'object') return { valid: false, code: 'INVALID_INPUT' };
  const { listingType, title, description, category, city, estimatedValue } = input;
  const listingMode = input.listingMode ?? 'EXCHANGE';
  const loanServiceDescription = input.loanServiceDescription;
  if (input.status !== undefined && !STATUSES.has(input.status)) return { valid: false, code: 'INVALID_STATUS' };
  if (!TYPES.has(listingType)) return { valid: false, code: 'INVALID_LISTING_TYPE' };
  if (!MODES.has(listingMode)) return { valid: false, code: 'INVALID_LISTING_MODE' };
  if (typeof title !== 'string' || title.trim().length < 3 || title.trim().length > 140) return { valid: false, code: 'INVALID_TITLE' };
  if (typeof description !== 'string' || description.trim().length < 10 || description.trim().length > 5000) return { valid: false, code: 'INVALID_DESCRIPTION' };
  if (typeof category !== 'string' || !category.trim() || category.length > 100) return { valid: false, code: 'INVALID_CATEGORY' };
  if (typeof city !== 'string' || !city.trim() || city.length > 100) return { valid: false, code: 'INVALID_CITY' };
  if (input.wantedTitle !== undefined && input.wantedTitle !== null && (typeof input.wantedTitle !== 'string' || input.wantedTitle.trim().length < 2 || input.wantedTitle.trim().length > 140)) return { valid: false, code: 'INVALID_WANTED_TITLE' };
  if (input.wantedDescription !== undefined && input.wantedDescription !== null && (typeof input.wantedDescription !== 'string' || input.wantedDescription.trim().length < 5 || input.wantedDescription.trim().length > 2000)) return { valid: false, code: 'INVALID_WANTED_DESCRIPTION' };
  if (listingMode !== 'EXCHANGE' && (input.wantedTitle || input.wantedDescription)) return { valid: false, code: 'WANTED_FIELDS_REQUIRE_EXCHANGE' };
  if (estimatedValue !== undefined && estimatedValue !== null && (!Number.isFinite(Number(estimatedValue)) || Number(estimatedValue) < 0)) return { valid: false, code: 'INVALID_ESTIMATED_VALUE' };
  if (listingMode === 'LOAN_FREE' && listingType !== 'GOODS') return { valid: false, code: 'LOAN_REQUIRES_GOODS' };
  if (listingMode === 'LOAN_FOR_SERVICE') {
    if (listingType !== 'GOODS') return { valid: false, code: 'LOAN_REQUIRES_GOODS' };
    if (typeof loanServiceDescription !== 'string' || loanServiceDescription.trim().length < 10 || loanServiceDescription.trim().length > 1000) return { valid: false, code: 'INVALID_LOAN_SERVICE_DESCRIPTION' };
  } else if (loanServiceDescription !== undefined && loanServiceDescription !== null && String(loanServiceDescription).trim() !== '') {
    return { valid: false, code: 'UNEXPECTED_LOAN_SERVICE_DESCRIPTION' };
  }
  return { valid: true };
}

export function canChangeListing({ listing, actorUserId, nextStatus }) {
  if (!listing) return { allowed: false, code: 'LISTING_NOT_FOUND' };
  if (listing.ownerUserId !== actorUserId) return { allowed: false, code: 'FORBIDDEN' };
  if (!STATUSES.has(nextStatus)) return { allowed: false, code: 'INVALID_STATUS' };
  if (['RESERVED', 'EXCHANGED', 'REMOVED'].includes(listing.status)) return { allowed: false, code: 'LISTING_LOCKED' };
  return { allowed: true };
}
