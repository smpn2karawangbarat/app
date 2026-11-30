-- =============================================================================
-- 0002 — Core reference: schools, academic_years, semesters
-- =============================================================================
create table if not exists public.schools (
  id            uuid primary key default gen_random_uuid(),
  npsn          text not null unique,
  name          text not null,
  level         text not null default 'SMP',
  status        text not null default 'Negeri',
  address       text,
  kelurahan     text,
  kecamatan     text,
  kabupaten     text,
  provinsi      text,
  kode_pos      text,
  phone         text,
  email         text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  is_active     boolean not null default true
);

create table if not exists public.academic_years (
  id            uuid primary key default gen_random_uuid(),
  school_id     uuid not null references public.schools(id) on delete cascade,
  code          text not null,              -- contoh: 2026/2027
  name          text not null,
  start_date    date,
  end_date      date,
  is_active     boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (school_id, code)
);

create table if not exists public.semesters (
  id                uuid primary key default gen_random_uuid(),
  school_id         uuid not null references public.schools(id) on delete cascade,
  academic_year_id  uuid not null references public.academic_years(id) on delete cascade,
  code              text not null,          -- kode Dapodik: 20261 / 20262
  semester_no       smallint not null check (semester_no in (1, 2)),
  name              text not null,          -- Ganjil / Genap
  start_date        date,
  end_date          date,
  is_active         boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (academic_year_id, code),
  unique (academic_year_id, semester_no)
);

create index if not exists idx_academic_years_school on public.academic_years(school_id);
create index if not exists idx_semesters_school on public.semesters(school_id);

drop trigger if exists trg_schools_updated on public.schools;
create trigger trg_schools_updated before update on public.schools
  for each row execute function public.set_updated_at();

drop trigger if exists trg_academic_years_updated on public.academic_years;
create trigger trg_academic_years_updated before update on public.academic_years
  for each row execute function public.set_updated_at();

drop trigger if exists trg_semesters_updated on public.semesters;
create trigger trg_semesters_updated before update on public.semesters
  for each row execute function public.set_updated_at();
