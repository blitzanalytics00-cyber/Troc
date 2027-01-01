import test from 'node:test';
import assert from 'node:assert/strict';
import { createPostgresFavoritesRepository } from '../src/repositories/postgres-favorites-repository.js';

test('PostgreSQL favorites only insert published listings owned by another active member',async()=>{
 const calls=[];
 const pool={async query(sql,params){calls.push({sql,params});return {rows:[{listing_id:'listing-1',created_at:new Date('2026-12-01T00:00:00Z')}]};}};
 const repo=createPostgresFavoritesRepository(pool);
 const saved=await repo.addFavorite({userId:'member-1',listingId:'listing-1'});
 assert.equal(saved.listingId,'listing-1');
 assert.match(calls[0].sql,/owner_user_id<>\$1/);
 assert.match(calls[0].sql,/status='PUBLISHED'/);
 assert.match(calls[0].sql,/account_status='ACTIVE'/);
 assert.deepEqual(calls[0].params,['member-1','listing-1']);
});

test('PostgreSQL favorites pagination is bounded and scoped to requesting member',async()=>{
 let call;
 const pool={async query(sql,params){call={sql,params};return {rows:[]};}};
 const repo=createPostgresFavoritesRepository(pool);
 assert.deepEqual(await repo.listFavorites('member-1',{limit:1000,offset:-4}),[]);
 assert.match(call.sql,/WHERE f.user_id=\$1/);
 assert.deepEqual(call.params,['member-1',100,0]);
});

test('PostgreSQL favorite removal cannot remove another member saved item',async()=>{
 let params;
 const repo=createPostgresFavoritesRepository({async query(sql,p){params=p;return {rows:[]};}});
 assert.equal(await repo.removeFavorite({userId:'member-1',listingId:'listing-1'}),false);
 assert.deepEqual(params,['member-1','listing-1']);
});
