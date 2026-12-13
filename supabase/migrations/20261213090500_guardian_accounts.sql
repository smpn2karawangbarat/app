-- =============================================================================
-- 0056 - Fase 1.5: akun & tautan Orang Tua (Portal Orang Tua, D-3/D-4)
--   * seed baris roles untuk nilai enum 'orang_tua' (nilai enum dibuat di 1.0,
--     transaksi terpisah, sehingga aman dipakai di sini)
--   * guardian_accounts      : profil akun orang tua (username ortu-<NIPD>, 1 akun/siswa)
--   * guardian_student_links : tautan akun -> siswa (satu akun bisa banyak anak)
--   * guardian_link_codes    : kode tautan sekali pakai (hanya hash disimpan)
--   * helper is_guardian_of(student_id), my_children()
--   * policy BACA orang tua pada tabel biodata baru (1.2 dan 1.4). Tabel inti
--     (students, class_memberships, assessment_*) TIDAK mendapat policy orang tua:
--     akses ke data akademik lewat RPC SECURITY DEFINER (Fase 4).
--   Penulisan oleh orang tua, pembuatan akun, penebusan kode, rate limit, dan audit
--   PARENT_VIEW dilakukan RPC definer (Fase 3/4); policy tulis langsung hanya admin.
--   Peran aktif Ayah/Ibu/Wali (acting_as) dikirim ke RPC tulis dan dicatat di audit_logs.
--   NIK tidak disimpan (D-2). Tabel inti tidak diubah.
-- Rujukan: BLUEPRINT_DAPODIK_BIODATA.md bagian 1A.1, 5.1-5.5.
-- Aditif dan idempoten.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1) Seed role master
-- ---------------------------------------------------------------------------
insert into public.roles (code, name, description) values
  ('orang_tua', 'Orang Tua/Wali', 'Orang tua atau wali peserta didik; hanya melihat anak tertaut')
on conflict (code) do nothing;

-- ---------------------------------------------------------------------------
-- 2) guardian_accounts
-- ---------------------------------------------------------------------------
create table if not exists public.guardian_accounts (
  id               uuid primary key default gen_random_uuid(),
  school_id        uuid not null references public.schools(id) on delete cascade,
  user_id          uuid not null references public.users(id) on delete cascade,
  full_name        text not null,
  relation_default text not null default 'ayah'
                   check (relation_default in ('ayah','ibu','wali')),
  is_active        boolean not null default true,
  last_login_at    timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (user_id)
);
create index if not exists idx_guardian_accounts_school
  on public.guardian_accounts(school_id);

drop trigger if exists trg_guardian_accounts_updated on public.guardian_accounts;
create trigger trg_guardian_accounts_updated before update on public.guardian_accounts
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 3) guardian_student_links
-- ---------------------------------------------------------------------------
create table if not exists public.guardian_student_links (
  id                  uuid primary key default gen_random_uuid(),
  school_id           uuid not null references public.schools(id) on delete cascade,
  guardian_user_id    uuid not null references public.users(id) on delete cascade,
  student_id          uuid not null references public.students(id) on delete cascade,
  student_guardian_id uuid references public.student_guardians(id) on delete set null,
  relation            text not null default 'ayah'
                      check (relation in ('ayah','ibu','wali')),
  is_primary          boolean not null default false,
  verified_by         uuid references public.users(id) on delete set null,
  verified_at         timestamptz,
  is_active           boolean not null default true,
  deactivated_reason  text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (guardian_user_id, student_id)
);
create index if not exists idx_guardian_links_student
  on public.guardian_student_links(school_id, student_id);
create index if not exists idx_guardian_links_guardian
  on public.guardian_student_links(guardian_user_id) where is_active;

drop trigger if exists trg_guardian_student_links_updated on public.guardian_student_links;
create trigger trg_guardian_student_links_updated before update on public.guardian_student_links
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 4) guardian_link_codes (hanya hash; 8 karakter, 14 hari, sekali pakai)
--    attempts/locked_until mendukung batas 5 percobaan salah lalu kunci 15 menit.
-- ---------------------------------------------------------------------------
create table if not exists public.guardian_link_codes (
  id           uuid primary key default gen_random_uuid(),
  school_id    uuid not null references public.schools(id) on delete cascade,
  student_id   uuid not null references public.students(id) on delete cascade,
  relation     text not null default 'ayah'
               check (relation in ('ayah','ibu','wali')),
  code_hash    text not null,
  expires_at   timestamptz not null default (now() + interval '14 days'),
  used_at      timestamptz,
  used_by      uuid references public.users(id) on delete set null,
  attempts     integer not null default 0,
  locked_until timestamptz,
  created_by   uuid references public.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists idx_guardian_link_codes_student
  on public.guardian_link_codes(school_id, student_id);
create index if not exists idx_guardian_link_codes_hash
  on public.guardian_link_codes(code_hash) where used_at is null;

drop trigger if exists trg_guardian_link_codes_updated on public.guardian_link_codes;
create trigger trg_guardian_link_codes_updated before update on public.guardian_link_codes
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 5) Helper otorisasi orang tua (SECURITY DEFINER, STABLE)
--    Selalu memeriksa tautan AKTIF milik auth.uid() dan akun orang tua aktif.
-- ---------------------------------------------------------------------------
create or replace function public.is_guardian_of(p_student uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1
    from public.guardian_student_links l
    join public.guardian_accounts a on a.user_id = l.guardian_user_id and a.is_active
    where l.guardian_user_id = auth.uid()
      and l.student_id = p_student
      and l.is_active
      and l.school_id = public.current_school_id()
  )
