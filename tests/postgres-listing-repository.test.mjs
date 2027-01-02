import test from 'node:test';
import assert from 'node:assert/strict';
import { createPostgresListingRepository } from '../src/repositories/postgres-listing-repository.js';
function poolWith(handler) { const calls=[]; return { calls, async query(sql, params) { calls.push({sql,params}); return handler(sql,params); } }; }
test('requiert un pool compatible', () => assert.throws(() => createPostgresListingRepository(null), /pool/));
test('crée une annonce avec paramètres SQL et valeur MAD', async () => {
 const p=poolWith((sql,params)=>({rows:[{id:'l1',owner_user_id:params[0],listing_type:params[1],listing_mode:params[2],loan_service_description:params[3],title:params[4],description:params[5],wanted_title:params[6],wanted_description:params[7],category:params[8],city:params[9],estimated_value:params[10],currency:'MAD',status:'PUBLISHED'}]}));
 const repo=createPostgresListingRepository(p); const item=await repo.createListing('u1',{listingType:'GOODS',title:'Vélo',description:'Vélo bien entretenu et disponible.',category:'Sport',city:'Rabat',wantedTitle:'Ordinateur',wantedDescription:'Portable en bon état'});
 assert.equal(item.id,'l1'); assert.equal(item.wantedTitle,'Ordinateur'); assert.equal(item.wantedDescription,'Portable en bon état'); assert.equal(p.calls.length,1); assert.match(p.calls[0].sql,/\$1/); assert.equal(p.calls[0].params[0],'u1');
});
test('persists a listing as a private draft when requested', async () => {
 const p=poolWith((sql,params)=>({rows:[{id:'draft-1',owner_user_id:params[0],listing_type:params[1],listing_mode:params[2],title:params[4],description:params[5],category:params[8],city:params[9],currency:'MAD',status:params[11]}]}));
 const listing=await createPostgresListingRepository(p).createListing('u1',{listingType:'GOODS',title:'Vélo urbain',description:'Description suffisamment longue.',category:'Sport',city:'Casablanca',status:'DRAFT'});
 assert.equal(listing.status,'DRAFT');
 assert.equal(p.calls[0].params[11],'DRAFT');
 assert.match(p.calls[0].sql,/\$12/);
});

test('borne la pagination à 50 résultats', async () => { const p=poolWith(()=>({rows:[]})); await createPostgresListingRepository(p).searchListings({limit:500,offset:-3}); assert.equal(p.calls[0].params[4],50); assert.equal(p.calls[0].params[5],0); });
test('public search uses case-insensitive partial city and category matching', async () => {
 const p=poolWith(()=>({rows:[]})); await createPostgresListingRepository(p).searchListings({city:'casa',category:'sport'});
 assert.match(p.calls[0].sql,/position\(lower\(trim\(\$1\)\) in lower\(l\.city\)\) > 0/);
 assert.match(p.calls[0].sql,/position\(lower\(trim\(\$2\)\) in lower\(l\.category\)\) > 0/);
 assert.deepEqual(p.calls[0].params,['casa','sport',null,null,20,0]);
});
test('public search selects the first approved cover photo without exposing pending photos', async () => {
 const p=poolWith(()=>({rows:[{id:'l1',owner_user_id:'u1',listing_type:'GOODS',listing_mode:'EXCHANGE',title:'Vélo',description:'Vélo en bon état',category:'Sport',city:'Casablanca',currency:'MAD',status:'PUBLISHED',cover_photo_id:'photo-approved'}]}));
 const result=await createPostgresListingRepository(p).searchListings({city:'casa'});
 assert.equal(result[0].coverPhotoId,'photo-approved');
 assert.match(p.calls[0].sql,/LEFT JOIN LATERAL/);
 assert.match(p.calls[0].sql,/p\.moderation_status='APPROVED'/);
 assert.match(p.calls[0].sql,/ORDER BY p\.position ASC, p\.created_at ASC, p\.id ASC/);
 assert.match(p.calls[0].sql,/l\.status = 'PUBLISHED' AND u\.account_status='ACTIVE'/);
});

test('masque un profil privé à un visiteur non propriétaire', async () => { const p=poolWith((sql,params)=>({rows:[]})); const result=await createPostgresListingRepository(p).getProfile('u1','u2'); assert.equal(result,null); assert.match(p.calls[0].sql,/visibility = 'PUBLIC' OR user_id = \$2/); });
test('refuse le changement de statut sans correspondance propriétaire-annonce', async () => { const p=poolWith(()=>({rows:[]})); await assert.rejects(createPostgresListingRepository(p).updateListingStatus('l1','u2','ARCHIVED'),/LISTING_NOT_FOUND_OR_FORBIDDEN/); assert.deepEqual(p.calls[0].params,['l1','u2','ARCHIVED']); });


test('profile listings query is owner-scoped and published-only with bounded pagination', async () => {
 const p=poolWith(()=>({rows:[]}));
 await createPostgresListingRepository(p).getPublishedListingsByOwner('u1',{limit:500,offset:-4});
 assert.match(p.calls[0].sql,/l.owner_user_id = \$1 AND l.status = 'PUBLISHED' AND u.account_status='ACTIVE'/);
 assert.deepEqual(p.calls[0].params,['u1',50,0]);
});

test('public listing detail query only returns published listing by id', async () => {
 const p=poolWith((sql,params)=>({rows:[{id:params[0],owner_user_id:'u1',listing_type:'GOODS',title:'Vélo',description:'Bon état',category:'Sport',city:'Rabat',currency:'MAD',status:'PUBLISHED'}]}));
 const result=await createPostgresListingRepository(p).getPublishedListingById('l1');
 assert.equal(result.id,'l1');
 assert.match(p.calls[0].sql,/WHERE l.id = \$1 AND l.status = 'PUBLISHED' AND u.account_status='ACTIVE'/);
 assert.deepEqual(p.calls[0].params,['l1']);
});


