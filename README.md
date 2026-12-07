# Bayline — Garage, organized

Bayline is a database-driven garage management application for the CS-514 final project. It extends the original HTML/CSS/JavaScript prototype with a Node.js API and a shared, persistent SQLite database. It has no third-party runtime dependencies.

## Project structure

```text
backend/            Node.js HTTP server
  server.js         REST API (/api/*), auth & sessions, permissions, SMS alerts, serves frontend/
  demo.js           Side-by-side owner/customer demo runner (npm run demo)
database/           Everything SQLite
  schema.sql        Tables, constraints, triggers and views (DDL)
  store.js          Opens the database, runs migrations, seeds, query helpers, password hashing
  seeds/seed.js     Fictional sample garage records loaded into a new database
  seeds/demo-data.js  Demo accounts and fixtures used by npm run demo and tests
  data/             Local .sqlite files (git-ignored, created automatically)
frontend/           Browser app (plain HTML/CSS/JS, no build step)
  index.html        App shell
  js/               theme.js, workflow.js, parts-flow.js, script.js (views and API calls)
  css/              styles.css, theme.css (light and dark themes)
  images/           Logo, icons and blog images
test/               node --test integration and UI checks
```

## Run locally

1. Install Node.js 24 or newer.
2. In this directory, run `npm start` (use `npm.cmd start` in Windows PowerShell if script execution is restricted).
3. Open **http://localhost:3000**.
4. Create the first owner account. Use a password of at least 12 characters.
5. In **Team**, add a mechanic and a service advisor with separate emails and passwords.
6. To demonstrate the customer experience, create a **Customer portal** account linked to an existing customer record. Open a different browser or private window and sign in with that account.

The database is created automatically at `database/data/bayline.sqlite` with fictional sample customers, vehicles, inventory, and work orders. Accounts start empty; no shared default password is shipped. Existing localStorage records from the earlier prototype are not imported. This app is a single garage shared by its staff, rather than a separate garage for each account.

Run `npm test` (`npm.cmd test` on PowerShell) for integration checks. Tests use isolated in-memory and temporary databases and do not change your garage. Upgrades preserve the existing SQLite records and accounts automatically.

## Side-by-side owner and customer demos

Run **`npm run demo`** (`npm.cmd run demo` in PowerShell), then open both:

| Preview | URL | Signed-in account |
| --- | --- | --- |
| Garage owner | http://localhost:3001 | Jordan Morgan |
| Customer | http://localhost:3002 | Alex Taylor |

No sign-in is needed for these two explicit local previews. They use fixed roles on separate ports, so opening both in the same browser does not replace either account. Both share **`database/data/demo.sqlite`** and leave the regular garage database unchanged. Demo mechanics are **Mike Johnson, Sarah Davis, David Miller, and Chris Wilson**. The fixture includes eight stocked parts, assigned work orders at different stages, an appointment, and a sample repair conversation. Demo data is created only on the first run and persists between restarts.

Try opening **WO-1001 → Estimate & parts** as the owner, changing reserved quantities or adding several parts, then clicking **Save parts changes**. Open the same repair as the customer, click **Refresh repair**, and approve its updated estimate. Refresh the owner repair to see the approval and start the repair. Customers can also message Mike through the repair conversation. New work orders can be created with a mechanic and an initial parts basket in one save.

The demo runner binds to the local loopback interface only and does not enable fixed-role access in `npm start` or the Docker image. Stop both preview servers with Ctrl+C.

## Features

The interface uses forest, pine, and emerald greens with the original Arial and Georgia fonts. Use the **Dark mode / Light mode** button in the lower-right corner on any screen. Bayline starts with your system preference, remembers a manual choice in this browser, and keeps printed service summaries on a light background.