$$;

create or replace function public.my_children()
returns setof uuid
language sql stable security definer set search_path = public
as $$
  select l.student_id
  from public.guardian_student_links l
  join public.guardian_accounts a on a.user_id = l.guardian_user_id and a.is_active
  join public.students s on s.id = l.student_id
  where l.guardian_user_id = auth.uid()
    and l.is_active
    and l.school_id = public.current_school_id()
    and s.is_active
$$;

grant execute on function public.is_guardian_of(uuid) to authenticated;
grant execute on function public.my_children() to authenticated;

-- ---------------------------------------------------------------------------
-- 6) RLS tabel akun/tautan/kode
--    guardian_accounts      : baca sendiri atau staf; tulis admin.
--    guardian_student_links : baca sendiri, staf, atau walas siswa; tulis admin.
--    guardian_link_codes    : hanya admin (walas membuat kode lewat RPC definer).
-- ---------------------------------------------------------------------------
alter table public.guardian_accounts enable row level security;
alter table public.guardian_student_links enable row level security;
alter table public.guardian_link_codes enable row level security;

drop policy if exists guardian_accounts_select on public.guardian_accounts;
create policy guardian_accounts_select on public.guardian_accounts
  for select to authenticated
  using (
    school_id = public.current_school_id()
    and (user_id = auth.uid() or public.is_staff())
  );

drop policy if exists guardian_accounts_write on public.guardian_accounts;
create policy guardian_accounts_write on public.guardian_accounts
  for all to authenticated
  using (school_id = public.current_school_id() and public.is_admin())
  with check (school_id = public.current_school_id() and public.is_admin());

drop policy if exists guardian_student_links_select on public.guardian_student_links;
create policy guardian_student_links_select on public.guardian_student_links
  for select to authenticated
  using (
    school_id = public.current_school_id()
    and (
      guardian_user_id = auth.uid()
      or public.is_staff()
      or public.is_walas_of_student(student_id)
    )
  );

drop policy if exists guardian_student_links_write on public.guardian_student_links;
create policy guardian_student_links_write on public.guardian_student_links
  for all to authenticated
  using (school_id = public.current_school_id() and public.is_admin())
  with check (school_id = public.current_school_id() and public.is_admin());

drop policy if exists guardian_link_codes_admin on public.guardian_link_codes;
create policy guardian_link_codes_admin on public.guardian_link_codes
  for all to authenticated
  using (school_id = public.current_school_id() and public.is_admin())
  with check (school_id = public.current_school_id() and public.is_admin());

grant select, insert, update, delete on public.guardian_accounts to authenticated;
grant select, insert, update, delete on public.guardian_student_links to authenticated;
grant select, insert, update, delete on public.guardian_link_codes to authenticated;

-- ---------------------------------------------------------------------------
-- 7) Policy BACA orang tua pada tabel biodata baru (permissive, di-OR dengan policy 1.2/1.4)
--    Hanya anak tertaut. profile_compare_status sengaja tidak dibuka untuk orang tua.
--    Penulisan orang tua tetap lewat RPC biodata_save_* (periode, status draft, acting_as).
-- ---------------------------------------------------------------------------
drop policy if exists student_guardians_select_ortu on public.student_guardians;
create policy student_guardians_select_ortu on public.student_guardians
  for select to authenticated
  using (school_id = public.current_school_id() and public.is_guardian_of(student_id));

drop policy if exists profile_field_values_select_ortu on public.profile_field_values;
create policy profile_field_values_select_ortu on public.profile_field_values
  for select to authenticated
  using (school_id = public.current_school_id() and public.is_guardian_of(student_id));

drop policy if exists biodata_supplements_select_ortu on public.biodata_supplements;
create policy biodata_supplements_select_ortu on public.biodata_supplements
  for select to authenticated
  using (school_id = public.current_school_id() and public.is_guardian_of(student_id));

drop policy if exists biodata_status_select_ortu on public.biodata_status;
create policy biodata_status_select_ortu on public.biodata_status
  for select to authenticated
  using (school_id = public.current_school_id() and public.is_guardian_of(student_id));
