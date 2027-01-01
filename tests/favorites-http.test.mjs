import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler } from '../src/http/app.js';
import { createMemoryRepository } from '../src/repositories/memory-repository.js';

function call(handler, { method='GET', url='/', body, token } = {}) {
  const req = { method, url, headers: token ? { authorization: `Bearer ${token}` } : {}, setEncoding() {}, on(event, fn) { if (event === 'data' && body !== undefined) queueMicrotask(() => fn(JSON.stringify(body))); if (event === 'end') queueMicrotask(fn); } };
  const res = { writeHead(status) { this.status=status; }, end(value) { this.body=value; } };
  return Promise.resolve(handler(req,res)).then(()=>({status:res.status,body:res.body?JSON.parse(res.body):null}));
}

function setup() {
  const repository=createMemoryRepository({listings:[
    {id:'listing-a',ownerUserId:'owner-a',listingType:'GOODS',title:'Vélo',description:'Vélo urbain en bon état.',category:'Sport',city:'Casablanca',status:'PUBLISHED',createdAt:'2026-12-01T00:00:00.000Z'},
    {id:'listing-own',ownerUserId:'member-a',listingType:'GOODS',title:'Mon vélo',description:'Mon annonce personnelle.',category:'Sport',city:'Casablanca',status:'PUBLISHED',createdAt:'2026-12-02T00:00:00.000Z'},
    {id:'listing-draft',ownerUserId:'owner-b',listingType:'GOODS',title:'Brouillon',description:'Annonce non publiée.',category:'Sport',city:'Casablanca',status:'DRAFT',createdAt:'2026-12-03T00:00:00.000Z'}
  ]});
  const authService={authenticate:async token=>token==='member-token'?{id:'member-a'}:null};
  return {repository,handler:createHandler({repository,authService})};
}

test('favorites endpoints require authentication',async()=>{
 const {handler}=setup();
 assert.equal((await call(handler,{url:'/api/v1/my/favorites'})).status,401);
 assert.equal((await call(handler,{method:'POST',url:'/api/v1/my/favorites',body:{listingId:'listing-a'}})).status,401);
});

test('member can save, list and remove another member published listing',async()=>{
 const {handler}=setup();
 const added=await call(handler,{method:'POST',url:'/api/v1/my/favorites',token:'member-token',body:{listingId:'listing-a'}});
 assert.equal(added.status,201);
 assert.equal(added.body.favorite.listingId,'listing-a');
 const listed=await call(handler,{url:'/api/v1/my/favorites',token:'member-token'});
 assert.equal(listed.status,200);
 assert.deepEqual(listed.body.listings.map(x=>x.id),['listing-a']);
 const removed=await call(handler,{method:'DELETE',url:'/api/v1/my/favorites/listing-a',token:'member-token'});
 assert.deepEqual(removed,{status:200,body:{removed:true}});
 assert.deepEqual((await call(handler,{url:'/api/v1/my/favorites',token:'member-token'})).body.listings,[]);
});

test('members cannot favorite their own listing or an unpublished listing',async()=>{
 const {handler}=setup();
 for (const listingId of ['listing-own','listing-draft','missing']) {
   const result=await call(handler,{method:'POST',url:'/api/v1/my/favorites',token:'member-token',body:{listingId}});
   assert.equal(result.status,404);
   assert.equal(result.body.error,'FAVORITE_TARGET_NOT_FOUND');
 }
});

test('repeated favorite save is idempotent',async()=>{
 const {handler}=setup();
 await call(handler,{method:'POST',url:'/api/v1/my/favorites',token:'member-token',body:{listingId:'listing-a'}});
 const second=await call(handler,{method:'POST',url:'/api/v1/my/favorites',token:'member-token',body:{listingId:'listing-a'}});
 assert.equal(second.status,201);
 assert.equal((await call(handler,{url:'/api/v1/my/favorites',token:'member-token'})).body.listings.length,1);
});
