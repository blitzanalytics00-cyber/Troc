import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Flutter app exposes a dedicated personal loan area with role-gated lifecycle actions', async () => {
  const source = await readFile(new URL('../mobile/lib/main.dart', import.meta.url), 'utf8');
  assert.match(source, /Future<List<dynamic>>\? _loans/);
  assert.match(source, /_loans = widget\.api\.myLoans\(\)/);
  assert.match(source, /Demander ce prêt contre service/);
  assert.match(source, /Future<void> _requestLoanForService\(Map listing\)/);
  assert.match(source, /createLoanRequest\(listingId, serviceDescription: serviceDescription/);
  assert.match(source, /Date prévue de restitution du bien/);
  assert.match(source, /Date prévue du service convenu/);
  assert.match(source, /Widget _loanResults\(\)/);
  assert.match(source, /'Prêts contre service'/);
  assert.match(source, /'Votre activité'/);
  for (const action of ['ACCEPT','REJECT','HAND_OVER_ITEM','REPORT_ITEM_RETURN','CONFIRM_ITEM_RETURN','REPORT_SERVICE_DONE','CONFIRM_SERVICE_DONE','DISPUTE']) {
    assert.ok(source.includes(`'${action}'`), `missing ${action}`);
  }
  assert.match(source, /lender && state == 'ACCEPTED'/);
  assert.match(source, /borrower\) actions\.add\('REPORT_ITEM_RETURN'\)/);
  assert.match(source, /prêteur/);
  assert.match(source, /emprunteur/);
});
