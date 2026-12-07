// Draft parts are staged in memory. The server commits the whole basket atomically.
const partsDrafts = new Map();
let selectedIntakeTemplate = '';
function partsDraft(key) {
  if (!partsDrafts.has(key)) partsDrafts.set(key, { additions: {}, lines: {}, search: '' });
  return partsDrafts.get(key);
}
function basketLines(key) {
  return Object.entries(partsDraft(key).additions).filter(([, q]) => q > 0).map(([part, quantity]) => ({ part, quantity }));
}
function basketValue(key) {
  return basketLines(key).reduce((sum, l) => sum + l.quantity * (state.parts.find(p => p.id === l.part)?.price || 0), 0);
}
function catalogResults(key) {
  const draft = partsDraft(key), needle = draft.search.toLowerCase();
  const parts = state.parts.filter(p => `${p.name} ${p.sku} ${p.bin}`.toLowerCase().includes(needle));
  return parts.map(p => {
    const quantity = draft.additions[p.id] || 0;
    return `<article class="part-option ${quantity ? 'in-basket' : ''}"><div class="part-option-icon">${icon('box')}</div><div class="part-option-copy"><b>${esc(p.name)}</b><small>${esc(p.sku)} · Bin ${esc(p.bin)} · ${p.stock} available</small><strong>${money(p.price)} <span>/ unit</span></strong></div><div class="part-stepper"><button type="button" class="alt" aria-label="Remove one ${esc(p.name)} from basket" onclick="changeBasket('${key}','${p.id}',${quantity - 1})" ${quantity < 1 ? 'disabled' : ''}>−</button><input type="number" aria-label="Basket quantity for ${esc(p.name)}" min="0" max="${p.stock}" step="1" value="${quantity}" onchange="changeBasket('${key}','${p.id}',this.value)"><button type="button" class="alt" aria-label="Add one ${esc(p.name)} to basket" onclick="changeBasket('${key}','${p.id}',${quantity + 1})" ${quantity >= p.stock ? 'disabled' : ''}>+</button></div></article>`;
  }).join('') || '<div class="empty-state"><p>No parts match. Try a part name, SKU, or bin.</p></div>';
}
function partsPicker(key) {
  return `<div class="parts-picker"><label class="parts-search">${icon('box')}<input type="search" placeholder="Find parts by name, SKU, or bin…" aria-label="Search available parts" value="${esc(partsDraft(key).search)}" onkeydown="if(event.key==='Enter')event.preventDefault()" oninput="searchParts('${key}',this.value)"></label><div id="partResults" class="part-results">${catalogResults(key)}</div></div>`;
}
function searchParts(key, search) {
  partsDraft(key).search = search;
  $('partResults').innerHTML = catalogResults(key);
}
function changeBasket(key, partId, value) {
  const part = state.parts.find(p => p.id === partId), quantity = Number(value);
  if (!part || !Number.isInteger(quantity) || quantity < 0 || quantity > part.stock) {
    notify(`Choose a whole-number quantity between 0 and ${part?.stock || 0}.`, true);
  } else if (quantity) partsDraft(key).additions[partId] = quantity;
  else delete partsDraft(key).additions[partId];
  if ($('partResults')) $('partResults').innerHTML = catalogResults(key);
  updatePartsSummary(key);
}
function pendingBasket(key) {
  return basketLines(key).map(l => {
    const p = state.parts.find(p => p.id === l.part);
    return `<div class="basket-line"><span>${esc(p.name)}<small>${l.quantity} × ${money(p.price)}</small></span><b>${money(l.quantity * p.price)}</b><button type="button" class="text-button" aria-label="Remove ${esc(p.name)} from basket" onclick="changeBasket('${key}','${p.id}',0)">×</button></div>`;
  }).join('');
}
function projectedTotal(o) {
  const draft = partsDraft(o.id);
  return Number(o.labor) + (o.lines || []).reduce((sum, l) => sum + (draft.lines[l.id]?.quantity ?? l.quantity) * l.price, 0) + basketValue(o.id);
}
function hasPartsChanges(o) { return basketLines(o.id).length > 0 || Object.keys(partsDraft(o.id).lines).length > 0; }
function updatePartsSummary(key) {
  if (key === 'intake') return updateIntakeSummary();
  const o = state.orders.find(o => o.id === key), summary = $('partsSelectionSummary');
  if (o && summary) summary.innerHTML = reservationSummary(o);
}
function stageReservation(orderId, lineId, value) {
  const o = state.orders.find(o => o.id === orderId), line = o.lines.find(l => String(l.id) === String(lineId));
  const quantity = Number(value);
  if (String(value).trim() === '' || !Number.isInteger(quantity) || quantity < 0) return notify('Enter a nonnegative whole number. Use 0 to return all units.', true);
  const draft = partsDraft(orderId);
  if (quantity === line.quantity) delete draft.lines[line.id];
  else draft.lines[line.id] = { id: line.id, quantity, expected_quantity: line.quantity };
  const amount = $('reservationAmount-' + line.id); if (amount) amount.textContent = money(quantity * line.price);
  updatePartsSummary(orderId);
}
function returnReservation(orderId, lineId) {
  stageReservation(orderId, lineId, 0);
  detail(orderId, 'estimate');
}
function reservationSummary(o) {
  const draft = partsDraft(o.id), changed = hasPartsChanges(o);
  const returns = Object.values(draft.lines).map(l => {
    const line = o.lines.find(x => x.id === l.id);
    return `<div class="basket-line"><span>${esc(line.name)}<small>${line.quantity} → ${l.quantity} reserved${l.quantity < line.quantity ? ' · stock returned on save' : ''}</small></span><b>${money(l.quantity * line.price)}</b></div>`;
  }).join('');
  return `<div class="selection-summary"><div><p class="eyebrow">${changed ? 'UNSAVED PARTS CHANGES' : 'YOUR PARTS BASKET'}</p>${returns}${pendingBasket(o.id) || (!returns ? '<p class="sub">Use + to add parts, or adjust an existing reservation above.</p>' : '')}<div class="basket-total"><span>Estimate after changes</span><strong>${money(projectedTotal(o))}</strong></div><p class="fine-print">Save once to reserve the basket and return reduced quantities. Changes to the total require fresh approval.</p></div><div class="basket-actions"><button type="button" onclick="savePartsBasket('${o.id}')" ${changed ? '' : 'disabled'}>${icon('check')}Save parts changes</button>${changed ? `<button type="button" class="alt" onclick="discardPartsChanges('${o.id}')">Discard changes</button>` : ''}</div></div>`;
}
function partsEstimateView(o) {
  const editable = canRepair(o) && !closed(o) && o.status !== 'Ready for pickup';
  const approval = !closed(o) && (staffManager() || state.user.role === 'customer');
  const draft = partsDraft(o.id), pending = hasPartsChanges(o);
  let h = `<div class="estimate-heading"><div><p class="eyebrow">LABOR, PARTS & CUSTOMER APPROVAL</p><h3>One clear service estimate</h3></div><div class="estimate-total"><small>Current saved estimate</small><strong>${money(total(o))}</strong></div></div>`;
  h += table(['Description', 'Reserved quantity', 'Unit price', 'Amount', ''], [
    `<tr><td>Labor · ${esc(o.title)}</td><td>1</td><td>${money(o.labor)}</td><td>${money(o.labor)}</td><td></td></tr>`,
    ...(o.lines || []).map(l => {
      const quantity = draft.lines[l.id]?.quantity ?? l.quantity;
      return `<tr class="${quantity === 0 ? 'returning-line' : ''}"><td>${esc(l.name)}${quantity !== l.quantity ? '<small>Unsaved change</small>' : ''}</td><td>${editable ? `<input class="reservation-quantity" aria-label="Reserved quantity for ${esc(l.name)}" type="number" min="0" step="1" value="${quantity}" onchange="stageReservation('${o.id}','${l.id}',this.value)">` : l.quantity}</td><td>${money(l.price)}</td><td id="reservationAmount-${l.id}">${money(quantity * l.price)}</td><td>${editable ? `<button type="button" class="text-button" onclick="returnReservation('${o.id}','${l.id}')">${quantity === 0 ? 'Returning on save' : 'Return to stock'}</button>` : ''}</td></tr>`;
    }),
  ]);
  if (editable) h += `<section class="panel repair-panel parts-workspace"><div class="section-heading"><div><h3>Add or adjust parts</h3><p class="sub">Build the basket first. Save everything in one step.</p></div><span class="tag">Available inventory</span></div>${partsPicker(o.id)}<div id="partsSelectionSummary">${reservationSummary(o)}</div></section>`;
  if (o.status === 'Ready for pickup' && canRepair(o)) h += `<div class="board-note">${icon('check')}<p>This vehicle is ready for pickup. Return it to the repair stage before changing parts.</p><button class="alt" onclick="progressOrder('${o.id}','In progress')">Return to repair</button></div>`;
  h += `<div class="approval-box"><div>${icon(o.approval === 'Approved' ? 'check' : 'clock')}<h3>${esc(o.approval || 'Pending')} approval</h3><p>${pending ? 'Save or discard the parts changes above before recording an approval.' : `Approval covers the current ${money(total(o))} estimate. ${staffManager() ? 'Only record a decision confirmed by the customer.' : 'Review the listed labor and parts before deciding.'}`}</p></div>${approval ? `<div class="actions"><button onclick="approveEstimate('${o.id}','Approved')" ${pending ? 'disabled' : ''}>Approve ${money(total(o))}</button><button class="alt" onclick="approveEstimate('${o.id}','Declined')" ${pending ? 'disabled' : ''}>Decline estimate</button></div>` : ''}</div><p class="fine-print">Listed labor and parts only. Taxes and payments are not tracked in this course project.</p>`;
  return h;
}
function savePartsBasket(id) {
  const draft = partsDraft(id);
  const scroll = $('modal').scrollTop;
  call('saveParts', { id, lines: Object.values(draft.lines), additions: basketLines(id) }, () => {
    partsDrafts.delete(id); detail(id, 'estimate'); $('modal').scrollTop = scroll;
    notify('Parts saved. Inventory and estimate updated together.');
  });
}
function discardPartsChanges(id) { partsDrafts.delete(id); detail(id, 'estimate'); }
function refreshRepair(id) { return repairAction('read', {}, id, repairTab); }

