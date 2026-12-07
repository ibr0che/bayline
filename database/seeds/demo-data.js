import { randomBytes } from 'node:crypto';
import { hash } from '../store.js';

export const DEMO_OWNER = 'DEMO-OWNER';
export const DEMO_CUSTOMER = 'DEMO-CUSTOMER';
export const demoMechanics = ['Mike Johnson', 'Sarah Davis', 'David Miller', 'Chris Wilson'];

export function seedDemo(store) {
  const { run, get, tx, event, audit } = store;
  run('CREATE TABLE IF NOT EXISTS demo_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
  if (get("SELECT value FROM demo_meta WHERE key='initialized'")) return;
  tx(() => {
    const accounts = [
      { id: DEMO_OWNER, name: 'Jordan Morgan', role: 'owner', email: 'owner@bayline.example' },
      { id: DEMO_CUSTOMER, name: 'Alex Taylor', role: 'customer', email: 'alex@bayline.example' },
      ...demoMechanics.map((name, i) => ({ id: `DEMO-MECHANIC-${i + 1}`, name, role: 'technician', email: `mechanic${i + 1}@bayline.example` })),
    ];
    for (const u of accounts) run('INSERT INTO users(id,name,email,password,role) VALUES(?,?,?,?,?)', u.id, u.name, u.email, hash(randomBytes(32).toString('hex')), u.role);
    run("UPDATE customers SET name='Alex Taylor',email='alex@bayline.example' WHERE id='C-001'");
    run("INSERT INTO customer_accounts VALUES(?,'C-001')", DEMO_CUSTOMER);
    run("INSERT INTO parts VALUES('P-005','Full synthetic engine oil (quart)','OIL-5W30','A-02',36,8,8.5)");
    run("INSERT INTO parts VALUES('P-006','Spark plug','IGN-110','C-01',16,4,12)");
    run("INSERT INTO parts VALUES('P-007','All-season wiper blade','WPR-240','C-03',8,3,22)");
    run("INSERT INTO parts VALUES('P-008','Engine coolant (bottle)','CLT-100','A-04',10,3,19.5)");
    const now = new Date();
    const day = offset => new Date(+now + offset * 86400000).toISOString().slice(0, 10);
    for (let i = 1; i <= 5; i++) {
      const mechanic = `DEMO-MECHANIC-${(i - 1) % 4 + 1}`;
      run('UPDATE orders SET technician=?,due=?,created_at=? WHERE id=?', mechanic, day(i === 4 ? -3 : i - 1), now.toISOString(), `WO-100${i}`);
      event(`WO-100${i}`, DEMO_OWNER, `Assigned ${demoMechanics[(i - 1) % 4]} to this repair.`);
    }
    run("UPDATE orders SET priority='High' WHERE id='WO-1001'");
    run("INSERT INTO order_lines(order_id,part,quantity,price) SELECT 'WO-1001',id,1,price FROM parts WHERE id='P-001'");
    run("INSERT INTO order_lines(order_id,part,quantity,price) SELECT 'WO-1001',id,5,price FROM parts WHERE id='P-005'");
    run("UPDATE parts SET stock=stock-1 WHERE id='P-001'");
    run("UPDATE parts SET stock=stock-5 WHERE id='P-005'");
    run("UPDATE orders SET approval='Approved',approved_total=(SELECT total FROM order_totals WHERE id=orders.id) WHERE status IN ('In progress','Ready for pickup','Completed')");
    run("UPDATE order_tasks SET done=1 WHERE order_id IN ('WO-1003','WO-1004')");
    run("UPDATE order_tasks SET done=1 WHERE order_id='WO-1002' AND label='Vehicle intake & diagnosis'");
    run("UPDATE orders SET completed_at=?,picked_up_at=?,handoff='Vehicle collected. Brake fluid replaced and aftercare explained.' WHERE id='WO-1004'", day(-3) + 'T18:00:00.000Z', day(-3) + 'T18:00:00.000Z');
    event('WO-1001', DEMO_OWNER, 'Oil-service estimate prepared with an oil filter and five quarts of engine oil.');
    for (const [sender, body] of [
      ['DEMO-MECHANIC-1', 'Hi Alex, I’m Mike, your assigned mechanic. Your oil and filter estimate is ready to review. I’ll check the fluid levels and tire pressures too.'],
      [DEMO_CUSTOMER, 'Thanks, Mike! Please let me know if you find anything else during the inspection.'],
    ]) run("INSERT INTO messages(order_id,sender,body,at) VALUES('WO-1001',?,?,?)", sender, body, now.toISOString());
    const start = day(1) + 'T17:00:00.000Z', end = day(1) + 'T18:00:00.000Z';
    run("INSERT INTO appointments(id,vehicle,technician,title,start,end,status,notes) VALUES('DEMO-APPT','V-001','DEMO-MECHANIC-1','Oil & filter service',?,?,'Scheduled','Customer can review their estimate in the portal.')", start, end);
    audit(DEMO_OWNER, 'Demo workshop prepared with four mechanics and connected owner/customer previews.');
    run("INSERT INTO demo_meta VALUES('initialized','1')");
  });
}
