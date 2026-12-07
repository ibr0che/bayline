import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import seed from '../database/seeds/seed.js';

test('frontend initializes sign-in and renders every garage screen',async()=>{
 const elements=new Map();
 const element=id=>{
  if(!elements.has(id))elements.set(id,{innerHTML:'',textContent:'',className:'',open:false,classList:{toggle(){},add(){},remove(){}},querySelector(){return null;},showModal(){this.open=true;},close(){this.open=false;}});
  return elements.get(id);
 };
 let loggedIn=false;
 const user={id:'owner',name:'Garage Owner',email:'owner@example.com',role:'owner',active:1};
 const state={...seed(),user,users:[user,{id:'tech',name:'Technician',role:'technician',active:1}],appointments:[],messages:[],reads:[]};
 state.orders[0].technician='tech';
 state.customers.find(c=>c.id===state.vehicles.find(v=>v.id===state.orders[0].vehicle).customer).phone='+1 (619) 555-0100';
 const calls=[];
 const context=vm.createContext({
  console,Intl,Date,URLSearchParams,setTimeout,clearTimeout,
  window:{addEventListener(){}},
  document:{getElementById:element,querySelectorAll(){return [];},querySelector(){return null;}},
  FormData:class {constructor(form){this.data=form.data;}get(name){return this.data[name];}[Symbol.iterator](){return Object.entries(this.data)[Symbol.iterator]();}},
  fetch:async(path,options)=>{
   calls.push(path);
   let data;
   if(path==='/api/auth')data={user:loggedIn?user:null,needsSetup:!loggedIn};
   else if(path==='/api/setup'){loggedIn=true;data={ok:true};}
   else if(path==='/api/state')data=state;
   else if(path==='/api/action') {
    const {action,data:payload}=JSON.parse(options.body);
    if(action==='message')state.messages.push({id:1,order_id:payload.id,sender:user.id,sender_name:user.name,sender_role:user.role,body:payload.body,at:new Date().toISOString()});
    data=state;
   }
   else if(path.startsWith('/api/reports?'))data={summary:{count:0,revenue:0,labor:0,parts:0,average:0},orders:[],monthly:[],customers:[],pipeline:[],lowStock:[]};
   else throw Error('Unexpected request: '+path);
   return {ok:true,status:200,json:async()=>data};
  }
 });
 vm.runInContext(readFileSync(new URL('../frontend/js/workflow.js',import.meta.url),'utf8'),context);
 vm.runInContext(readFileSync(new URL('../frontend/js/parts-flow.js',import.meta.url),'utf8'),context);
 await vm.runInContext(readFileSync(new URL('../frontend/js/script.js',import.meta.url),'utf8'),context);
 assert.match(element('view').innerHTML,/Create owner account/);
 context.event={preventDefault(){},target:{data:{name:'Garage Owner',email:'owner@example.com',password:'owner-password'}}};
 await vm.runInContext('signIn(event)',context);
 assert.ok(calls.includes('/api/state'),'sign-in loads server state');
 assert.match(element('view').innerHTML,/Good to see you/);
 assert.match(element('nav').innerHTML,/onclick="go\(&quot;Messages&quot;\)"/);
 vm.runInContext("go('Customers')",context);
 assert.match(element('view').innerHTML, /href="tel:\+16195550100"/);
 vm.runInContext("detail('WO-1001','overview')",context);
 assert.match(element('modalBody').innerHTML, /Customer phone/);
 assert.match(element('modalBody').innerHTML, /href="tel:\+16195550100"/);
 assert.equal(vm.runInContext("customerPhone({phone:''})",context), 'No phone recorded');
 assert.equal(vm.runInContext("customerPhone({phone:'<script>call</script>'})",context), '&lt;script&gt;call&lt;/script&gt;');
 for(const page of ['Work orders','Fulfillment','Messages','Customers','Vehicles','Parts & inventory','Reports','Scheduling','Team','Blog','Field guide']) {
  vm.runInContext(`go(${JSON.stringify(page)})`,context);
  assert.ok(element('view').innerHTML.length>100,`${page} renders`);
 }
 vm.runInContext("go('Reports')",context);
 context.event={preventDefault(){},target:{data:{from:'2026-01-01',to:'2026-12-31'}}};
 await vm.runInContext('loadReports(event)',context);
 assert.match(element('view').innerHTML,/Monthly revenue/);
 vm.runInContext("go('Messages')",context);
 context.event={preventDefault(){},target:{data:{body:'Please check <script>test</script> & the brakes.'}}};
 await vm.runInContext("sendMessage(event,'WO-1001',false)",context);
 assert.match(element('view').innerHTML,/Please check &lt;script&gt;test&lt;\/script&gt; &amp; the brakes/);
 assert.doesNotMatch(element('view').innerHTML,/<script>test<\/script>/);
 vm.runInContext("openForm('order')",context);
 assert.match(element('modalBody').innerHTML,/Start from a service template/);
 assert.match(element('modalBody').innerHTML,/<select name="technician">/);
 vm.runInContext("state.user.role='technician';go('Team')",context);
 assert.doesNotMatch(element('nav').innerHTML,/>Team<|>Reports</);
 assert.match(element('view').innerHTML,/Good to see you/);
 for(const tab of ['overview','estimate','conversation','history','summary']) {
  vm.runInContext(`detail('WO-1001','${tab}')`,context);
  assert.match(element('modalBody').innerHTML,/REPAIR WORKSPACE/);
  if(tab==='overview') assert.match(element('modalBody').innerHTML,/href="tel:\+16195550100"/);
 }
 vm.runInContext("state.user.role='customer';go('Customers')",context);
 assert.doesNotMatch(element('nav').innerHTML,/>Customers<|>Team<|>Reports<|>Fulfillment</);
 assert.match(element('view').innerHTML,/Your repairs/);
 vm.runInContext("detail('WO-1001','overview')",context);
 assert.doesNotMatch(element('modalBody').innerHTML,/Customer phone/);
});