function mechanicOptions() {
  return state.users.filter(u => u.role === 'technician' && u.active).map(u => {
    const load = state.orders.filter(o => o.technician === u.id && !closed(o)).length;
    return `<option value="${u.id}">${esc(u.name)} · ${load} active ${load === 1 ? 'repair' : 'repairs'}</option>`;
  }).join('');
}
function quickMechanicForm(o) {
  return `<form class="quick-assign" onsubmit="quickAssign(event,'${o.id}')"><label>Assign or change mechanic<select name="technician" required><option value="">Choose a mechanic</option>${state.users.filter(u => u.role === 'technician' && u.active).map(u => `<option value="${u.id}" ${u.id === o.technician ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select></label><button class="alt">Save assignment</button></form>`;
}
function quickAssign(e, id) { e.preventDefault(); repairAction('assignMechanic', { id, technician: new FormData(e.target).get('technician') }, id); }
function orderIntake() {
  if (!state.vehicles.length) return notify('Add a customer and vehicle first, then create their repair.', true);
  partsDrafts.delete('intake'); selectedIntakeTemplate = '';
  show(`<div class="intake-workspace"><div class="repair-header"><div><p class="eyebrow">SERVICE INTAKE / NEW REPAIR</p><h2>From concern to work order.</h2><p>Plan the repair, assign a mechanic, and reserve parts in one place.</p></div><button class="icon-button" aria-label="Close intake" onclick="closeModal()">×</button></div><form id="intakeForm" onsubmit="createRepair(event)"><div class="intake-columns"><div><section class="intake-section"><h3><span>01</span>Vehicle & service</h3>${select('Vehicle and customer', 'vehicle', opts(state.vehicles, v => v.name + ' · ' + customer(v.customer).name))}<label>Start from a service template<select onchange="applyIntakeTemplate(this.value)"><option value="">Custom service</option>${serviceTemplates.map((s, i) => `<option value="${i}">${esc(s.title)} · labor ${money(s.labor)}</option>`).join('')}</select></label>${field('Service / customer concern', 'title')}<label>Service notes<textarea name="notes" maxlength="1500" placeholder="Symptoms, customer requests, or diagnostic details…"></textarea></label></section><section class="intake-section"><h3><span>02</span>Assign & plan</h3><div class="fields">${optionalSelect('Assigned mechanic', 'technician', '<option value="">Assign later</option>' + mechanicOptions())}${select('Priority', 'priority', '<option>Normal</option><option>High</option><option>Urgent</option>')}${field('Target completion', 'due', 'date', localDate(new Date()))}${field('Labor estimate ($)', 'labor', 'number', 0, 'min="0" step="0.01" oninput="updateIntakeSummary()"')}</div></section><section class="intake-section"><div class="section-heading"><h3><span>03</span>Parts basket <small>optional</small></h3><button type="button" id="addServiceKit" class="alt" onclick="addSuggestedParts()" disabled>Add suggested parts</button></div><p class="sub">Choose quantities now. Stock is reserved only when you create the order.</p>${partsPicker('intake')}</section></div><aside class="intake-sidebar"><div id="intakeSummary"></div></aside></div><div class="intake-footer"><span>${icon('check')}Order, checklist, and selected parts are saved together.</span><button type="button" class="alt" onclick="closeModal()">Cancel</button><button>${icon('plus')}Create work order</button></div></form></div>`);
  $('modal').classList?.add('wide-dialog');
  updateIntakeSummary();
}
function applyIntakeTemplate(value) {
  selectedIntakeTemplate = value;
  applyServiceTemplate(value);
  if ($('addServiceKit')) $('addServiceKit').disabled = value === '' || ![0, 1].includes(Number(value));
  updateIntakeSummary();
}
function addSuggestedParts() {
  const kits = {
    0: [{ part: 'P-001', name: 'Engine oil filter', quantity: 1 }, { part: 'P-005', name: 'Engine oil (5 quarts)', quantity: 5 }],
    1: [{ part: 'P-002', name: 'Front brake pads', quantity: 1 }, { part: 'P-003', name: 'DOT 4 brake fluid', quantity: 1 }],
  };
  const missing = [];
  for (const l of kits[selectedIntakeTemplate] || []) {
    const part = state.parts.find(p => p.id === l.part);
    if (!part || part.stock < l.quantity) { missing.push(part?.name || l.name); continue; }
    partsDraft('intake').additions[l.part] = Math.max(partsDraft('intake').additions[l.part] || 0, l.quantity);
  }
  $('partResults').innerHTML = catalogResults('intake'); updateIntakeSummary();
  notify(missing.length ? 'Available suggested parts added. Check unavailable items: ' + missing.join(', ') : 'Suggested parts added to your basket.');
}
function updateIntakeSummary() {
  const container = $('intakeSummary'); if (!container) return;
  const form = $('modalBody').querySelector('form');
  const labor = Number(form?.elements?.labor?.value) || 0;
  container.innerHTML = `<div class="intake-summary"><p class="eyebrow">BEFORE YOU SAVE</p><h3>The repair at a glance.</h3>${pendingBasket('intake') || '<div class="basket-empty">No parts selected yet.<br>You can also reserve them later.</div>'}<dl><div><dt>Labor estimate</dt><dd>${money(labor)}</dd></div><div><dt>Selected parts</dt><dd>${money(basketValue('intake'))}</dd></div></dl><div class="basket-total"><span>Starting estimate</span><strong>${money(labor + basketValue('intake'))}</strong></div><div class="intake-explainer">${icon('clipboard')}<p>We’ll create the repair and its fulfillment checklist, then open the saved estimate for you.</p></div><p class="fine-print">The estimate starts as Pending approval. Customer approval is required before repair work begins.</p></div>`;
}
function createRepair(e) {
  e.preventDefault();
  const ids = new Set(state.orders.map(o => o.id));
  const record = { ...Object.fromEntries(new FormData(e.target)), parts: basketLines('intake') };
  call('add', { kind: 'order', record }, () => {
    partsDrafts.delete('intake'); page = 'Work orders'; query = ''; orderStatusFilter = 'All'; render();
    const order = state.orders.find(o => !ids.has(o.id));
    if (order) detail(order.id, 'estimate');
    notify('Work order created and selected parts reserved. Review the estimate below.');
  });
}
function repairReadiness(o) {
  const missing = [];
  if (hasPartsChanges(o)) missing.push({ label: 'Save or discard your parts basket', action: `detail('${o.id}','estimate')` });
  if (!mechanic(o)?.active) missing.push({ label: 'Assign an active mechanic', action: `editOrder('${o.id}')` });
  if (o.approval !== 'Approved' || o.approved_total !== Math.round(total(o) * 100) / 100) missing.push({ label: 'Review and approve the current estimate', action: `detail('${o.id}','estimate')` });
  if (o.status !== 'Queued' && (o.tasks || []).some(t => !t.done)) missing.push({ label: 'Complete the remaining checklist items', action: "document.getElementById('repairChecklist')?.scrollIntoView({behavior:'smooth',block:'start'})" });
  return missing;
}
function guidedNextStep(o, editable) {
  if (closed(o)) return nextStepCard(o, editable);
  const next = { Queued: ['In progress', 'Start repair'], 'In progress': ['Ready for pickup', 'Mark ready for pickup'], 'Ready for pickup': ['Completed', 'Complete pickup'] }[o.status];
  const missing = repairReadiness(o);
  const allowed = editable && (next[0] !== 'Completed' || staffManager());
  return `<div class="next-step"><span class="eyebrow">NEXT MILESTONE</span><h3>${next[1]}</h3>${missing.length ? `<p>${state.user.role === 'customer' ? 'Your service team is waiting for:' : 'Before this repair can move forward:'}</p><div class="readiness-list">${missing.map(m => `<${editable ? 'button type="button"' : 'div'} class="readiness-item" ${editable ? `onclick="${m.action}"` : ''}>${icon('clock')}<span>${m.label}</span>${editable ? icon('arrow') : ''}</${editable ? 'button' : 'div'}>`).join('')}</div>` : `<p>${o.status === 'Ready for pickup' ? 'Everything is ready. Record the handoff once the customer collects their vehicle.' : 'All requirements met. Move this repair to its next stage.'}</p>`}${allowed ? `<button onclick="progressOrder('${o.id}','${next[0]}')" ${missing.length ? 'disabled' : ''}>${next[1]} ${icon('arrow')}</button>` : ''}${o.status === 'Ready for pickup' && editable ? `<button class="alt rework-button" onclick="progressOrder('${o.id}','In progress')">Return to repair</button>` : ''}${staffManager() ? `<button class="text-button danger-text" onclick="cancelOrder('${o.id}')">Cancel repair</button>` : ''}</div>`;
}
