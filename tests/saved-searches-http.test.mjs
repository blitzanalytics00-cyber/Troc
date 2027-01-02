import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHandler } from '../src/http/app.js';
import { createMemoryRepository } from '../src/repositories/memory-repository.js';

function call(handler, { method='GET', url='/', body, token } = {}) {
  const req = { method, url, headers: token ? { authorization: `Bearer ${token}` } : {}, setEncoding() {},
    on(event, fn) { if (event === 'data' && body !== undefined) queueMicrotask(() => fn(JSON.stringify(body))); if (event === 'end') queueMicrotask(fn); } };
  const res = { writeHead(status) { this.status=status; }, end(value) { this.body=value; } };
  return Promise.resolve(handler(req,res)).then(()=>({status:res.status,body:res.body?JSON.parse(res.body):null}));
}

function setup() {
  const repository = createMemoryRepository();
  const authService = { authenticate: async token => token === 'member-a-token' ? { id:'member-a' } : token === 'member-b-token' ? { id:'member-b' } : null };
  return { repository, handler:createHandler({repository,authService}) };
}

test('saved searches require authentication and validate useful criteria', async () => {
  const {handler}=setup();
  assert.equal((await call(handler,{url:'/api/v1/my/saved-searches'})).status,401);
  assert.equal((await call(handler,{method:'POST',url:'/api/v1/my/saved-searches',token:'member-a-token',body:{name:'Vide'}})).status,400);
  const created=await call(handler,{method:'POST',url:'/api/v1/my/saved-searches',token:'member-a-token',body:{name:'Vélos à Casablanca',city:'Casablanca',category:'Sport',listingMode:'EXCHANGE'}});
  assert.equal(created.status,201);
  assert.equal(created.body.savedSearch.name,'Vélos à Casablanca');
  assert.equal(created.body.savedSearch.isActive,true);
});

test('saved searches are private, can be paused, resumed, updated and deleted only by their owner', async () => {
  const {handler}=setup();
  const created=await call(handler,{method:'POST',url:'/api/v1/my/saved-searches',token:'member-a-token',body:{name:'Livres',category:'Livres'}});
  const id=created.body.savedSearch.id;
  assert.equal((await call(handler,{url:'/api/v1/my/saved-searches',token:'member-b-token'})).body.searches.length,0);
  assert.equal((await call(handler,{method:'PATCH',url:`/api/v1/my/saved-searches/${id}/active`,token:'member-b-token',body:{isActive:false}})).status,404);
  const paused=await call(handler,{method:'PATCH',url:`/api/v1/my/saved-searches/${id}/active`,token:'member-a-token',body:{isActive:false}});
  assert.equal(paused.body.savedSearch.isActive,false);
  const updated=await call(handler,{method:'PUT',url:`/api/v1/my/saved-searches/${id}`,token:'member-a-token',body:{name:'Livres Casablanca',city:'Casablanca'}});
  assert.equal(updated.status,200); assert.equal(updated.body.savedSearch.city,'Casablanca');
  assert.equal((await call(handler,{method:'DELETE',url:`/api/v1/my/saved-searches/${id}`,token:'member-b-token'})).body.removed,false);
  assert.equal((await call(handler,{method:'DELETE',url:`/api/v1/my/saved-searches/${id}`,token:'member-a-token'})).body.removed,true);
});

test('new matching listings generate one notification per active saved search and exclude the owner', async () => {
  const repository=createMemoryRepository();
  const first=await repository.createSavedSearch('member-a',{name:'Sport à Casablanca',city:'Casablanca',category:'Sport'});
  await repository.createSavedSearch('member-b',{name:'Mode à Rabat',city:'Rabat',category:'Mode'});
  await repository.createListing('seller',{listingType:'GOODS',title:'Vélo urbain',description:'Vélo en bon état.',category:'Sport',city:'Casablanca',listingMode:'EXCHANGE'});
  const alerts=await repository.listNotifications('member-a');
  assert.equal(alerts.length,1);
  assert.equal(alerts[0].eventType,'SAVED_SEARCH_MATCH');
  assert.equal(alerts[0].payload.listingTitle,'Vélo urbain');
  assert.equal((await repository.listNotifications('member-b')).length,0);
  await repository.createListing('member-a',{listingType:'GOODS',title:'Mon propre vélo',description:'Annonce personnelle.',category:'Sport',city:'Casablanca',listingMode:'EXCHANGE'});
  assert.equal((await repository.listNotifications('member-a')).length,1);
  await repository.setSavedSearchActive('member-a',first.id,false);
});

test('migration installs durable, idempotent saved-search alert fan-out', async () => {
  const sql=await readFile(new URL('../database/migrations/041_saved_listing_searches.sql',import.meta.url),'utf8');
  assert.match(sql,/CREATE TABLE saved_listing_searches/);
  assert.match(sql,/PRIMARY KEY \(saved_search_id, listing_id\)/);
  assert.match(sql,/INSERT INTO notification_outbox/);
  assert.match(sql,/SECURITY DEFINER SET search_path = public, pg_temp/);
  assert.match(sql,/AFTER INSERT OR UPDATE OF status ON listings/);
  assert.equal((sql.match(/\bBEGIN;/g) ?? []).length,1);
  assert.equal((sql.match(/\bCOMMIT;/g) ?? []).length,1);
});
