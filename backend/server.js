import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { randomBytes, createHash } from 'node:crypto';
import { openStore, id, hash, verify } from '../database/store.js';

const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status});};
const str=(v,max=120)=>typeof v==='string' && v.trim() && v.trim().length<=max ? v.trim() : fail('Complete required fields within the allowed length.');
const num=(v,integer=false)=>v!=='' && v!=null && Number.isFinite(+v) && +v>=0 && +v<=1e6 && (!integer||Number.isInteger(+v)) ? +v : fail('Enter a valid nonnegative number.');
const email=v=>{v=str(v,180).toLowerCase();return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)?v:fail('Enter a valid email.');};
const date=v=>typeof v==='string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0,10)===v?v:fail('Enter a valid date.');
const password=v=>typeof v==='string' && v.length>=12 && v.length<=128?v:fail('Use a password of 12–128 characters.');
const roles=['owner','advisor','technician','customer'];
const statuses=['Queued','In progress','Ready for pickup','Completed','Cancelled'];
const digest=t=>createHash('sha256').update(t).digest('hex');
const originHost=o=>{try{return new URL(o).host;}catch{return null;}};
// The browser app lives in ../frontend; only these files are served from it.
const FRONTEND_DIR=new URL('../frontend/',import.meta.url);
const FRONTEND_FILES=new Set(['index.html',
 'js/theme.js','js/workflow.js','js/parts-flow.js','js/script.js',
 'css/styles.css','css/theme.css',
 'images/bayline-mark.svg','images/bayline-touch-icon.png','images/image.png','images/image2.png','images/image3.png','images/image4.png']);

