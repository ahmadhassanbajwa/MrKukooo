# Mr. Kukooo Ordering & CMS System

Mr. Kukooo is a modern, high-performance, real-time web application for food ordering and restaurant management. The system is designed with a hybrid storage backend (Firebase Firestore + LocalStorage fallback) to ensure offline availability and instant seeding for development and demo setups.

---

## 🚀 Key Features

* **Customer Storefront**: Interactive geofenced delivery selection (via Leaflet maps), branch selector, item customizer, coupon validation, and WhatsApp order submission with dynamic JPEG receipts (`html2canvas`).
* **Manager CMS Dashboard**: Real-time KPI summaries (revenue, orders count, quantity counters), date/branch filters, data CRUD tables (branches, products, categories, sections, addons, and vouchers), and PDF analytics export.
* **Employee Kitchen Dashboard**: Real-time FIFO (first-in-first-out) Kanban board for cooking statuses, WhatsApp notification integration, and inline order item editing.

---

## 📂 Project Directory Structure

The project has been cleaned and modularized to make modifications simple and logical:

```text
MrKukooo/
├── public/                 # Static assets (images, icons)
├── src/
│   ├── assets/             # Project stylesheet and assets
│   ├── components/
│   │   ├── customer/       # Customer storefront modules
│   │   │   ├── CartDrawer.jsx
│   │   │   ├── MapPicker.jsx
│   │   │   └── ... (ReceiptModal, MenuSection, etc.)
│   │   ├── manager/        # Manager dashboard modules
│   │   │   ├── DashboardAnalytics.jsx
│   │   │   └── ... (OrderManagement, BranchManagement, etc.)
│   │   ├── employee/       # Employee kitchen modules
│   │   │   └── EmployeeDashboard.jsx
│   │   └── StaffLogin.jsx  # Employee / Manager login module
│   ├── App.jsx             # Main Application router & data sync layer
│   ├── firebase.js         # Unified Firestore/LocalStorage operations service
│   ├── index.css           # Styling
│   └── mockData.js         # Initial mock database seeds
├── package.json            # Configuration and dependencies
├── vite.config.js          # Vite config
└── .gitignore              # Ignored files (dist, node_modules, etc.)
```

---

## 🛠️ Local Development

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Run in development mode**:
   ```bash
   npm run dev
   ```

3. **Build production bundles**:
   ```bash
   npm run build
   ```

4. **Run Linter Checks**:
   ```bash
   npm run lint
   ```

---

### Supabase database setup

For a new Supabase project, run `supabase_schema.sql` and then
`supabase_recipe_migration.sql` in the Supabase SQL Editor. For an existing
project, rerun `supabase_recipe_migration.sql` to apply the category ordering,
staff-only order status permissions, and corrected order-completion trigger.
Managers can change the storefront category sequence in the Categories section
of the manager portal using the up/down controls.

### Staff usernames

Staff may sign in with either their Supabase Auth email or a username. To enable
username sign-in on an existing project:

1. Run `supabase/migrations/20261207000000_add_staff_usernames.sql` in the
   Supabase SQL Editor.
2. Link this repository to that Supabase project with the Supabase CLI and
   deploy `supabase/functions/staff-login`:
   ```bash
   supabase link --project-ref <project-ref>
   supabase functions deploy staff-login
   ```
3. Add a unique lowercase username to each staff row in `public.users`. For
   example:
   ```sql
   INSERT INTO public.users (id, email, role, username)
   VALUES ('<auth-user-uid>', 'staff@example.com', 'employee', 'staffname')
   ON CONFLICT (id) DO UPDATE
   SET email = EXCLUDED.email,
       role = EXCLUDED.role,
       username = EXCLUDED.username;
   ```

Usernames must be 3–32 characters, start with a letter or number, and contain
only lowercase letters, numbers, periods, underscores, or hyphens. The
`staff-login` Edge Function resolves usernames privately and returns a Supabase
Auth session; staff email addresses and the service-role key are never exposed
to the browser. Keep the function deployed to the same Supabase project used by
the app.

## 🌐 How to Upload to GitHub & Deploy to Vercel

The directory is fully set up as a standard single-page app and is ready for Vercel deployment.

### Step 1: Upload to GitHub

1. Open your terminal in the `MrKukooo` folder.
2. Initialize Git if not already done:
   ```bash
   git init
   ```
3. Stage all files (the `.gitignore` is pre-configured to automatically exclude `node_modules` and `dist`):
   ```bash
   git add .
   ```
4. Commit your files:
   ```bash
   git commit -m "Initial commit: Refactored and modularized Mr. Kukooo system"
   ```
5. Create a new repository on your GitHub account, copy the repository link, and run:
   ```bash
   git remote add origin <YOUR_GITHUB_REPO_URL>
   git branch -M main
   git push -u origin main
   ```

### Step 2: Deploy to Vercel

1. Log in to [Vercel](https://vercel.com).
2. Click **Add New** -> **Project**.
3. Select your GitHub repository `MrKukooo` and click **Import**.
4. In the **Configure Project** screen:
   * **Framework Preset**: Detects **Vite** automatically.
   * **Root Directory**: `./` (leave default).
   * **Build and Output Settings**: Leave as default.
   * **Environment Variables** (Optional):
     If you want to use live Firebase Firestore database instead of the LocalStorage demo fallback mode, add your Firebase keys (e.g. `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_PROJECT_ID`, etc.). Otherwise, leave blank to run in automatic LocalStorage demo mode.
5. Click **Deploy**. Vercel will build and host your project under a free `.vercel.app` subdomain!
