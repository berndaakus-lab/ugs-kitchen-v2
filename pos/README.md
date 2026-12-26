# UGs Kitchen POS

Walk-in point of sale for UGs Kitchen. It is a separate Next.js app that shares the online ordering app's Supabase database. It never writes to the online app's tables. It only reads `branches`, `staff`, `categories`, `menu_items`, and `orders` (orders are read for the combined sales view).

## Menu (where things are)

The top bar has sections. The pages of the open section show as a second bar under it, and the **Start** page (`/home`) shows the same pages as big buttons, with the day's to-dos on top (start your shift, deliveries to confirm, low stock). People only see what their roles allow; counter staff go straight to Sell / Serve after login, everyone else lands on Start.

| Section | Pages |
| --- | --- |
| Home | Start · My shift |
| Sales | Sell · Serve |
| Stock | Branch stock (`/stock`) · Warehouse & kitchens (`/store`; "My kitchen" or "Warehouse" for those staff) · Low stock (`/alerts`) |
| Items & recipes | Stock items (`/manager/items`: add, change, archive, delete) · Dish ingredients (`/manager/stock`) · Recipes · Suppliers (`/manager/suppliers`) |
| Reports | Today · Reports · Food cost · Customers |
| Settings | Staff · Roles · Places (`/manager/locations`: branches, kitchens, warehouse) |

- A stock item can be added from where it is needed: the Purchases and Send tabs have "Add a new item", and it lands on the line straight away.
- An item or supplier that was ever used is **archived** instead of deleted, so past records keep their names; "Show archived" offers **Restore**, and for stock items **Delete permanently** (only without stock history or recipes).
- Links between pages: Stock items ↔ Dish ingredients / Recipes; Purchases → Suppliers; Make food → Recipes; Low stock → that place's stock; `/store?location=…&tab=…` opens a place and tab directly.

## Walk-in flow

1. **Cashier** (`/cashier`): picks items and takes payment by cash or MoMo prompt (Paystack). The API still supports a MoMo reference or card if the shop needs them later.
   - Payment prints **two slips in one go**: the **food ticket** (daily number `W-001`… and a QR code) and the customer's **receipt**. Each slip is on its own page, so the printer cuts or the cashier tears between them.
   - The customer keeps the receipt and hands the ticket to the server.
   - The cashier screen has the only printer. Its **Online orders** button finds website orders by number or phone and prints their receipts.
2. **Server** (`/server`): scans the QR or types the number, then serves all or part of the order. The server keeps the paper ticket. If someone presents a ticket that was already used or voided, the server sees a red-flag warning.
   - The server also sees today's **online orders**, view only. The serving point doesn't print.
3. **Shift** (`/shift`):
   - Cashiers open a shift with a cash float and close it with a cash count. This prints a Z-report showing expected cash, counted cash, and the variance.
   - Servers see a report of what they served, to check against the tickets they collected.
4. **Manager** (`/manager`):
   - Sales for the day: walk-in and **online** combined, with totals by payment method and per-staff breakdowns.
   - Voids: always need the PIN of someone whose role may **approve voids** at that branch (Branch manager, Admin), only before any food is served, and are logged.
   - POS staff logins (`/manager/staff`). A person can have **more than one role**: tick both Cashier and Server for someone who does both. They then see Sell and Serve, and both reports on My shift. Manager and Admin already cover every screen, so they stand alone.

## Walk-in customers and reviews

- **Phone number:** the cashier types the customer's phone (optional). For MoMo, the MoMo number is used.
- **Name:** never asked. It comes from a previous visit, or from the name registered on the MoMo wallet, looked up through Paystack.
- **Promo consent:** a separate tick box, off by default. The consent date is stored. **Customers** (manager/admin) exports only customers who agreed, as a CSV file.
- **Review SMS:** as soon as a sale is paid (cash, or MoMo once confirmed), the customer gets one thank-you SMS. It has a review link to `/review` on this app, valid for 24 hours. Reviews are saved in the same `reviews` table as online reviews.

## Warehouse, kitchens, recipes & alerts (Module 3)

```
Warehouse ──raw──▶ Central kitchen ──prepared──▶ Satellite kitchens ──cooked──▶ their branches
     └──────────────────raw─────────────────────────▲
```

- **Places** (Settings → Places, `/manager/locations`, Admin):
  - rename the warehouse and the central kitchen
  - add satellite kitchens
  - pick which satellite supplies each branch
  - set the phones that get low-stock SMS for each place
