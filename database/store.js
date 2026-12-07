import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import seed from './seeds/seed.js';

// Local SQLite files live in database/data (git-ignored). Set DB_PATH to use another location.
export const dataPath = name => fileURLToPath(new URL('./data/' + name, import.meta.url));

export const id = () => randomUUID();
export function hash(password) {
 const salt = randomBytes(16).toString('hex');
 return salt + ':' + scryptSync(password, salt, 64).toString('hex');
}
export function verify(password, stored) {
 const [salt, key] = stored.split(':');
 return timingSafeEqual(scryptSync(password, salt, 64), Buffer.from(key, 'hex'));
}
export function openStore(path = process.env.DB_PATH || dataPath('bayline.sqlite')) {
 if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
 const db = new DatabaseSync(path);
 // Upgrade the original three-role database without dropping its accounts or references.
 const userSchema=db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'").get();
 if(userSchema && !userSchema.sql.includes("'customer'")) {
  db.exec(`PRAGMA foreign_keys=OFF; PRAGMA legacy_alter_table=ON; BEGIN;
   CREATE TABLE users_v3(id TEXT PRIMARY KEY,name TEXT NOT NULL,email TEXT NOT NULL UNIQUE COLLATE NOCASE,password TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('owner','advisor','technician','customer')),active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)));
   INSERT INTO users_v3 SELECT * FROM users; DROP TABLE users; ALTER TABLE users_v3 RENAME TO users;
   COMMIT; PRAGMA legacy_alter_table=OFF; PRAGMA foreign_keys=ON;`);
 }
 db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
 const all = (sql, ...args) => db.prepare(sql).all(...args);
 const get = (sql, ...args) => db.prepare(sql).get(...args);
 const run = (sql, ...args) => db.prepare(sql).run(...args);
 const tx = (fn) => { db.exec('BEGIN IMMEDIATE'); try { const r=fn(); db.exec('COMMIT'); return r; } catch(e) { db.exec('ROLLBACK'); throw e; } };
 const columns=new Set(all('PRAGMA table_info(orders)').map(c=>c.name));
 for(const [name,definition] of Object.entries({
  technician:'TEXT REFERENCES users(id)',priority:"TEXT NOT NULL DEFAULT 'Normal' CHECK(priority IN ('Normal','High','Urgent'))",
  approval:"TEXT NOT NULL DEFAULT 'Pending' CHECK(approval IN ('Pending','Approved','Declined'))",
  approved_total:'REAL',handoff:"TEXT NOT NULL DEFAULT ''",created_at:'TEXT',picked_up_at:'TEXT'
 })) if(!columns.has(name)) db.exec(`ALTER TABLE orders ADD COLUMN ${name} ${definition}`);
 if (!get('SELECT id FROM customers LIMIT 1')) tx(() => {
  const sample=seed();
  for (const table of ['customers','vehicles','parts','orders']) for (const record of sample[table]) {
   const {lines, ...row}=record;
   const keys=Object.keys(row);
   run(`INSERT INTO ${table} (${keys.join(',')}) VALUES (${keys.map(()=>'?').join(',')})`, ...Object.values(row));
   for (const l of lines || []) run('INSERT INTO order_lines(order_id,part,quantity,price) VALUES(?,?,?,?)',row.id,l.part,l.quantity,l.price);
  }
  run("UPDATE orders SET completed_at=due||'T12:00:00.000Z' WHERE status='Completed'");
 });
 // Make the fulfillment checklist available on both migrated and newly created jobs.
 const ensureTasks=orderId=>{
  for(const label of ['Vehicle intake & diagnosis','Repair work completed','Quality & safety inspection','Vehicle prepared for pickup'])
   run('INSERT INTO order_tasks(id,order_id,label,done) VALUES(?,?,?,?)',id(),orderId,label,0);
 };
 tx(()=>{
  for(const o of all('SELECT id,status FROM orders WHERE NOT EXISTS(SELECT 1 FROM order_tasks WHERE order_id=orders.id)')) {
   ensureTasks(o.id);
   if(o.status==='Completed')run('UPDATE order_tasks SET done=1 WHERE order_id=?',o.id);
  }
 });
 const audit=(actor,text)=>run('INSERT INTO activity VALUES(?,?,?,?)',id(),new Date().toISOString(),actor,text);
 const event=(orderId,actor,text)=>run('INSERT INTO order_events(order_id,actor,at,text) VALUES(?,?,?,?)',orderId,actor,new Date().toISOString(),text);
 const snapshot=(user)=>{
  const portal=user.role==='customer';
  const customerId=portal?get('SELECT customer_id FROM customer_accounts WHERE user_id=?',user.id)?.customer_id:null;
  const vehicles=portal?all('SELECT * FROM vehicles WHERE customer=?',customerId||''):all('SELECT * FROM vehicles');
  const orders=(portal?all('SELECT o.* FROM orders o JOIN vehicles v ON v.id=o.vehicle WHERE v.customer=?',customerId||''):all('SELECT * FROM orders')).map(o=>({
   ...o,lines:all('SELECT l.*,p.name FROM order_lines l JOIN parts p ON p.id=l.part WHERE order_id=?',o.id),
   tasks:all('SELECT * FROM order_tasks WHERE order_id=? ORDER BY rowid',o.id),
   events:all('SELECT e.*,u.name AS actor_name FROM order_events e LEFT JOIN users u ON u.id=e.actor WHERE order_id=? ORDER BY e.id',o.id)
  }));
  const threads=orders.filter(o=>portal||user.role!=='technician'||o.technician===user.id).map(o=>o.id);
  const messages=all('SELECT m.*,u.name AS sender_name,u.role AS sender_role FROM messages m JOIN users u ON u.id=m.sender ORDER BY m.id').filter(m=>threads.includes(m.order_id));
  const users=all('SELECT u.id,u.name,u.role,u.active,u.email,c.customer_id FROM users u LEFT JOIN customer_accounts c ON c.user_id=u.id');
  const appointments=portal?all('SELECT a.* FROM appointments a JOIN vehicles v ON v.id=a.vehicle WHERE v.customer=? ORDER BY a.start',customerId||''):all('SELECT * FROM appointments ORDER BY start');
  const visibleUsers=portal?users.filter(u=>u.id===user.id||orders.some(o=>o.technician===u.id)||appointments.some(a=>a.technician===u.id)).map(({email,customer_id,...u})=>u):users;
  return {user,customers:portal?all('SELECT * FROM customers WHERE id=?',customerId||''):all('SELECT * FROM customers'),
   vehicles,parts:portal?[]:all('SELECT * FROM parts'),orders,users:visibleUsers,
   appointments,
   messages,reads:all('SELECT * FROM thread_reads WHERE user_id=?',user.id),
   activity:portal?[]:all('SELECT a.*,u.name AS actor_name FROM activity a LEFT JOIN users u ON u.id=a.actor ORDER BY at DESC LIMIT 100').reverse()
  };
 };
 return {db,all,get,run,tx,audit,snapshot,event,ensureTasks};
}
