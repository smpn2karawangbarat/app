-- =============================================================================
-- 0036 — RPC wali kelas per rombel (aman untuk Guru/Walas)
--   Guru hanya dapat melihat penugasan miliknya lewat RLS, sehingga nama wali
--   kelas kelas lain tidak terbaca. RPC ini mengembalikan nama wali kelas untuk
--   semua rombel di sekolah agar kolom Wali Kelas di menu Rombel terisi.
-- =============================================================================

create or replace function public.classroom_homerooms(p_academic_year_id uuid default null)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'classroom_id', ta.classroom_id,
        'semester_id', ta.semester_id,
        'teacher_id', ta.teacher_id,
        'teacher_name', t.full_name
      )
      order by c.name
    ),
    '[]'::jsonb
  )
  from public.teaching_assignments ta
  join public.teachers t on t.id = ta.teacher_id
  join public.classrooms c on c.id = ta.classroom_id
  where ta.school_id = public.current_school_id()
    and ta.is_homeroom
    and (p_academic_year_id is null or c.academic_year_id = p_academic_year_id)
$$;
revoke all on function public.classroom_homerooms(uuid) from public;
grant execute on function public.classroom_homerooms(uuid) to authenticated;