- **Staff:** a Kitchen head or Warehouse person is tied to their kitchen or the warehouse (POS → Staff → "Works at"). The General manager and the Admin pick any place on the screen.
- **Warehouse & kitchens** (Stock → Warehouse & kitchens, `/store`; "My kitchen" or "Warehouse" for those staff):
  - **Incoming:** confirm deliveries, changing anything that arrived short.
  - **Make food** (kitchens): pick a recipe and the number of batches. The ingredients come off stock, the food made goes on, and its cost is updated.
  - **Send:** only along the allowed routes, which are:
    - warehouse → central kitchen or satellites
    - central kitchen → satellites
    - satellite → its own branches

    Stock comes off the sender straight away and goes on at the receiver when they confirm.
  - **Purchases** (warehouse): supplier, quantities and price per unit. Stock goes up, and each item's cost becomes the weighted average.
  - **Stock:** what is there now, counts, waste and corrections.
- **Recipes** (`/manager/recipes`): what one batch makes and uses. Central kitchen: raw → prepared. Satellites: prepared + raw → cooked. Fractions are fine.
- **Food cost** (`/manager/costs`): for each dish at the branch, what one plate uses (the Setup links) × the item costs, against the price. Above 35% shows in red. CSV export needs Download data.
- **Stock items** (Setup) have a type (raw / prepared / cooked) and a cost per unit.
- **Low-stock alerts:** when anything drops to or below its level, one alert is raised. It clears itself when stock comes back.
  - The 🔔 in the header shows how many are open.
  - SMS go to the place's alert phones and to `ALERT_PHONES` / `OWNER_PHONES` (POS env, comma-separated), right after POS sales and stock actions.
  - A daily summary goes out at 20:00 (`/api/pos/cron/daily`, Vercel Cron). It needs `CRON_SECRET` set in the POS Vercel project.
- Module 2's single kitchen became the first satellite kitchen. Every branch is supplied by it until reassigned.

## Reports & owner dashboard (Module 4)

**Reports** (`/manager/reports`) is for anyone whose role has **Sales reports** (`reports`). Walk-in and online sales are always counted together. They come from the `sales_unified` view.

- **Filters:**
  - **Dates:** Today, Yesterday, This week (from Monday), This month, Last month, or pick dates (up to one year).
  - **Branch:** All branches or one branch. Only people who work across branches (Admin, General manager) get this choice. Everyone else always sees their own branch, and the server enforces this too.
  - **Sales:** walk-in and online, walk-in only, or online only.
  - **Payment:** Cash, MoMo or Card.
  - **Staff:** one person. Sales are then only the walk-in sales they took, because online orders have no cashier.
  - The filters are kept in the page address, so a report can be bookmarked or shared with someone who has access.
- **Tabs:**
  - **Overview:**
    - total sales against the previous period of the same length
    - orders and average order
    - walk-in vs online
    - bar charts: sales over time (by day, week or month) and sales by branch
    - sales by hour, to plan cooking and staff
    - donuts: walk-in vs online, payment methods, sales by category
    - **food cost %** of what was sold, only for people with **See costs** (`food_cost`)
  - **Dishes:**
    - best and slow sellers
    - dishes on the menu that **did not sell at all**
    - every dish with walk-in and online quantities
    - sales by category
  - **Stock** (branches):
    - for each item: sent from the kitchen, received, sold, returned (voids / cancelled orders), wasted, count differences, and what was **left** at the end of the last day
    - every delivery route (warehouse → kitchens → branches) with deliveries that were short or are not confirmed yet
    - the short deliveries
  - **Cash & payments:**
    - Cash / MoMo / Card totals, split into walk-in and online
    - every cashier shift with float, expected, counted and the difference
    - total cash short and over
  - **Staff:**
    - sales per cashier (with average, voids, shortages)
    - tickets and items per server
    - every void, with who approved it and why
- **Downloads** need **Download data** (`export`):
  - **Excel:** one sheet per section, plus every sale.
  - **PDF / Print:** opens an A4 report with every section and the print dialog. Choose "Save as PDF" to get a PDF.
- **Business day:** Ghana time is UTC. A sale's day is its business date, and its hour is the Ghana hour.
- **No database changes:** Module 4 only reads existing tables, so there is no SQL to run.
- **Code:**
  - `src/lib/reportData.js` builds the report and pages through Supabase's 1,000-row limit.
  - `api/pos/reports/dashboard` and `api/pos/reports/export` serve it.
  - `components/Charts.jsx` has the charts (plain SVG and HTML, no chart library).
  - `components/ReportSections.jsx` has the tabs, shared by the dashboard and the print page.

## Data backup (owner only)

**Start → Owner** on the POS. **Download backup** saves every table of the shared database (POS and website) as one `.json.gz` file.

