import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const api=await readFile(new URL('../mobile/lib/src/api_client.dart',import.meta.url),'utf8');
const app=await readFile(new URL('../mobile/lib/main.dart',import.meta.url),'utf8');

test('Flutter client exposes authenticated persistent favorites operations',()=>{
 assert.match(api,/Future<List<Map<String, dynamic>>> myFavorites\(/);
 assert.match(api,/Future<void> addFavorite\(/);
 assert.match(api,/Future<bool> removeFavorite\(/);
 assert.match(api,/\/api\/v1\/my\/favorites/);
 assert.match(api,/authenticated: true/);
});

test('Flutter app lets members save listings and open their favorites collection',()=>{
 assert.match(app, /Mes favoris/);
 assert.match(app, /_showFavorites\(/);
 assert.match(app, /_toggleFavorite\(/);
 assert.match(app, /Icons\.favorite_border/);
 assert.match(app, /Retirer des favoris/);
});

test('mobile API exposes authenticated exchange messaging and read receipts',()=>{
 assert.match(api, /Future<List<Map<String, dynamic>>> exchangeMessages/);
 assert.match(api, /Future<Map<String, dynamic>> sendExchangeMessage/);
 assert.match(api, /Future<void> markExchangeMessagesRead/);
 assert.match(api, /\/messages\/read/);
});
