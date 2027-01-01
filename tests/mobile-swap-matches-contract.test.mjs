import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const api = await readFile(new URL('../mobile/lib/src/api_client.dart', import.meta.url), 'utf8');
const app = await readFile(new URL('../mobile/lib/main.dart', import.meta.url), 'utf8');

test('client mobile expose la recherche authentifiée de correspondances', () => {
  assert.match(api, /Future<Map<String, dynamic>> swapMatches\(\{int limit = 30, int maxChainSize = 4\}\)/);
  assert.match(api, /maxChainSize\.clamp\(3, 4\)/);
  assert.match(api, /\/api\/v1\/swaps\/matches\?/);
  assert.match(api, /authenticated: true/);
  assert.match(app, /maxChainSize: 4/);
});

test('interface mobile présente un onglet de suggestions directes et circulaires', () => {
  assert.match(app, /Suggestions intelligentes/);
  assert.match(app, /Échange direct/);
  assert.match(app, /Chaîne circulaire/);
  assert.match(app, /Accord de chaque participant obligatoire/);
  assert.match(app, /\(7, 'Suggestions', Icons\.auto_awesome\)/);
  assert.match(app, /ChoiceChip\(label: Text\(entry\.\$2\)/);
  assert.match(app, /_swapMatchResults\(\)/);
});

test('interface SWAP ouvre le détail des annonces et propose une action explicite', () => {
  assert.match(app, /_showSwapMatchDetails\(Map<String, dynamic> match\)/);
  assert.match(app, /listingDetails/);
  assert.match(app, /Proposer ce SWAP/);
  assert.match(app, /Configurer cette chaîne/);
  assert.match(app, /onTap: \(\) => _showSwapMatchDetails\(match\)/);
});

test('SWAP circulaire préremplit les annonces détectées au lieu de repartir de zéro', () => {
  assert.match(app, /suggestedExternalListingIds/);
  assert.match(app, /suggestedOwnListingId/);
  assert.match(app, /hasCompleteSuggestedChain/);
  assert.match(app, /SWAP a préselectionné les annonces de cette chaîne/);
  assert.match(app, /searchListings\(listingMode: 'EXCHANGE', limit: 50, offset: offset\)/);
});

test('client mobile permet d’enregistrer et retirer une préférence SWAP', () => {
  assert.match(api, /Future<void> setSwapFeedback\(/);
  assert.match(api, /Future<void> deleteSwapFeedback\(/);
  assert.match(api, /\/api\/v1\/swaps\/feedback/);
  assert.match(app, /INTERESTED/);
  assert.match(app, /NOT_INTERESTED/);
  assert.match(app, /HIDE_LISTING/);
  assert.match(app, /_saveSwapFeedback\(/);
  assert.match(app, /Annuler mon choix/);
  assert.match(app, /memberFeedback/);
  assert.match(app, /hiddenFeedbackListings/);
  assert.match(app, /Annonces masquées par vous/);
});
