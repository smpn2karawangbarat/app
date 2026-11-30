-- =============================================================================
-- 0003 — Academic structure
-- teachers, subjects, classrooms, students, class_memberships, teaching_assignments
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Guru / PTK
-- Catatan audit: NUPTK di sheet "Daftar Guru" kosong; NUPTK tersedia di
-- sheet pembelajaran. Karena itu NUPTK nullable dan BUKAN primary key.
-- ---------------------------------------------------------------------------
create table if not exists public.teachers (
  id                uuid primary key default gen_random_uuid(),
  school_id         uuid not null references public.schools(id) on delete cascade,
  user_id           uuid,                       -- FK ke users ditambahkan di 0004
  dapodik_id        text,
  nuptk             text,
  nip               text,
  full_name         text not null,
  normalized_name   text not null,
  gender            public.gender_type,
  employment_type   text,
  ptk_type          text,
  email             text,
  needs_review      boolean not null default false,
  is_active         boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create unique index if not exists uq_teachers_school_nuptk
  on public.teachers(school_id, nuptk) where nuptk is not null and nuptk <> '';
create unique index if not exists uq_teachers_school_nip
  on public.teachers(school_id, nip) where nip is not null and nip <> '';
create index if not exists idx_teachers_school on public.teachers(school_id);
create index if not exists idx_teachers_name on public.teachers(school_id, normalized_name, gender);

-- ---------------------------------------------------------------------------
-- Mata pelajaran
-- ---------------------------------------------------------------------------
create table if not exists public.subjects (
  id            uuid primary key default gen_random_uuid(),
  school_id     uuid not null references public.schools(id) on delete cascade,
  code          text not null,
  name          text not null,
  curriculum    text default 'Kurikulum SMP Merdeka',
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (school_id, code)
);

-- ---------------------------------------------------------------------------
-- Rombongan belajar (per tahun pelajaran)
-- Kunci: (academic_year_id, grade_level, parallel)
-- ---------------------------------------------------------------------------
create table if not exists public.classrooms (
  id                uuid primary key default gen_random_uuid(),
  school_id         uuid not null references public.schools(id) on delete cascade,
  academic_year_id  uuid not null references public.academic_years(id) on delete cascade,
  grade_level       smallint not null check (grade_level between 1 and 12),
  parallel          text not null,              -- 'A'..'J'
  name              text not null,              -- '7.A'
  class_type        text default 'Kelas',
  curriculum        text default 'Kurikulum SMP Merdeka',
  student_count     integer default 0,
  is_active         boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (academic_year_id, grade_level, parallel)
);

create index if not exists idx_classrooms_school on public.classrooms(school_id);
create index if not exists idx_classrooms_year on public.classrooms(academic_year_id);

-- ---------------------------------------------------------------------------
-- Peserta didik
-- Kunci utama praktis: NIPD (nisd). NISN nullable (kosong di file audit).
-- ---------------------------------------------------------------------------
create table if not exists public.students (
  id                uuid primary key default gen_random_uuid(),
  school_id         uuid not null references public.schools(id) on delete cascade,
  user_id           uuid,                       -- FK ke users ditambahkan di 0004
  dapodik_id        text,
  nisn              text,
  nisd              text not null,              -- NIPD / nomor induk peserta didik
  full_name         text not null,
  normalized_name   text not null,
  gender            public.gender_type,
  birth_place       text,
  birth_date        date,
  religion          text,
  status            text not null default 'aktif',
  is_active         boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

create unique index if not exists uq_students_school_nisd
  on public.students(school_id, nisd);
create unique index if not exists uq_students_school_nisn
  on public.students(school_id, nisn) where nisn is not null and nisn <> '';
create index if not exists idx_students_school on public.students(school_id);
create index if not exists idx_students_name on public.students(school_id, normalized_name);

-- ---------------------------------------------------------------------------
-- Anggota rombel (relasi berwaktu)
-- ---------------------------------------------------------------------------
create table if not exists public.class_memberships (
  id                uuid primary key default gen_random_uuid(),
  school_id         uuid not null references public.schools(id) on delete cascade,
  student_id        uuid not null references public.students(id) on delete cascade,
  classroom_id      uuid not null references public.classrooms(id) on delete cascade,
  academic_year_id  uuid not null references public.academic_years(id) on delete cascade,
  start_date        date,
  end_date          date,
  is_active         boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (student_id, classroom_id)
);

-- Satu siswa hanya boleh punya satu keanggotaan aktif per tahun pelajaran.
create unique index if not exists uq_class_memberships_active
  on public.class_memberships(student_id, academic_year_id)
  where is_active;

create index if not exists idx_class_memberships_classroom
  on public.class_memberships(classroom_id);
create index if not exists idx_class_memberships_student
  on public.class_memberships(student_id);

-- ---------------------------------------------------------------------------
-- Pembelajaran (relasi Rombel–Mapel–Guru per semester)
-- Kunci bisnis: (semester_id, classroom_id, subject_id, teacher_id)
-- teacher_nuptk_raw / teacher_name_raw disimpan untuk audit.
-- ---------------------------------------------------------------------------
create table if not exists public.teaching_assignments (
  id                  uuid primary key default gen_random_uuid(),
  school_id           uuid not null references public.schools(id) on delete cascade,
  semester_id         uuid not null references public.semesters(id) on delete cascade,
  classroom_id        uuid not null references public.classrooms(id) on delete cascade,
  subject_id          uuid not null references public.subjects(id) on delete cascade,
  teacher_id          uuid not null references public.teachers(id) on delete restrict,
  teacher_nuptk_raw   text,
  teacher_name_raw    text,
  is_homeroom         boolean not null default false,
  jjm                 integer not null default 0 check (jjm >= 0),
  sk_number           text,
  sk_date             date,
  curriculum_status   text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (semester_id, classroom_id, subject_id, teacher_id)
);

create index if not exists idx_teaching_assignments_semester
  on public.teaching_assignments(semester_id);
create index if not exists idx_teaching_assignments_classroom
  on public.teaching_assignments(classroom_id);
create index if not exists idx_teaching_assignments_teacher
  on public.teaching_assignments(teacher_id);
create index if not exists idx_teaching_assignments_subject
  on public.teaching_assignments(subject_id);

-- Hanya satu guru "Induk" (wali kelas) per rombel per semester.
create unique index if not exists uq_teaching_assignments_homeroom
  on public.teaching_assignments(semester_id, classroom_id)
  where is_homeroom;

-- Triggers updated_at
do $$
declare t text;
begin
  foreach t in array array['teachers','subjects','classrooms','students','class_memberships','teaching_assignments']
  loop
    execute format('drop trigger if exists trg_%s_updated on public.%I;', t, t);
    execute format('create trigger trg_%s_updated before update on public.%I for each row execute function public.set_updated_at();', t, t);
  end loop;
end $$;
