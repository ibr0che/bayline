// Show any JS error on the page instead of silently staying on "Loading…"
window.addEventListener("error", (e) => {
  const m = document.getElementById("message");
  if (m) {
    m.className = "error";
    m.textContent =
      "Script error: " +
      e.message +
      " (" +
      (e.filename || "").split("/").pop() +
      ":" +
      e.lineno +
      ")";
  }
});

let state,
  page = "Overview",
  query = "",
  busy = false;
const pages = [
  "Overview",
  "Work orders",
  "Fulfillment",
  "Messages",
  "Customers",
  "Vehicles",
  "Parts & inventory",
  "Reports",
  "Scheduling",
  "Team",
  "Blog",
  "Field guide",
];
const $ = (id) => document.getElementById(id),
  esc = (v) =>
    String(v == null ? "" : v).replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    ),
  money = (v) =>
    new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
    }).format(Number(v) || 0),
  closed = (o) => ["Completed", "Cancelled"].includes(o.status);
function notify(t, bad = false) {
  $("message").className = bad ? "error" : "good";
  $("message").textContent = t;
}
async function request(path, data) {
 const response = await fetch('/api/'+path, data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 const result=await response.json();
 if(!response.ok) { if(response.status===401) { state=null; resetSessionUI(); await boot(); } throw new Error(result.error || 'Request failed.'); }
 return result;
}
async function call(action, data, done) {
 if(busy)return;busy=true;
 // Clear the previous banner so an old success message never sits next to a new result.
 $('message').textContent='';$('message').className='';
 try { state=await request(action==='read'?'state':'action',action==='read'?undefined:{action,data:data||{}}); reportData=null; render();if(done)done(); }
 catch(e) {
  notify(e.message,true);
  if($('modal').open) {
   const body=$('modalBody'), container=body.querySelector('.repair-tab-content') || body;
   let error=body.querySelector('.call-error');
   if(!error){error=document.createElement('p');error.className='error call-error';error.setAttribute('role','alert');container.prepend(error);}
   error.textContent=e.message;error.scrollIntoView?.({block:'nearest'});
  }
 }
 finally {busy=false;}
}
function go(p) {
  if ($("modal").open) closeModal();
  page = p;
  query = "";
  $("message").textContent = "";
  render();
  if (p === 'Messages' && selectedThread && unreadFor(selectedThread)) call('readThread', {id:selectedThread});
}
function customer(id) {
  return state.customers.find((c) => c.id === id) || { name: "Unknown" };
}
function vehicle(id) {
  return state.vehicles.find((v) => v.id === id) || { name: "Unknown" };
}
function total(o) {
  return (
    Number(o.labor) +
    (o.lines || []).reduce((a, l) => a + l.quantity * l.price, 0)
  );
}
function tag(s) {
  return (
    '<span class="tag ' +
    (s === "Queued" || s === "Cancelled" ? "warn" : "") +
    '">' +
    esc(s) +
    "</span>"
  );
}
function table(head, rows) {
  return (
    '<div class="table"><table><thead><tr>' +
    head.map((h) => "<th>" + h + "</th>").join("") +
    "</tr></thead><tbody>" +
    rows.join("") +
    "</tbody></table>" +
    (rows.length ? "" : '<div class="empty">No matching records.</div>') +
    "</div>"
  );
}
function filter(arr) {
  return arr.filter((x) =>
    JSON.stringify(x).toLowerCase().includes(query.toLowerCase()),
  );
}
function toolbar(add, kind) {
  return (
    '<div class="toolbar"><input aria-label="Search records" placeholder="Search records…" value="' +
    esc(query) +
    '" oninput="search(this.value)"><button onclick="openForm(&quot;' +
    kind +
    '&quot;)">+ ' +
    add +
    '</button><button class="alt" onclick="exportCsv()">Export CSV</button><button class="alt" onclick="call(&quot;read&quot;)">Refresh</button></div>'
  );
}
function search(v) {
  query = v;
  const active = document.activeElement;
  render();
  const input = document.querySelector('[aria-label="Search records"]');
  if (input) {
    input.focus();
    input.setSelectionRange(v.length, v.length);
  }
}
function orderRows(list) {
  return list.map(
    (o) =>
      "<tr><td><b>" +
      esc(o.title) +
      "</b><small>" +
      esc(o.id) +
      " · " +
      esc(vehicle(o.vehicle).name) +
      "</small></td><td>" +
      esc(customer(vehicle(o.vehicle).customer).name) +
      "</td><td>" +
      tag(o.status) +
      "</td><td>" +
      esc(o.due) +
      "</td><td>" +
      money(total(o)) +
      '</td><td><button class="rowbtn alt" onclick="detail(&quot;' +
      o.id +
      '&quot;)">Open</button></td></tr>',
  );
}

// These are sample paragraphs for the group to review and personalize.
// Each post's photo is a file path (put the images in an images/ folder).
// If a photo is missing or blank, the Blog shows the person's initials instead.
const blogPosts = [
  {
    name: "Atharva Kirawant",
    photo: "images/image2.png",
    role: "Group leader",
    title: "From Car Guy to Project Idea",
    text: "Since I work as a mechanic, I understand the importance of keeping track of clients, cars, tasks, and spare parts. This experience motivated me to come up with the concept of Bayline. I played an important role in directing our team and was the main architect of the Phase 1 prototype. Our goal was to create a simple tool that would illustrate how everything ties together in terms of the information stored in the garage. I think that being able to view a work order and immediately seeing what car and client it relates to is great.",
  },
  {
    name: "Abshir Haybe",
    photo: "images/image4.png",
    title: "Testing Bayline and Sharing Our Progress",
    text: "I assisted with preparing the presentation and participated in testing and debugging of the beta version of the application. During testing of the app’s features, I searched for issues, such as items that seemed confusing or were functioning in an unexpected way. Moreover, I was involved in the process of elaborating on the details of the project in order to make it clear for the audience how the app functions now and what we are working on. I believe that Bayline is a beneficial app because it unites the information about garages in one place.",
  },
  {
    name: "Ibrahim Ali",
    photo: "images/image3.png",
    title: "Planning the SQL Database for Phase 2",
    text: "The task I have chosen to take on in Bayline is the creation of the SQL database, whereas other members of the team are going to work on creating the beta app. What I have to do here is figure out how to structure and relate the customer, vehicle, work order, and parts. The Phase 1 prototype stored data in the browser. Phase 2 now uses a relational SQL database. This task will be mine during Phase 2, and I will do my best to make sure that the database works properly given all the features we have already tested. I like this project since relations between records are important.",
  },
  {
    name: "Issa Alwazir",
    photo: "images/image.png",
    title: "Helping Build Bayline’s First Version",
    text: "I was involved in helping develop Bayline at the very early stage when my team was trying to identify the features for version one. The focus was made on the garage process which included maintaining customer information and vehicle data and then following up the process of repairs via work orders. It was my role to contribute to the development of the concept into an operational prototype for testing and receiving feedback. I find it good that the application helps you get the relationship between various elements of the process. Phase 1 gave us an opportunity to check the concept, and our beta will improve our idea in Phase 2.",
  },
];

function render() {
  if (!state) return;
  document.body?.classList.add('signed-in');
  if (!allowedPage(page)) page="Overview";
  $("pageLabel").textContent=page==='Work orders'&&state.user.role==='customer'?'My repairs':page;
  $("account").innerHTML='<span class="avatar">'+esc(initials(state.user.name))+'</span><span class="account-name">'+esc(state.user.name)+'<small>'+esc(roleName(state.user.role))+'</small></span><button class="signout" onclick="logout()" title="Sign out">'+icon('logout')+'</button>';
  if(state.demo) $('account').innerHTML='<span class="avatar">'+esc(initials(state.user.name))+'</span><span class="account-name">'+esc(state.user.name)+'<small>'+esc(roleName(state.user.role))+' · Local demo</small></span>';
  $("connection").textContent="● Connected";
  $("nav").innerHTML = pages
    .filter((p) => p !== "Blog" && allowedPage(p))
    .map(
      (p) =>
        '<button class="' +
        (page === p ? "on" : "") +
        '" aria-label="' + p + '" onclick="go(&quot;' +
        p +
        '&quot;)">' +
        icon(navIcons[p] || 'grid') + '<span>' + (p==='Work orders'&&state.user.role==='customer'?'My repairs':p) + (p==='Messages'&&unreadCount()?'<b class="unread-count">'+unreadCount()+'</b>':'') + '</span>' +
        "</button>",
    )
    .join("");
  $("blogShortcut").classList.toggle("on", page === "Blog");
  let h =
    '<p class="sub">NORTH PARK GARAGE / ' + (state.demo ? 'DEMO WORKSPACE' : 'WORKSPACE') + '</p><h1>' +
    esc(page) +
    "</h1>";
  if (page === "Customers") {
    h +=
      '<p class="sub">The people behind every vehicle.</p>' +
      toolbar("Add customer", "customer") +
      table(
        ["Customer", "Email", "Phone", "Vehicles"],
        filter(state.customers).map(
          (c) =>
            "<tr><td><b>" +
            esc(c.name) +
            "</b><small>" +
            esc(c.id) +
            "</small></td><td>" +
            esc(c.email) +
            "</td><td>" +
            customerPhone(c) +
            "</td><td>" +
            state.vehicles.filter((v) => v.customer === c.id).length +
            "</td></tr>",
        ),
      );
  }
  if (page === "Vehicles") {
    h +=
      '<p class="sub">A service history that stays with the vehicle.</p>' +
      toolbar("Add vehicle", "vehicle") +
      table(
        ["Vehicle", "Customer", "Plate", "Odometer", "Jobs"],
        filter(state.vehicles).map(
          (v) =>
            "<tr><td><b>" +
            esc(v.name) +
            "</b><small>" +
            esc(v.id) +
            "</small></td><td>" +
            esc(customer(v.customer).name) +
            "</td><td>" +
            esc(v.plate) +
            "</td><td>" +
            Number(v.mileage).toLocaleString() +
            " mi</td><td>" +
            state.orders.filter((o) => o.vehicle === v.id).length +
            "</td></tr>",
        ),
      );
  }
  if (page === "Parts & inventory") {
    h +=
      '<p class="sub">Stock is deducted when parts are reserved. Cancellation returns it.</p>' +
      toolbar("Add part", "part") +
      table(
        ["Part", "SKU / bin", "Available", "Reorder level", "Unit price", ""],
        filter(state.parts).map(
          (p) =>
            "<tr><td><b>" +
            esc(p.name) +
            "</b></td><td>" +
            esc(p.sku) +
            "<small>" +
            esc(p.bin) +
            "</small></td><td>" +
            tag(p.stock + " in stock") +
            (p.stock <= p.reorder
              ? ' <span class="tag warn">Reorder</span>'
              : "") +
            "</td><td>" +
            p.reorder +
            "</td><td>" +
            money(p.price) +
            '</td><td><button class="rowbtn alt" onclick="receive(&quot;' +
            p.id +
            '&quot;)">Receive</button></td></tr>',
        ),
      );
  }
  if (page === "Reports") h += reportsView();
  if (page === "Scheduling") h += scheduleView();
  if (page === "Team") h += teamView();
  if (page === "Blog") {
    h =
      '<div class="blog-hero"><h1>Blog</h1></div><div class="blog-list">' +
      blogPosts
        .map(
          (p, i) =>
            '<article class="blog-entry"><figure class="blog-figure"><div class="blog-photo"><div class="blog-initials">' +
            esc(
              p.name
                .split(" ")
                .map((w) => w[0])
                .join("")
                .slice(0, 2),
            ) +
            "</div>" +
            (p.photo
              ? '<img src="' +
                esc(p.photo) +
                '" alt="Photo of ' +
                esc(p.name) +
                '" onerror="this.remove()">'
              : "") +
            "</div><figcaption>" +
            esc(p.name) +
            (p.role ? " <span>" + esc(p.role) + "</span>" : "") +
            '</figcaption></figure><div class="blog-copy"><div class="blog-meta">0' +
            (i + 1) +
            " / PROJECT BLOG</div><h2>" +
            esc(p.title) +
            '</h2><div class="blog-byline">By ' +
            esc(p.name) +
            "</div><p>" +
            esc(p.text) +
            "</p></div></article>",
        )
        .join("") +
      "</div>";
  }
  if (page === "Field guide") {
    h +=
      '<div class="split"><div class="card"><h2>Start a repair</h2><p>1. Add the customer, then add their vehicle.</p><p>2. Create a work order with a due date, description and labor amount.</p><p>3. Open the job and reserve available parts.</p><p>4. Move the job to In progress, Ready for pickup, then Completed.</p></div><div class="card"><h2>Inventory and records</h2><p>Reservations reduce available stock immediately. Cancelling an open job returns its reserved parts. Completed jobs keep their recorded prices and cannot be changed.</p><p>Use Receive to add stock and Export CSV to download records. Refresh loads changes made by your team.</p></div></div><div class="card" style="margin-top:20px"><h2>About this version</h2><p>Bayline uses a shared SQLite database and a Node.js server. Owners manage team accounts; advisors manage bookings and repairs; technicians reserve parts, progress repairs, and update their own appointments. Reports use completion dates in UTC. Scheduling displays your browser’s local time.</p></div>';
  }
  if (page === 'Overview') h = dashboardView();
  if (page === 'Work orders') h = ordersWorkspace();
  if (page === 'Fulfillment') h = fulfillmentView();
  if (page === 'Messages') h = messagesView();
  if (page === 'Field guide') h = guideView();
  if (page === 'Vehicles' && state.user.role === 'customer') h = portalVehicles();
  if(state.demo) h='<div class="demo-banner"><div><b>'+esc(state.user.role==='owner'?'Garage owner preview':'Customer preview')+'</b><span>Shared demo workshop · Changes appear in both previews.</span></div><div><button class="text-button" onclick="call(\'read\')">Refresh data</button><a href="'+esc(state.demo.otherUrl)+'" target="_blank" rel="noopener">Open '+(state.user.role==='owner'?'customer':'owner')+' view '+icon('arrow')+'</a></div></div>'+h;
  $("view").innerHTML = h;
  if(state.user.role==="technician") { document.querySelectorAll('[onclick^="openForm"],[onclick^="receive"]').forEach(el=>el.remove()); }
}
function show(html) {
  $("modal").classList?.remove('wide-dialog');
  $("modalBody").innerHTML = html;
  if (!$("modal").open) $("modal").showModal();
}
function closeModal() {
  $("modal").close();
}
function field(label, name, type = "text", value = "", extra = "") {
  return (
    "<label>" +
    label +
    '<input name="' +
    name +
    '" type="' +
    type +
    '" value="' +
    esc(value) +
    '" ' +
    extra +
    " required></label>"
  );
}
function select(label, name, options) {
  return (
    "<label>" +
    label +
    '<select name="' +
    name +
    '" required>' +
    options +
    "</select></label>"
  );
}
function opts(a, fn) {
  return a
    .map((x) => '<option value="' + esc(x.id) + '">' + esc(fn(x)) + "</option>")
    .join("");
}
function openForm(kind) {
  if (kind === 'order') return orderIntake();
  let fields = "";
  if (kind === "customer")
    fields =
      field("Full name", "name") +
      field("Email", "email", "email") +
      field("Phone", "phone", "tel");
  if (kind === "vehicle") {
    if (!state.customers.length) return notify("Add a customer first.", true);
    fields =
      select(
        "Customer",
        "customer",
        opts(state.customers, (c) => c.name),
      ) +
      field("Year / make / model", "name") +
      field("Plate", "plate") +
      field("Odometer (miles)", "mileage", "number", 0, 'min="0" step="1"');
  }
  if (kind === "part")
    fields =
      field("Part name", "name") +
      field("SKU", "sku") +
      field("Bin", "bin") +
      field("Available units", "stock", "number", 0, 'min="0" step="1"') +
      field("Reorder level", "reorder", "number", 2, 'min="0" step="1"') +
      field("Unit price ($)", "price", "number", 0, 'min="0" step="0.01"');
  if (kind === "order") {
    if (!state.vehicles.length) return notify("Add a vehicle first.", true);
    fields =
      select(
        "Vehicle",
        "vehicle",
        opts(state.vehicles, (v) => v.name + " — " + customer(v.customer).name),
      ) +
      field("Job description", "title") +
      field("Due date", "due", "date", new Date().toISOString().slice(0, 10)) +
      field("Labor amount ($)", "labor", "number", 0, 'min="0" step="0.01"') +
      optionalSelect('Assigned mechanic', 'technician', '<option value="">Assign later</option>'+opts(state.users.filter(u=>u.role==='technician'&&u.active),u=>u.name)) +
      select('Priority','priority','<option>Normal</option><option>High</option><option>Urgent</option>') +
      '<label>Notes<textarea name="notes" maxlength="1500"></textarea></label>';
    fields = '<label>Start from a service template<select onchange="applyServiceTemplate(this.value)"><option value="">Custom service</option>'+serviceTemplates.map((s,i)=>'<option value="'+i+'">'+esc(s.title)+' · labor '+money(s.labor)+'</option>').join('')+'</select></label>' + fields;
  }
  show(
    "<h2>" +
      {
        customer: "Add customer",
        vehicle: "Add vehicle",
        part: "Add inventory part",
        order: "New work order",
      }[kind] +
      '</h2><form onsubmit="submitForm(event,&quot;' +
      kind +
      '&quot;)">' +
      fields +
      '<div class="actions"><button type="button" class="alt" onclick="closeModal()">Cancel</button><button>Save record</button></div></form>',
  );
}
function submitForm(e, kind) {
  e.preventDefault();
  let data = Object.fromEntries(new FormData(e.target));
  call("add", { kind: kind, record: data }, () => {
    closeModal();
    if (kind === "order") {
      page = "Work orders";
      query = "";
      render();
    }
    notify("Record saved.");
  });
}
function reserve(e, id) {
  e.preventDefault();
  let d = Object.fromEntries(new FormData(e.target));
  d.id = id;
  call("reserve", d, () => detailRefresh(id));
}
function updateOrderStatus(e, id) {
  e.preventDefault();
  call("status", { id: id, status: new FormData(e.target).get("status") }, () =>
    detailRefresh(id),
  );
}
function detailRefresh(id) {
  closeModal();
  detail(id);
  notify("Work order updated.");
}
function receive(id) {
  let p = state.parts.find((p) => p.id === id);
  show(
    "<h2>Receive " +
      esc(p.name) +
      '</h2><form onsubmit="stockIn(event,&quot;' +
      id +
      '&quot;)">' +
      field("Quantity received", "quantity", "number", 1, 'min="1" step="1"') +
      '<div class="actions"><button type="button" class="alt" onclick="closeModal()">Cancel</button><button>Receive stock</button></div></form>',
  );
}
function stockIn(e, id) {
  e.preventDefault();
  call(
    "receive",
    { id: id, quantity: new FormData(e.target).get("quantity") },
    () => {
      closeModal();
      notify("Stock received.");
    },
  );
}
function exportCsv() {
  let rows;
  if (page === "Customers")
    rows = [
      ["ID", "Name", "Email", "Phone"],
      ...state.customers.map((c) => [c.id, c.name, c.email, c.phone]),
    ];
  else if (page === "Vehicles")
    rows = [
      ["ID", "Vehicle", "Customer", "Plate", "Mileage"],
      ...state.vehicles.map((v) => [
        v.id,
        v.name,
        customer(v.customer).name,
        v.plate,
        v.mileage,
      ]),
    ];
  else if (page === "Parts & inventory")
    rows = [
      ["ID", "Part", "SKU", "Bin", "Available", "Reorder", "Unit price"],
      ...state.parts.map((p) => [
        p.id,
        p.name,
        p.sku,
        p.bin,
        p.stock,
        p.reorder,
        p.price,
      ]),
    ];
  else
    rows = [
      ["ID", "Job", "Vehicle", "Customer", "Status", "Due", "Labor", "Total"],
      ...state.orders.map((o) => [
        o.id,
        o.title,
        vehicle(o.vehicle).name,
        customer(vehicle(o.vehicle).customer).name,
        o.status,
        o.due,
        o.labor,
        total(o),
      ]),
    ];
  let csv = rows
    .map((r) =>
      r
        .map(
          (v) =>
            '"' +
            String(v)
              .replace(/"/g, '""')
              .replace(/^[=+@-]/, "'$&") +
            '"',
        )
        .join(","),
    )
    .join("\r\n");
  let a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8" }),
  );
  a.download = "Bayline-" + page.replace(/[^a-z]/gi, "-") + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
let needsSetup = false;
let reportData = null;
const reportRange = {from: '2026-01-01', to: new Date().toISOString().slice(0,10)};
let scheduleDate = localDate(new Date());
let scheduleTech = '';
function localDate(d) { return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
function allowedPage(p) {
 if(state.user.role==='customer')return ['Overview','Work orders','Messages','Vehicles','Scheduling','Field guide'].includes(p);
 return p==='Team'?state.user.role==='owner':p==='Reports'?staffManager():true;
}
async function boot() {
 try {
  const auth=await request('auth');needsSetup=auth.needsSetup;
  if(auth.user) return call('read');
  document.body?.classList.remove('signed-in');
  $('nav').innerHTML='';$('account').innerHTML='';$('connection').textContent='Sign in required';
  $('view').innerHTML=`<div class="auth-layout"><section class="auth-story"><a class="brand" href="/" aria-label="Bayline home"><img class="brand-mark" src="/images/bayline-mark.svg" width="42" height="42" alt="" /><span>Bayline<small>GARAGE MANAGEMENT</small></span></a><span class="eyebrow">A LITTLE ORDER. A LOT OF POSSIBILITY.</span><h1>Great service.<br>From the garage<br>to the open road.</h1><p>One connected place for your repairs, your team, and the people who trust you with their vehicles.</p><div class="auth-story-art">${icon('car')}<span>YOUR NEXT MILE STARTS HERE</span></div></section><section class="auth card"><p class="eyebrow">${needsSetup?'YOUR WORKSHOP STARTS HERE':'WELCOME TO YOUR WORKSPACE'}</p><h2>${needsSetup?'Set up your garage.':'A good day starts here.'}</h2><p>${needsSetup?'Create your owner account, then bring your team and customers on board.':'Sign in to manage service or follow your vehicle’s repair.'}</p><form onsubmit="signIn(event)">${needsSetup?field('Full name','name'):''}${field('Email address','email','email','','autocomplete="username"')}${field('Password','password','password','','minlength="12" maxlength="128" autocomplete="'+(needsSetup?'new-password':'current-password')+'"')}<p class="fine-print">${needsSetup?'Use 12–128 characters.':'Need an account? Ask your garage owner to create one for you.'}</p><button>${needsSetup?'Create owner account':'Sign in to Bayline'} ${icon('arrow')}</button></form><div class="auth-note">${icon('check')}A shared workshop. A personal account.</div></section></div>`;
 } catch(e) {notify('Cannot connect to Bayline. Start the Node server and reload. '+e.message,true);}
}
async function signIn(e) {
 e.preventDefault();if(busy)return;busy=true;
 try {await request(needsSetup?'setup':'login',Object.fromEntries(new FormData(e.target)));$('message').textContent='';busy=false;await boot();}
 catch(err){notify(err.message,true);}finally{busy=false;}
}
async function logout() {try{await request('logout',{});state=null;resetSessionUI();reportData=null;page='Overview';$('message').textContent='';await boot();}catch(e){notify(e.message,true);}}
function teamView() {
 return '<p class="sub">Give each team member their own account and role.</p><div class="toolbar"><button onclick="userForm()">+ Add team member</button></div>'+table(['Name','Email','Role','Status',''],state.users.map(u=>`<tr><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td>${esc(u.role)}</td><td>${u.active?'Active':'Inactive'}</td><td>${u.id===state.user.id?'You':`<button class="alt rowbtn" onclick="call('userStatus',{id:'${u.id}'})">${u.active?'Deactivate':'Activate'}</button>`}</td></tr>`))+'<div class="card role-guide"><h2>Access by role</h2><p>Owner: all features and team management.</p><p>Service advisor: customers, vehicles, inventory, work orders, reports, and appointments.</p><p>Technician: view garage records, reserve parts, progress work orders, and check in or complete their own appointments.</p></div>';
}
function userForm() {
 show(`<p class="eyebrow">PEOPLE / ACCESS</p><h2>Add a workspace account</h2><p class="sub">Give staff their own access, or connect a customer to their personal service portal.</p><form onsubmit="saveUser(event)">${field('Full name','name')}${field('Email','email','email')}${select('Account role','role','<option value="advisor">Service advisor</option><option value="technician">Mechanic</option><option value="customer">Customer portal</option><option value="owner">Owner</option>')}<label>Customer record (required for customer portal)<select name="customer_id"><option value="">Not a customer account</option>${opts(state.customers,c=>c.name+' · '+c.email)}</select></label>${field('Initial password (12–128 characters)','password','password','','minlength="12" maxlength="128" autocomplete="new-password"')}<div class="actions"><button type="button" class="alt" onclick="closeModal()">Cancel</button><button>Create account</button></div></form>`);
}
function saveUser(e){e.preventDefault();call('user',{record:Object.fromEntries(new FormData(e.target))},()=>{closeModal();notify('Workspace account created.');});}
function customerScheduleView() {
 const now=new Date().toISOString();
 const time=s=>new Date(s).toLocaleString([],{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
 const rows=list=>list.map(a=>`<tr><td>${esc(time(a.start))}</td><td><b>${esc(a.title)}</b><small>${esc(vehicle(a.vehicle).name)}</small></td><td>${esc(state.users.find(u=>u.id===a.technician)?.name||'Service team')}</td><td>${tag(a.status)}</td></tr>`);
 const upcoming=state.appointments.filter(a=>a.end>=now&&!['Completed','Cancelled'].includes(a.status));
 const past=state.appointments.filter(a=>!upcoming.includes(a)).reverse();
 return `<p class="sub">Your booked service visits. Times shown in ${esc(Intl.DateTimeFormat().resolvedOptions().timeZone)}. To book or change a visit, message your service team.</p><h2>Upcoming</h2>`+table(['When','Service / vehicle','Mechanic','Status'],rows(upcoming))+(past.length?'<h2>Past visits</h2>'+table(['When','Service / vehicle','Mechanic','Status'],rows(past)):'');
}
function scheduleView() {
 if(state.user.role==='customer')return customerScheduleView();
 const techs=state.users.filter(u=>u.role==='technician'&&u.active);
 const list=state.appointments.filter(a=>localDate(new Date(a.start))===scheduleDate&&(!scheduleTech||a.technician===scheduleTech));
 const canManage=staffManager();
 return `<p class="sub">Book service, assign technicians, and keep the day moving. Times shown in ${esc(Intl.DateTimeFormat().resolvedOptions().timeZone)}.</p><div class="toolbar"><label>Day<input type="date" value="${esc(scheduleDate)}" onchange="scheduleDate=this.value;render()"></label><label>Technician<select onchange="scheduleTech=this.value;render()"><option value="">All technicians</option>${techs.map(u=>`<option value="${u.id}" ${scheduleTech===u.id?'selected':''}>${esc(u.name)}</option>`).join('')}</select></label>${canManage?'<button onclick="appointmentForm()">+ Book appointment</button>':''}<button class="alt" onclick="call('read')">Refresh</button></div><div class="cards"><div class="card">Appointments<strong>${list.length}</strong></div><div class="card">Active technicians<strong>${techs.length}</strong></div><div class="card">Scheduled hours<strong>${(list.filter(a=>a.status!=='Cancelled').reduce((n,a)=>n+(new Date(a.end)-new Date(a.start))/3600000,0)).toFixed(1)}</strong></div></div><h2>Daily schedule</h2>`+
 table(['Time','Service / vehicle','Technician','Status','Actions'],list.map(a=>{
  const open=!['Completed','Cancelled'].includes(a.status),mine=canManage||a.technician===state.user.id;
  return `<tr><td>${esc(new Date(a.start).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}))} – ${esc(new Date(a.end).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}))}</td><td><b>${esc(a.title)}</b><small>${esc(vehicle(a.vehicle).name)} · ${esc(customer(vehicle(a.vehicle).customer).name)}</small>${a.notes?`<small>${esc(a.notes)}</small>`:''}</td><td>${esc(state.users.find(u=>u.id===a.technician)?.name)}</td><td>${tag(a.status)}</td><td>${open&&canManage?`<button class="rowbtn alt" onclick="appointmentForm('${a.id}')">Reschedule</button> `:''}${open&&mine?['Checked in','Completed',...(canManage?['Cancelled']:[])].filter(s=>s!==a.status).map(s=>`<button class="rowbtn alt" onclick="call('appointmentStatus',{id:'${a.id}',status:'${s}'})">${s==='Cancelled'?'Cancel':s==='Checked in'?'Check in':'Complete'}</button>`).join(' '):''}</td></tr>`;
 }));
}
function appointmentForm(id) {
 const techs=state.users.filter(u=>u.role==='technician'&&u.active);
 if(!techs.length)return notify('Add an active technician in Team before booking.',true);
 if(!state.vehicles.length)return notify('Add a customer and vehicle before booking.',true);
 const a=state.appointments.find(a=>a.id===id);
 const localInput=s=>{const d=new Date(s);return localDate(d)+'T'+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');};
 show(`<h2>${a?'Reschedule':'Book'} appointment</h2><form onsubmit="saveAppointment(event,'${id||''}')">${select('Vehicle','vehicle',opts(state.vehicles,v=>v.name+' — '+customer(v.customer).name))}${select('Technician','technician',opts(techs,u=>u.name))}${field('Service','title','text',a?.title||'')}${field('Start','start','datetime-local',a?localInput(a.start):scheduleDate+'T09:00')}${field('End (up to eight hours)','end','datetime-local',a?localInput(a.end):scheduleDate+'T10:00')}<label>Notes<textarea name="notes" maxlength="1500">${esc(a?.notes||'')}</textarea></label><div class="actions"><button type="button" class="alt" onclick="closeModal()">Cancel</button><button>Save appointment</button></div></form>`);
 if(a) {const f=$('modalBody').querySelector('form');f.elements.vehicle.value=a.vehicle;f.elements.technician.value=a.technician;}
}
function saveAppointment(e,id){e.preventDefault();const r=Object.fromEntries(new FormData(e.target));r.start=new Date(r.start).toISOString();r.end=new Date(r.end).toISOString();call('appointment',{id,record:r},()=>{closeModal();scheduleDate=localDate(new Date(r.start));render();notify('Appointment saved.');});}
function reportsView() {
 let h=`<p class="sub">Completed work by completion date (UTC). Pipeline and stock show the current garage.</p><form class="toolbar" onsubmit="loadReports(event)"><label>From<input name="from" type="date" value="${esc(reportRange.from)}" required></label><label>Through<input name="to" type="date" value="${esc(reportRange.to)}" required></label><button>Run report</button>${reportData?'<button type="button" class="alt" onclick="exportReport()">Export report CSV</button>':''}</form>`;
 if(!reportData)return h+'<div class="empty card">Choose a date range and run your report.</div>';
 const r=reportData,s=r.summary,max=Math.max(1,...r.monthly.map(m=>m.revenue));
 h+='<div class="cards">'+[['Completed revenue',money(s.revenue)],['Completed orders',s.count],['Average order',money(s.average)],['Parts / labor',money(s.parts)+' / '+money(s.labor)]].map(([l,v])=>`<div class="card">${l}<strong>${v}</strong></div>`).join('')+'</div><h2>Monthly revenue</h2><div class="card">'+(r.monthly.map(m=>`<div class="chart-row"><span>${esc(m.month)}</span><meter min="0" max="${max}" value="${m.revenue}" aria-label="Revenue for ${esc(m.month)}"></meter><b>${money(m.revenue)}</b></div>`).join('')||'<p>No completed orders in this period.</p>')+'</div><div class="split"><div><h2>Top customers</h2>'+table(['Customer','Jobs','Revenue'],r.customers.map(c=>`<tr><td>${esc(c.name)}</td><td>${c.count}</td><td>${money(c.revenue)}</td></tr>`))+'</div><div><h2>Current work pipeline</h2>'+table(['Status','Jobs','Value'],r.pipeline.map(p=>`<tr><td>${tag(p.status)}</td><td>${p.count}</td><td>${money(p.value)}</td></tr>`))+'</div></div><h2>Inventory to reorder</h2>'+table(['Part','Available','Reorder level','Suggested units'],r.lowStock.map(p=>`<tr><td>${esc(p.name)}</td><td>${p.stock}</td><td>${p.reorder}</td><td>${p.suggested}</td></tr>`))+'<h2>Completed orders in this period</h2>'+table(['Job','Completed (UTC)','Labor','Parts','Total'],r.orders.map(o=>`<tr><td>${esc(o.title)}</td><td>${esc(o.completed_at.slice(0,10))}</td><td>${money(o.labor)}</td><td>${money(o.parts_value)}</td><td>${money(o.total)}</td></tr>`));
 return h;
}
async function loadReports(e){e.preventDefault();const range=Object.fromEntries(new FormData(e.target));try{const result=await request('reports?'+new URLSearchParams(range));Object.assign(reportRange,range);reportData=result;render();notify('Report updated.');}catch(err){notify(err.message,true);}}
function exportReport(){
 const rows=[['Completed work report (UTC)',reportRange.from,reportRange.to],['ID','Service','Completed','Labor','Parts','Total'],...reportData.orders.map(o=>[o.id,o.title,o.completed_at,o.labor,o.parts_value,o.total]),[],['Summary','Value'],['Revenue',reportData.summary.revenue],['Completed orders',reportData.summary.count],['Average order',reportData.summary.average]];
 const csv=rows.map(r=>r.map(v=>'"'+String(v).replace(/^[\s]*[=+@-]/,"'$&").replace(/"/g,'""')+'"').join(',')).join('\r\n');
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download=`Bayline-report-${reportRange.from}-${reportRange.to}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
boot();
