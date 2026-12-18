import assert from 'node:assert/strict';
import type http from 'node:http';
import test from 'node:test';
import { createGuardianAngelApp } from './app';
import { GuardianAngelDatabase } from './db';
import { createInitialSourceRegistry } from './multiSourceCollector';
import { DeliveryNotifier } from './notifier';
import { IntelligenceScheduler } from './scheduler';

test('failed logins are locked out per IP, successful logins never count', async () => {
  const db = new GuardianAngelDatabase(':memory:');
  db.seedIfEmpty(createInitialSourceRegistry());
  const scheduler = new IntelligenceScheduler(db, new DeliveryNotifier(db));
  const goodToken = 'ga-tok-11111111111111111111111111111111';
  db.updateUserToken('user_markets', goodToken);
  const app = createGuardianAngelApp({
    db,
    notifier: new DeliveryNotifier(db),
    scheduler,
    env: { NODE_ENV: 'test', ADMIN_SWEEP_TOKEN: 'a-strong-admin-token' },
  });
  const server: http.Server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const login = (userToken: string) =>
    fetch(`http://127.0.0.1:${addr.port}/api/auth/user-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId: 'user_markets', userToken }),
    });

  try {
    // 20 successful logins must never trigger the lockout.
    for (let i = 0; i < 20; i += 1) assert.equal((await login(goodToken)).status, 200);

    // 10 failed attempts are answered 401; the 11th is locked out.
    for (let i = 0; i < 10; i += 1) assert.equal((await login(`ga-tok-bad${i}`)).status, 401);
    assert.equal((await login('ga-tok-bad-final')).status, 429);
    // Once locked out, even the correct token is refused until the window passes.
    assert.equal((await login(goodToken)).status, 429);
  } finally {
    scheduler.stop();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
  }
});

test('bad admin tokens on any gated route are locked out per IP', async () => {
  const db = new GuardianAngelDatabase(':memory:');
  db.seedIfEmpty(createInitialSourceRegistry());
  const scheduler = new IntelligenceScheduler(db, new DeliveryNotifier(db));
  const adminToken = 'a-strong-admin-token';
  const app = createGuardianAngelApp({
    db,
    notifier: new DeliveryNotifier(db),
    scheduler,
    env: { NODE_ENV: 'test', ADMIN_SWEEP_TOKEN: adminToken },
  });
  const server: http.Server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const exportDb = (token: string) =>
    fetch(`http://127.0.0.1:${addr.port}/api/database/export`, {
      headers: { Authorization: `Bearer ${token}` },
    });

  try {
    // Successful admin calls never count.
    for (let i = 0; i < 40; i += 1) assert.equal((await exportDb(adminToken)).status, 200);
    for (let i = 0; i < 30; i += 1) assert.equal((await exportDb(`wrong-${i}`)).status, 401);
    assert.equal((await exportDb('wrong-final')).status, 429);
    assert.equal((await exportDb(adminToken)).status, 429);
  } finally {
    scheduler.stop();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
  }
});
