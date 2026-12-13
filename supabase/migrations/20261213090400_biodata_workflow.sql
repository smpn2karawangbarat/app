-- =============================================================================
-- 0055 - Fase 1.4: alur kerja Biodata Rapor, master Kepala Sekolah, referensi wilayah,
--        dan bucket privat school-assets
--   * kepala_sekolah_periode : master Kepsek per periode + 1 baris default (fallback)
--   * biodata_periods        : masa pengisian dibuka/ditutup per tahun pelajaran
--   * biodata_status         : siklus draft -> diajukan -> divalidasi_walas -> final
--   * biodata_print_settings : pengaturan cetak per sekolah (kota, tanggal, logo, stempel)
--   * region_reference       : tabel wilayah (Kel./Desa) pengganti hardcode skrip Python
--   * bucket 'school-assets' : logo, stempel, TTD PNG transparan (privat)
--   Konvensi path storage: <school_id>/<jenis>/<nama-berkas> (jenis: logo, stamp, signature).
--   Kepsek: sekolah memakai 1 Kepsek aktif (is_default = true) untuk semua angkatan aktif;
--   baris per periode bersifat opsional dan diutamakan bila ada. Pemilihan Kepsek saat cetak
--   dilakukan RPC Fase 3. NIP bukan NIK dan tidak dikategorikan sensitif di skema ini.
--   Tabel inti tidak diubah. Penulisan oleh walas/siswa/ortu lewat RPC SECURITY DEFINER
--   (Fase 3); policy tulis langsung hanya admin. Policy ortu ditambah di migrasi 1.5.
-- Rujukan: BLUEPRINT_DAPODIK_BIODATA.md bagian 1A.4, 4.2, 4.3, 4.5.
-- Aditif dan idempoten.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1) kepala_sekolah_periode
-- ---------------------------------------------------------------------------
create table if not exists public.kepala_sekolah_periode (
  id               uuid primary key default gen_random_uuid(),
  school_id        uuid not null references public.schools(id) on delete cascade,
  academic_year_id uuid references public.academic_years(id) on delete set null,
  semester_id      uuid references public.semesters(id) on delete set null,
  full_name        text not null,
  nip              text,
  signature_path   text,
  valid_from       date,
  valid_to         date,
  is_default       boolean not null default false,
  is_active        boolean not null default true,
  created_by       uuid references public.users(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (valid_to is null or valid_from is null or valid_to >= valid_from)
);
create index if not exists idx_kepala_sekolah_periode_school
  on public.kepala_sekolah_periode(school_id, academic_year_id);
-- Hanya satu Kepsek default aktif per sekolah.
create unique index if not exists uq_kepala_sekolah_default
  on public.kepala_sekolah_periode(school_id)
  where is_default and is_active;

drop trigger if exists trg_kepala_sekolah_periode_updated on public.kepala_sekolah_periode;
create trigger trg_kepala_sekolah_periode_updated before update on public.kepala_sekolah_periode
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 2) biodata_periods
-- ---------------------------------------------------------------------------
create table if not exists public.biodata_periods (
  id               uuid primary key default gen_random_uuid(),
  school_id        uuid not null references public.schools(id) on delete cascade,
  academic_year_id uuid not null references public.academic_years(id) on delete cascade,
  semester_id      uuid references public.semesters(id) on delete set null,
  opens_at         timestamptz,
  closes_at        timestamptz,
  is_open          boolean not null default false,
  created_by       uuid references public.users(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (closes_at is null or opens_at is null or closes_at >= opens_at)
);
create unique index if not exists uq_biodata_periods_year
  on public.biodata_periods(school_id, academic_year_id);

drop trigger if exists trg_biodata_periods_updated on public.biodata_periods;
create trigger trg_biodata_periods_updated before update on public.biodata_periods
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 3) biodata_status
-- ---------------------------------------------------------------------------
create table if not exists public.biodata_status (
  id               uuid primary key default gen_random_uuid(),
  school_id        uuid not null references public.schools(id) on delete cascade,
  student_id       uuid not null references public.students(id) on delete cascade,
  academic_year_id uuid not null references public.academic_years(id) on delete cascade,
  status           text not null default 'draft'
                   check (status in ('draft','diajukan','divalidasi_walas','final')),
  needs_review     boolean not null default false,
  submitted_by     uuid references public.users(id) on delete set null,
  submitted_at     timestamptz,
  validated_by     uuid references public.users(id) on delete set null,
  validated_at     timestamptz,
  locked           boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (student_id, academic_year_id)
);
create index if not exists idx_biodata_status_school
  on public.biodata_status(school_id, academic_year_id, status);

drop trigger if exists trg_biodata_status_updated on public.biodata_status;
create trigger trg_biodata_status_updated before update on public.biodata_status
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 4) biodata_print_settings (satu baris per sekolah)
--    Nama/NIP/TTD Kepsek diambil dari kepala_sekolah_periode, bukan dari sini.
-- ---------------------------------------------------------------------------
create table if not exists public.biodata_print_settings (
  id           uuid primary key default gen_random_uuid(),
  school_id    uuid not null references public.schools(id) on delete cascade,
  city         text,
  signing_date date,
  logo_path    text,
  stamp_path   text,
  updated_by   uuid references public.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (school_id)
);

