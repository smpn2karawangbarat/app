-- =============================================================================
-- 0043 — Percepat Rekap Penilaian & pemeriksaan izin jawaban
--   * assessment_recap: izin dicek sekali per baris dengan satu EXISTS
--     (bukan memanggil can_view_assessment_answer berlapis untuk ribuan baris).
--   * can_view_assessment_answer: hilangkan pemanggilan fungsi bersarang
--     (is_walas_of_student) agar policy/RPC lain ikut lebih cepat.
--   Aturan izin tidak berubah: staf, siswa sendiri, wali kelas siswa, atau
--   guru yang mengampu mapel pada kelas siswa.
-- =============================================================================

create or replace function public.can_view_assessment_answer(
  p_subject uuid,
  p_student uuid
) returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_staff()
      or p_student = public.current_student_id()
      or exists (
        select 1
        from public.class_memberships cm
        join public.teaching_assignments ta
          on ta.classroom_id = cm.classroom_id
         and ta.is_homeroom
        where cm.student_id = p_student
          and cm.is_active
          and ta.teacher_id = public.current_teacher_id()
      )
      or exists (
        select 1
        from public.assessment_subjects s
        join public.teaching_assignments ta on ta.subject_id = s.subject_id
        join public.class_memberships cm
          on cm.classroom_id = ta.classroom_id
         and cm.student_id = p_student
         and cm.is_active
        where s.id = p_subject
          and ta.teacher_id = public.current_teacher_id()
      )
$$;
grant execute on function public.can_view_assessment_answer(uuid, uuid) to authenticated;

