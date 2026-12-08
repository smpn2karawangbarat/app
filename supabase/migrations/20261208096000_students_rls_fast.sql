-- =============================================================================
-- 0046 — RLS siswa lebih cepat (daftar Siswa/Email Belajar/Rombel)
--   Masalah: policy students_select memanggil student_in_my_class(id) per baris
--   dan policy ALL untuk menulis juga ikut dievaluasi saat SELECT. Untuk 1.000
--   baris ini bisa 6–7 detik dan membuat query daftar siswa berat.
--   Solusi:
--     * has_any_role: satu query (tidak memanggil has_role per peran).
--     * my_student_ids(): set ID siswa yang diampu, dihitung sekali per query
--       (SECURITY DEFINER, sehingga tidak memicu RLS berlapis).
--     * siswa/staf/siswa sendiri memakai InitPlan; policy tulis dipecah menjadi
--       INSERT/UPDATE/DELETE agar tidak dievaluasi pada SELECT.
--   Aturan akses tidak berubah.
-- =============================================================================

create or replace function public.has_any_role(p_roles public.app_role[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select primary_role = any(p_roles)
     from public.users
     where id = auth.uid() and is_active
     limit 1),
    false
  ) or exists (
    select 1
    from public.user_roles ur
    join public.roles r on r.id = ur.role_id
    where ur.user_id = auth.uid()
      and r.code = any(p_roles)
  )
$$;

create or replace function public.my_student_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select cm.student_id
  from public.class_memberships cm
  join public.teaching_assignments ta on ta.classroom_id = cm.classroom_id
  join public.teachers t on t.id = ta.teacher_id
  where t.user_id = auth.uid()
$$;
revoke all on function public.my_student_ids() from public;
grant execute on function public.my_student_ids() to authenticated;

drop policy if exists students_select on public.students;
create policy students_select on public.students
  for select
  using (
    school_id = (select public.current_school_id())
    and (
      (select public.is_staff())
      or user_id = (select auth.uid())
      or (
        (select public.has_any_role(array['guru','wali_kelas']::public.app_role[]))
        and id in (select public.my_student_ids())
      )
    )
  );

drop policy if exists students_write on public.students;
create policy students_insert on public.students
  for insert
  with check (
    school_id = (select public.current_school_id())
    and (select public.is_admin())
  );
create policy students_update on public.students
  for update
  using (
    school_id = (select public.current_school_id())
    and (select public.is_admin())
  )
  with check (
    school_id = (select public.current_school_id())
    and (select public.is_admin())
  );
create policy students_delete on public.students
  for delete
  using (
    school_id = (select public.current_school_id())
    and (select public.is_admin())
  );
