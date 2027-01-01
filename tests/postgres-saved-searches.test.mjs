import test from 'node:test';
import assert from 'node:assert/strict';
import { createPostgresSavedSearchRepository } from '../src/repositories/postgres-saved-searches.js';

test('PostgreSQL saved searches always scope reads and mutations to their owner', async () => {
  const calls=[];
  const row={id:'8d5e1f5c-18f7-4c8d-9b47-cb6207f52f4a',name:'Sport Casablanca',city:'Casablanca',category:'Sport',listing_type:'GOODS',listing_mode:'EXCHANGE',is_active:true,created_at:'2027-01-01T00:00:00.000Z',updated_at:'2027-01-01T00:00:00.000Z'};
  const pool={async query(sql,params){calls.push({sql,params});if(sql.includes('RETURNING'))return {rows:[row],rowCount:1};return {rows:[row],rowCount:1};}};
  const repository=createPostgresSavedSearchRepository(pool);
  assert.equal((await repository.listSavedSearches('user-a')).length,1);
  await repository.createSavedSearch('user-a',{name:'Sport Casablanca',city:'Casablanca',category:'Sport',listingType:'GOODS',listingMode:'EXCHANGE'});
  await repository.updateSavedSearch('user-a',row.id,{name:'Sport Rabat',city:'Rabat'});
  await repository.setSavedSearchActive('user-a',row.id,false);
  await repository.deleteSavedSearch('user-a',row.id);
  assert.deepEqual(calls.map(call=>call.params[0]),['user-a','user-a','8d5e1f5c-18f7-4c8d-9b47-cb6207f52f4a','8d5e1f5c-18f7-4c8d-9b47-cb6207f52f4a','8d5e1f5c-18f7-4c8d-9b47-cb6207f52f4a']);
  assert.match(calls[2].sql,/WHERE id=\$1 AND user_id=\$2/);
  assert.match(calls[3].sql,/WHERE id=\$1 AND user_id=\$2/);
  assert.match(calls[4].sql,/WHERE id=\$1 AND user_id=\$2/);
});

test('PostgreSQL saved search criteria reject empty and unsupported filters', async () => {
  const repository=createPostgresSavedSearchRepository({async query(){return {rows:[]};}});
  await assert.rejects(repository.createSavedSearch('user-a',{name:'Empty'}),/INVALID_SAVED_SEARCH/);
  await assert.rejects(repository.createSavedSearch('user-a',{name:'Bad',listingType:'CURRENCY'}),/INVALID_SAVED_SEARCH/);
});
