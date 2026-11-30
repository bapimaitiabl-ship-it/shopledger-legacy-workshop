# ShopLedger

ShopLedger is an internal wholesale and retail billing, inventory, and khata ledger app. It uses Node.js, Express 4, plain HTML, CSS, and JavaScript, and a JSON file for storage.

## Run and verify

- Run `npm install` to install dependencies and `npm start` to launch the app. Open `http://localhost:3000`. Set `PORT` to use a different port.
- Run `node --check <file>` on changed JavaScript files. `npm test` is a placeholder that exits with status 1.

## Code map

- `server.js` serves the browser UI in `public/` and printable HTML invoices at `/orders/:id/invoice`. `routes/` defines the product, order, customer, and report endpoints mounted under `/api`.
- `lib/` contains the pricing, coupon, GST, inventory, order, ledger, invoice, and reporting logic. `config.js` holds shop settings and defaults.
- `lib/store.js` reads and writes `data/db.json` and supplies defaults for older records.

## Rules

- Write **characterization tests** that capture existing behaviour before changing it.
- Change only the module the ticket is about.
- Tests must never read from or write to the repository’s `data/db.json`. Use in-memory data or separate test fixtures.
- Add no dependencies.