create or replace function public.assessment_recap(
  p_event_id uuid,
  p_subject_id uuid default null,
  p_classroom_id uuid default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event public.assessment_events%rowtype;
  v_totals jsonb;
  v_by_subject jsonb;
  v_by_class jsonb;
  v_distribution jsonb;
  v_matrix jsonb;
  v_is_staff boolean := public.is_staff();
  v_teacher uuid := public.current_teacher_id();
  v_student uuid := public.current_student_id();
begin
  select * into v_event
  from public.assessment_events
  where id = p_event_id and school_id = public.current_school_id();
  if not found then
    raise exception 'KEGIATAN_TIDAK_DITEMUKAN' using errcode = 'P0002';
  end if;
  if not public.can_view_assessment_event(p_event_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  drop table if exists pg_temp.tmp_recap;
  create temp table tmp_recap on commit drop as
  select
    s.id as subject_id,
    sub.name as subject_name,
    sub.code as subject_code,
    sub.religion,
    p.student_id,
    st.full_name,
    st.religion as student_religion,
    c.id as classroom_id,
    c.name as classroom_name,
    coalesce(a.status, 'not_started') as status,
    a.score as score
  from public.assessment_participants p
  join public.students st on st.id = p.student_id
  left join lateral (
    select cl.id, cl.name, cl.grade_level
    from public.class_memberships cm
    join public.classrooms cl on cl.id = cm.classroom_id
    where cm.student_id = st.id
      and cm.is_active
      and cl.academic_year_id = v_event.academic_year_id
    order by cl.name
    limit 1
  ) c on true
  join public.assessment_subjects s
    on s.event_id = p_event_id
   and s.is_active
   and (s.grade_level is null or s.grade_level = c.grade_level)
  join public.subjects sub on sub.id = s.subject_id
  left join public.assessment_answers a
    on a.assessment_subject_id = s.id and a.student_id = p.student_id
  where p.event_id = p_event_id
    and p.is_active
    and (p_classroom_id is null or c.id = p_classroom_id)
    and (p_subject_id is null or s.id = p_subject_id)
    and (
      sub.religion is null
      or trim(sub.religion) = ''
      or public.normalize_religion(st.religion) = sub.religion
    )
    and (
      v_is_staff
      or p.student_id = v_student
      or exists (
        select 1
        from public.teaching_assignments ta
        join public.class_memberships cmv
          on cmv.classroom_id = ta.classroom_id
         and cmv.student_id = p.student_id
         and cmv.is_active
        where ta.teacher_id = v_teacher
          and (ta.is_homeroom or ta.subject_id = s.subject_id)
      )
    );

  select jsonb_build_object(
    'participants', case when p_subject_id is null then count(distinct student_id) else count(*) end,
    'assignments', count(*),
    'submitted', count(*) filter (where status = 'submitted'),
    'not_submitted', count(*) filter (where status <> 'submitted'),
    'percentage', case when count(*) = 0 then 0
      else round(100.0 * count(*) filter (where status = 'submitted') / count(*), 2) end,
    'scored', count(score) filter (where status = 'submitted'),
    'max_score', max(score) filter (where status = 'submitted'),
    'min_score', min(score) filter (where status = 'submitted'),
    'avg_score', round(avg(score) filter (where status = 'submitted'), 2)
  ) into v_totals
  from pg_temp.tmp_recap;

  select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.subject_name), '[]'::jsonb)
  into v_by_subject
  from (
    select
      subject_id,
      subject_name,
      subject_code,
      religion,
      count(distinct student_id) as participants,
      count(*) filter (where status = 'submitted') as submitted,
      count(*) filter (where status <> 'submitted') as not_submitted,
      round(100.0 * count(*) filter (where status = 'submitted') / nullif(count(*), 0), 2) as percentage,
      round(avg(score) filter (where status = 'submitted'), 2) as avg_score,
      max(score) filter (where status = 'submitted') as max_score,
      min(score) filter (where status = 'submitted') as min_score
    from pg_temp.tmp_recap
    group by subject_id, subject_name, subject_code, religion
  ) x;

  select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.classroom_name nulls last), '[]'::jsonb)
  into v_by_class
  from (
    select
      classroom_id,
      classroom_name,
      count(distinct student_id) as participants,
      count(*) filter (where status = 'submitted') as submitted,
      count(*) filter (where status <> 'submitted') as not_submitted,
      round(100.0 * count(*) filter (where status = 'submitted') / nullif(count(*), 0), 2) as percentage,
      round(avg(score) filter (where status = 'submitted'), 2) as avg_score,
      max(score) filter (where status = 'submitted') as max_score,
      min(score) filter (where status = 'submitted') as min_score
    from pg_temp.tmp_recap
    group by classroom_id, classroom_name
  ) x;

  select coalesce(jsonb_agg(jsonb_build_object('label', label, 'count', cnt) order by ord), '[]'::jsonb)
  into v_distribution
  from (
    select b.label, b.ord, count(t.student_id) as cnt
    from (
      values ('0–59', 1), ('60–69', 2), ('70–79', 3), ('80–89', 4), ('90–100', 5)
    ) b(label, ord)
    left join pg_temp.tmp_recap t
      on t.status = 'submitted'
     and t.score is not null
     and case
           when t.score < 60 then 1
           when t.score < 70 then 2
           when t.score < 80 then 3
           when t.score < 90 then 4
           else 5
         end = b.ord
    group by b.label, b.ord
  ) d;

  -- Matriks penuh (tanpa filter mapel/kelas) untuk pivot.
  drop table if exists pg_temp.tmp_recap_matrix;
  create temp table tmp_recap_matrix on commit drop as
  select
    c.id as classroom_id,
    c.name as classroom_name,
    s.id as subject_id,
    sub.name as subject_name,
    sub.code as subject_code,
    sub.religion,
    count(*) filter (where coalesce(a.status, 'not_started') = 'submitted') as submitted,
    count(*) filter (where coalesce(a.status, 'not_started') <> 'submitted') as not_submitted
  from public.assessment_participants p
  join public.students st on st.id = p.student_id
  left join lateral (
    select cl.id, cl.name, cl.grade_level
    from public.class_memberships cm
    join public.classrooms cl on cl.id = cm.classroom_id
    where cm.student_id = st.id
      and cm.is_active
      and cl.academic_year_id = v_event.academic_year_id
    order by cl.name
    limit 1
  ) c on true
  join public.assessment_subjects s
    on s.event_id = p_event_id
   and s.is_active
   and (s.grade_level is null or s.grade_level = c.grade_level)
  join public.subjects sub on sub.id = s.subject_id
  left join public.assessment_answers a
    on a.assessment_subject_id = s.id and a.student_id = p.student_id
  where p.event_id = p_event_id
    and p.is_active
    and (
      sub.religion is null
      or trim(sub.religion) = ''
      or public.normalize_religion(st.religion) = sub.religion
    )
    and (
      v_is_staff
      or p.student_id = v_student
      or exists (
        select 1
        from public.teaching_assignments ta
        join public.class_memberships cmv
          on cmv.classroom_id = ta.classroom_id
         and cmv.student_id = p.student_id
         and cmv.is_active
        where ta.teacher_id = v_teacher
          and (ta.is_homeroom or ta.subject_id = s.subject_id)
      )
    )
  group by c.id, c.name, s.id, sub.name, sub.code, sub.religion;

  select coalesce(jsonb_agg(row_to_json(m)::jsonb order by m.classroom_name nulls last, m.subject_name), '[]'::jsonb)
  into v_matrix
  from pg_temp.tmp_recap_matrix m;

  return jsonb_build_object(
    'event_id', v_event.id,
    'event_title', v_event.title,
    'event_type', v_event.type,
    'academic_year_code', (select code from public.academic_years where id = v_event.academic_year_id),
    'semester_name', (select name from public.semesters where id = v_event.semester_id),
    'totals', v_totals,
    'by_subject', v_by_subject,
    'by_class', v_by_class,
    'distribution', v_distribution,
    'matrix', v_matrix,
    'server_now', now()
  );
end;
$$;
revoke all on function public.assessment_recap(uuid, uuid, uuid) from public;
grant execute on function public.assessment_recap(uuid, uuid, uuid) to authenticated;
