# Tapan Refrigeration — Production & TallyPrime Two-Way Sync

Complete 3-stage manufacturing, 3-godown inventory, variance tracking, and two-way TallyPrime sync system.

## Project Structure
- `web/` — Next.js 16 (App Router, TypeScript, Tailwind) Cloud Application
- `agent/` — Local Windows Tally Sync Agent (`dist/tapan-tally-agent.exe` + NSSM Windows Service scripts)
- `supabase/schema.sql` — PostgreSQL schema for Supabase

---

## Quick Demo Setup (On Your PC with Trial/Educational Tally)

### 1. Start the Next.js App
```powershell
cd web
npm run dev
```
Open **http://localhost:3000**.
*(It comes pre-loaded with Tapan Refrigeration demo data—Refrigerators, Tables, Racks, 3-Stage BOMs, and 3 Godowns—using a built-in local DB until you add Supabase keys.)*

### 2. Enable Port 9000 in Your TallyPrime (Trial/Educational Mode)
1. Open TallyPrime and load a dummy/test company.
2. Press **F1 (Help) → Settings → Connectivity → Client/Server configuration**:
   - **TallyPrime acts as:** `Both`
   - **Enable ODBC:** `Yes`
   - **Port:** `9000`
3. Test Tally connection from `agent/`:
   ```powershell
   cd agent
   npm run test:tally
   ```

### 3. Run the Tally Sync Agent (Dev or `.exe`)
- **Option A (Dev mode):**
  ```powershell
  cd agent
  npm run dev
  ```
- **Option B (Standalone `.exe`):**
  Run `agent\dist\tapan-tally-agent.exe` (reads `agent\.env`).
  *(On the client's `TALLYSERVER`, run `agent\install-service.bat` as Administrator to install it as an auto-starting Windows Service via NSSM.)*

### 4. Demo Flow to Show Your Client
1. In the Web App header, click **"Push Masters to Tally"** → creates `Raw Material`, `Half Finished`, `Completed Product` godowns and all Stock Items in Tally.
2. On **Production Floor**, start a `Single Door Refrigerator (400L)` order, edit `Actual Qty Used` on Stage 1 (e.g., use `+2` extra screws to show **Variance Tracking**), and click **Complete Stage & Post Stock Journal to Tally**.
3. Check **TallyPrime → Day Book** → the Stock Journal appears automatically!
4. Edit/create a Stock Item or Voucher in Tally → within 5 seconds it syncs back into the Web App.

---

## Production Deployment (Supabase + Vercel)
1. Create a Supabase project and run `supabase/schema.sql` in the SQL Editor.
2. Add `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `AGENT_API_KEY` to Vercel Environment Variables (and `web/.env.local` for local testing).
3. Update `CLOUD_API_URL` in `agent/.env` on `TALLYSERVER` to your Vercel URL.
