import { test } from 'node:test';
import assert from 'node:assert/strict';
// Never send real SMS notifications from tests.
process.env.SMS_ENABLED = 'false';
import { openStore } from '../database/store.js';
import { makeServer } from '../backend/server.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('database application: authentication, roles, reporting, scheduling and atomic inventory',async t=>{
 const store=openStore(':memory:');const server=makeServer(store);await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(()=>{server.close();store.db.close();});
 const base=`http://127.0.0.1:${server.address().port}/api/`;
 function client(){let cookie='';return async(path,data,expected=200)=>{
  const res=await fetch(base+path,{method:data===undefined?'GET':'POST',headers:{'Content-Type':'application/json',Cookie:cookie},body:data===undefined?undefined:JSON.stringify(data)});
  const result=await res.json();assert.equal(res.status,expected,JSON.stringify(result));if(res.headers.get('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0];return result;
 };}
 const owner=client(),anonymous=client(),technician=client(),advisor=client();
 await anonymous('state',undefined,401);
 assert.equal((await owner('auth')).needsSetup,true);
 await owner('setup',{name:'Owner',email:'owner@example.com',password:'owner-password-123'});
 await anonymous('setup',{name:'Other',email:'other@example.com',password:'another-password'},409);
 await anonymous('login',{email:'owner@example.com',password:'wrong-password'},401);
 const action=(c,action,data,expected)=>c('action',{action,data},expected);
 await action(owner,'user',{record:{name:'Tech',email:'tech@example.com',password:'technician-123',role:'technician'}});
 await action(owner,'user',{record:{name:'Advisor',email:'advisor@example.com',password:'advisor-password',role:'advisor'}});
 await technician('login',{email:'tech@example.com',password:'technician-123'});
 await advisor('login',{email:'advisor@example.com',password:'advisor-password'});
 let state=await owner('state');const tech=state.users.find(u=>u.role==='technician');
 assert.ok(!JSON.stringify(state).includes('password'));
 await action(technician,'user',{record:{}},403);
 await action(technician,'add',{kind:'customer',record:{}},403);
 await technician('reports?from=2026-01-01&to=2026-12-31',undefined,403);
 await action(advisor,'user',{record:{}},403);
 await action(owner,'add',{kind:'vehicle',record:{customer:'missing',name:'Test',plate:'TST',mileage:1}},409);
 await action(owner,'add',{kind:'order',record:{vehicle:'V-001',title:'Bad date',due:'2026-02-30',labor:1}},400);
 const booking={vehicle:'V-001',technician:tech.id,title:'Inspection',start:'2026-12-10T09:00:00-08:00',end:'2026-12-10T10:00:00-08:00'};
 state=await action(advisor,'appointment',{record:booking});const appt=state.appointments[0];
 const advisorId=state.users.find(u=>u.role==='advisor').id;
 await action(owner,'appointment',{id:appt.id,record:{...booking,technician:advisorId}},409);
 await action(owner,'appointment',{record:{...booking,vehicle:'V-002',start:'2026-12-10T09:30:00-08:00'}},409);
 await action(owner,'appointment',{record:{...booking,start:'2026-12-10T11:00:00-08:00',end:'2026-12-10T10:00:00-08:00'}},400);
 await action(owner,'userStatus',{id:tech.id},400);
 await action(technician,'appointmentStatus',{id:appt.id,status:'Checked in'});
 await action(technician,'appointmentStatus',{id:appt.id,status:'Cancelled'},403);
 await action(owner,'appointmentStatus',{id:appt.id,status:'Cancelled'});
 await action(advisor,'appointment',{record:booking});
 // Touching endpoints are allowed.
 await action(advisor,'appointment',{record:{...booking,start:booking.end,end:'2026-12-10T11:00:00-08:00'}});
 state=await owner('state');const second=state.appointments.find(a=>a.start==='2026-12-10T18:00:00.000Z');
 await action(owner,'appointment',{id:second.id,record:{...booking,start:'2026-12-10T09:15:00-08:00'}},409);
 assert.equal((await owner('state')).appointments.find(a=>a.id===second.id).start,'2026-12-10T18:00:00.000Z');
 await action(owner,'orderDetails',{id:'WO-1001',record:{technician:tech.id,priority:'Normal',due:'2026-12-10',labor:65}});
 const stock=state.parts.find(p=>p.id==='P-001').stock;
 await action(technician,'reserve',{id:'WO-1001',part:'P-001',quantity:stock+1},400);
 assert.equal((await owner('state')).parts.find(p=>p.id==='P-001').stock,stock);
 await action(technician,'reserve',{id:'WO-1001',part:'P-001',quantity:2});
 await action(technician,'status',{id:'WO-1001',status:'Completed'},403);
 state=await action(advisor,'status',{id:'WO-1001',status:'Cancelled'});
 assert.equal(state.parts.find(p=>p.id==='P-001').stock,stock);
 await action(advisor,'status',{id:'WO-1001',status:'Cancelled'},400);
 const report=await advisor('reports?from=2026-01-01&to=2026-12-31');
 assert.equal(report.summary.revenue,108);assert.equal(report.summary.count,1);assert.equal(report.customers[0].name,'Issa');
 assert.equal((await advisor('reports?from=2026-11-01&to=2026-11-30')).summary.revenue,0);
 await advisor('reports?from=2026-12-31&to=2026-01-01',undefined,400);
 assert.ok(state.activity.length>0);
 // Disabling an account revokes its existing sessions.
 const adv=state.users.find(u=>u.role==='advisor');await action(owner,'userStatus',{id:adv.id});
 await advisor('state',undefined,401);
 await owner('logout',{});await owner('state',undefined,401);
});

test('database survives close and reopen without duplicating seed data',()=>{
 const dir=mkdtempSync(join(tmpdir(),'bayline-test-'));
 const path=join(dir,'garage.sqlite');let store;
 try {
  store=openStore(path);
  store.run('UPDATE parts SET stock=7 WHERE id=?','P-001');store.db.close();store=null;
  store=openStore(path);
  assert.equal(store.get('SELECT stock FROM parts WHERE id=?','P-001').stock,7);
  assert.equal(store.get('SELECT COUNT(*) AS count FROM orders').count,5);
 } finally {store?.db.close();rmSync(dir,{recursive:true,force:true});}
});

test('sign-in works behind an HTTPS proxy and cross-site posts are still rejected',async t=>{
 const store=openStore(':memory:');const server=makeServer(store);await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(()=>{server.close();store.db.close();});
 const host=`127.0.0.1:${server.address().port}`;
 const post=(path,headers)=>fetch(`http://${host}/api/${path}`,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify({name:'Owner',email:'owner@example.com',password:'owner-password-123'})});
 // A proxy such as Railway terminates HTTPS, so the browser origin is https while the server sees http.
 const proxied=await post('setup',{Origin:`https://${host}`,'X-Forwarded-Proto':'https'});
 assert.equal(proxied.status,200);
 assert.match(proxied.headers.get('set-cookie'),/; Secure/);
 assert.equal((await post('login',{Origin:'https://attacker.example'})).status,403);
 assert.equal((await post('login',{Origin:'null'})).status,403);
});
