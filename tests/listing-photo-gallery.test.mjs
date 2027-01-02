import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryRepository } from '../src/repositories/memory-repository.js';

const listing = { id:'listing-gallery', ownerUserId:'owner', status:'PUBLISHED' };
const photo = (id, position) => ({ id, listingId:listing.id, storageKey:`private/${id}`, contentType:'image/jpeg', byteSize:1024, position, moderationStatus:position ? 'APPROVED' : 'PENDING', createdAt:new Date(0).toISOString() });

test('owner can list photo moderation metadata; another user cannot', async () => {
  const repository = createMemoryRepository({ listings:[listing], listingPhotos:[photo('photo-a',0),photo('photo-b',1)] });
  const result = await repository.listOwnerListingPhotos('owner', listing.id);
  assert.deepEqual(result.map(p => [p.id,p.position,p.moderationStatus]), [['photo-a',0,'PENDING'],['photo-b',1,'APPROVED']]);
  assert.equal(await repository.listOwnerListingPhotos('intruder', listing.id), null);
  assert.equal('storageKey' in result[0], false);
});

test('photo ordering requires exactly the owned photo set and updates positions', async () => {
  const repository = createMemoryRepository({ listings:[listing], listingPhotos:[photo('photo-a',0),photo('photo-b',1),photo('photo-c',2)] });
  const reordered = await repository.reorderListingPhotos('owner', listing.id, ['photo-c','photo-a','photo-b']);
  assert.deepEqual(reordered.map(p => [p.id,p.position]), [['photo-c',0],['photo-a',1],['photo-b',2]]);
  await assert.rejects(() => repository.reorderListingPhotos('owner', listing.id, ['photo-a','photo-a','photo-b']), /INVALID_PHOTO_ORDER/);
  await assert.rejects(() => repository.reorderListingPhotos('owner', listing.id, ['photo-a']), /INVALID_PHOTO_ORDER/);
});


test('only the listing owner can retrieve private photo storage metadata for previews', async () => {
  const repository = createMemoryRepository({ listings:[listing], listingPhotos:[photo('photo-private',0)] });
  const owner = await repository.getOwnerListingPhoto('owner', listing.id, 'photo-private');
  assert.deepEqual(owner, { storageKey:'private/photo-private', contentType:'image/jpeg', byteSize:1024 });
  assert.equal(await repository.getOwnerListingPhoto('intruder', listing.id, 'photo-private'), null);
  assert.equal(await repository.getOwnerListingPhoto('owner', listing.id, 'other-listing', 'photo-private'), null);
});

test('public listing search chooses the first approved photo and ignores pending photos', async () => {
  const repository = createMemoryRepository({
    listings:[{ ...listing, createdAt:new Date(0).toISOString() }],
    listingPhotos:[photo('photo-pending',0), photo('photo-approved-later',2), photo('photo-approved-first',1)],
  });
  const results = await repository.searchListings();
  assert.equal(results[0].coverPhotoId, 'photo-approved-first');
});
