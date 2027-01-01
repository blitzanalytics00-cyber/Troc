import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const api = await readFile(new URL('../mobile/lib/src/api_client.dart', import.meta.url), 'utf8');
const app = await readFile(new URL('../mobile/lib/main.dart', import.meta.url), 'utf8');

test('mobile client exposes authenticated saved-search CRUD and alert controls', () => {
  assert.match(api, /Future<List<Map<String, dynamic>>> savedSearches\(/);
  assert.match(api, /Future<Map<String, dynamic>> createSavedSearch\(/);
  assert.match(api, /Future<Map<String, dynamic>> setSavedSearchActive\(/);
  assert.match(api, /Future<bool> deleteSavedSearch\(/);
  assert.match(api, /\/api\/v1\/my\/saved-searches/);
  assert.match(app, /Enregistrer cette recherche/);
  assert.match(app, /Mes recherches sauvegardées/);
  assert.match(app, /setSavedSearchActive/);
  assert.match(app, /deleteSavedSearch/);
});

test('mobile notification center identifies saved-search matches', () => {
  assert.match(app, /SAVED_SEARCH_MATCH/);
  assert.match(app, /Nouvelle annonce correspondant à votre recherche/);
});

test('saved-search SQL function uses a complete dollar-quoted body', async () => {
  const sql = await readFile(new URL('../database/migrations/041_saved_listing_searches.sql', import.meta.url), 'utf8');
  assert.match(sql, /RETURNS trigger[\s\S]*?AS \$\$[\s\S]*?\$\$;/);
});
