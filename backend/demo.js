import { openStore, dataPath } from '../database/store.js';
import { makeServer } from './server.js';
import { seedDemo, DEMO_OWNER, DEMO_CUSTOMER } from '../database/seeds/demo-data.js';

// Explicit local test runner. The production server will never enable fixed-role access.
const store = openStore(dataPath('demo.sqlite'));
seedDemo(store);
const previews = [
  { port: 3001, id: DEMO_OWNER, label: 'Garage owner', other: 'http://localhost:3002' },
  { port: 3002, id: DEMO_CUSTOMER, label: 'Customer', other: 'http://localhost:3001' },
];
const servers = previews.map(p => {
  const server = makeServer(store, { demoUserId: p.id, demoOtherUrl: p.other });
  server.on('error', error => { console.error(`Could not start ${p.label} preview: ${error.message}`); process.exitCode = 1; for (const s of servers) s.close(); });
  server.listen(p.port, '127.0.0.1', () => console.log(`${p.label}: http://localhost:${p.port} (already signed in)`));
  return server;
});
console.log('Both previews share database/data/demo.sqlite. Use Refresh to see changes from the other view.');
function stop() { for (const server of servers) server.close(); store.db.close(); }
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