- **Daily copy:** the 20:00 cron job saves one, encrypted, in the private Storage folder `backups` (created on first use). Needs `BACKUP_KEY` and `CRON_SECRET` in the POS Vercel project.
- **Back up now** saves a copy by hand. Any saved copy can be downloaded.
- **Kept:** every copy for 30 days, then the first daily copy of each month for a year.
- **Same project:** saved copies live in the same Supabase project as the data, so also download one to your own drive now and then.
- **Left out:** PINs, passwords, review-link tokens, login codes, notification keys, and pictures in Supabase Storage.
- **Keep it private:** it holds customer names and phone numbers.
- **Not a one-click restore:** restoring from it is manual work, and tables are read one after another, so take it after closing. Keep Supabase's own database backups too.
- **No restore button.** Code: `src/lib/backup.js`, `src/lib/backupStore.js`, `api/pos/backup`. Copies, failures and downloads are recorded in `pos_audit_log`.

## Roles & permissions

One login per person (username + PIN) for the POS **and** the website's staff pages (`/admin`, `/delivery`).

- **Roles are built by the owner** in **Roles** (`/manager/roles`). Each role has:
  - permissions, ticked from a fixed list grouped as Selling, Online orders, Stock, Reports, People & data and Website
  - where it works: one branch, all branches + the kitchen, or the kitchen
  - whether it **runs on shift**
  - which roles its holders may give to other people
- **Admin** is locked: it has every permission, everywhere.
- **Starting roles** (all editable): General manager, Branch manager, Kitchen head, Cashier, Server, Online orders, Delivery.
- **A person can hold any combination of roles.** They get everything any of those roles allows, and the widest place of work.
- **Changes apply straight away.** Every request re-reads the person's roles, so a role edit or a disabled login takes effect at once.
- **Staff** (`/manager/staff`) is where you add a person, tick their roles and set their PIN.
  - You can only give the roles your own roles allow.
  - You can only change people whose roles are all ones you could give.
  - Branch-level people see their branch only.
- **Shifts:**
  - Someone who sells runs a **cash shift** (float in, count out, Z-report).
  - Anyone else whose role runs on shift has a **duty shift**: start and end on My shift. The printable summary covers food sent, received and served, counts, and voids approved.
  - While a shift-runner is off shift, the POS shows a banner. Selling, serving, sending, receiving and counting are refused until the shift is started.
- **Website:** each `/admin` tab appears only for the matching permission (Menu, Promos, Reviews, Branches, Download data). Orders are limited to the person's branch unless they work across branches, and to today unless they have Reports. The owner's `ADMIN_PIN` login still works as a back-up.

## Central kitchen & branch stock (Module 2)

- **Kitchen** (`/kitchen`, the **Kitchen** role or admin): sends cooked food to a branch, counted in plates, pieces or packs. A stock item can carry a batch conversion (e.g. "5 kg bag of rice = 25 plates") so the kitchen can enter bags. The screen shows each delivery's status and what every branch has left and sold today.
- **Branch** (`/stock`, any staff member on duty):
  - **Confirm deliveries.** Quantities are pre-filled with what was sent. If less arrived, change the number; a short delivery is flagged on the manager's **Today** page.
  - **Stock now**, with low and out badges.
  - **Closing count.** Leftovers carry over to the next day, and any difference is recorded.
  - **Managers only:** waste and corrections (a reason is required), and the full history.
- **Dish ingredients** (Items & recipes → Dish ingredients, `/manager/stock`): what one plate of each dish uses. Stock items themselves are on Items & recipes → Stock items.
  - Example: Assorted Fried Rice = 1 fried-rice base + 1 chicken + 1 sausage.
  - **Link dishes automatically** links every untracked dish 1:1 to a stock item with the same name.
  - Quantities can be fractions, matching the kitchen's portion sheet: 3 scoops rice + 5 eggs + 0.2 can beef; 0.33 pack spaghetti.
  - **Copy links from another dish** starts from a dish with the same protein set. The admin can tick **Same at every branch** to save the recipe for that dish name at all branches in one go.
  - A dish with **no links is untracked** and sells exactly as before, so tracking can be rolled out dish by dish.
- **Selling:**
  - Every walk-in sale (cash at payment, MoMo when the money arrives) and every paid online order takes stock off. Voids and cancelled online orders put it back.
  - **Sold out (0):**
    - **POS:** the tile is greyed out and the server refuses the sale.
    - **Website:** the dish is hidden, checkout re-checks, and the payment start refuses it.
  - **Low:** the POS tile says "4 left" and the website says "Only 4 left".
  - Two customers buying the last plate at the same moment can take stock below 0. That is shown, never hidden.

## Setup

