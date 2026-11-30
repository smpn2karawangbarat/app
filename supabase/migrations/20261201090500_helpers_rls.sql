-- =============================================================================
-- 0006 — Helper functions & Row Level Security
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Helper: identitas & role pemanggil
-- ---------------------------------------------------------------------------
create or replace function public.current_school_id()
returns uuid
language sql stable security definer set search_path = public
as $$
  select school_id from public.users
  where id = auth.uid() and is_active
  limit 1
$$;

create or replace function public.current_primary_role()
returns public.app_role
language sql stable security definer set search_path = public
as $$
  select primary_role from public.users where id = auth.uid() and is_active limit 1
$$;

create or replace function public.has_role(p_role public.app_role)
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(
    (select primary_role = p_role from public.users where id = auth.uid() and is_active limit 1),
    false
  )
  or exists (
    select 1 from public.user_roles ur
    join public.roles r on r.id = ur.role_id
    where ur.user_id = auth.uid() and r.code = p_role
  )
$$;

create or replace function public.has_any_role(p_roles public.app_role[])
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from unnest(p_roles) rr
    where public.has_role(rr)
  )
$$;

-- Staf = superadmin / operator / kepala sekolah
create or replace function public.is_staff()
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.has_any_role(array['superadmin','operator','kepala_sekolah']::public.app_role[])
$$;

-- Admin operasional = superadmin / operator (boleh menulis data referensi)
create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.has_any_role(array['superadmin','operator']::public.app_role[])
$$;

create or replace function public.current_teacher_id()
returns uuid
language sql stable security definer set search_path = public
as $$
  select id from public.teachers where user_id = auth.uid() limit 1
$$;

create or replace function public.current_student_id()
returns uuid
language sql stable security definer set search_path = public
as $$
  select id from public.students where user_id = auth.uid() limit 1
$$;

create or replace function public.teaches_classroom(p_classroom uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.teaching_assignments ta
    where ta.classroom_id = p_classroom
      and ta.teacher_id = public.current_teacher_id()
  )
$$;

create or replace function public.is_homeroom_of(p_classroom uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.teaching_assignments ta
    where ta.classroom_id = p_classroom
      and ta.is_homeroom
      and ta.teacher_id = public.current_teacher_id()
  )
$$;

create or replace function public.student_in_my_class(p_student uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1
    from public.class_memberships cm
    join public.teaching_assignments ta on ta.classroom_id = cm.classroom_id
    where cm.student_id = p_student
      and ta.teacher_id = public.current_teacher_id()
  )
$$;

-- ---------------------------------------------------------------------------
-- RLS aktif di semua tabel
-- ---------------------------------------------------------------------------
alter table public.schools              enable row level security;
alter table public.academic_years       enable row level security;
alter table public.semesters            enable row level security;
alter table public.teachers             enable row level security;
alter table public.subjects             enable row level security;
alter table public.classrooms           enable row level security;
alter table public.students             enable row level security;
alter table public.class_memberships    enable row level security;
alter table public.teaching_assignments enable row level security;
alter table public.users                enable row level security;
alter table public.user_identities      enable row level security;
alter table public.roles                enable row level security;
alter table public.user_roles           enable row level security;
alter table public.dapodik_imports      enable row level security;
alter table public.import_issues        enable row level security;
alter table public.audit_logs           enable row level security;

-- ---------------------------------------------------------------------------
-- Schools
-- ---------------------------------------------------------------------------
drop policy if exists schools_select on public.schools;
create policy schools_select on public.schools
  for select to authenticated
  using (id = public.current_school_id());

drop policy if exists schools_update on public.schools;
create policy schools_update on public.schools
  for update to authenticated
  using (id = public.current_school_id() and public.is_admin())
  with check (id = public.current_school_id() and public.is_admin());

-- ---------------------------------------------------------------------------
-- Academic years & semesters
-- ---------------------------------------------------------------------------
drop policy if exists academic_years_select on public.academic_years;
create policy academic_years_select on public.academic_years
  for select to authenticated
  using (school_id = public.current_school_id());

drop policy if exists academic_years_write on public.academic_years;
create policy academic_years_write on public.academic_years
  for all to authenticated
  using (school_id = public.current_school_id() and public.is_admin())
  with check (school_id = public.current_school_id() and public.is_admin());