drop trigger if exists trg_biodata_print_settings_updated on public.biodata_print_settings;
create trigger trg_biodata_print_settings_updated before update on public.biodata_print_settings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 5) region_reference (Kel./Desa per kecamatan; data awal diisi migrasi/seed terpisah)
-- ---------------------------------------------------------------------------
create table if not exists public.region_reference (
  id         uuid primary key default gen_random_uuid(),
  school_id  uuid not null references public.schools(id) on delete cascade,
  kecamatan  text not null,
  name       text not null,
  type       text not null check (type in ('Kelurahan','Desa')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (school_id, kecamatan, name)
);
create index if not exists idx_region_reference_school
  on public.region_reference(school_id, kecamatan);

drop trigger if exists trg_region_reference_updated on public.region_reference;
create trigger trg_region_reference_updated before update on public.region_reference
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 6) RLS
--    kepala_sekolah_periode, biodata_periods, biodata_print_settings, region_reference:
--      baca semua pengguna sekolah (dibutuhkan saat cetak oleh walas/siswa), tulis admin.
--    biodata_status: baca staf, walas siswa, siswa itu sendiri; tulis admin.
-- ---------------------------------------------------------------------------
alter table public.kepala_sekolah_periode enable row level security;
alter table public.biodata_periods enable row level security;
alter table public.biodata_status enable row level security;
alter table public.biodata_print_settings enable row level security;
alter table public.region_reference enable row level security;

drop policy if exists kepala_sekolah_periode_select on public.kepala_sekolah_periode;
create policy kepala_sekolah_periode_select on public.kepala_sekolah_periode
  for select to authenticated
  using (school_id = public.current_school_id());

drop policy if exists kepala_sekolah_periode_write on public.kepala_sekolah_periode;
create policy kepala_sekolah_periode_write on public.kepala_sekolah_periode
  for all to authenticated
  using (school_id = public.current_school_id() and public.is_admin())
  with check (school_id = public.current_school_id() and public.is_admin());

drop policy if exists biodata_periods_select on public.biodata_periods;
create policy biodata_periods_select on public.biodata_periods
  for select to authenticated
  using (school_id = public.current_school_id());

drop policy if exists biodata_periods_write on public.biodata_periods;
create policy biodata_periods_write on public.biodata_periods
  for all to authenticated
  using (school_id = public.current_school_id() and public.is_admin())
  with check (school_id = public.current_school_id() and public.is_admin());

drop policy if exists biodata_status_select on public.biodata_status;
create policy biodata_status_select on public.biodata_status
  for select to authenticated
  using (
    school_id = public.current_school_id()
    and (
      public.is_staff()
      or public.is_walas_of_student(student_id)
      or student_id = public.current_student_id()
    )
  );

drop policy if exists biodata_status_write on public.biodata_status;
create policy biodata_status_write on public.biodata_status
  for all to authenticated
  using (school_id = public.current_school_id() and public.is_admin())
  with check (school_id = public.current_school_id() and public.is_admin());

drop policy if exists biodata_print_settings_select on public.biodata_print_settings;
create policy biodata_print_settings_select on public.biodata_print_settings
  for select to authenticated
  using (school_id = public.current_school_id());

drop policy if exists biodata_print_settings_write on public.biodata_print_settings;
create policy biodata_print_settings_write on public.biodata_print_settings
  for all to authenticated
  using (school_id = public.current_school_id() and public.is_admin())
  with check (school_id = public.current_school_id() and public.is_admin());

drop policy if exists region_reference_select on public.region_reference;
create policy region_reference_select on public.region_reference
  for select to authenticated
  using (school_id = public.current_school_id());

drop policy if exists region_reference_write on public.region_reference;
create policy region_reference_write on public.region_reference
  for all to authenticated
  using (school_id = public.current_school_id() and public.is_admin())
  with check (school_id = public.current_school_id() and public.is_admin());

grant select, insert, update, delete on public.kepala_sekolah_periode to authenticated;
grant select, insert, update, delete on public.biodata_periods to authenticated;
grant select, insert, update, delete on public.biodata_status to authenticated;
grant select, insert, update, delete on public.biodata_print_settings to authenticated;
grant select, insert, update, delete on public.region_reference to authenticated;

-- ---------------------------------------------------------------------------
-- 7) Bucket privat school-assets (logo, stempel, TTD PNG transparan; maks 2 MB)
--    Path wajib diawali <school_id>/ agar terisolasi antar sekolah.
--    Baca: pengguna sekolah itu (signed URL untuk cetak). Tulis: admin sekolah.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'school-assets', 'school-assets', false, 2097152,
  array['image/png', 'image/jpeg', 'image/jpg']
)
on conflict (id) do update
set public = false,
    file_size_limit = 2097152,
    allowed_mime_types = array['image/png', 'image/jpeg', 'image/jpg'];

drop policy if exists school_assets_storage_select on storage.objects;
create policy school_assets_storage_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'school-assets'
    and (storage.foldername(name))[1] = public.current_school_id()::text
  );

drop policy if exists school_assets_storage_insert on storage.objects;
create policy school_assets_storage_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'school-assets'
    and public.is_admin()
    and (storage.foldername(name))[1] = public.current_school_id()::text
  );

drop policy if exists school_assets_storage_update on storage.objects;
create policy school_assets_storage_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'school-assets'
    and public.is_admin()
    and (storage.foldername(name))[1] = public.current_school_id()::text
  )
  with check (
    bucket_id = 'school-assets'
    and public.is_admin()
    and (storage.foldername(name))[1] = public.current_school_id()::text
  );

drop policy if exists school_assets_storage_delete on storage.objects;
create policy school_assets_storage_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'school-assets'
    and public.is_admin()
    and (storage.foldername(name))[1] = public.current_school_id()::text
  );