test('photo upload query is scoped to listing owner and starts pending moderation', async () => {
 const p=poolWith((sql,params)=>({rows:[{id:'photo-1',listing_id:params[0],content_type:params[4],byte_size:params[5],position:params[3],moderation_status:'PENDING',created_at:'2026-12-17'}]}));
 const result=await createPostgresListingRepository(p).addListingPhoto('u1','l1',{storageKey:'opaque.jpg',position:0,contentType:'image/jpeg',byteSize:123});
 assert.equal(result.moderationStatus,'PENDING'); assert.match(p.calls[0].sql,/l.owner_user_id=\$2/); assert.deepEqual(p.calls[0].params,['l1','u1','opaque.jpg',0,'image/jpeg',123]);
});

test('public photo query requires approved photo and published listing', async () => {
 const p=poolWith(()=>({rows:[]})); assert.equal(await createPostgresListingRepository(p).getPublicListingPhoto('p1'),null);
 assert.match(p.calls[0].sql,/moderation_status='APPROVED'/); assert.match(p.calls[0].sql,/l.status='PUBLISHED' AND u.account_status='ACTIVE'/);
});

test('photo deletion is constrained by listing ownership', async () => {
 const p=poolWith(()=>({rows:[]})); assert.equal(await createPostgresListingRepository(p).deleteListingPhoto('u2','l1','p1'),null);
 assert.match(p.calls[0].sql,/l.owner_user_id=\$3/); assert.deepEqual(p.calls[0].params,['p1','l1','u2']);
});


test('public listing queries exclude suspended owners', async () => {
 const p=poolWith(()=>({rows:[]})); const repo=createPostgresListingRepository(p);
 await repo.searchListings();
 assert.match(p.calls[0].sql,/JOIN users u ON u.id=l.owner_user_id/);
 assert.match(p.calls[0].sql,/u.account_status='ACTIVE'/);
});


test('owner listings query includes all statuses but remains scoped to an active owner with bounded pagination', async () => {
 const p=poolWith(()=>({rows:[]}));
 await createPostgresListingRepository(p).getOwnerListings('u1',{limit:500,offset:-2});
 assert.match(p.calls[0].sql,/WHERE l.owner_user_id=\$1 AND u.account_status='ACTIVE'/);
 assert.match(p.calls[0].sql,/ORDER BY l.updated_at DESC, l.created_at DESC, l.id/);
 assert.doesNotMatch(p.calls[0].sql,/l\.status\s*=\s*'PUBLISHED'/);
 assert.deepEqual(p.calls[0].params,['u1',50,0]);
});

test('embedding persistence repository reads only requested listing IDs', async () => {
 const p=poolWith(()=>({rows:[]})); const repo=createPostgresListingRepository(p);
 await repo.getSwapListingEmbeddings(['l1','l2','l1']);
 assert.match(p.calls[0].sql,/FROM swap_listing_embeddings WHERE listing_id = ANY\(\$1::uuid\[\]\)/);
 assert.deepEqual(p.calls[0].params,[['l1','l2']]);
});
test('embedding persistence uses parameterized vector upsert', async () => {
 const p=poolWith(()=>({rows:[{listing_id:'l1'}]})); const repo=createPostgresListingRepository(p);
 assert.equal(await repo.saveSwapListingEmbedding({listingId:'l1',model:'text-embedding-3-small',dimensions:1536,offerEmbedding:'[1,0]',needEmbedding:'[0,1]',contentFingerprint:'a'.repeat(64)}),true);
 assert.match(p.calls[0].sql,/ON CONFLICT \(listing_id\) DO UPDATE/);
 assert.match(p.calls[0].sql,/\$4::vector/);
 assert.equal(p.calls[0].params[5],'a'.repeat(64));
});
test('updateListing persists explicit requested item fields', async () => {
 const p=poolWith((sql,params)=>sql.includes('SELECT listing_mode, status')
   ? {rows:[{listing_mode:'EXCHANGE',status:'PUBLISHED'}]}
   : {rows:[{id:'l1',owner_user_id:'u1',listing_type:'GOODS',listing_mode:'EXCHANGE',title:'Vélo',description:'Description du vélo',wanted_title:params[7],wanted_description:params[8],category:'Sport',city:'Rabat',currency:'MAD',status:'PUBLISHED'}]});
 const result=await createPostgresListingRepository(p).updateListing('l1','u1',{listingType:'GOODS',title:'Vélo',description:'Description du vélo',wantedTitle:'Ordinateur',wantedDescription:'Portable',category:'Sport',city:'Rabat'});
 assert.equal(result.wantedTitle,'Ordinateur');
 assert.equal(p.calls[1].params[7],'Ordinateur');
 assert.equal(p.calls[1].params[8],'Portable');
});

test('public listing gallery returns approved photo metadata only for published active-owner listings', async () => {
 const p=poolWith(()=>({rows:[{id:'photo-1',position:0,content_type:'image/jpeg'}]}));
 const result=await createPostgresListingRepository(p).listPublicListingPhotos('listing-1');
 assert.deepEqual(result,[{id:'photo-1',position:0,contentType:'image/jpeg'}]);
 assert.match(p.calls[0].sql,/p\.moderation_status='APPROVED'/);
 assert.match(p.calls[0].sql,/l\.status='PUBLISHED'/);
 assert.match(p.calls[0].sql,/u\.account_status='ACTIVE'/);
 assert.deepEqual(p.calls[0].params,['listing-1']);
});
