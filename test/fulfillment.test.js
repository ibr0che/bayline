import { test } from 'node:test';
import assert from 'node:assert/strict';
// Never send real SMS notifications from tests.
process.env.SMS_ENABLED = 'false';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openStore } from '../database/store.js';
import { makeServer } from '../backend/server.js';

test('customer and mechanic conversations are isolated; repair fulfillment enforces approval and quality checks', async t => {
  const store = openStore(':memory:');
  const server = makeServer(store);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.close(); store.db.close(); });
  const base = `http://127.0.0.1:${server.address().port}/api/`;
  const networkFetch = globalThis.fetch, externalRequests = [];
  t.mock.method(globalThis, 'fetch', (url, options) => {
    if (String(url).startsWith(base)) return networkFetch(url, options);
    externalRequests.push(String(url));
    return Promise.reject(new Error('External notifications are not supported'));
  });
  function client() {
    let cookie = '';
    return async (path, data, expected = 200) => {
      const res = await fetch(base + path, { method: data === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: data === undefined ? undefined : JSON.stringify(data) });
      const body = await res.json(); assert.equal(res.status, expected, JSON.stringify(body));
      if (res.headers.get('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
      return body;
    };
  }
  const owner = client(), tech = client(), otherTech = client(), customer = client(), otherCustomer = client();
  const action = (c, action, data, code) => c('action', { action, data }, code);
  await owner('setup', { name: 'Owner', email: 'owner@test.com', password: 'password-owner-123' });
  const accounts = [
    { name: 'Mechanic One', email: 'tech@test.com', role: 'technician' },
    { name: 'Mechanic Two', email: 'tech2@test.com', role: 'technician' },
    { name: 'Customer One', email: 'c1@test.com', role: 'customer', customer_id: 'C-001' },
    { name: 'Customer Two', email: 'c2@test.com', role: 'customer', customer_id: 'C-002' },
  ];
  for (const record of accounts) await action(owner, 'user', { record: { ...record, password: 'account-password-123' } });
  await action(owner, 'user', { record: { name: 'Invalid link', email: 'bad@test.com', role: 'customer', customer_id: 'missing', password: 'account-password-123' } }, 404);
  for (const [c, email] of [[tech, 'tech@test.com'], [otherTech, 'tech2@test.com'], [customer, 'c1@test.com'], [otherCustomer, 'c2@test.com']]) await c('login', { email, password: 'account-password-123' });
  const initial = await owner('state'), mechanic = initial.users.find(u => u.email === 'tech@test.com'), mechanic2 = initial.users.find(u => u.email === 'tech2@test.com');
  const created = await action(owner, 'add', { kind: 'order', record: { vehicle: 'V-004', title: 'New service intake', due: '2026-12-21', labor: 95, priority: 'Urgent', technician: mechanic.id } });
  const intake = created.orders.find(o => o.title === 'New service intake');
  assert.equal(intake.tasks.length, 4); assert.equal(intake.approval, 'Pending');
  assert.equal(intake.technician, mechanic.id); assert.ok(intake.created_at);
  await action(owner, 'orderDetails', { id: 'WO-1001', record: { technician: mechanic.id, due: '2026-12-20', priority: 'High', labor: 65, notes: 'Inspect engine' } });
  await action(owner, 'orderDetails', { id: 'WO-1002', record: { technician: mechanic2.id, due: '2026-12-20', priority: 'Normal', labor: 150 } });
  const portal = await customer('state');
  assert.deepEqual(portal.customers.map(c => c.id), ['C-001']);
  assert.ok(portal.vehicles.every(v => v.customer === 'C-001'));
  assert.ok(portal.orders.every(o => o.vehicle === 'V-001'));
  assert.deepEqual(portal.parts, []); assert.deepEqual(portal.activity, []);
  assert.ok(!portal.users.some(u => u.id === mechanic2.id));
  assert.ok(portal.users.every(u => !('email' in u)));
  await customer('reports?from=2026-01-01&to=2026-12-31', undefined, 403);
  await action(customer, 'status', { id: 'WO-1001', status: 'In progress' }, 403);
  await action(otherTech, 'task', { id: portal.orders.find(o => o.id === 'WO-1001').tasks[0].id }, 403);
  await action(customer, 'message', { id: 'WO-1001', body: 'Can you check the tire pressure too?' });
  await action(tech, 'message', { id: 'WO-1001', body: 'Absolutely. I will include that in the inspection.' });
  await action(owner, 'message', { id: 'WO-1002', body: 'Private update for another repair' });
  assert.deepEqual(externalRequests, [], 'repair messages stay in Bayline without external notifications');
  assert.equal((await customer('state')).messages.length, 2);
  assert.equal((await tech('state')).messages.length, 2);
  assert.equal((await otherCustomer('state')).messages.length, 1);
  await action(otherCustomer, 'message', { id: 'WO-1001', body: 'Not my vehicle' }, 403);
  await action(otherCustomer, 'readThread', { id: 'WO-1001' }, 403);
  await action(otherTech, 'message', { id: 'WO-1001', body: 'Not assigned' }, 403);
  await action(customer, 'message', { id: 'WO-1001', body: ' '.repeat(12) }, 400);
  await action(customer, 'message', { id: 'WO-1001', body: 'x'.repeat(2001) }, 400);
  const read = await action(customer, 'readThread', { id: 'WO-1001' });
  assert.equal(read.reads.find(r => r.order_id === 'WO-1001').last_read, read.messages.at(-1).id);
  await action(tech, 'status', { id: 'WO-1001', status: 'In progress' }, 400);
  await action(otherCustomer, 'approval', { id: 'WO-1001', approval: 'Approved', total: 65 }, 403);
  await action(tech, 'approval', { id: 'WO-1001', approval: 'Approved', total: 65 }, 403);
  await action(customer, 'approval', { id: 'WO-1001', approval: 'Approved', total: 1 }, 409);
  await action(customer, 'approval', { id: 'WO-1001', approval: 'Approved', total: 65 });
  let state = await action(tech, 'reserve', { id: 'WO-1001', part: 'P-001', quantity: 1 });
  assert.equal(state.orders.find(o => o.id === 'WO-1001').approval, 'Pending');
  await action(customer, 'approval', { id: 'WO-1001', approval: 'Approved', total: 65 }, 409);
  await action(customer, 'approval', { id: 'WO-1001', approval: 'Approved', total: 79.5 });
  await action(tech, 'status', { id: 'WO-1001', status: 'In progress' });
  await action(tech, 'status', { id: 'WO-1001', status: 'Ready for pickup' }, 400);
  for (const task of state.orders.find(o => o.id === 'WO-1001').tasks) await action(tech, 'task', { id: task.id });
  await action(tech, 'status', { id: 'WO-1001', status: 'Ready for pickup' });
  await action(owner, 'status', { id: 'WO-1001', status: 'Completed' }, 400);
  state = await action(owner, 'status', { id: 'WO-1001', status: 'Completed', handoff: 'Vehicle collected. Keys returned. Aftercare explained.' });
  const fulfilled = state.orders.find(o => o.id === 'WO-1001');
  assert.ok(fulfilled.picked_up_at); assert.ok(fulfilled.completed_at);
  assert.match(fulfilled.events.at(-1).text, /fulfilled/);
  await action(tech, 'task', { id: fulfilled.tasks[0].id }, 400);
  await action(owner, 'reserve', { id: 'WO-1001', part: 'P-001', quantity: 1 }, 400);
  const report = await owner('reports?from=2026-01-01&to=2099-12-31');
  assert.equal(report.summary.revenue, 187.5);
  await action(owner, 'userStatus', { id: mechanic2.id }, 400);
  // Reassignment removes the former mechanic's access to the conversation.
  await action(owner, 'orderDetails', { id: 'WO-1002', record: { technician: mechanic.id, due: '2026-12-20', priority: 'Normal', labor: 150 } });
  assert.deepEqual((await otherTech('state')).messages, []);
  await action(otherTech, 'readThread', { id: 'WO-1002' }, 403);
});

