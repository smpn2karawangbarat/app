-- =============================================================================
-- 0041 — Percepat assessment_results_rows untuk Walas/Guru
--   Pemeriksaan izin per baris tidak lagi memanggil fungsi berlapis
--   (is_walas_of_student / can_view_assessment_answer). Cukup satu EXISTS
--   terhadap teaching_assignments + class_memberships dengan teacher_id
--   yang dihitung sekali. Staf tidak dicek per baris.
-- =============================================================================

create or replace function public.assessment_results_rows(
  p_event_id uuid,
  p_subject_id uuid default null,
  p_classroom_id uuid default null
) returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_event public.assessment_events%rowtype;
  v_result jsonb;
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

  select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.classroom_name nulls last, x.full_name, x.subject_name), '[]'::jsonb)
  into v_result
  from (
    select
      s.id as subject_id,
      sub.name as subject_name,
      sub.code as subject_code,
      sub.religion as subject_religion,
      s.question_count,
      s.max_score,
      s.kkm,
      p.student_id,
      st.nisd,
      st.nisn,
      st.full_name,
      st.religion as student_religion,
      c.name as classroom_name,
      c.id as classroom_id,
      p.participant_no,
      p.attendance_status,
      coalesce(a.status, 'not_started') as status,
      a.score,
      a.correct_count,
      a.submitted_at,
      case
        when s.kkm is not null and a.status = 'submitted' then (a.score < s.kkm)
        else null
      end as remedial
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
      on s.event_id = p.event_id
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
      and (
        sub.religion is null
        or trim(sub.religion) = ''
        or public.normalize_religion(st.religion) = sub.religion
      )
  ) x;

  return v_result;
end;
$$;
revoke all on function public.assessment_results_rows(uuid, uuid, uuid) from public;
grant execute on function public.assessment_results_rows(uuid, uuid, uuid) to authenticated;
