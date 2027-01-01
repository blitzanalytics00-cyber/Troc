import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');

test('release version is aligned across API package and Flutter client', async () => {
  const pkg = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
  const pubspec = await readFile(resolve(root, 'mobile/pubspec.yaml'), 'utf8');
  const mobileVersion = pubspec.match(/^version:\s*([0-9]+\.[0-9]+\.[0-9]+)\+([0-9]+)$/m);
  assert.ok(mobileVersion, 'Flutter version must include semantic version and build number');
  assert.equal(mobileVersion[1], pkg.version);
});

test('PostgreSQL live migration expectation matches the current numbered migration set', async () => {
  const liveTest = await readFile(resolve(root, 'tests/postgres-live.integration.test.mjs'), 'utf8');
  const migrationRunnerTest = await readFile(resolve(root, 'tests/migration-runner.test.mjs'), 'utf8');
  assert.match(liveTest, /every repository migration is recorded in the local migration inventory/);
  assert.match(liveTest, /SELECT version FROM troc_schema_migrations/);
  assert.match(liveTest, /migrationFiles\.sort\(\)/);
  assert.match(migrationRunnerTest, /files\.length >= 9/);
});
