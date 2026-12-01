-- =============================================================================
-- 0026 — Perketat akses LJO: guru hanya kelas/mapel yang diampu
--   * participant/card: staf, siswa sendiri, walas, atau guru kelas siswa
--   * answer/makeup: guru harus mengampu MAPEL pada kelas siswa tersebut
--   * kartu peserta difilter di RPC (security definer)
--   * susulan hanya untuk siswa di kelas guru / walas / admin
-- =============================================================================

create or replace function public.can_view_assessment_student(p_student uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_staff()
      or p_student = public.current_student_id()
      or public.is_walas_of_student(p_student)
      or public.student_in_my_class(p_student)
$$;
grant execute on function public.can_view_assessment_student(uuid) to authenticated;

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
      or public.is_walas_of_student(p_student)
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

drop policy if exists assessment_participants_select on public.assessment_participants;
create policy assessment_participants_select on public.assessment_participants
  for select to authenticated
  using (
    school_id = public.current_school_id()
    and public.can_view_assessment_student(student_id)
  );

drop policy if exists assessment_answers_select on public.assessment_answers;
create policy assessment_answers_select on public.assessment_answers
  for select to authenticated
  using (
    school_id = public.current_school_id()
    and public.can_view_assessment_answer(assessment_subject_id, student_id)
  );

drop policy if exists assessment_makeups_select on public.assessment_makeups;
create policy assessment_makeups_select on public.assessment_makeups
  for select to authenticated
  using (
    school_id = public.current_school_id()
    and public.can_view_assessment_answer(assessment_subject_id, student_id)
  );

create or replace function public.assessment_participant_cards(p_event_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_event public.assessment_events%rowtype;
  v_result jsonb;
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

  select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.classroom_name nulls last, x.full_name), '[]'::jsonb)
  into v_result
  from (
    select
      p.id as participant_id,
      p.student_id,
      p.participant_no,
      p.seat_no,
      p.attendance_status,
      p.room_id,
      s.nisd,
      s.nisn,
      s.full_name,
      s.gender,
      s.birth_place,
      s.birth_date,
      s.religion,
      r.name as room_name,
      c.name as classroom_name,
      (select e.email from public.student_learning_emails e
        where e.student_id = s.id and e.is_active limit 1) as learning_email,
      (select ph.storage_path from public.student_photos ph
        where ph.student_id = s.id and ph.photo_type = 'profile' limit 1) as photo_path
    from public.assessment_participants p
    join public.students s on s.id = p.student_id
    left join public.rooms r on r.id = p.room_id
    left join lateral (
      select cl.name
      from public.class_memberships m
      join public.classrooms cl on cl.id = m.classroom_id
      where m.student_id = s.id
        and m.is_active
        and cl.academic_year_id = v_event.academic_year_id
      order by cl.name
      limit 1
    ) c on true
    where p.event_id = p_event_id
      and public.can_view_assessment_student(p.student_id)
  ) x;

  return v_result;
end;
$$;
revoke all on function public.assessment_participant_cards(uuid) from public;
grant execute on function public.assessment_participant_cards(uuid) to authenticated;

create or replace function public.ljo_open_makeup(
  p_subject_id uuid,
  p_student_id uuid,
  p_allowed_until timestamptz,
  p_reason text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_event uuid;
  v_participant boolean;
begin
  select event_id into v_event
  from public.assessment_subjects
  where id = p_subject_id and school_id = v_school;
  if v_event is null then
    raise exception 'JADWAL_TIDAK_DITEMUKAN' using errcode = 'P0002';
  end if;

  select exists (
    select 1 from public.assessment_participants p
    where p.event_id = v_event and p.student_id = p_student_id and p.is_active
  ) into v_participant;
  if not v_participant then
    raise exception 'BUKAN_PESERTA' using errcode = '22023';
  end if;

  if not (
    public.is_admin()
    or public.is_walas_of_student(p_student_id)
    or public.student_in_my_class(p_student_id)
  ) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_allowed_until is null or p_allowed_until <= now() then
    raise exception 'BATAS_SUSULAN_TIDAK_VALID' using errcode = '22023';
  end if;

  insert into public.assessment_makeups
    (school_id, assessment_subject_id, student_id, allowed_until, reason, approved_by)
  values
    (v_school, p_subject_id, p_student_id, p_allowed_until,
     nullif(trim(coalesce(p_reason, '')), ''), auth.uid())
  on conflict (assessment_subject_id, student_id) do update
  set allowed_until = excluded.allowed_until,
      reason = excluded.reason,
      approved_by = excluded.approved_by,
      updated_at = now();

  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, new_values, metadata)
  values (
    v_school, auth.uid(), 'assessment_makeups', p_subject_id::text, 'OPEN_MAKEUP',
    jsonb_build_object('student_id', p_student_id, 'allowed_until', p_allowed_until),
    jsonb_build_object('source', 'ljo_open_makeup')
  );

  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.ljo_open_makeup(uuid, uuid, timestamptz, text) from public;
grant execute on function public.ljo_open_makeup(uuid, uuid, timestamptz, text) to authenticated;