| Feature | Behavior |
| --- | --- |
| Advanced reporting | Inclusive completion-date range, completed revenue, order count, average order value, labor/parts breakdown, monthly chart, top customers, completed-order details, and CSV export |
| Operational reports | Current pipeline totals and low-stock parts with suggested reorder quantities; these are current snapshots, independent of the completion-date range |
| Professional workspace | Responsive sidebar navigation, operational dashboard, priority indicators, service templates, vehicle history, and dedicated repair workspaces; retains the original Arial and Georgia families |
| Multi-user accounts | Individual sign-in, owner-created staff and customer accounts, server-enforced permissions, account activation and deactivation |
| Repair fulfillment | Combined intake with initial parts reservation, mechanic workload labels and quick assignment, actionable readiness checks, estimate approval, quality checklist, pickup handoff, timeline, and printable summary |
| Parts workflow | Search by name/SKU/bin, stage a multi-part basket, edit quantities, return parts to stock, view the projected estimate, and commit all changes atomically without leaving the estimate tab |
| In-app conversations | Persistent repair threads shared by the customer, assigned mechanic, and service advisors/owner; sender details, timestamps, unread indicators, draft preservation, and manual refresh |
| Customer portal | Only the linked customer's vehicles, repairs, appointments, estimates, summaries, and conversations; customer approvals are checked against the current estimate total |
| Scheduling | Daily schedule, technician filter, vehicle/service assignment, notes, rescheduling, check-in, completion, cancellation, and conflict prevention |
| Garage management | Customer, vehicle, part, and work order creation; stock receipts; parts reservations; repair status updates; CSV exports |

The scheduler rejects overlapping active appointments for **either the technician or the vehicle**. Adjacent bookings are allowed. Appointments are independent of work orders: booking reserves time, while a work order tracks repair charges and parts. Create the work order separately when service begins.

Dates are stored as UTC timestamps; appointment inputs and the daily view use the browser's local timezone. Reports group by UTC completion date, rather than the due date. Only completed work counts as revenue; Bayline does not record payment collection, taxes, refunds, profit, or accounting revenue recognition. Seeded completed work has a historical completion date in October 2026.

| Permission | Owner | Advisor | Mechanic | Customer |
| --- | --- | --- | --- | --- |
| View garage records | All | All | All workshop records | Own vehicles and repairs |
| Add customers, vehicles, parts, work orders; receive stock | Yes | Yes | No | No |
| Assign mechanic, priority, labor, and handoff details | Yes | Yes | No | No |
| Reserve parts, complete checklist, start / progress repairs | Any repair | Any repair | Assigned repairs | No |
| Approve / decline current estimate | Record customer decision | Record customer decision | No | Own repairs |
| Complete pickup or cancel work orders | Yes | Yes | No | No |
| Read / send repair messages | Any repair | Any repair | Assigned repairs | Own repairs |
| Run advanced reports | Yes | Yes | No | No |
| Book, reschedule, cancel appointments | Yes | Yes | No | No |
| Check in / complete appointments | Any | Any | Own appointments | No |
| Manage accounts | Yes | No | No | No |

## Repair fulfillment and communication

1. Create a customer and vehicle, then create a work order. Start from a service template or enter a custom concern and labor estimate.
   Select an assigned mechanic, optionally add suggested parts or build a basket, and create the order once. A failed stock check rolls back both the order and its reservations.
2. Assign an active mechanic and reserve the needed parts. A repair conversation becomes available as soon as a mechanic is assigned.
3. The customer approves the estimate from **My repairs → Estimate & parts**. An owner or advisor may also record a confirmed customer decision. Approval includes the displayed total; a stale approval request is rejected if the total changed.
4. Start the repair. Complete the intake, repair, safety/quality, and pickup-preparation checklist items. Any change to labor or reserved parts resets approval to Pending.
   Use the actionable next-milestone panel to see missing requirements. Existing reservation quantities can be reduced or returned with **Save parts changes**; concurrent edits are rejected instead of silently overwritten. Parts on a ready vehicle require returning the job to the repair stage first.
5. Mark the repair ready for pickup. After collection, an owner/advisor enters handoff notes and confirms vehicle collected. The order closes and contributes to completion-date reporting.
6. Open **Service summary → Print / save as PDF** for a printable record. It is not a payment receipt or tax invoice.

