# BizNexPedia — Database Backup Report (Phase 12, Task 3)

**Project:** BizNexPedia  
**Supabase Project ID:** `kgqkvetdhtvlkvktdind`  
**Backup Status:** **`BLOCKED`**  
**Date:** 2026-12-19  

---

## 1. Automated Verification Findings (`task-2747`)

- **Plan Constraint:** Project `kgqkvetdhtvlkvktdind` is on the Supabase Free plan (automated daily backups retain 7 days on Pro/Dashboard tiers; Point-in-Time Recovery (PITR) is not enabled on Free tier).
- **Local Tooling Check (`task-2747`):**
  - `C:\Program Files\PostgreSQL\...\pg_dump.exe`: **Not installed**
  - `supabase` CLI (`PATH` and `node_modules\.bin\supabase.cmd`): **Not installed**
- **Credential Boundary:** Creating an external `pg_dump` or `supabase db dump` requires either the database password (for Direct / Session Pooler connection) or an authenticated Supabase CLI login token — neither is stored locally or requested in chat.

Accordingly, no external dump file was created during Phase 12, and backup verification remains **`BLOCKED`**.

---

## 2. Exact Owner Procedure to Capture & Verify an External Backup

Run these commands locally from a secure terminal **outside Git** (for example `C:\Users\<user>\Backups\BizNexPedia\`):

### Option A: PostgreSQL `pg_dump` (Recommended)
1. Install PostgreSQL Client Tools (or full PostgreSQL installer selecting `Command Line Tools`) so `pg_dump.exe` and `pg_restore.exe` are available.
2. In **Supabase Dashboard → Project `kgqkvetdhtvlkvktdind` → Connect → Session Pooler**, copy the Session Pooler host/port (`aws-0-<region>.pooler.supabase.com:5432`) and user (`postgres.kgqkvetdhtvlkvktdind`), and supply your database password via `PGPASSWORD` env var in memory only:
```powershell
$env:PGPASSWORD = "<db-password>"
New-Item -ItemType Directory -Force -Path "$env:USERPROFILE\Backups\BizNexPedia" | Out-Null
$ts = Get-Date -Format "yyyyMMdd-HHmmss"
pg_dump --format=custom --no-owner --no-acl -h <session-pooler-host> -p 5432 -U "postgres.kgqkvetdhtvlkvktdind" -d postgres -f "$env:USERPROFILE\Backups\BizNexPedia\biznexpedia-$ts.dump"
Remove-Item Env:\PGPASSWORD
```
3. **Verify backup integrity & list schema objects (without modifying the DB):**
```powershell
Get-Item "$env:USERPROFILE\Backups\BizNexPedia\biznexpedia-$ts.dump" | Select-Object Name, Length, LastWriteTime
pg_restore --list "$env:USERPROFILE\Backups\BizNexPedia\biznexpedia-$ts.dump" | Select-String "TABLE DATA|SCHEMA"
```

### Option B: Supabase Dashboard Logical Export / CLI
1. Install Supabase CLI (`npm i -g supabase` or Scoop `supabase`) and run `supabase login`.
2. Export schema and data separately outside the repo:
```powershell
supabase db dump --project-ref kgqkvetdhtvlkvktdind -f "$env:USERPROFILE\Backups\BizNexPedia\schema.sql"
supabase db dump --project-ref kgqkvetdhtvlkvktdind --data-only --use-copy -f "$env:USERPROFILE\Backups\BizNexPedia\data.sql"
```
3. Also export/mirror `profile-media`, `verification-documents`, and `article-media` objects from Supabase Storage Dashboard / S3-compatible sync if files exist.
