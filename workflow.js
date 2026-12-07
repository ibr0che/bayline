// Shared workshop and customer-portal screens. All data changes go through the API.
const navIcons = {
  Overview: 'grid', 'Work orders': 'clipboard', Fulfillment: 'columns', Messages: 'chat',
  Customers: 'users', Vehicles: 'car', 'Parts & inventory': 'box', Reports: 'chart',
  Scheduling: 'calendar', Team: 'users', 'Field guide': 'book',
};
const iconPaths = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  clipboard: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 3h6v4H9zM9 12h6M9 16h4"/>',
  columns: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 4v16"/>',
  chat: '<path d="M21 11a8 8 0 0 1-8 8H7l-5 3 2-6a8 8 0 1 1 17-5Z"/><path d="M8 10h8M8 14h5"/>',
  users: '<circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6M18 15a5 5 0 0 1 3 5"/>',
  car: '<path d="m4 10 2-6h12l2 6M3 10h18v9H3zM5 19v2M19 19v2M6 14h2M16 14h2"/>',
  box: '<path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10M7 4l10 6"/>',
  chart: '<path d="M4 3v18h17M8 16v-4M13 16V8M18 16V5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 2v6M17 2v6M3 11h18M7 15h3M14 15h3"/>',
  book: '<path d="M12 5C8 2 3 3 3 3v16s5-1 9 2c4-3 9-2 9-2V3s-5-1-9 2Zm0 0v16"/>',
  arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  logout: '<path d="M9 4H4v16h5M12 12h9m-4-4 4 4-4 4"/>',
  plus: '<path d="M12 4v16M4 12h16"/>',
};
function icon(name) { return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconPaths[name] || iconPaths.grid}</svg>`; }
function initials(name) { return String(name || '').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase(); }
function optionalSelect(label, name, options) { return select(label, name, options).replace(' required>', '>'); }
function roleName(role) { return { owner: 'Garage owner', advisor: 'Service advisor', technician: 'Mechanic', customer: 'Customer portal' }[role] || role; }
function resetSessionUI() {
  if ($('modal').open) closeModal();
  $('modalBody').innerHTML = '';
  for (const key of Object.keys(messageDrafts)) delete messageDrafts[key];
  partsDrafts.clear();
  selectedThread = ''; currentOrderId = ''; orderStatusFilter = 'All';
}
function staffManager() { return ['owner', 'advisor'].includes(state.user.role); }
function customerPhone(c) {
  const phone = String(c?.phone || '').trim();
  if (!phone) return 'No phone recorded';
  const dial = phone.replace(/[\s().-]/g, '');
  return /^\+?\d{7,15}$/.test(dial) ? `<a href="tel:${dial}">${esc(phone)}</a>` : esc(phone);
}
function repairCustomerContact(o) {
  if (state.user.role === 'customer') return '';
  return `<div><dt>Customer phone</dt><dd>${customerPhone(customer(vehicle(o.vehicle).customer))}</dd></div>`;
}
function mechanic(o) { return state.users.find(u => u.id === o.technician); }
function jobCode(o) { return o.id.startsWith('WO-') ? o.id : 'WO-' + o.id.slice(0, 8).toUpperCase(); }
function canRepair(o) { return staffManager() || state.user.role === 'technician' && o.technician === state.user.id; }
function canChat(o) { return staffManager() || state.user.role === 'customer' || o.technician === state.user.id; }
function threadMessages(id) { return (state.messages || []).filter(m => m.order_id === id); }
function unreadFor(id) {
  const last = (state.reads || []).find(r => r.order_id === id)?.last_read || 0;
  return threadMessages(id).filter(m => m.sender !== state.user.id && m.id > last).length;
}
function unreadCount() { return state.orders.reduce((n, o) => n + unreadFor(o.id), 0); }
function dateLabel(value) { return value ? new Date(value).toLocaleDateString([], { month: 'short', day: 'numeric' }) : '—'; }
function timestamp(value) { return new Date(value).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); }
function heading(kicker, title, subtitle, actions = '') {
  return `<div class="page-heading"><div><p class="eyebrow">${kicker}</p><h1>${title}</h1><p class="page-description">${subtitle}</p></div>${actions ? `<div class="heading-actions">${actions}</div>` : ''}</div>`;
}
function metric(label, value, note, glyph = 'chart') {
  return `<div class="metric"><div class="metric-label">${label}<span>${icon(glyph)}</span></div><strong>${value}</strong><small>${note}</small></div>`;
}
function statusPill(status) { return `<span class="status-pill status-${status.toLowerCase().replaceAll(' ', '-')}"><i></i>${esc(status)}</span>`; }
function priorityPill(priority) { return `<span class="priority priority-${(priority || 'Normal').toLowerCase()}">${esc(priority || 'Normal')}</span>`; }
function emptyState(title, copy, glyph = 'clipboard') {
  return `<div class="empty-state"><span>${icon(glyph)}</span><h3>${title}</h3><p>${copy}</p></div>`;
}
const serviceTemplates = [
  { title: 'Oil & filter service', labor: 65, notes: 'Change engine oil and filter. Check fluid levels and tire pressures. Add the required parts to the estimate.' },
  { title: 'Brake inspection & service', labor: 180, notes: 'Inspect pads, rotors, brake fluid, and braking performance. Confirm required parts before approving the estimate.' },
  { title: 'Diagnostic inspection', labor: 150, notes: 'Document the concern, retrieve fault codes, and inspect relevant systems. Share findings with the customer before additional work.' },
  { title: 'Vehicle health inspection', labor: 95, notes: 'Inspect tires, lights, fluids, belts, and visible safety items. Record findings and aftercare recommendations.' },
];
function applyServiceTemplate(value) {
  if (value === '') return;
  const service = serviceTemplates[Number(value)], form = $('modalBody').querySelector('form');
  if (service && form) for (const key of ['title', 'labor', 'notes']) form.elements[key].value = service[key];
}
function orderCard(o, compact = false) {
  const tech = mechanic(o), tasks = o.tasks || [], done = tasks.filter(t => t.done).length;
  return `<button class="job-card ${compact ? 'compact' : ''}" onclick="detail('${o.id}')">
    <div class="job-top"><span class="record-code">${esc(jobCode(o))}</span>${priorityPill(o.priority)}</div>
    <h3>${esc(o.title)}</h3><p>${esc(vehicle(o.vehicle).name)}</p>
    ${compact ? '' : `<div class="job-progress"><span style="width:${tasks.length ? done / tasks.length * 100 : 0}%"></span></div><div class="job-caption"><span>${done}/${tasks.length} checklist items</span><b>${money(total(o))}</b></div>`}
    <div class="job-bottom"><span class="person-mini"><span class="avatar small-avatar">${esc(tech ? initials(tech.name) : '?')}</span>${esc(tech?.name || 'Unassigned')}</span><span>${icon('clock')}${esc(dateLabel(o.due + 'T12:00:00'))}</span></div>
  </button>`;
}
function dashboardView() {
  const portal = state.user.role === 'customer', active = state.orders.filter(o => !closed(o));
  const today = localDate(new Date()), first = esc(state.user.name.split(' ')[0]);
  const upcoming = state.appointments.filter(a => !['Cancelled', 'Completed'].includes(a.status) && a.end >= new Date().toISOString()).slice(0, 4);
  const action = staffManager() ? `<button onclick="openForm('order')">${icon('plus')}New work order</button>` : `<button onclick="go('Messages')">${icon('chat')}Open messages</button>`;
  let h = heading(portal ? 'YOUR SERVICE, CONNECTED' : 'NORTH PARK GARAGE / OPERATIONS', `Good to see you, ${first}.`, portal ? 'Your vehicle, your mechanic, and every update in one place.' : 'A clear view of the workshop. A smoother day ahead.', action);
  h += `<div class="workspace-banner"><div><span class="eyebrow">${portal ? 'PEACE OF MIND, BUILT IN' : 'THE WORKSHOP AT A GLANCE'}</span><h2>${portal ? 'A little clarity.<br>A lot more confidence.' : 'Good service starts<br>with everything in order.'}</h2><p>${portal ? 'Follow your repair, review your estimate, and talk directly with the person working on your vehicle.' : `${active.length} active repairs. ${active.filter(o => !o.technician).length} awaiting assignment. Keep every vehicle moving toward its next mile.`}</p><button class="banner-link" onclick="go('${portal ? 'Work orders' : 'Fulfillment'}')">${portal ? 'View my repairs' : 'Open fulfillment board'} ${icon('arrow')}</button></div><div class="banner-art" aria-hidden="true">${icon('car')}<span>CARE IN EVERY MILE</span><div class="art-line"></div><b>BAYLINE / SERVICE DEPT.</b></div></div>`;
  h += '<div class="metrics">' + metric('Active repairs', active.length, portal ? 'Being cared for by your team' : 'Across the workshop', 'clipboard') + metric('Ready for pickup', state.orders.filter(o => o.status === 'Ready for pickup').length, 'Final checks complete', 'check') + metric(portal ? 'Unread messages' : 'Awaiting approval', portal ? unreadCount() : active.filter(o => o.approval !== 'Approved').length, portal ? 'From your service team' : 'Customer decisions needed', 'chat') + metric(portal ? 'Your vehicles' : 'Due today', portal ? state.vehicles.length : active.filter(o => o.due === today).length, portal ? 'Service history in one place' : 'Open repairs due today', portal ? 'car' : 'calendar') + '</div>';
  h += `<div class="dashboard-grid"><section><div class="section-heading"><h2>${portal ? 'Your repairs' : 'On the workbench'}</h2><button class="text-button" onclick="go('Work orders')">View all ${icon('arrow')}</button></div><div class="job-grid">${active.slice(0, 4).map(o => orderCard(o)).join('') || emptyState('All caught up', portal ? 'Your active repairs will appear here.' : 'Create a work order to begin a new repair.')}</div></section><section><div class="section-heading"><h2>Coming up</h2><button class="text-button" onclick="go('Scheduling')">Schedule ${icon('arrow')}</button></div><div class="panel upcoming-list">${upcoming.map(a => `<div class="upcoming-item"><span class="date-square">${new Date(a.start).toLocaleDateString([], { month: 'short' })}<b>${new Date(a.start).getDate()}</b></span><div><h3>${esc(a.title)}</h3><p>${esc(vehicle(a.vehicle).name)}</p><small>${timestamp(a.start)}</small></div></div>`).join('') || emptyState('Room in the schedule', portal ? 'Upcoming service appointments appear here.' : 'Book an appointment to plan the next service.', 'calendar')}</div><div class="help-card">${icon('chat')}<h3>A conversation away.</h3><p>Keep questions and repair updates with the job they belong to.</p><button class="text-button" onclick="go('Messages')">Go to messages ${icon('arrow')}</button></div></section></div>`;
  if (!portal) h += `<section class="activity-section"><div class="section-heading"><h2>Workshop activity</h2><span class="sub">Latest team updates</span></div><div class="panel">${state.activity.slice(-5).reverse().map(a => `<div class="activity-row"><span class="activity-dot"></span><p>${esc(a.text)}</p><time>${esc(timestamp(a.at))}</time></div>`).join('') || '<p class="muted-pad">Your team’s updates will appear here.</p>'}</div></section>`;
  return h;
}

let orderStatusFilter = 'All';
function ordersWorkspace() {
  const portal = state.user.role === 'customer';
  const list = filter(state.orders).filter(o => orderStatusFilter === 'All' || o.status === orderStatusFilter);
  return heading(portal ? 'CUSTOMER PORTAL / REPAIRS' : 'SERVICE OPERATIONS', portal ? 'Your repairs, in the loop.' : 'Every repair. One clear view.', portal ? 'Review estimates, follow progress, and connect with your mechanic.' : 'From the first concern to the final handoff.', staffManager() ? `<button onclick="openForm('order')">${icon('plus')}New work order</button>` : '') +
    `<div class="workspace-toolbar"><div class="search-field">${icon('clipboard')}<input aria-label="Search records" placeholder="Search repairs, vehicles, or order numbers…" value="${esc(query)}" oninput="search(this.value)"></div><select aria-label="Filter work orders by status" onchange="orderStatusFilter=this.value;render()">${['All', 'Queued', 'In progress', 'Ready for pickup', 'Completed', 'Cancelled'].map(s => `<option ${s === orderStatusFilter ? 'selected' : ''}>${s}</option>`).join('')}</select><button class="alt" onclick="call('read')">Refresh</button><button class="alt" onclick="exportCsv()">Export CSV</button></div>` +
    `<div class="section-heading"><h2>${portal ? 'Service history' : 'Repair orders'} <span class="count-badge">${list.length}</span></h2><span class="sub">Select a repair to open its workspace</span></div>` +
    (list.length ? table(['Repair / vehicle', 'Customer', 'Assigned mechanic', 'Stage', 'Due', 'Estimate', ''], list.map(o => `<tr><td><button class="table-link" onclick="detail('${o.id}')">${esc(o.title)}</button><small>${esc(jobCode(o))} · ${esc(vehicle(o.vehicle).name)}</small></td><td>${esc(customer(vehicle(o.vehicle).customer).name)}</td><td><span class="person-mini"><span class="avatar small-avatar">${esc(initials(mechanic(o)?.name) || '?')}</span>${esc(mechanic(o)?.name || 'Unassigned')}</span></td><td>${statusPill(o.status)}</td><td>${esc(o.due)}<small>${priorityPill(o.priority)}</small></td><td><b>${money(total(o))}</b><small>${esc(o.approval || 'Pending')} approval</small></td><td><button class="rowbtn alt" onclick="detail('${o.id}')">Open ${icon('arrow')}</button></td></tr>`)) : `<div class="panel">${emptyState('No repairs found', 'Try another search or status filter.')}</div>`);
}
function fulfillmentView() {
  const mine = state.user.role === 'technician';
  const list = state.orders.filter(o => !mine || o.technician === state.user.id);
  return heading('WORKSHOP / FULFILLMENT', 'A smooth path to pickup.', 'Assign the work, follow each stage, and make the final handoff count.', staffManager() ? `<button onclick="openForm('order')">${icon('plus')}New work order</button>` : '') +
    `<div class="board-note">${icon('check')}<p>Before a repair moves forward: assign a mechanic and approve its estimate. Complete the checklist before marking it ready, then record the handoff at pickup.</p></div><div class="fulfillment-board">${['Queued', 'In progress', 'Ready for pickup', 'Completed'].map((s, i) => {
      const jobs = list.filter(o => o.status === s);
      return `<section class="board-column"><div class="board-column-title"><span class="stage-number">0${i + 1}</span><h2>${s}</h2><span class="count-badge">${jobs.length}</span></div><p>${['Assign & approve', 'Repair & inspect', 'Prepare for handoff', 'Collected & fulfilled'][i]}</p><div class="board-jobs">${jobs.map(o => orderCard(o)).join('') || '<div class="board-empty">No repairs in this stage</div>'}</div></section>`;
    }).join('')}</div>`;
}

let currentOrderId = '', repairTab = 'overview';
function detail(id, tab = 'overview') {
  const o = state.orders.find(o => o.id === id);
  if (!o) return notify('This repair is no longer available.', true);
  currentOrderId = id; repairTab = tab;
  const tech = mechanic(o), manager = staffManager(), editable = canRepair(o) && !closed(o);
  const stages = ['Queued', 'In progress', 'Ready for pickup', 'Completed'];
  const stage = stages.indexOf(o.status);
  const header = `<div class="repair-header"><div><p class="eyebrow">${esc(jobCode(o))} / REPAIR WORKSPACE</p><h2>${esc(o.title)}</h2><p>${esc(vehicle(o.vehicle).name)} <span>·</span> ${esc(customer(vehicle(o.vehicle).customer).name)}</p></div><button class="icon-button" onclick="closeModal()" aria-label="Close repair">×</button></div><div class="repair-status">${statusPill(o.status)}${priorityPill(o.priority)}<span>Due ${esc(o.due)}</span></div>`;
  const tabs = `<div class="repair-tabs" role="tablist" aria-label="Repair workspace">${[['overview', 'Overview'], ['estimate', 'Estimate & parts'], ['conversation', 'Conversation'], ['history', 'Timeline'], ['summary', 'Service summary']].map(([t, label]) => `<button role="tab" aria-selected="${t === tab}" class="${t === tab ? 'selected' : ''}" onclick="${t === 'conversation' && canChat(o) ? `openConversation('${id}')` : `detail('${id}','${t}')`}">${label}${t === 'conversation' && unreadFor(id) ? `<b class="unread-count">${unreadFor(id)}</b>` : ''}</button>`).join('')}</div>`;
  let content = '';
  if (tab === 'overview') {
    content = `<div class="repair-stages">${stages.map((s, i) => `<div class="${i <= stage ? 'reached' : ''}"><span>${i < stage ? icon('check') : i + 1}</span><b>${s}</b></div>`).join('')}</div><div class="repair-columns"><div><section class="panel repair-panel"><div class="section-heading"><h3>Service details</h3>${manager && !closed(o) ? `<button class="text-button" onclick="editOrder('${id}')">Edit details</button>` : ''}</div><dl class="service-facts">${repairCustomerContact(o)}<div><dt>Assigned mechanic</dt><dd>${esc(tech?.name || 'Not assigned yet')}</dd></div><div><dt>Estimate approval</dt><dd>${esc(o.approval || 'Pending')} · ${money(total(o))}</dd></div><div><dt>Vehicle plate</dt><dd>${esc(vehicle(o.vehicle).plate)}</dd></div><div><dt>Target completion</dt><dd>${esc(o.due)}</dd></div></dl><h4>Service concerns</h4><p class="preserve-lines">${esc(o.notes || 'No additional concerns recorded.')}</p></section><section id="repairChecklist" class="panel repair-panel"><h3>Fulfillment checklist</h3><p class="sub">Each check is saved with the repair’s timeline.</p><div class="checklist">${(o.tasks || []).map(t => `<label class="checklist-item"><input type="checkbox" ${t.done ? 'checked' : ''} ${editable ? '' : 'disabled'} onchange="repairAction('task',{id:'${t.id}'},'${id}')"><span>${esc(t.label)}</span>${t.done ? '<b>Done</b>' : ''}</label>`).join('')}</div></section></div><aside><div class="mechanic-card"><span class="avatar mechanic-avatar">${esc(tech ? initials(tech.name) : '?')}</span><span class="eyebrow">YOUR ASSIGNED MECHANIC</span><h3>${esc(tech?.name || 'Assignment pending')}</h3><p>${tech ? 'Questions about this repair? Keep the conversation right here.' : 'Your service advisor will assign a mechanic to this repair.'}</p>${staffManager() && !closed(o) ? quickMechanicForm(o) : ''}${tech && canChat(o) ? `<button onclick="openConversation('${id}')">${icon('chat')}Message mechanic</button>` : ''}</div>${guidedNextStep(o, editable)}<div class="panel repair-panel"><h3>Pickup handoff</h3><p class="preserve-lines">${esc(o.handoff || 'Handoff notes will appear here when your service team prepares the vehicle.')}</p>${o.picked_up_at ? `<small>Collected ${timestamp(o.picked_up_at)}</small>` : ''}</div></aside></div>`;
  }
  if (tab === 'estimate') content = partsEstimateView(o);
  if (tab === 'conversation') content = canChat(o) ? conversationPanel(o, true) : emptyState('Assigned conversation', 'Only the customer, assigned mechanic, and service advisors can open this conversation.', 'chat');
  if (tab === 'history') content = `<h3 class="tab-title">A clear record of your repair</h3><div class="repair-timeline">${(o.events || []).slice().reverse().map(e => `<div class="timeline-event"><span></span><div><p>${esc(e.text)}</p><small>${esc(e.actor_name || 'Service team')} · ${timestamp(e.at)}</small></div></div>`).join('') || emptyState('History starts here', 'New updates and milestones will appear as this repair progresses.', 'clock')}</div>`;
  if (tab === 'summary') content = serviceSummary(o);
  const html = `<div class="repair-workspace">${header}<div class="repair-toolbar">${tabs}<button class="text-button repair-refresh" onclick="refreshRepair('${id}')">${icon('clock')}Refresh repair</button></div><div class="repair-tab-content">${content}</div></div>`;
  if ($('modal').open) $('modalBody').innerHTML = html; else show(html);
  $('modal').classList?.add('wide-dialog');
  if (tab === 'conversation') scrollConversation();
}
function nextStepCard(o, editable) {
  if (closed(o)) return `<div class="next-step"><span class="eyebrow">${o.status === 'Completed' ? 'REPAIR FULFILLED' : 'REPAIR CLOSED'}</span><h3>${o.status === 'Completed' ? 'Ready for the road.' : 'Order cancelled.'}</h3><p>${o.status === 'Completed' ? 'Your completed service summary is available for your records.' : 'Reserved inventory has been returned to stock.'}</p><button class="alt" onclick="detail('${o.id}','summary')">View service summary</button></div>`;
  const next = { Queued: ['In progress', 'Start repair'], 'In progress': ['Ready for pickup', 'Mark ready for pickup'], 'Ready for pickup': ['Completed', 'Complete pickup'] }[o.status];
  return `<div class="next-step"><span class="eyebrow">NEXT MILESTONE</span><h3>${esc(next[1])}</h3><p>${o.status === 'Queued' ? 'Assign a mechanic and approve the current estimate to begin.' : o.status === 'In progress' ? 'Finish the checklist and confirm the approved estimate.' : 'Record the handoff once the customer collects their vehicle.'}</p>${editable && (next[0] !== 'Completed' || staffManager()) ? `<button onclick="progressOrder('${o.id}','${next[0]}')">${next[1]} ${icon('arrow')}</button>` : ''}${staffManager() ? `<button class="text-button danger-text" onclick="cancelOrder('${o.id}')">Cancel repair</button>` : ''}</div>`;
}
function editOrder(id) {
  const o = state.orders.find(o => o.id === id);
  $('modalBody').innerHTML = `<div class="edit-order"><p class="eyebrow">${esc(jobCode(o))}</p><h2>Manage this repair</h2><form onsubmit="saveOrderDetails(event,'${id}')"><div class="fields">${optionalSelect('Assigned mechanic', 'technician', '<option value="">Unassigned</option>' + opts(state.users.filter(u => u.role === 'technician' && u.active), u => u.name))}${select('Priority', 'priority', ['Normal', 'High', 'Urgent'].map(p => `<option>${p}</option>`).join(''))}${field('Target completion', 'due', 'date', o.due)}${field('Labor estimate ($)', 'labor', 'number', o.labor, 'min="0" step="0.01"')}</div><label>Service concerns<textarea name="notes" maxlength="1500">${esc(o.notes)}</textarea></label><label>Pickup / handoff notes<textarea name="handoff" maxlength="1500" placeholder="Work performed, care advice, keys and vehicle handover…">${esc(o.handoff)}</textarea></label><div class="actions"><button type="button" class="alt" onclick="detail('${id}')">Back to repair</button><button>Save changes</button></div></form></div>`;
  const form = $('modalBody').querySelector('form');
  form.elements.technician.value = o.technician || ''; form.elements.priority.value = o.priority || 'Normal';
}
function saveOrderDetails(e, id) { e.preventDefault(); repairAction('orderDetails', { id, record: Object.fromEntries(new FormData(e.target)) }, id); }
function repairAction(action, data, id, tab = 'overview') {
  const scroll = $('modal').scrollTop;
  return call(action, data, () => {
    const order = state.orders.find(o => o.id === id);
    if (order && closed(order)) partsDrafts.delete(id);
    detail(id, tab); $('modal').scrollTop = scroll;
  });
}
function approveEstimate(id, approval) {
  const o = state.orders.find(o => o.id === id);
  repairAction('approval', { id, approval, total: Math.round(total(o) * 100) / 100 }, id, 'estimate');
}
function progressOrder(id, status) {
  if (status === 'Completed') {
    const o = state.orders.find(o => o.id === id);
    $('modalBody').innerHTML = `<div class="edit-order"><p class="eyebrow">FINAL HANDOFF / ${esc(jobCode(o))}</p><h2>One last check. Then the road.</h2><p>Complete this step after the customer collects their vehicle. This closes the repair and preserves its service record.</p><form onsubmit="finishPickup(event,'${id}')"><label>Handoff notes<textarea name="handoff" required maxlength="1500" placeholder="Confirm collection, work explained, keys returned, and aftercare advice.">${esc(o.handoff)}</textarea></label><div class="actions"><button type="button" class="alt" onclick="detail('${id}')">Back</button><button>Confirm vehicle collected</button></div></form></div>`;
  } else repairAction('status', { id, status }, id);
}
function finishPickup(e, id) { e.preventDefault(); repairAction('status', { id, status: 'Completed', handoff: new FormData(e.target).get('handoff') }, id); }
function cancelOrder(id) {
  $('modalBody').innerHTML = `<div class="edit-order"><p class="eyebrow">CANCEL REPAIR</p><h2>Close this repair order?</h2><p>The repair will be cancelled and its reserved parts returned to available inventory. The service history and conversation will remain accessible.</p><div class="actions"><button class="alt" onclick="detail('${id}')">Keep repair open</button><button class="danger-button" onclick="repairAction('status',{id:'${id}',status:'Cancelled'},'${id}')">Cancel repair & return stock</button></div></div>`;
}
function serviceSummary(o) {
  return `<div class="summary-actions"><span class="sub">A service record for your files.</span><button class="alt" onclick="window.print()">Print / save as PDF</button></div><article class="service-summary"><div class="summary-brand"><b><img class="brand-mark" src="/images/bayline-mark.svg" width="42" height="42" alt="" />Bayline</b><span>NORTH PARK GARAGE<br>SERVICE ${closed(o) ? 'RECORD' : 'ESTIMATE'}</span></div><div class="summary-title"><div><p class="eyebrow">${esc(jobCode(o))}</p><h2>${esc(o.title)}</h2></div>${statusPill(o.status)}</div><div class="summary-parties"><div><small>PREPARED FOR</small><h3>${esc(customer(vehicle(o.vehicle).customer).name)}</h3><p>${esc(vehicle(o.vehicle).name)}<br>Plate: ${esc(vehicle(o.vehicle).plate)}</p></div><div><small>SERVICE DETAILS</small><p>Mechanic: ${esc(mechanic(o)?.name || 'Unassigned')}<br>Due: ${esc(o.due)}<br>Approval: ${esc(o.approval || 'Pending')}${o.picked_up_at ? '<br>Collected: ' + esc(timestamp(o.picked_up_at)) : ''}</p></div></div>${table(['Service / part', 'Qty', 'Amount'], [`<tr><td>Labor · ${esc(o.title)}</td><td>1</td><td>${money(o.labor)}</td></tr>`, ...(o.lines || []).map(l => `<tr><td>${esc(l.name)}</td><td>${l.quantity}</td><td>${money(l.quantity * l.price)}</td></tr>`)])}<div class="summary-amount"><span>Listed service total</span><strong>${money(total(o))}</strong></div><h3>Service notes</h3><p class="preserve-lines">${esc(o.notes || 'No additional notes.')}</p>${o.handoff ? '<h3>Handoff & aftercare</h3><p class="preserve-lines">' + esc(o.handoff) + '</p>' : ''}<p class="fine-print">${o.status === 'Cancelled' ? 'Cancelled repair. This amount is the historical estimate and is not a balance due. ' : ''}Service record only. Payment collection and tax calculation are not recorded in Bayline.</p><footer>Thank you for trusting us with your next mile.</footer></article>`;
}

let selectedThread = '';
function messagesView() {
  const threads = state.orders.filter(o => o.technician && canChat(o));
  if (!threads.some(o => o.id === selectedThread)) selectedThread = threads[0]?.id || '';
  const selected = threads.find(o => o.id === selectedThread);
  return heading('CONVERSATIONS / SERVICE TEAM', 'Good service is a conversation.', 'Questions, progress updates, and pickup details. All connected to your repair.', '<button class="alt" onclick="refreshMessages()">Refresh messages</button>') +
    `<div class="messaging-layout"><aside class="thread-list"><div class="thread-list-title">Repair conversations <span class="count-badge">${threads.length}</span></div>${threads.map(o => {
      const msgs = threadMessages(o.id), last = msgs.at(-1), unread = unreadFor(o.id);
      return `<button class="thread-item ${o.id === selectedThread ? 'selected' : ''}" onclick="selectThread('${o.id}')"><span class="avatar">${esc(initials(mechanic(o)?.name))}</span><span><b>${esc(o.title)}</b><small>${esc(vehicle(o.vehicle).name)}</small><em>${esc(last ? last.body.slice(0, 60) : 'Start the conversation')}</em></span>${unread ? `<strong class="unread-count">${unread}</strong>` : ''}</button>`;
    }).join('') || '<p class="muted-pad">Conversations become available once a mechanic is assigned to a repair.</p>'}</aside><section class="conversation" aria-label="Repair conversation">${selected ? conversationPanel(selected) : emptyState('Your service team, right here', 'Choose an assigned repair to start a conversation.', 'chat')}</section></div>`;
}
function conversationPanel(o, embedded = false) {
  if (!o.technician) return emptyState('A mechanic will be with you soon', 'Your service advisor must assign a mechanic before messaging is available.', 'chat');
  const msgs = threadMessages(o.id), tech = mechanic(o);
  return `<div class="conversation-header"><span class="avatar">${esc(initials(tech?.name))}</span><div><h3>${esc(tech?.name || 'Assigned mechanic')}</h3><p>${esc(jobCode(o))} · ${esc(o.title)}</p></div><span class="tag">Repair thread</span></div><div class="conversation-notice">${icon('chat')}Visible to this customer, the assigned mechanic, and the service team. Refresh to load new replies.</div><div id="messageStream" class="message-stream ${embedded ? 'embedded-stream' : ''}" role="log" aria-label="Messages">${msgs.map(m => `<div class="message-bubble ${m.sender === state.user.id ? 'mine' : ''}"><div class="bubble-meta"><b>${esc(m.sender_name)}</b><span>${esc(roleName(m.sender_role))}</span></div><p>${esc(m.body)}</p><time>${esc(timestamp(m.at))}</time></div>`).join('') || '<div class="conversation-start"><span>' + icon('chat') + '</span><h3>Start with a hello.</h3><p>Ask a question or share an update about this repair.</p></div>'}</div><form class="message-composer" onsubmit="sendMessage(event,'${o.id}',${embedded})"><label class="sr-only" for="messageDraft">Message your service team</label><textarea id="messageDraft" name="body" placeholder="Write a message about this repair…" maxlength="2000" required oninput="saveDraft('${o.id}',this.value)">${esc(messageDrafts[o.id] || '')}</textarea><div><small>Up to 2,000 characters · Stored with this repair</small><button>${icon('arrow')}Send message</button></div><p id="conversationError" class="composer-error" role="alert"></p></form>`;
}
const messageDrafts = {};
function saveDraft(id, value) { messageDrafts[id] = value; }
async function selectThread(id) {
  selectedThread = id;
  await call('readThread', { id });
  scrollConversation();
}
async function openConversation(id) {
  await call('readThread', { id }, () => detail(id, 'conversation'));
}
async function refreshMessages() { await call('read'); if (selectedThread && unreadFor(selectedThread)) await call('readThread', { id: selectedThread }); scrollConversation(); }
function scrollConversation() { const el = $('messageStream'); if (el) el.scrollTop = el.scrollHeight; }
async function sendMessage(e, id, embedded) {
  e.preventDefault(); if (busy) return;
  const body = new FormData(e.target).get('body');
  const draft = messageDrafts[id] || body;
  busy = true;
  try {
    state = await request('action', { action: 'message', data: { id, body } });
    delete messageDrafts[id]; render();
    if (embedded) detail(id, 'conversation');
    scrollConversation();
  } catch (err) {
    messageDrafts[id] = draft;
    const error = $('conversationError'); if (error) error.textContent = err.message;
    notify(err.message, true);
  } finally { busy = false; }
}
function portalVehicles() {
  return heading('YOUR GARAGE', 'Every vehicle. Every visit.', 'Your vehicles and the service history that stays with them.') + `<div class="vehicle-grid">${state.vehicles.map(v => `<article class="panel vehicle-card"><div class="vehicle-illustration">${icon('car')}</div><span class="eyebrow">${esc(v.plate)}</span><h2>${esc(v.name)}</h2><p>${Number(v.mileage).toLocaleString()} miles recorded</p><h3>Repair history</h3>${state.orders.filter(o => o.vehicle === v.id).map(o => `<button class="vehicle-repair" onclick="detail('${o.id}')"><span>${esc(o.title)}<small>${esc(o.due)}</small></span>${statusPill(o.status)}</button>`).join('') || '<p>No repairs recorded yet.</p>'}</article>`).join('')}</div>`;
}
function guideView() {
  return heading('BAYLINE / FIELD GUIDE', 'A better flow, from day one.', 'Everything your team needs to move a repair from intake to the road.') +
    `<div class="guide-grid">${[
      ['01', 'Start with the vehicle', 'Add the customer and their vehicle, then create a work order with the service concern, due date, labor estimate, and priority.'],
      ['02', 'Bring the right people together', 'An owner creates mechanic and advisor accounts in Team. Customer portal accounts are linked to an existing customer record and show only that customer’s vehicles and repairs.'],
      ['03', 'Assign & agree on the estimate', 'Assign a mechanic, reserve the required parts, and review the estimate. The customer can approve it in their portal, or an advisor can record a confirmed customer decision. Cost changes require fresh approval.'],
      ['04', 'Repair with a clear checklist', 'Start the repair, complete intake, repair, quality, and pickup preparation checks, then mark the vehicle ready. Mechanics update only their assigned jobs.'],
      ['05', 'Keep the conversation connected', 'Open a repair’s Conversation tab or the Messages workspace. The customer, assigned mechanic, owner, and advisors share a saved thread. Refresh messages to check for replies; unread counts track unviewed updates.'],
      ['06', 'Make the final handoff count', 'After the customer collects the vehicle, record handoff and aftercare notes and complete pickup. Print the service summary for their records. Completed orders contribute to date-filtered reports.'],
    ].map(([n, title, copy]) => `<article class="panel guide-card"><span class="guide-number">${n}</span><h2>${title}</h2><p>${copy}</p></article>`).join('')}</div><div class="board-note">${icon('book')}<p>Appointment times use your browser’s local timezone; reports use UTC completion dates. Cancelling a repair returns reserved parts. Bayline records service work and estimates; it does not collect payments.</p></div>`;
}