drop policy if exists semesters_select on public.semesters;
create policy semesters_select on public.semesters
  for select to authenticated
  using (school_id = public.current_school_id());

drop policy if exists semesters_write on public.semesters;
create policy semesters_write on public.semesters
  for all to authenticated
  using (school_id = public.current_school_id() and public.is_admin())
  with check (school_id = public.current_school_id() and public.is_admin());

-- ---------------------------------------------------------------------------
-- Subjects
-- ---------------------------------------------------------------------------
drop policy if exists subjects_select on public.subjects;
create policy subjects_select on public.subjects
  for select to authenticated
  using (school_id = public.current_school_id());

drop policy if exists subjects_write on public.subjects;
create policy subjects_write on public.subjects
  for all to authenticated
  using (school_id = public.current_school_id() and public.is_admin())
  with check (school_id = public.current_school_id() and public.is_admin());

-- ---------------------------------------------------------------------------
-- Classrooms
-- ---------------------------------------------------------------------------
drop policy if exists classrooms_select on public.classrooms;
create policy classrooms_select on public.classrooms
  for select to authenticated
  using (school_id = public.current_school_id());

drop policy if exists classrooms_write on public.classrooms;
create policy classrooms_write on public.classrooms
  for all to authenticated
  using (school_id = public.current_school_id() and public.is_admin())
  with check (school_id = public.current_school_id() and public.is_admin());

-- ---------------------------------------------------------------------------
-- Teachers
--   - staf & guru/wali kelas: lihat direktori guru
--   - guru: lihat dirinya sendiri
--   - siswa: TIDAK boleh lihat tabel guru
-- ---------------------------------------------------------------------------
drop policy if exists teachers_select on public.teachers;
create policy teachers_select on public.teachers
  for select to authenticated
  using (
    school_id = public.current_school_id()
    and (
      public.is_staff()
      or public.has_any_role(array['guru','wali_kelas']::public.app_role[])
      or (user_id = auth.uid())
    )
  );

drop policy if exists teachers_write on public.teachers;
create policy teachers_write on public.teachers
  for all to authenticated
  using (school_id = public.current_school_id() and public.is_admin())
  with check (school_id = public.current_school_id() and public.is_admin());

-- ---------------------------------------------------------------------------
-- Students
--   - staf: semua siswa sekolah
--   - guru/wali: siswa yang diajar / kelasnya
--   - siswa: dirinya sendiri
-- ---------------------------------------------------------------------------
drop policy if exists students_select on public.students;
create policy students_select on public.students
  for select to authenticated
  using (
    school_id = public.current_school_id()
    and (
      public.is_staff()
      or (user_id = auth.uid())
      or (public.has_any_role(array['guru','wali_kelas']::public.app_role[])
          and public.student_in_my_class(id))
    )
  );

drop policy if exists students_write on public.students;
create policy students_write on public.students
  for all to authenticated
  using (school_id = public.current_school_id() and public.is_admin())
  with check (school_id = public.current_school_id() and public.is_admin());

-- ---------------------------------------------------------------------------
-- Class memberships
-- ---------------------------------------------------------------------------
drop policy if exists class_memberships_select on public.class_memberships;
create policy class_memberships_select on public.class_memberships
  for select to authenticated
  using (
    school_id = public.current_school_id()
    and (
      public.is_staff()
      or public.teaches_classroom(classroom_id)
      or (student_id = public.current_student_id())
    )
  );

drop policy if exists class_memberships_write on public.class_memberships;
create policy class_memberships_write on public.class_memberships
  for all to authenticated
  using (school_id = public.current_school_id() and public.is_admin())
  with check (school_id = public.current_school_id() and public.is_admin());

-- ---------------------------------------------------------------------------
-- Teaching assignments
-- ---------------------------------------------------------------------------
drop policy if exists teaching_assignments_select on public.teaching_assignments;
create policy teaching_assignments_select on public.teaching_assignments
  for select to authenticated
  using (
    school_id = public.current_school_id()
    and (
      public.is_staff()
      or (teacher_id = public.current_teacher_id())
      or exists (
        select 1 from public.class_memberships cm
        where cm.classroom_id = teaching_assignments.classroom_id
          and cm.student_id = public.current_student_id()
          and cm.is_active
      )
    )
  );