Conversations are saved per repair, and remain accessible after completion or cancellation. Messages are visible to the linked customer, current assigned mechanic, and service management. Reassigning a mechanic transfers conversation access to the new assignee. Mechanics without the assignment and unrelated customers cannot retrieve or post to the thread. Use **Refresh messages** to check for new replies; garage-to-customer messages also make a best-effort free SMS notification when configured. Unsent drafts stay only in memory until sent or signed out.

Account management prevents disabling a mechanic while they have open repairs or active appointments. Reassign or cancel these first. Existing historical sample jobs retain their original statuses; new progression checks apply when a job is changed.

## Database design and course concepts

The runnable DDL is in [database/schema.sql](database/schema.sql). Database initialization and migrations are in [database/store.js](database/store.js), with sample data in [database/seeds/](database/seeds/); SQL queries and API transactions are in [backend/server.js](backend/server.js).

```mermaid
erDiagram
    CUSTOMERS ||--o{ VEHICLES : owns
    VEHICLES ||--o{ ORDERS : receives
    ORDERS ||--o{ ORDER_LINES : contains
    PARTS ||--o{ ORDER_LINES : references
    VEHICLES ||--o{ APPOINTMENTS : books
    USERS ||--o{ APPOINTMENTS : services
    USERS ||--o{ SESSIONS : authenticates
    USERS ||--o{ ACTIVITY : performs
    USERS ||--o{ ORDERS : assigned_mechanic
    CUSTOMERS ||--o{ CUSTOMER_ACCOUNTS : grants_portal_access
    USERS ||--o| CUSTOMER_ACCOUNTS : links
    ORDERS ||--o{ ORDER_TASKS : checklist
    ORDERS ||--o{ ORDER_EVENTS : timeline
    ORDERS ||--o{ MESSAGES : conversation
    USERS ||--o{ MESSAGES : sends
    USERS ||--o{ THREAD_READS : tracks
    ORDERS ||--o{ THREAD_READS : last_viewed
```

| Course concept | Implementation |
| --- | --- |
| ER modeling and relational design | Fourteen related tables, including the order-line junction table, customer-account links, repair tasks, timeline events, messages, and read receipts |
| Primary and foreign keys | UUID/text primary keys, integer line-item key, enforced references between related records |
| Normalization | Customers, vehicles, users, inventory, orders, and appointment details live separately. Order lines resolve the orders/parts many-to-many relationship. Calculated totals use a view instead of repeated totals |
| Historical facts | Order lines store the price charged at reservation time. This is a historical transaction price, distinct from the current parts catalog price |
| SELECT / INSERT / UPDATE / DELETE | Reads, creates, status/stock updates, and session deletion on logout/expiry/deactivation |
| Joins | Customer revenue joins customers, vehicles, and order totals; order details join line items and parts |
| Aggregates | COUNT, SUM, AVG, GROUP BY, COALESCE, and revenue ordering |
| Subqueries and views | `order_totals` uses correlated aggregate subqueries to compute order totals without multiplying labor charges by the number of parts |
| Constraints and triggers | CHECK constraints, unique email/plate/SKU, foreign keys, and insert/update scheduling triggers |
| Transactions | `BEGIN IMMEDIATE`, `COMMIT`, and `ROLLBACK` make reservation + stock decrement + audit entry atomic; cancellation returns all reserved stock exactly once |
| Database programming | Parameterized SQL, role authorization, HTTP API, persistent sessions, validation, and integration tests |

The normalized model follows third normal form for the recorded facts: vehicle ownership is stored on vehicles, customer contact information on customers, and technician identity on users. The application does not duplicate customer names on every repair or appointment.

## Free SMS notifications

When garage staff send a work-order message, Bayline makes a best-effort SMS notification to the customer's stored phone number. For a genuinely free setup, pair an Android phone with its SIM to Textbee, create an API key, and start Bayline with `TEXTBEE_API_KEY=...`; Textbee's free plan uses the phone as the gateway and has a 300-message monthly / 50-message daily limit. Without that key, Bayline falls back to Textbelt's limited free route, which may be unavailable in some countries. Set `SMS_ENABLED=false` to disable notifications and `BAYLINE_PUBLIC_URL` to replace the login URL included in the text. Real customers need a publicly reachable URL; `localhost` only works on the computer running Bayline.

