-- =============================================================================
-- 0053 - Fase 1.2: profil siswa (Kategori 2), orang tua/wali (Kategori 3),
--        suplemen biodata, dan status komparasi Dapodik vs SIM
--   * profile_field_values  : nilai per field, dua sumber terpisah (dapodik / sim)
--   * profile_compare_status: hasil rekonsiliasi operator per siswa+field
--   * student_guardians     : data Ayah/Ibu/Wali (alamat terpisah, HP, pekerjaan)
--   * biodata_supplements   : status_dalam_keluarga, jenis_tinggal, dst.
--   NIK TIDAK disimpan (D-2). Tabel inti tidak diubah. Penulisan oleh walas/siswa/
--   orang tua dilakukan RPC SECURITY DEFINER (Fase 3); policy langsung hanya
--   admin. Policy baca orang tua ditambahkan di migrasi 1.5 (is_guardian_of).
--   Audit perubahan dicatat oleh RPC ke audit_logs (trigger audit generik B-14 belum ada).
-- Rujukan: BLUEPRINT_DAPODIK_BIODATA.md bagian 1A, 3.3, 3.5, 4.2.
-- Aditif dan idempoten.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1) profile_field_values (Kategori 2: dua nilai terpisah)
-- ---------------------------------------------------------------------------
create table if not exists public.profile_field_values (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references public.schools(id) on delete cascade,
  student_id  uuid not null references public.students(id) on delete cascade,
  field_key   text not null
              check (field_key in ('address','rt','rw','kelurahan','kecamatan',
                                   'previous_school','child_order','phone_home','phone_mobile')),
  source      text not null check (source in ('dapodik','sim')),
  value       text,
  updated_by  uuid references public.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (student_id, field_key, source)
);
create index if not exists idx_profile_field_values_school
  on public.profile_field_values(school_id, student_id);

drop trigger if exists trg_profile_field_values_updated on public.profile_field_values;
create trigger trg_profile_field_values_updated before update on public.profile_field_values
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 2) profile_compare_status (rekonsiliasi operator)
-- ---------------------------------------------------------------------------
create table if not exists public.profile_compare_status (
  id           uuid primary key default gen_random_uuid(),
  school_id    uuid not null references public.schools(id) on delete cascade,
  student_id   uuid not null references public.students(id) on delete cascade,
  field_key    text not null
               check (field_key in ('address','rt','rw','kelurahan','kecamatan',
                                    'previous_school','child_order','phone_home','phone_mobile')),
  status       text not null default 'diff'
               check (status in ('match','diff','acknowledged','pending_dapodik')),
  note         text,
  resolved_by  uuid references public.users(id) on delete set null,
  resolved_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (student_id, field_key)
);
create index if not exists idx_profile_compare_status_school
  on public.profile_compare_status(school_id, status);

drop trigger if exists trg_profile_compare_status_updated on public.profile_compare_status;
create trigger trg_profile_compare_status_updated before update on public.profile_compare_status
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 3) student_guardians (Kategori 3: Ayah / Ibu / Wali)
--    Alamat Ayah, Ibu, Wali terpisah. Pintasan "samakan alamat" ada di UI.
-- ---------------------------------------------------------------------------
create table if not exists public.student_guardians (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references public.schools(id) on delete cascade,
  student_id  uuid not null references public.students(id) on delete cascade,
  relation    text not null check (relation in ('ayah','ibu','wali')),
  full_name   text,
  occupation  text,
  phone       text,
  address     text,
  birth_year  integer check (birth_year is null or birth_year between 1900 and 2100),
  education   text,
  -- Hubungan wali dengan peserta didik (hanya bermakna bila relation = 'wali').
  -- Pilihan standar; 'Lainnya' memakai isian bebas di hubungan_wali_lainnya.
  hubungan_wali text
              check (hubungan_wali is null or hubungan_wali in
                     ('Kakek / Nenek','Paman / Bibi','Kakak','Saudara Kandung/Kerabat','Orang Tua Asuh','Lainnya')),
  hubungan_wali_lainnya text,
  source      text not null default 'sim' check (source in ('dapodik','sim')),
  updated_by  uuid references public.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (student_id, relation),
  constraint ck_student_guardians_hubungan_wali
    check (hubungan_wali is null or relation = 'wali'),
  constraint ck_student_guardians_hubungan_lainnya
    check (hubungan_wali_lainnya is null or hubungan_wali = 'Lainnya')
);
create index if not exists idx_student_guardians_school
  on public.student_guardians(school_id, student_id);

