PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS users (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
 password TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('owner','advisor','technician','customer')),
 active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1))
);
CREATE TABLE IF NOT EXISTS sessions (
 token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS customers (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS vehicles (
 id TEXT PRIMARY KEY, customer TEXT NOT NULL REFERENCES customers(id), name TEXT NOT NULL,
 plate TEXT NOT NULL UNIQUE COLLATE NOCASE, mileage INTEGER NOT NULL CHECK(mileage>=0)
);
CREATE TABLE IF NOT EXISTS parts (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, sku TEXT NOT NULL UNIQUE COLLATE NOCASE, bin TEXT NOT NULL,
 stock INTEGER NOT NULL CHECK(stock>=0), reorder INTEGER NOT NULL CHECK(reorder>=0), price REAL NOT NULL CHECK(price>=0)
);
CREATE TABLE IF NOT EXISTS orders (
 id TEXT PRIMARY KEY, vehicle TEXT NOT NULL REFERENCES vehicles(id), title TEXT NOT NULL,
 due TEXT NOT NULL, labor REAL NOT NULL CHECK(labor>=0), notes TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL CHECK(status IN ('Queued','In progress','Ready for pickup','Completed','Cancelled')),
 completed_at TEXT, technician TEXT REFERENCES users(id),
 priority TEXT NOT NULL DEFAULT 'Normal' CHECK(priority IN ('Normal','High','Urgent')),
 approval TEXT NOT NULL DEFAULT 'Pending' CHECK(approval IN ('Pending','Approved','Declined')),
 approved_total REAL, handoff TEXT NOT NULL DEFAULT '', created_at TEXT, picked_up_at TEXT
);
CREATE TABLE IF NOT EXISTS order_lines (
 id INTEGER PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), part TEXT NOT NULL REFERENCES parts(id),
 quantity INTEGER NOT NULL CHECK(quantity>0), price REAL NOT NULL CHECK(price>=0)
);
CREATE TABLE IF NOT EXISTS appointments (
 id TEXT PRIMARY KEY, vehicle TEXT NOT NULL REFERENCES vehicles(id), technician TEXT NOT NULL REFERENCES users(id),
 title TEXT NOT NULL, start TEXT NOT NULL, end TEXT NOT NULL CHECK(end>start),
 status TEXT NOT NULL CHECK(status IN ('Scheduled','Checked in','Completed','Cancelled')), notes TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS activity (
 id TEXT PRIMARY KEY, at TEXT NOT NULL, actor TEXT REFERENCES users(id), text TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS customer_accounts (
 user_id TEXT PRIMARY KEY REFERENCES users(id), customer_id TEXT NOT NULL REFERENCES customers(id)
);
CREATE TABLE IF NOT EXISTS order_tasks (
 id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), label TEXT NOT NULL,
 done INTEGER NOT NULL DEFAULT 0 CHECK(done IN (0,1)), updated_by TEXT REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS order_events (
 id INTEGER PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), actor TEXT REFERENCES users(id),
 at TEXT NOT NULL, text TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
 id INTEGER PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), sender TEXT NOT NULL REFERENCES users(id),
 body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 2000), at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS thread_reads (
 user_id TEXT NOT NULL REFERENCES users(id), order_id TEXT NOT NULL REFERENCES orders(id),
 last_read INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(user_id,order_id)
);
CREATE INDEX IF NOT EXISTS idx_messages_thread ON messages(order_id,id);
CREATE INDEX IF NOT EXISTS idx_events_order ON order_events(order_id,id);
CREATE INDEX IF NOT EXISTS idx_tasks_order ON order_tasks(order_id);
CREATE INDEX IF NOT EXISTS idx_vehicles_customer ON vehicles(customer);
CREATE INDEX IF NOT EXISTS idx_orders_vehicle ON orders(vehicle);
CREATE INDEX IF NOT EXISTS idx_orders_completed ON orders(status,completed_at);
CREATE INDEX IF NOT EXISTS idx_lines_order ON order_lines(order_id);
CREATE INDEX IF NOT EXISTS idx_appointments_tech_time ON appointments(technician,start,end);
CREATE VIEW IF NOT EXISTS order_totals AS
 SELECT o.*, COALESCE((SELECT SUM(l.quantity*l.price) FROM order_lines l WHERE l.order_id=o.id),0) AS parts_value,
 o.labor+COALESCE((SELECT SUM(l.quantity*l.price) FROM order_lines l WHERE l.order_id=o.id),0) AS total
 FROM orders o;
CREATE TRIGGER IF NOT EXISTS appointment_insert_guard BEFORE INSERT ON appointments
BEGIN
 SELECT RAISE(ABORT,'Choose an active technician') WHERE NOT EXISTS
 (SELECT 1 FROM users WHERE id=NEW.technician AND role='technician' AND active=1);
 SELECT RAISE(ABORT,'Appointment conflicts with an existing booking') WHERE NEW.status IN ('Scheduled','Checked in') AND EXISTS
 (SELECT 1 FROM appointments WHERE status IN ('Scheduled','Checked in') AND (technician=NEW.technician OR vehicle=NEW.vehicle) AND start<NEW.end AND end>NEW.start);
END;
CREATE TRIGGER IF NOT EXISTS appointment_update_guard BEFORE UPDATE ON appointments
BEGIN
 SELECT RAISE(ABORT,'Choose an active technician') WHERE NOT EXISTS
 (SELECT 1 FROM users WHERE id=NEW.technician AND role='technician' AND active=1);
 SELECT RAISE(ABORT,'Appointment conflicts with an existing booking') WHERE NEW.status IN ('Scheduled','Checked in') AND EXISTS
 (SELECT 1 FROM appointments WHERE id<>NEW.id AND status IN ('Scheduled','Checked in') AND (technician=NEW.technician OR vehicle=NEW.vehicle) AND start<NEW.end AND end>NEW.start);
END;