drop policy if exists teaching_assignments_write on public.teaching_assignments;
create policy teaching_assignments_write on public.teaching_assignments
  for all to authenticated
  using (school_id = public.current_school_id() and public.is_admin())
  with check (school_id = public.current_school_id() and public.is_admin());

-- ---------------------------------------------------------------------------
-- Users / identities / roles
-- ---------------------------------------------------------------------------
drop policy if exists users_select on public.users;
create policy users_select on public.users
  for select to authenticated
  using (
    id = auth.uid()
    or (school_id = public.current_school_id() and public.is_staff())
  );

drop policy if exists users_update_self on public.users;
create policy users_update_self on public.users
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

drop policy if exists users_manage on public.users;
create policy users_manage on public.users
  for all to authenticated
  using (school_id = public.current_school_id() and public.has_role('superadmin'))
  with check (school_id = public.current_school_id() and public.has_role('superadmin'));

drop policy if exists user_identities_select on public.user_identities;
create policy user_identities_select on public.user_identities
  for select to authenticated
  using (
    user_id = auth.uid()
    or (school_id = public.current_school_id() and public.is_staff())
  );

drop policy if exists user_identities_manage on public.user_identities;
create policy user_identities_manage on public.user_identities
  for all to authenticated
  using (school_id = public.current_school_id() and public.has_role('superadmin'))
  with check (school_id = public.current_school_id() and public.has_role('superadmin'));

drop policy if exists roles_select on public.roles;
create policy roles_select on public.roles
  for select to authenticated
  using (true);

drop policy if exists roles_manage on public.roles;
create policy roles_manage on public.roles
  for all to authenticated
  using (public.has_role('superadmin'))
  with check (public.has_role('superadmin'));

drop policy if exists user_roles_select on public.user_roles;
create policy user_roles_select on public.user_roles
  for select to authenticated
  using (
    user_id = auth.uid()
    or (school_id = public.current_school_id() and public.is_staff())
  );

drop policy if exists user_roles_manage on public.user_roles;
create policy user_roles_manage on public.user_roles
  for all to authenticated
  using (school_id = public.current_school_id() and public.has_role('superadmin'))
  with check (school_id = public.current_school_id() and public.has_role('superadmin'));

-- ---------------------------------------------------------------------------
-- Import tracking (hanya staf)
-- ---------------------------------------------------------------------------
drop policy if exists dapodik_imports_select on public.dapodik_imports;
create policy dapodik_imports_select on public.dapodik_imports
  for select to authenticated
  using (school_id = public.current_school_id() and public.is_staff());

drop policy if exists dapodik_imports_write on public.dapodik_imports;
create policy dapodik_imports_write on public.dapodik_imports
  for all to authenticated
  using (school_id = public.current_school_id() and public.is_admin())
  with check (school_id = public.current_school_id() and public.is_admin());

drop policy if exists import_issues_select on public.import_issues;
create policy import_issues_select on public.import_issues
  for select to authenticated
  using (
    exists (
      select 1 from public.dapodik_imports i
      where i.id = import_issues.import_id
        and i.school_id = public.current_school_id()
        and public.is_staff()
    )
  );

drop policy if exists import_issues_write on public.import_issues;
create policy import_issues_write on public.import_issues
  for all to authenticated
  using (
    exists (
      select 1 from public.dapodik_imports i
      where i.id = import_issues.import_id
        and i.school_id = public.current_school_id()
        and public.is_admin()
    )
  )
  with check (
    exists (
      select 1 from public.dapodik_imports i
      where i.id = import_issues.import_id
        and i.school_id = public.current_school_id()
        and public.is_admin()
    )
  );

-- ---------------------------------------------------------------------------
-- Audit logs: hanya superadmin & kepala sekolah (baca)
-- ---------------------------------------------------------------------------
drop policy if exists audit_logs_select on public.audit_logs;
create policy audit_logs_select on public.audit_logs
  for select to authenticated
  using (
    school_id = public.current_school_id()
    and public.has_any_role(array['superadmin','kepala_sekolah']::public.app_role[])
  );

-- Insert audit hanya lewat service role / fungsi security definer.
drop policy if exists audit_logs_insert on public.audit_logs;
create policy audit_logs_insert on public.audit_logs
  for insert to service_role
  with check (true);
