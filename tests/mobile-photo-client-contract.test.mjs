import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const api = await readFile(new URL('../mobile/lib/src/api_client.dart', import.meta.url), 'utf8');
const app = await readFile(new URL('../mobile/lib/main.dart', import.meta.url), 'utf8');
const pubspec = await readFile(new URL('../mobile/pubspec.yaml', import.meta.url), 'utf8');
const http = await readFile(new URL('../src/http/app.js', import.meta.url), 'utf8');

test('mobile photo manager uses authenticated owner-scoped photo endpoints', () => {
  assert.match(api, /uploadListingPhoto\(String listingId, Uint8List bytes, String contentType\)/);
  assert.match(api, /\/api\/v1\/listings\/\$\{Uri\.encodeComponent\(listingId\)\}\/photos/);
  assert.match(api, /deleteListingPhoto\(String listingId, String photoId\)/);
  assert.match(api, /authorization.*Bearer \$token/);
  assert.match(app, /ImagePicker\(\)/);
  assert.match(app, /_manageListingPhotos\(Map value\)/);
  assert.match(app, /modération/);
  assert.match(pubspec, /image_picker:/);
});

test('mobile photo gallery loads persistent metadata and supports reorder', () => {
  assert.match(api, /listingPhotos\(String listingId\)/);
  assert.match(api, /reorderListingPhotos\(String listingId, List<String> photoIds\)/);
  assert.match(app, /Galerie de mon annonce/);
  assert.match(app, /moderationStatus/);
  assert.match(app, /Monter/);
  assert.match(app, /Descendre/);
});


test('private photo preview is authenticated and rendered in the mobile gallery', async () => {
  assert.match(api, /ownerListingPhotoBytes/);
  assert.match(api, /photos\/\$\{Uri\.encodeComponent\(photoId\)\}\/content/);
  assert.match(api, /authorization.*Bearer/);
  assert.match(http, /getOwnerListingPhoto/);
  assert.match(app, /Image\.memory\(snapshot\.data!/);
});

test('public search cards use the approved cover photo identifier and public photo endpoint', () => {
  assert.match(app, /coverPhotoId/);
  assert.match(app, /api\/v1\/listing-photos/);
  assert.match(app, /Image\.network/);
});

test('listing detail loads approved gallery metadata from the public photo API', () => {
  assert.match(api, /publicListingPhotos\(String listingId\)/);
  assert.match(api, /photos\/public/);
  assert.match(app, /listPublicListingPhotos/);
  assert.match(main, /publicListingPhotos\(value\['id'\]/);
});