1. Run the migrations in the Supabase SQL editor, in this order. Paste each whole file and run it with nothing highlighted. Each one is safe to re-run.
   1. `../migrations/pos_001_walkin.sql`
   2. `../migrations/pos_002_change_pin.sql`
   3. `../migrations/pos_003_customers.sql`
   4. `../migrations/pos_004_walkin_reviews.sql`
   5. `../migrations/pos_005_multi_roles.sql`: lets one person hold several roles (e.g. cashier + server)
   6. `../migrations/pos_006_running_tickets_momo.sql`:
      - Ticket numbers keep counting across days.
      - A MoMo sale only becomes a real sale, with a ticket number, once Paystack confirms the money.
      - Failed or cancelled MoMo attempts are deleted, with a `momo_not_paid` line kept in `pos_audit_log` (it holds the Paystack reference).
   7. `../migrations/pos_007_branch_stock.sql`: Module 2, central kitchen and branch stock (see below). It adds a trigger on the online `orders` table so paid orders take stock off. No columns are changed.
   8. `../migrations/pos_008_stock_units.sql`: adds the **scoop** and **can** units (rice by the scoop, corned beef by the tenth of a can).
   9. `../migrations/pos_009_roles.sql` (after `web_001_lockdown.sql`): roles & permissions and duty shifts. **Run it before deploying the matching code.** The old code keeps working on it; the new code needs it.
   10. `../migrations/pos_010_warehouse_kitchens.sql`: Module 3 (warehouse, kitchens, recipes, purchases, food cost, alerts). Run it before deploying the matching code.

   If you ever re-run an earlier migration, re-run the later ones after it, in order.

**Before going live**, clear the test data with `scripts/wipe_test_data.sql`:
1. Run step 1 to preview the counts.
2. Run step 2 to delete sales, shifts and cash records and restart numbering at W-001.
3. Step 3 is optional and also deletes test customers.

Staff logins, the menu and online orders are kept.

   They add only new `pos_*` objects, with one exception: `pos_004` adds an optional `pos_sale_id` column to the online `reviews` table. That's how walk-in reviews appear in the online admin and on the website.
2. Create the owner's **admin** login once in the SQL editor. The owner must already exist in the online app's staff list:
   ```sql
   select pos_set_staff('<staff.id>', '<4-6 digit PIN>', 'admin', null);
   ```
   The admin isn't tied to one branch. They switch between branches from the header and give staff their roles and PINs from **Staff** in the POS. They also see sales across **All branches**, and their PIN approves voids at any branch.

   A branch created in the online admin works in the POS straight away, using its menu, as soon as it has staff.
3. Copy `.env.example` to `.env.local` and fill it in. Use the same Supabase project as the online app, and a new `POS_SESSION_SECRET`.
4. Run it locally:
   ```bash
   npm install
   npm run dev   # http://localhost:3001
   ```

## Deploy (Vercel)

Create a **new** Vercel project from this repo with **Root Directory = `pos`**, then add the env vars above. The online app's project is not affected.

## Install as an app (PWA)

The POS can be installed like an app, with its own icon and a full-screen window:

- **Android (Chrome):** open `https://pos.ugskitchen.com`, then **⋮ → Install app** (or **Add to Home screen**).
- **iPhone (Safari):** **Share → Add to Home Screen**.
- **Windows/Mac (Chrome or Edge):** click the install icon in the address bar.

The service worker (`public/sw.js`) only makes the app installable and shows `offline.html` when the connection drops. It does **not** cache menus, sales or prices, and you can't sell offline.

Use the installed app for managers, the admin and the server's screen. On the **cashier PC**, keep the Chrome shortcut with `--kiosk-printing` below: an installed app can't use that setting, so every print would show the print dialog.

## Printing

There's **one 80mm thermal printer, at the cashier**. Install its Windows driver and set it as the default printer. Then start Chrome on the cashier PC in kiosk-printing mode, so the ticket and receipt print without a dialog. If the printer has an auto-cutter, it cuts between the two slips; otherwise tear at the gap.

```
chrome.exe --kiosk-printing --app=https://<pos-domain>/cashier
```

USB barcode scanners work on the Serve screen with no setup, because they type the QR code's contents and then press Enter.

## Security notes

- Every `pos_*` table has RLS enabled with no anon access. All reads and writes go through `/api/pos/*` using the service role, after a signed httpOnly session check.
- PINs are stored as bcrypt hashes (`pgcrypto`). An account locks for 10 minutes after 5 wrong PINs.
- Prices are always taken from `menu_items` in the database, never from the browser.
- Every sale carries a `client_ref`, so a retried request can never create a duplicate sale.
- POS Paystack charges use `UGSPOS-` references and carry no `order_id`, so the online app's webhook ignores them.
