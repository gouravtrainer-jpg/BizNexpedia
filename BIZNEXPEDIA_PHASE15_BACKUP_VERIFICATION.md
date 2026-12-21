# BizNexPedia — Phase 15 External Backup Verification Report

**Project:** BizNexPedia  
**Supabase Project ID:** `kgqkvetdhtvlkvktdind`  
**Backup Verification Status:** **`BLOCKED`**  
**Date:** 2026-12-19  

---

## 1. Machine Tooling & Backup State (`kgqkvetdhtvlkvktdind`)

- **Backup Directory (`%USERPROFILE%\Backups\BizNexPedia`):** `BACKUP_DIR_EXISTS: False`.
- **Installed Package Managers Detected:** `choco.exe`, `npm.ps1`.
- **Installed Backup Binaries:** Neither `pg_dump.exe` nor `supabase` CLI is currently installed (`PATH` empty for both).
- **Plan Context:** Free tier project (no Point-in-Time Recovery); DB password / CLI access token is not stored locally.

Per Phase 15 boundaries, no database-mutating integration tests were run prior to backup completion.

---

## 2. Exact Windows Owner Setup & Backup Procedure

### A. Install Backup Utility (Chocolatey detected on this machine)
Run in an elevated Windows PowerShell terminal:
```powershell
choco install postgresql -y
```
*(Or download PostgreSQL Binaries / pgAdmin Client Tools so `pg_dump.exe` and `pg_restore.exe` are on `PATH`.)*  
For Supabase CLI alternatively, follow Supabase's Windows Scoop/binary release guide (`scoop bucket add supabase https://github.com/supabase/scoop-bucket.git; scoop install supabase`).

### B. Capture External Backup Outside Git
- **Exact Dashboard Location:** Supabase Dashboard → Project **`kgqkvetdhtvlkvktdind`** → **Connect** (top bar) → **Session Pooler** (for IPv4 Windows compatibility).
- **Run Locally (Never Inside Repo):**
```powershell
$backupDir = Join-Path $env:USERPROFILE "Backups\BizNexPedia"
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
$ts = Get-Date -Format "yyyyMMdd-HHmmss"
$outFile = Join-Path $backupDir "kgqkvetdhtvlkvktdind-$ts.dump"

$env:PGPASSWORD = Read-Host -AsSecureString "Enter Supabase DB Password" | ForEach-Object { [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($_)) }
pg_dump --format=custom --no-owner --no-acl -h <session-pooler-host> -p 5432 -U "postgres.kgqkvetdhtvlkvktdind" -d postgres -f $outFile
Remove-Item Env:\PGPASSWORD
```

### C. Expected Verification Result & Next Unlock
Run after dump completes (verifies file exists, non-zero size, archive integrity, and readable schema):
```powershell
Get-Item $outFile | Select-Object Name, Length, LastWriteTime
pg_restore --list $outFile | Select-String "SCHEMA|TABLE DATA"
```
**What Proceeds Afterward:** Once `$outFile` exists with `Length > 0` and clean `pg_restore --list` output (and `SUPABASE_SERVICE_ROLE_KEY` is configured), Tasks 4–10 (isolated test account creation and live mutating integration tests) can proceed safely.
