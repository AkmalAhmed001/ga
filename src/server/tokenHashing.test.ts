import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { GuardianAngelDatabase, hashUserToken } from './db';
import { createInitialSourceRegistry } from './multiSourceCollector';

function rawToken(db: GuardianAngelDatabase, userId: string): string | null {
  const row = (db as any).db
    .prepare('SELECT user_token FROM user_profiles WHERE user_id = ?')
    .get(userId) as { user_token: string | null } | undefined;
  return row?.user_token ?? null;
}

test('user tokens are stored hashed and still authenticate', () => {
  const db = new GuardianAngelDatabase(':memory:');
  db.seedIfEmpty(createInitialSourceRegistry());
  const token = 'ga-tok-0123456789abcdef0123456789abcdef';
  assert.ok(db.updateUserToken('user_markets', token));

  const stored = rawToken(db, 'user_markets');
  assert.equal(stored, hashUserToken(token));
  assert.ok(stored!.startsWith('sha256:'));
  assert.equal(stored!.includes(token), false, 'plaintext token must not be stored');

  assert.equal(db.getUserProfileByToken(token)?.id, 'user_markets');
  assert.equal(db.getUserProfileByToken(` ${token} `)?.id, 'user_markets');
  assert.equal(db.getUserProfileByToken('ga-tok-wrong'), null);
  assert.equal(db.getUserProfileByToken(stored!), null, 'the stored hash must not work as a token');
  assert.equal(db.verifyUserToken('user_markets', token)?.id, 'user_markets');
  assert.equal(db.verifyUserToken('user_markets', 'ga-tok-wrong'), null);
  assert.equal(db.verifyUserToken('user_pk_macro', token), null, 'token is scoped to its own user');
  db.close();
});

test('seeded profiles never hold a plaintext token', () => {
  const db = new GuardianAngelDatabase(':memory:');
  db.seedIfEmpty(createInitialSourceRegistry());
  for (const p of db.getAllUserProfiles()) {
    assert.match(rawToken(db, p.id) ?? '', /^sha256:[0-9a-f]{64}$/);
  }
  db.close();
});

test('legacy plaintext tokens are hashed in place on startup and keep working', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ga-token-'));
  const file = path.join(dir, 'bible.db');
  try {
    const first = new GuardianAngelDatabase(file);
    first.seedIfEmpty(createInitialSourceRegistry());
    const legacy = 'ga-tok-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
    (first as any).db
      .prepare('UPDATE user_profiles SET user_token = ? WHERE user_id = ?')
      .run(legacy, 'user_markets');
    first.close();

    const second = new GuardianAngelDatabase(file);
    second.seedIfEmpty(createInitialSourceRegistry());
    assert.equal(rawToken(second, 'user_markets'), hashUserToken(legacy));
    assert.equal(second.getUserProfileByToken(legacy)?.id, 'user_markets');

    // Re-running the migration must not double-hash.
    second.seedIfEmpty(createInitialSourceRegistry());
    assert.equal(rawToken(second, 'user_markets'), hashUserToken(legacy));
    second.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