export function makeServer(store=openStore(), options={}) {
 const {all,get,run,tx,audit,snapshot,event,ensureTasks}=store;
 const attempts=new Map();
 const requireRole=(u,allowed)=>allowed.includes(u.role)||fail('Your role does not permit this action.',403);
 const record=(table,key)=>get(`SELECT * FROM ${table} WHERE id=?`,key)||fail('Record not found.',404);
 const notifyCustomerBySms=(order,sender)=>{
  if(process.env.SMS_ENABLED==='false'||options.demoUserId||sender.role==='customer')return;
  const recipient=get(`SELECT c.phone,c.name,o.title FROM orders o JOIN vehicles v ON v.id=o.vehicle JOIN customers c ON c.id=v.customer WHERE o.id=?`,order.id);
  if(!recipient?.phone)return;
  const base=(process.env.BAYLINE_PUBLIC_URL||'http://localhost:3000').replace(/\/$/,'');
  const body=`Bayline: New message about ${recipient.title}. Sign in to view it: ${base}`.slice(0,300);
  const textbeeKey=process.env.TEXTBEE_API_KEY;
  const request=textbeeKey
   ? {url:'https://api.textbee.dev/api/v1/gateway/send-sms',headers:{'content-type':'application/json','x-api-key':textbeeKey},payload:{recipients:[recipient.phone],message:body},provider:'Textbee'}
   : {url:'https://textbelt.com/text',headers:{'content-type':'application/json'},payload:{phone:recipient.phone,message:body,key:process.env.TEXTBELT_KEY||'textbelt'},provider:'Textbelt'};
  fetch(request.url,{method:'POST',headers:request.headers,body:JSON.stringify(request.payload)})
   .then(async response=>{const result=await response.json().catch(()=>({}));if(!response.ok||result.success===false)console.warn('SMS notification was not sent:',result.error||response.statusText);})
   .catch(error=>console.warn('SMS notification was not sent:',error.message));
 };
 const openOrder=key=>{const o=record('orders',key);if(['Completed','Cancelled'].includes(o.status))fail('Closed orders cannot be changed.');return o;};
 const manageOrder=(u,o)=>{
  if(u.role==='customer'||(u.role==='technician'&&o.technician!==u.id))fail('Only the assigned mechanic or service team can update this repair.',403);
 };
 const accessThread=(u,o)=>{
  if(u.role==='customer') {
   if(!get('SELECT 1 FROM customer_accounts c JOIN vehicles v ON v.customer=c.customer_id WHERE c.user_id=? AND v.id=?',u.id,o.vehicle))fail('You cannot access this repair.',403);
  } else if(u.role==='technician'&&o.technician!==u.id)fail('This conversation belongs to the assigned mechanic.',403);
 };
 const orderTotal=o=>Math.round(get('SELECT total FROM order_totals WHERE id=?',o.id).total*100)/100;
 const invalidateApproval=o=>{run("UPDATE orders SET approval='Pending',approved_total=NULL WHERE id=?",o.id);};
 const saveParts=(u,o,changes=[],additions=[])=>{
  manageOrder(u,o);
  if(o.status==='Ready for pickup')fail('Return this repair to In progress before changing its parts.');
  if(!Array.isArray(changes)||!Array.isArray(additions)||changes.length+additions.length>80)fail('Choose up to 80 part changes at a time.');
  const seen=new Set();let changed=false;
  for(const change of changes) {
   const key=str(String(change.id??''));if(seen.has(key))fail('A reservation can only be changed once per request.');seen.add(key);
   const line=get('SELECT l.*,p.name FROM order_lines l JOIN parts p ON p.id=l.part WHERE l.id=? AND l.order_id=?',key,o.id);
   if(!line)fail('This reservation changed. Refresh the repair and try again.',409);
   const quantity=num(change.quantity,true);
   if(num(change.expected_quantity,true)!==line.quantity)fail('Someone updated these reserved parts. Refresh before saving your changes.',409);
   const delta=quantity-line.quantity;if(!delta)continue;
   const part=record('parts',line.part);
   if(delta>part.stock)fail(`Only ${part.stock} additional units of ${part.name} are available. Your changes have not been saved.`,409);
   run('UPDATE parts SET stock=stock-? WHERE id=?',delta,line.part);
   if(quantity===0)run('DELETE FROM order_lines WHERE id=?',line.id);
   else run('UPDATE order_lines SET quantity=? WHERE id=?',quantity,line.id);
   changed=true;
  }
  for(const addition of additions) {
   const part=record('parts',str(addition.part)),quantity=num(addition.quantity,true);
   if(quantity<1||quantity>part.stock)fail(`Not enough available stock for ${part.name}. Your changes have not been saved.`);
   const line=get('SELECT * FROM order_lines WHERE order_id=? AND part=? AND price=? ORDER BY id LIMIT 1',o.id,part.id,part.price);
   if(line)run('UPDATE order_lines SET quantity=quantity+? WHERE id=?',quantity,line.id);
   else run('INSERT INTO order_lines(order_id,part,quantity,price) VALUES(?,?,?,?)',o.id,part.id,quantity,part.price);
   run('UPDATE parts SET stock=stock-? WHERE id=?',quantity,part.id);changed=true;
  }
  if(changed){invalidateApproval(o);event(o.id,u.id,'Updated reserved parts and stock. The revised estimate is awaiting approval.');}
 };
 const mutate=(u,action,d)=>tx(()=>{
  if(u.role==='customer'&&!['message','readThread','approval'].includes(action))fail('Your customer account cannot change garage operations.',403);
  if(action==='add') {
   requireRole(u,['owner','advisor']); const r=d.record||{};const key=id();
   if(d.kind==='customer') run('INSERT INTO customers VALUES(?,?,?,?)',key,str(r.name),email(r.email),str(r.phone,40));
   else if(d.kind==='vehicle') run('INSERT INTO vehicles VALUES(?,?,?,?,?)',key,str(r.customer),str(r.name),str(r.plate,25).toUpperCase(),num(r.mileage,true));
   else if(d.kind==='part') run('INSERT INTO parts VALUES(?,?,?,?,?,?,?,?)',key,str(r.name),str(r.sku,40).toUpperCase(),str(r.bin,40),num(r.stock,true),num(r.reorder,true),num(r.price));
   else if(d.kind==='order') {
    if(r.technician&&!get("SELECT id FROM users WHERE id=? AND role='technician' AND active=1",r.technician))fail('Choose an active technician.');
    if(r.priority&&!['Normal','High','Urgent'].includes(r.priority))fail('Invalid priority.');
    run('INSERT INTO orders(id,vehicle,title,due,labor,notes,status,technician,priority,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)',key,str(r.vehicle),str(r.title),date(r.due),num(r.labor),String(r.notes||'').slice(0,1500),'Queued',r.technician||null,r.priority||'Normal',new Date().toISOString());
    ensureTasks(key);event(key,u.id,'Repair order created. Estimate awaiting approval.');
    if(r.parts!==undefined)saveParts(u,record('orders',key),[],r.parts);
   }
   else fail('Unknown record type.');
  } else if(action==='receive') {
   requireRole(u,['owner','advisor']);const q=num(d.quantity,true);if(q<1)fail('Quantity must be at least one.');record('parts',d.id);run('UPDATE parts SET stock=stock+? WHERE id=?',q,d.id);
  } else if(action==='reserve') {
   saveParts(u,openOrder(d.id),[],[{part:d.part,quantity:d.quantity}]);
  } else if(action==='saveParts') {
   saveParts(u,openOrder(d.id),d.lines||[],d.additions||[]);
  } else if(action==='assignMechanic') {
   requireRole(u,['owner','advisor']);const o=openOrder(d.id);
   const tech=get("SELECT id,name FROM users WHERE id=? AND role='technician' AND active=1",str(d.technician));
   if(!tech)fail('Choose an active mechanic.');
   run('UPDATE orders SET technician=? WHERE id=?',tech.id,o.id);event(o.id,u.id,`Assigned ${tech.name} to this repair.`);
  } else if(action==='status') {
   const o=openOrder(d.id);manageOrder(u,o);if(!statuses.includes(d.status))fail('Invalid status.');
   if(u.role==='technician'&&!['In progress','Ready for pickup'].includes(d.status))fail('Ask an owner or advisor to close or cancel a job.',403);
   const transitions={'Queued':['In progress','Cancelled'],'In progress':['Ready for pickup','Cancelled'],'Ready for pickup':['In progress','Completed','Cancelled']};
   if(!transitions[o.status].includes(d.status))fail('Follow the repair stages in order.');
   if(d.status!=='Cancelled') {
    if(!o.technician||!get('SELECT id FROM users WHERE id=? AND active=1',o.technician))fail('Assign an active mechanic first.');
    if(o.approval!=='Approved'||o.approved_total!==orderTotal(o))fail('Approve the current estimate before progressing this repair.');
    if(['Ready for pickup','Completed'].includes(d.status)&&get('SELECT id FROM order_tasks WHERE order_id=? AND done=0',o.id))fail('Complete every fulfillment checklist item first.');
    if(d.status==='Completed') {
     const handoff=str(d.handoff||o.handoff,1500);
     run('UPDATE orders SET handoff=?,picked_up_at=? WHERE id=?',handoff,new Date().toISOString(),o.id);
    }
   }
   if(d.status==='Cancelled') for(const l of all('SELECT * FROM order_lines WHERE order_id=?',d.id))run('UPDATE parts SET stock=stock+? WHERE id=?',l.quantity,l.part);
   run('UPDATE orders SET status=?,completed_at=? WHERE id=?',d.status,d.status==='Completed'?new Date().toISOString():null,d.id);
   event(o.id,u.id,d.status==='Completed'?'Vehicle handed over. Repair fulfilled.':`Repair moved to ${d.status}.`);
  } else if(action==='orderDetails') {
   requireRole(u,['owner','advisor']);const o=openOrder(d.id),r=d.record||{};
   if(r.technician&&!get("SELECT id FROM users WHERE id=? AND role='technician' AND active=1",r.technician))fail('Choose an active technician.');
   if(!['Normal','High','Urgent'].includes(r.priority))fail('Invalid priority.');
   const labor=num(r.labor);
   run('UPDATE orders SET technician=?,priority=?,due=?,labor=?,notes=?,handoff=? WHERE id=?',r.technician||null,r.priority,date(r.due),labor,String(r.notes||'').slice(0,1500),String(r.handoff||'').slice(0,1500),o.id);
   if(labor!==o.labor)invalidateApproval(o);
   event(o.id,u.id,`Service details updated.${(r.technician||null)!==o.technician?' Assigned mechanic updated.':''}${labor!==o.labor?' Revised estimate requires approval.':''}`);
  } else if(action==='task') {
   const task=record('order_tasks',d.id),o=openOrder(task.order_id);manageOrder(u,o);
   run('UPDATE order_tasks SET done=1-done,updated_by=? WHERE id=?',u.id,task.id);
   event(o.id,u.id,`${task.done?'Reopened':'Completed'} checklist: ${task.label}.`);
  } else if(action==='approval') {
   const o=openOrder(d.id);accessThread(u,o);if(u.role==='technician')fail('Estimate approval is for the customer or service advisor.',403);
   if(!['Approved','Declined'].includes(d.approval))fail('Choose approve or decline.');
   const current=orderTotal(o);
   if(num(d.total)!==current)fail('The estimate changed. Refresh and review the new total.',409);
   run('UPDATE orders SET approval=?,approved_total=? WHERE id=?',d.approval,d.approval==='Approved'?current:null,o.id);
   event(o.id,u.id,`${u.role==='customer'?'Customer':'Service team recorded customer decision:'} ${d.approval.toLowerCase()} estimate of $${current.toFixed(2)}.`);
  } else if(action==='message') {
   const o=record('orders',d.id);accessThread(u,o);
   if(!o.technician)fail('A mechanic must be assigned before this conversation can begin.');
   const body=str(d.body,2000);
   run('INSERT INTO messages(order_id,sender,body,at) VALUES(?,?,?,?)',o.id,u.id,body,new Date().toISOString());
   run('INSERT INTO thread_reads VALUES(?,?,?) ON CONFLICT(user_id,order_id) DO UPDATE SET last_read=excluded.last_read',u.id,o.id,get('SELECT MAX(id) AS id FROM messages WHERE order_id=?',o.id).id);
   notifyCustomerBySms(o,u);
  } else if(action==='readThread') {
   const o=record('orders',d.id);accessThread(u,o);
   run('INSERT INTO thread_reads VALUES(?,?,?) ON CONFLICT(user_id,order_id) DO UPDATE SET last_read=excluded.last_read',u.id,o.id,get('SELECT COALESCE(MAX(id),0) AS id FROM messages WHERE order_id=?',o.id).id);
  } else if(action==='appointment') {
   requireRole(u,['owner','advisor']);const r=d.record||{};
   const start=new Date(r.start),end=new Date(r.end);
   if(!r.start||!r.end||isNaN(+start)||isNaN(+end)||end<=start||end-start>8*3600000)fail('Choose a valid appointment lasting up to eight hours.');
   const values=[str(r.vehicle),str(r.technician),str(r.title),start.toISOString(),end.toISOString(),String(r.notes||'').slice(0,1500)];
   if(d.id){const a=record('appointments',d.id);if(['Completed','Cancelled'].includes(a.status))fail('Closed appointments cannot be rescheduled.');run('UPDATE appointments SET vehicle=?,technician=?,title=?,start=?,end=?,notes=? WHERE id=?',...values,d.id);}
   else run("INSERT INTO appointments(vehicle,technician,title,start,end,notes,id,status) VALUES(?,?,?,?,?,?,?,'Scheduled')",...values,id());
  } else if(action==='appointmentStatus') {
   const a=record('appointments',d.id);
   if(['Completed','Cancelled'].includes(a.status))fail('This appointment is closed.');
   if(u.role==='technician'&&(a.technician!==u.id||!['Checked in','Completed'].includes(d.status)))fail('You may only update your own appointments.',403);
   if(!['Checked in','Completed','Cancelled'].includes(d.status))fail('Invalid appointment status.');
   run('UPDATE appointments SET status=? WHERE id=?',d.status,d.id);
  } else if(action==='user') {
   requireRole(u,['owner']);const r=d.record||{};if(!roles.includes(r.role))fail('Invalid role.');
   const key=id(),customerId=r.role==='customer'?record('customers',str(r.customer_id)).id:null;
   run('INSERT INTO users(id,name,email,password,role) VALUES(?,?,?,?,?)',key,str(r.name),email(r.email),hash(password(r.password)),r.role);
   if(r.role==='customer')run('INSERT INTO customer_accounts VALUES(?,?)',key,customerId);
  } else if(action==='userStatus') {
   requireRole(u,['owner']);const target=record('users',d.id);if(target.id===u.id)fail('You cannot deactivate yourself.');
   if(target.role==='technician' && target.active && get("SELECT id FROM appointments WHERE technician=? AND status IN ('Scheduled','Checked in')",target.id))fail('Reassign or cancel active appointments first.');
   if(target.role==='technician' && target.active && get("SELECT id FROM orders WHERE technician=? AND status NOT IN ('Completed','Cancelled')",target.id))fail('Reassign this mechanic’s open repairs first.');
   run('UPDATE users SET active=1-active WHERE id=?',d.id);run('DELETE FROM sessions WHERE user_id=?',d.id);
  } else fail('Unknown operation.');
  if(action!=='readThread')audit(u.id,`${u.name}: ${action}${d.kind?' '+d.kind:''}${d.id?' '+d.id:''}${d.status?' → '+d.status:''}`);
 });
 const reports=(from,to)=>{
  date(from);date(to);if(from>to)fail('Start date must precede end date.');
  const where="status='Completed' AND substr(completed_at,1,10) BETWEEN ? AND ?";
  return {
   summary:get(`SELECT COUNT(*) AS count,COALESCE(SUM(total),0) AS revenue,COALESCE(SUM(labor),0) AS labor,COALESCE(SUM(parts_value),0) AS parts,COALESCE(AVG(total),0) AS average FROM order_totals WHERE ${where}`,from,to),
   monthly:all(`SELECT substr(completed_at,1,7) AS month,COUNT(*) AS count,SUM(total) AS revenue FROM order_totals WHERE ${where} GROUP BY month ORDER BY month`,from,to),
   customers:all(`SELECT c.name,c.id,COUNT(*) AS count,SUM(o.total) AS revenue FROM order_totals o JOIN vehicles v ON v.id=o.vehicle JOIN customers c ON c.id=v.customer WHERE o.${where} GROUP BY c.id ORDER BY revenue DESC LIMIT 10`,from,to),
   orders:all(`SELECT id,title,completed_at,labor,parts_value,total FROM order_totals WHERE ${where} ORDER BY completed_at`,from,to),
   lowStock:all('SELECT *, (reorder-stock+1) AS suggested FROM parts WHERE stock<=reorder ORDER BY stock'),
   pipeline:all('SELECT status,COUNT(*) AS count,SUM(total) AS value FROM order_totals GROUP BY status')
  };
 };
 const server=createServer(async(req,res)=>{
  const send=(status,data,headers={})=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers});res.end(JSON.stringify(data));};
  try {
   if(options.demoUserId&&!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress))fail('Demo previews are available on this computer only.',403);
   const url=new URL(req.url,'http://localhost');
   if(!url.pathname.startsWith('/api/')) {
    const path=url.pathname==='/'?'index.html':url.pathname.slice(1);
    if(!FRONTEND_FILES.has(path))return send(404,{error:'Not found'});
    const body=await readFile(new URL(path,FRONTEND_DIR));res.writeHead(200,{'Content-Type':path.endsWith('.css')?'text/css':path.endsWith('.js')?'text/javascript':path.endsWith('.svg')?'image/svg+xml':path.endsWith('.png')?'image/png':'text/html','X-Content-Type-Options':'nosniff'});return res.end(body);
   }
   if(!['GET','POST'].includes(req.method))return send(405,{error:'Method not allowed'});
   const secure=process.env.COOKIE_SECURE==='true'||req.headers['x-forwarded-proto']==='https';
   // Compare hosts only: behind an HTTPS proxy the browser origin is https while this server sees plain http.
   if(req.method==='POST' && req.headers.origin && originHost(req.headers.origin)!==req.headers.host)fail('Cross-origin request rejected.',403);
   let d={};if(req.method==='POST') {
    if(!req.headers['content-type']?.startsWith('application/json'))fail('Use JSON requests.',415);
    let body='';for await(const chunk of req){body+=chunk;if(body.length>32768)fail('Request too large.',413);}try{d=JSON.parse(body);}catch{fail('Invalid JSON.');}
    if(!d||typeof d!=='object'||Array.isArray(d))fail('Invalid request.');
   }
   const cookie=(req.headers.cookie||'').split('; ').find(x=>x.startsWith('bayline='))?.slice(8);
   const user=options.demoUserId?get('SELECT id,name,email,role,active FROM users WHERE id=? AND active=1',options.demoUserId):cookie?get('SELECT u.id,u.name,u.email,u.role,u.active FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.token=? AND s.expires>? AND u.active=1',digest(cookie),Date.now()):null;
   const view=()=>({...snapshot(user),...(options.demoUserId?{demo:{role:user.role,otherUrl:options.demoOtherUrl}}:{})});
   const sessionHeaders=token=>({'Set-Cookie':`bayline=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${token?28800:0}${secure?'; Secure':''}`});
   if(url.pathname==='/api/auth'&&req.method==='GET')return send(200,{user:user||null,needsSetup:!get('SELECT id FROM users LIMIT 1')});
   if(options.demoUserId&&['/api/login','/api/setup','/api/logout'].includes(url.pathname))fail('This local preview is signed in with a fixed demo account.',403);
   if(['/api/setup','/api/login'].includes(url.pathname)&&req.method==='POST') {
    for(const [key,entry] of attempts)if(entry.until<Date.now())attempts.delete(key); // forget expired lockouts
    const address=req.socket.remoteAddress;const a=attempts.get(address)||{count:0,until:Date.now()+900000};if(a.until<Date.now()){a.count=0;a.until=Date.now()+900000;}a.count++;attempts.set(address,a);if(a.count>15)fail('Too many attempts. Try again in 15 minutes.',429);
    let u;
    if(url.pathname==='/api/setup') {
     if(get('SELECT id FROM users LIMIT 1'))fail('Setup is already complete.',409);
     const key=id();run("INSERT INTO users(id,name,email,password,role) VALUES(?,?,?,?,'owner')",key,str(d.name),email(d.email),hash(password(d.password)));u=record('users',key);audit(key,'Created initial owner account');
    } else {u=get('SELECT * FROM users WHERE email=? AND active=1',email(d.email));const valid=verify(str(d.password,128),u?.password||hash('invalid-password-placeholder'));if(!u||!valid)fail('Email or password is incorrect.',401);}
    const token=randomBytes(32).toString('hex');run('DELETE FROM sessions WHERE expires<?',Date.now());run('INSERT INTO sessions VALUES(?,?,?)',digest(token),u.id,Date.now()+28800000);attempts.delete(address);
    return send(200,{ok:true},sessionHeaders(token));
   }
   if(!user)fail('Please sign in.',401);
   if(url.pathname==='/api/logout'&&req.method==='POST'){run('DELETE FROM sessions WHERE token=?',digest(cookie));return send(200,{ok:true},sessionHeaders(''));}
   if(url.pathname==='/api/state'&&req.method==='GET')return send(200,view());
   if(url.pathname==='/api/reports'&&req.method==='GET'){requireRole(user,['owner','advisor']);return send(200,reports(url.searchParams.get('from'),url.searchParams.get('to')));}
   if(url.pathname==='/api/action'&&req.method==='POST'){mutate(user,d.action,d.data||{});return send(200,view());}
   send(404,{error:'Not found'});
  } catch(e) {const constraint=/constraint|conflict|Choose an active/i.test(e.message);if(!e.status&&!constraint)console.error(e);send(e.status|| (constraint?409:500),{error:e.status?e.message:constraint?e.message:'The server could not complete this request.'});}
 });
 return server;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
 const port=Number(process.env.PORT||3000);makeServer().listen(port,process.env.HOST||'127.0.0.1',()=>console.log(`Bayline running at http://localhost:${port}`));
}