Example aggregate query used for reporting:

```sql
SELECT c.id, c.name, COUNT(*) AS jobs, SUM(o.total) AS revenue
FROM order_totals o
JOIN vehicles v ON v.id = o.vehicle
JOIN customers c ON c.id = v.customer
WHERE o.status = 'Completed'
  AND substr(o.completed_at, 1, 10) BETWEEN ? AND ?
GROUP BY c.id
ORDER BY revenue DESC
LIMIT 10;
```

## Final presentation demonstration

1. Explain the problem: garages need connected customer, vehicle, repair, inventory, and scheduling records.
2. Show the ER diagram and the order/part junction table. Explain foreign keys and historical prices.
3. Sign in as an owner and create mechanic and customer portal accounts. Link the portal account to a customer and sign in from a private window to demonstrate restricted data access.
4. Book an appointment, then try an overlapping appointment for the same technician. Explain the database trigger and show the conflict message. Reschedule it to an available time.
5. Reserve parts on an open work order and show the stock reduction. Cancel the order as an advisor or owner and show the stock returned. Explain the transaction.
6. Assign another order to a mechanic, send a message as the customer, and reply as the mechanic. Show the saved conversation and repair timeline.
7. Approve the estimate, start the repair, complete its checklist, mark it ready, and record vehicle collection. Print the service summary. Run a report including today's UTC date and explain JOIN, SUM, AVG, and GROUP BY. Export the CSV.
8. Show the test results and discuss deployment and limitations.

Record each teammate's actual work and testing evidence before presenting; the original blog describes Phase 1 contributions and is not evidence of final-phase authorship.

## Deployment

The existing Netlify URL serves the earlier static prototype. This version requires a **long-running Node.js 24+ process and persistent writable storage**; uploading these files as a static Netlify site is insufficient. No live site has been changed by this update.

### Easiest GitHub deployment

Railway can deploy this repository directly from GitHub. Create a project from the `main` branch, let Railway use the included `Dockerfile`, and enable automatic deploys. Add a persistent volume mounted at `/data`; the container already uses `/data/bayline.sqlite` for the database. Railway provides the `PORT` value automatically, while the Dockerfile binds the server to `0.0.0.0`. Add `TEXTBEE_API_KEY` only if SMS notifications are configured.

For a Node host or the included Dockerfile:

- Start command: `npm start`.
- Set `HOST=0.0.0.0` to accept traffic through your host's proxy.
- Set `PORT` to the port expected by the host (default 3000).
- Set `DB_PATH` to a file on a persistent disk, such as `/data/bayline.sqlite`.
- Terminate HTTPS at the hosting proxy and set `COOKIE_SECURE=true` for the public HTTPS origin.
- Use one application instance with this SQLite file; do not use ephemeral serverless filesystems or independent replicas.
- Complete the first-owner setup privately before exposing a new installation, so another visitor cannot claim it.
- Back up the database with SQLite's backup tooling or while the service is stopped; do not copy a live WAL database file alone.

Passwords use salted scrypt hashes. Sessions use random tokens stored as hashes, HttpOnly SameSite cookies, and an eight-hour expiry. Deactivation revokes sessions; login attempts are limited per connection address. JSON mutation endpoints reject cross-origin browser requests. Only explicitly allowed frontend files are served, so database and source files are not downloadable. This course project does not include password-reset email, MFA, automated backups, or multiple garage tenants.

## Validation

`npm test` exercises unauthorized access, setup, login, account roles, invalid foreign keys and dates, appointment overlaps/rescheduling, rollback on conflicts, atomic stock reservation and cancellation, report accuracy/date filtering, account session revocation, and logout. Additional tests cover customer data isolation, mechanic-only conversation access, unread receipts, message validation, estimate reapproval, stale-total rejection, quality-check gates, pickup handoff, reassignment, and migration of existing accounts/sessions. Frontend smoke checks render the main views and repair tabs and test sign-in initialization in a lightweight DOM harness. Visual browser inspection remains a separate manual check.
