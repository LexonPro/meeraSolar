# Supabase Migration & Security Verification Guide

Apply migrations sequentially in **Supabase Dashboard → SQL Editor**:

1. **`supabase/migrations/0001_initial_schema.sql`** — Already verified applied (RLS blocks `anon` on `enquiries` and `admin_users`; `site_settings=5`, `services=12`, `faqs=8`, `projects=0`, `media=0`, `project-media` bucket configured at 5 MB / image MIME allowlist).
2. **Promote your existing admin account to `owner` FIRST (critical!)**
   - Live read-only inspection detected `1` active `admin_users` account with `role = 'admin'` and **`0` active `owner` accounts**.
   - Without promoting your primary account first, `0002_security_hardening.sql` will return `403` on Settings saves and permanent deletes. Run:
   ```sql
   update public.admin_users
   set role = 'owner'
   where email = '<YOUR_OWNER_EMAIL>';
   ```
3. **`supabase/migrations/0002_security_hardening.sql`** — **PENDING MANUAL EXECUTION** (verified `is_admin_owner()` returns `404` and `is_active_admin()` is still executable by `anon`).
   - Safe & idempotent: uses `drop policy if exists`, `create or replace function`, `revoke`, and `grant`. Contains **zero** `DROP TABLE`, `TRUNCATE`, or `DELETE FROM` statements.
   - Copy the full contents of `supabase/migrations/0002_security_hardening.sql`, paste into **SQL Editor → New Query**, and click **Run**.
4. **`supabase/seed.sql`** — Already seeded (`site_settings=5`, `services=12`, `faqs=8`). No re-run needed.

## Post-Execution Verification SQL

Run this read-only query in SQL Editor after executing `0002_security_hardening.sql`:

```sql
-- 1. Confirm RLS is enabled on all 7 public tables
select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
  and tablename in ('admin_users', 'enquiries', 'services', 'projects', 'media', 'faqs', 'site_settings')
order by tablename;

-- 2. Confirm both helper functions exist and anon cannot execute them
select routine_name,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_exec,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_can_exec
from information_schema.routines r
join pg_proc p on p.proname = r.routine_name
join pg_namespace n on n.oid = p.pronamespace and n.nspname = r.routine_schema
where r.routine_schema = 'public'
  and r.routine_name in ('is_active_admin', 'is_admin_owner');

-- 3. Confirm owner-only delete & site_settings policies are active
select tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public'
order by tablename, cmd, policyname;
```

Expected results:
- All 7 tables show `rowsecurity = true`.
- `anon_can_exec = false` and `auth_can_exec = true` for both `is_active_admin` and `is_admin_owner`.
- `DELETE` on `enquiries`, `services`, `projects`, `faqs`, `media` and `INSERT`/`UPDATE` on `site_settings` reference `is_admin_owner()`.
- `admin_users` has **only** a `SELECT` policy (preventing role self-escalation).
- Note on Storage: `project-media` is `public = true` so published images load fast; `0002_security_hardening.sql` prevents anonymous *listing* of draft/unlinked paths. For strict confidentiality of draft images even by direct URL, switch `project-media` to `public = false` and serve signed URLs.
