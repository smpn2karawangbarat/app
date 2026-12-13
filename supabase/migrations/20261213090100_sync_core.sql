-- =============================================================================
-- 0052 - Fase 1.1: inti sinkron Dapodik Opsi A (Sinkron v1 = Peserta Didik)
--   * dapodik_sync_runs : riwayat tiap sinkron (berkas, hash, status, hitungan)
--   * dapodik_id_map    : pemetaan ID Dapodik -> ID lokal (tabel inti TIDAK diubah)
--   Tanpa DELETE data akademik: baris yang tidak muncul di paket hanya ditandai
--   is_present = false. Penulisan data master dilakukan RPC SECURITY DEFINER
--   (Fase 2); policy tulis langsung hanya untuk admin sekolah.
-- Rujukan: BLUEPRINT_DAPODIK_BIODATA.md bagian 3.3-3.4 dan 1A.5.
-- Aditif dan idempoten.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1) Riwayat sinkron
-- ---------------------------------------------------------------------------
create table if not exists public.dapodik_sync_runs (
  id              uuid primary key default gen_random_uuid(),
  school_id       uuid not null references public.schools(id) on delete cascade,
  entity          text not null default 'student'
                  check (entity in ('student','teacher','classroom','class_membership','teaching_assignment','extracurricular')),
  semester_code   text,
  package_version text not null default '2.0',
  file_name       text,
  file_hash       text,
  status          text not null default 'previewed'
                  check (status in ('previewed','running','completed','completed_with_warnings','failed')),
  counts          jsonb not null default '{}'::jsonb,
  issues          jsonb not null default '[]'::jsonb,
  started_by      uuid references public.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists idx_dapodik_sync_runs_school
  on public.dapodik_sync_runs(school_id, created_at desc);
-- Berkas yang sama tidak boleh diterapkan dua kali bila run sebelumnya sukses.
create unique index if not exists uq_dapodik_sync_runs_file
  on public.dapodik_sync_runs(school_id, entity, file_hash)
  where file_hash is not null and status in ('completed','completed_with_warnings');

drop trigger if exists trg_dapodik_sync_runs_updated on public.dapodik_sync_runs;
create trigger trg_dapodik_sync_runs_updated before update on public.dapodik_sync_runs
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 2) Pemetaan ID Dapodik -> ID lokal
-- ---------------------------------------------------------------------------
create table if not exists public.dapodik_id_map (
  id             uuid primary key default gen_random_uuid(),
  school_id      uuid not null references public.schools(id) on delete cascade,
  entity         text not null
                 check (entity in ('student','teacher','classroom','class_membership','teaching_assignment','extracurricular')),
  dapodik_id     text not null,
  local_id       uuid not null,
  first_seen_run uuid references public.dapodik_sync_runs(id) on delete set null,
  last_seen_run  uuid references public.dapodik_sync_runs(id) on delete set null,
  is_present     boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (school_id, entity, dapodik_id)
);
create index if not exists idx_dapodik_id_map_local
  on public.dapodik_id_map(school_id, entity, local_id);
create index if not exists idx_dapodik_id_map_run
  on public.dapodik_id_map(last_seen_run);

drop trigger if exists trg_dapodik_id_map_updated on public.dapodik_id_map;
create trigger trg_dapodik_id_map_updated before update on public.dapodik_id_map
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 3) RLS: baca staf sekolah, tulis admin sekolah (RPC definer melewati RLS)
-- ---------------------------------------------------------------------------
alter table public.dapodik_sync_runs enable row level security;
alter table public.dapodik_id_map enable row level security;

drop policy if exists dapodik_sync_runs_select on public.dapodik_sync_runs;
create policy dapodik_sync_runs_select on public.dapodik_sync_runs
  for select to authenticated
  using (school_id = public.current_school_id() and public.is_staff());

drop policy if exists dapodik_sync_runs_write on public.dapodik_sync_runs;
create policy dapodik_sync_runs_write on public.dapodik_sync_runs
  for all to authenticated
  using (school_id = public.current_school_id() and public.is_admin())
  with check (school_id = public.current_school_id() and public.is_admin());

drop policy if exists dapodik_id_map_select on public.dapodik_id_map;
create policy dapodik_id_map_select on public.dapodik_id_map
  for select to authenticated
  using (school_id = public.current_school_id() and public.is_staff());

drop policy if exists dapodik_id_map_write on public.dapodik_id_map;
create policy dapodik_id_map_write on public.dapodik_id_map
  for all to authenticated
  using (school_id = public.current_school_id() and public.is_admin())
  with check (school_id = public.current_school_id() and public.is_admin());

grant select, insert, update, delete on public.dapodik_sync_runs to authenticated;
grant select, insert, update, delete on public.dapodik_id_map to authenticated;