drop trigger if exists trg_student_guardians_updated on public.student_guardians;
create trigger trg_student_guardians_updated before update on public.student_guardians
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 4) biodata_supplements (data yang tidak ada di WebService Dapodik)
--    Aturan jenis_tinggal = 'Wali' => blok Data Wali wajib lengkap ditegakkan
--    di RPC biodata_submit (Fase 3), bukan di constraint tabel.
-- ---------------------------------------------------------------------------
create table if not exists public.biodata_supplements (
  id                    uuid primary key default gen_random_uuid(),
  school_id             uuid not null references public.schools(id) on delete cascade,
  student_id            uuid not null references public.students(id) on delete cascade,
  status_dalam_keluarga text
                        check (status_dalam_keluarga is null or status_dalam_keluarga in
                               ('Anak Kandung','Anak Tiri','Anak Angkat')),
  jenis_tinggal         text
                        check (jenis_tinggal is null or jenis_tinggal in
                               ('Bersama Orang Tua','Wali','Kos','Asrama','Panti Asuhan','Lainnya')),
  admitted_class        text,
  admitted_date         date,
  notes                 text,
  updated_by            uuid references public.users(id) on delete set null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (student_id)
);
create index if not exists idx_biodata_supplements_school
  on public.biodata_supplements(school_id);

drop trigger if exists trg_biodata_supplements_updated on public.biodata_supplements;
create trigger trg_biodata_supplements_updated before update on public.biodata_supplements
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 5) RLS
--    Baca : staf sekolah, walas siswa, siswa itu sendiri.
--    Tulis: admin sekolah (walas/siswa/ortu menulis lewat RPC definer).
--    Guru mapel tidak punya akses. Orang tua: policy ditambah di migrasi 1.5.
-- ---------------------------------------------------------------------------
alter table public.profile_field_values enable row level security;
alter table public.profile_compare_status enable row level security;
alter table public.student_guardians enable row level security;
alter table public.biodata_supplements enable row level security;

-- profile_field_values
drop policy if exists profile_field_values_select on public.profile_field_values;
create policy profile_field_values_select on public.profile_field_values
  for select to authenticated
  using (
    school_id = public.current_school_id()
    and (
      public.is_staff()
      or public.is_walas_of_student(student_id)
      or student_id = public.current_student_id()
    )
  );

drop policy if exists profile_field_values_write on public.profile_field_values;
create policy profile_field_values_write on public.profile_field_values
  for all to authenticated
  using (school_id = public.current_school_id() and public.is_admin())
  with check (school_id = public.current_school_id() and public.is_admin());

-- profile_compare_status (operator/staf; siswa tidak perlu melihat selisih)
drop policy if exists profile_compare_status_select on public.profile_compare_status;
create policy profile_compare_status_select on public.profile_compare_status
  for select to authenticated
  using (
    school_id = public.current_school_id()
    and (public.is_staff() or public.is_walas_of_student(student_id))
  );

drop policy if exists profile_compare_status_write on public.profile_compare_status;
create policy profile_compare_status_write on public.profile_compare_status
  for all to authenticated
  using (school_id = public.current_school_id() and public.is_admin())
  with check (school_id = public.current_school_id() and public.is_admin());

-- student_guardians
drop policy if exists student_guardians_select on public.student_guardians;
create policy student_guardians_select on public.student_guardians
  for select to authenticated
  using (
    school_id = public.current_school_id()
    and (
      public.is_staff()
      or public.is_walas_of_student(student_id)
      or student_id = public.current_student_id()
    )
  );

drop policy if exists student_guardians_write on public.student_guardians;
create policy student_guardians_write on public.student_guardians
  for all to authenticated
  using (school_id = public.current_school_id() and public.is_admin())
  with check (school_id = public.current_school_id() and public.is_admin());

-- biodata_supplements
drop policy if exists biodata_supplements_select on public.biodata_supplements;
create policy biodata_supplements_select on public.biodata_supplements
  for select to authenticated
  using (
    school_id = public.current_school_id()
    and (
      public.is_staff()
      or public.is_walas_of_student(student_id)
      or student_id = public.current_student_id()
    )
  );

drop policy if exists biodata_supplements_write on public.biodata_supplements;
create policy biodata_supplements_write on public.biodata_supplements
  for all to authenticated
  using (school_id = public.current_school_id() and public.is_admin())
  with check (school_id = public.current_school_id() and public.is_admin());

grant select, insert, update, delete on public.profile_field_values to authenticated;
grant select, insert, update, delete on public.profile_compare_status to authenticated;
grant select, insert, update, delete on public.student_guardians to authenticated;
grant select, insert, update, delete on public.biodata_supplements to authenticated;
