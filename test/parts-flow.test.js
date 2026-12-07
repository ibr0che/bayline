import { test } from 'node:test';
import assert from 'node:assert/strict';
// Never send real SMS notifications from tests.
process.env.SMS_ENABLED = 'false';
import { openStore } from '../database/store.js';
import { makeServer } from '../backend/server.js';
import { seedDemo, DEMO_OWNER, DEMO_CUSTOMER, demoMechanics } from '../database/seeds/demo-data.js';

test('two local previews retain separate roles and share transactional parts and estimate changes', async t => {
  const store = openStore(':memory:'); seedDemo(store); seedDemo(store);
  const ownerServer = makeServer(store, { demoUserId: DEMO_OWNER, demoOtherUrl: 'http://localhost:3002' });
  const customerServer = makeServer(store, { demoUserId: DEMO_CUSTOMER, demoOtherUrl: 'http://localhost:3001' });
  const normalServer = makeServer(store);
  for (const s of [ownerServer, customerServer, normalServer]) await new Promise(r => s.listen(0, '127.0.0.1', r));
  t.after(() => { for (const s of [ownerServer, customerServer, normalServer]) s.close(); store.db.close(); });
  const client = server => async (path, data, expected = 200) => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/${path}`, {
      method: data === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', Cookie: 'bayline=unrelated-cookie-from-another-port' },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    const body = await res.json(); assert.equal(res.status, expected, JSON.stringify(body)); return body;
  };
  const owner = client(ownerServer), customer = client(customerServer), normal = client(normalServer);
  const action = (c, action, data, status) => c('action', { action, data }, status);
  assert.equal((await owner('auth')).user.role, 'owner');
  assert.equal((await customer('auth')).user.role, 'customer');
  await normal('state', undefined, 401);
  await customer('login', { email: 'owner@bayline.example', password: 'not-used' }, 403);
  let state = await owner('state');
  assert.deepEqual(state.users.filter(u => u.role === 'technician').map(u => u.name), demoMechanics);
  assert.equal((await customer('state')).customers.length, 1);
  let order = state.orders.find(o => o.id === 'WO-1001');
  const total = o => Math.round((o.labor + o.lines.reduce((sum, l) => sum + l.quantity * l.price, 0)) * 100) / 100;
  await action(customer, 'approval', { id: order.id, approval: 'Approved', total: total(order) });
  const oil = order.lines.find(l => l.part === 'P-005');
  const oilStock = state.parts.find(p => p.id === 'P-005').stock;
  state = await action(owner, 'saveParts', { id: order.id, lines: [{ id: oil.id, quantity: 3, expected_quantity: 5 }], additions: [{ part: 'P-006', quantity: 2 }] });
  order = state.orders.find(o => o.id === order.id);
  assert.equal(order.approval, 'Pending');
  assert.equal(state.parts.find(p => p.id === 'P-005').stock, oilStock + 2);
  assert.equal(state.parts.find(p => p.id === 'P-006').stock, 14);
  assert.equal((await customer('state')).orders.find(o => o.id === order.id).lines.find(l => l.part === 'P-005').quantity, 3);
  // The second line fails, so the preceding return must roll back as well.
  const plug = order.lines.find(l => l.part === 'P-006');
  await action(owner, 'saveParts', { id: order.id, lines: [{ id: plug.id, quantity: 0, expected_quantity: 2 }, { id: oil.id, quantity: 1, expected_quantity: 5 }] }, 409);
  state = await owner('state');
  assert.equal(state.parts.find(p => p.id === 'P-006').stock, 14);
  assert.equal(state.orders.find(o => o.id === order.id).lines.find(l => l.part === 'P-006').quantity, 2);
  await action(owner, 'saveParts', { id: order.id, additions: [{ part: 'P-006', quantity: 1 }, { part: 'P-005', quantity: 10000 }] }, 400);
  assert.equal((await owner('state')).parts.find(p => p.id === 'P-006').stock, 14);
  const count = state.orders.length, taskCount = store.get('SELECT COUNT(*) AS n FROM order_tasks').n;
  const record = { title: 'Combined intake', vehicle: 'V-001', due: '2026-12-20', labor: 75, technician: 'DEMO-MECHANIC-1', priority: 'Normal', parts: [{ part: 'P-006', quantity: 10000 }] };
  await action(owner, 'add', { kind: 'order', record }, 400);
  assert.equal((await owner('state')).orders.length, count);
  assert.equal(store.get('SELECT COUNT(*) AS n FROM order_tasks').n, taskCount);
  state = await action(owner, 'add', { kind: 'order', record: { ...record, parts: [{ part: 'P-006', quantity: 2 }, { part: 'P-001', quantity: 1 }] } });
  const created = state.orders.find(o => o.title === record.title);
  assert.equal(created.lines.length, 2); assert.equal(created.tasks.length, 4);
  state = await action(owner, 'reserve', { id: created.id, part: 'P-006', quantity: 1 });
  assert.equal(state.orders.find(o => o.id === created.id).lines.filter(l => l.part === 'P-006').length, 1);
  assert.equal(state.orders.find(o => o.id === created.id).lines.find(l => l.part === 'P-006').quantity, 3);
  await action(customer, 'saveParts', { id: order.id, additions: [{ part: 'P-001', quantity: 1 }] }, 403);
  await action(owner, 'saveParts', { id: 'WO-1003', additions: [{ part: 'P-001', quantity: 1 }] }, 400);
  const stockBeforeReturn = state.parts.find(p => p.id === 'P-006').stock;
  state = await action(owner, 'saveParts', { id: order.id, lines: [{ id: plug.id, quantity: 0, expected_quantity: 2 }] });
  assert.ok(!state.orders.find(o => o.id === order.id).lines.some(l => l.id === plug.id));
  assert.equal(state.parts.find(p => p.id === 'P-006').stock, stockBeforeReturn + 2);
  await action(customer, 'approval', { id: order.id, approval: 'Approved', total: total(state.orders.find(o => o.id === order.id)) });
  assert.equal((await owner('state')).orders.find(o => o.id === order.id).approval, 'Approved');
});
