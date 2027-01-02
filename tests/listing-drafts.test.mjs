import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryRepository } from '../src/repositories/memory-repository.js';

const input = {
  listingType: 'GOODS',
  listingMode: 'EXCHANGE',
  title: 'Vélo urbain',
  description: 'Vélo en bon état, disponible à Casablanca.',
  category: 'Sport',
  city: 'Casablanca',
};

test('a draft is private and does not trigger saved-search alerts until published', async () => {
  const repository = createMemoryRepository();
  await repository.createSavedSearch('member-a', {
    name: 'Vélos Casablanca', city: 'Casablanca', category: 'Sport',
  });
  const draft = await repository.createListing('seller', { ...input, status: 'DRAFT' });
  assert.equal(draft.status, 'DRAFT');
  assert.equal((await repository.searchListings({ city: 'Casablanca' })).length, 0);
  assert.equal((await repository.listNotifications('member-a')).length, 0);

  const published = await repository.updateListingStatus(draft.id, 'seller', 'PUBLISHED');
  assert.equal(published.status, 'PUBLISHED');
  assert.equal((await repository.searchListings({ city: 'Casablanca' })).length, 1);
  const notifications = await repository.listNotifications('member-a');
  assert.equal(notifications.length, 1);
  assert.equal(notifications[0].eventType, 'SAVED_SEARCH_MATCH');
});

test('only the owner can publish a saved draft and invalid draft status is rejected', async () => {
  const repository = createMemoryRepository();
  const draft = await repository.createListing('seller', { ...input, status: 'DRAFT' });
  await assert.rejects(() => repository.updateListingStatus(draft.id, 'other-member', 'PUBLISHED'), /LISTING_NOT_FOUND_OR_FORBIDDEN/);
  await assert.rejects(() => repository.createListing('seller', { ...input, status: 'HIDDEN' }), /INVALID_STATUS/);
});