test('upgrades the original users table while preserving accounts, sessions, and foreign keys', () => {
  const directory = mkdtempSync(join(tmpdir(), 'bayline-migration-'));
  const path = join(directory, 'old.sqlite'); let store;
  try {
    const raw = new DatabaseSync(path);
    raw.exec(readFileSync(new URL('../database/schema.sql', import.meta.url), 'utf8').replace("'technician','customer'", "'technician'"));
    raw.prepare("INSERT INTO users(id,name,email,password,role) VALUES('existing','Existing Owner','old@test.com','hash','owner')").run();
    raw.prepare("INSERT INTO sessions VALUES('token','existing',9999999999999)").run();
    raw.close();
    store = openStore(path);
    assert.equal(store.get("SELECT name FROM users WHERE id='existing'").name, 'Existing Owner');
    assert.equal(store.get("SELECT user_id FROM sessions WHERE token='token'").user_id, 'existing');
    assert.deepEqual(store.all('PRAGMA foreign_key_check'), []);
    store.run("INSERT INTO users(id,name,email,password,role) VALUES('portal','Portal','portal@test.com','hash','customer')");
    assert.equal(store.get('SELECT COUNT(*) AS n FROM order_tasks').n, 20);
  } finally { store?.db.close(); rmSync(directory, { recursive: true, force: true }); }
});
