# Bayline

Bayline is a garage management app built for our CS 514 project. It keeps customers, vehicles, repairs, appointments, and spare parts together so a garage can follow each job from booking to pickup.

Owners and service advisors manage garage records and assign repairs. Mechanics update their assigned jobs. Customers can see their vehicles and repairs, approve estimates, and message their mechanic. Owners also manage login accounts.

The first version stored data in the browser. The finished app uses HTML, CSS, and JavaScript for the interface, Node.js for the server, and SQLite to save shared records. Customers connect to vehicles, vehicles connect to work orders, and work orders track the parts used in a repair.

The code is organized into `frontend/` for the interface, `backend/` for the server, `database/` for the SQL schema and sample data, and `test/` for automated checks.

## Run it

Install Node.js 24 or newer, then run:

```sh
npm start
```

Open http://localhost:3000 and create the first owner account with a password of at least 12 characters. The database is created automatically at `database/data/bayline.sqlite` unless `DB_PATH` is set.

For a demo with sample accounts, run `npm run demo`. Open http://localhost:3001 for the owner and http://localhost:3002 for the customer. Both are already signed in and share a separate demo database.

Run `npm test` to check the app. If PowerShell blocks npm, use `npm.cmd` instead of `npm`.

## Hosting

The app can run on Railway using the included Dockerfile. Mount a persistent volume at `/data` to keep the database between deployments.
