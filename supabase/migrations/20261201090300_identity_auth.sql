-- =============================================================================
-- 0004 — Identity, users, roles, user_roles
-- Login memakai username (siswa tanpa Google). Auth Supabase tetap memakai
-- email sintetis internal; pemetaan username -> email dilakukan via
-- user_identities + RPC resolve_login_identifier().
-- =============================================================================

create table if not exists public.users (
  id            uuid primary key references auth.users(id) on delete cascade,
  school_id     uuid not null references public.schools(id) on delete cascade,
  full_name     text not null,
  email         text,                           -- email auth (bisa sintetis)
  primary_role  public.app_role not null default 'guru',
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists idx_users_school on public.users(school_id);
create unique index if not exists uq_users_email on public.users(lower(email)) where email is not null;

-- Hubungkan guru & siswa ke user login (circular-safe: kolom sudah ada)
alter table public.teachers
  add constraint fk_teachers_user foreign key (user_id) references public.users(id) on delete set null;
alter table public.students
  add constraint fk_students_user foreign key (user_id) references public.users(id) on delete set null;

create unique index if not exists uq_teachers_user on public.teachers(user_id) where user_id is not null;
create unique index if not exists uq_students_user on public.students(user_id) where user_id is not null;

-- ---------------------------------------------------------------------------
-- Identitas login: satu user dapat punya beberapa identitas (username, NIP,
-- NISN, NIPD, email sekolah). Semua pencarian login lewat tabel ini.
-- ---------------------------------------------------------------------------
create table if not exists public.user_identities (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.users(id) on delete cascade,
  school_id      uuid not null references public.schools(id) on delete cascade,
  identity_type  public.identity_type not null,
  value          text not null,
  is_primary     boolean not null default false,
  created_at     timestamptz not null default now(),
  unique (school_id, identity_type, value)
);
create index if not exists idx_user_identities_user on public.user_identities(user_id);

-- ---------------------------------------------------------------------------
-- Role master
-- ---------------------------------------------------------------------------
create table if not exists public.roles (
  id           uuid primary key default gen_random_uuid(),
  code         public.app_role not null unique,
  name         text not null,
  description  text,
  created_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Penugasan role ke user. scope_classroom_id dipakai untuk wali_kelas.
-- ---------------------------------------------------------------------------
create table if not exists public.user_roles (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references public.users(id) on delete cascade,
  role_id             uuid not null references public.roles(id) on delete cascade,
  school_id           uuid not null references public.schools(id) on delete cascade,
  scope_classroom_id  uuid references public.classrooms(id) on delete set null,
  created_at          timestamptz not null default now(),
  unique (user_id, role_id, school_id, scope_classroom_id)
);
create index if not exists idx_user_roles_user on public.user_roles(user_id);

do $$
begin
  drop trigger if exists trg_users_updated on public.users;
  create trigger trg_users_updated before update on public.users
    for each row execute function public.set_updated_at();
end $$;

-- Seed role master (idempotent)
insert into public.roles (code, name, description) values
  ('superadmin',     'SuperAdmin',     'Akses teknis penuh, kelola role & konfigurasi'),
  ('operator',       'Operator',       'Operator Dapodik: import, validasi, ekspor'),
  ('kepala_sekolah', 'Kepala Sekolah', 'Baca seluruh data & dashboard, approval'),
  ('guru',           'Guru',           'Guru mata pelajaran'),
  ('wali_kelas',     'Wali Kelas',     'Guru dengan amanah wali kelas'),
  ('siswa',          'Siswa',          'Peserta didik')
on conflict (code) do nothing;
