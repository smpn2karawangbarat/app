-- =============================================================================
-- 0027 — LJO Fase D: hasil Guru/Walas + PH/PTS oleh guru
--   * can_view_assessment_event: pembuat/kelas yang diampu
--   * assessment_event_save/delete: guru boleh PH/PTS kelasnya
--   * assessment_subject_save/delete + generate peserta: guru event kelasnya
--   * assessment_event_overview: created_by + can_manage
--   * assessment_results_rows: hasil terfilter per mapel/kelas/peran
-- =============================================================================

create or replace function public.can_view_assessment_event(p_event uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_staff()
      or public.is_assessment_participant(p_event)
      or public.teaches_assessment_event(p_event)
      or exists (
        select 1
        from public.assessment_events e
        where e.id = p_event
          and (
            e.created_by = auth.uid()
            or (
              e.classroom_id is not null
              and (
                public.is_homeroom_of(e.classroom_id)
                or public.teaches_classroom(e.classroom_id)
              )
            )
          )
      )
$$;
grant execute on function public.can_view_assessment_event(uuid) to authenticated;

-- Guru boleh mengelola event PH/PTS untuk kelas yang diampu.
create or replace function public.can_manage_assessment_event(p_event uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_admin()
      or exists (
        select 1
        from public.assessment_events e
        where e.id = p_event
          and e.type in ('PH', 'PTS')
          and e.scope = 'KELAS'
          and e.classroom_id is not null
          and (
            public.is_homeroom_of(e.classroom_id)
            or public.teaches_classroom(e.classroom_id)
          )
      )
$$;
grant execute on function public.can_manage_assessment_event(uuid) to authenticated;

create or replace function public.assessment_event_save(
  p_id uuid,
  p_payload jsonb
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_id uuid;
  v_type text := upper(coalesce(p_payload->>'type', ''));
  v_scope text := upper(coalesce(p_payload->>'scope', 'SEKOLAH'));
  v_title text := trim(coalesce(p_payload->>'title', ''));
  v_classroom uuid := nullif(p_payload->>'classroom_id', '')::uuid;
  v_status text := lower(coalesce(p_payload->>'status', 'draft'));
  v_admin boolean := public.is_admin();
  v_teacher_ok boolean := false;
begin
  if not v_admin then
    if v_type not in ('PH', 'PTS') or v_scope <> 'KELAS' or v_classroom is null then
      raise exception 'HANYA_ADMIN_YANG_DAPAT_MEMBUAT_JENIS_INI' using errcode = '42501';
    end if;
    v_teacher_ok := public.is_homeroom_of(v_classroom) or public.teaches_classroom(v_classroom);
    if not v_teacher_ok then
      raise exception 'KELAS_BUKAN_TUGAS_ANDA' using errcode = '42501';
    end if;
  end if;

  if v_type not in ('PSAS', 'PSAT', 'PTS', 'PH', 'LAINNYA') then
    raise exception 'JENIS_KEGIATAN_TIDAK_VALID' using errcode = '22023';
  end if;
  if v_scope not in ('SEKOLAH', 'KELAS') then
    raise exception 'CAKUPAN_TIDAK_VALID' using errcode = '22023';
  end if;
  if v_scope = 'KELAS' and v_classroom is null then
    raise exception 'KELAS_WAJIB_DIPILIH' using errcode = '22023';
  end if;
  if v_title = '' then
    raise exception 'JUDUL_WAJIB_DIISI' using errcode = '22023';
  end if;
  if v_status not in ('draft', 'active', 'closed') then
    raise exception 'STATUS_TIDAK_VALID' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.assessment_events
      (school_id, academic_year_id, semester_id, classroom_id, type, scope,
       title, description, start_date, end_date, status, created_by)
    values
      (v_school,
       nullif(p_payload->>'academic_year_id', '')::uuid,
       nullif(p_payload->>'semester_id', '')::uuid,
       v_classroom, v_type, v_scope, v_title,
       nullif(trim(coalesce(p_payload->>'description', '')), ''),
       nullif(p_payload->>'start_date', '')::date,
       nullif(p_payload->>'end_date', '')::date,
       v_status, auth.uid())
    returning id into v_id;
  else
    if not public.can_manage_assessment_event(p_id) then
      raise exception 'FORBIDDEN' using errcode = '42501';
    end if;
    update public.assessment_events
    set academic_year_id = nullif(p_payload->>'academic_year_id', '')::uuid,
        semester_id = nullif(p_payload->>'semester_id', '')::uuid,
        classroom_id = v_classroom,
        type = v_type,
        scope = v_scope,
        title = v_title,
        description = nullif(trim(coalesce(p_payload->>'description', '')), ''),
        start_date = nullif(p_payload->>'start_date', '')::date,
        end_date = nullif(p_payload->>'end_date', '')::date,
        status = v_status,
        updated_at = now()
    where id = p_id and school_id = v_school
    returning id into v_id;
    if v_id is null then
      raise exception 'KEGIATAN_TIDAK_DITEMUKAN' using errcode = 'P0002';
    end if;
  end if;

  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, new_values, metadata)
  values (
    v_school, auth.uid(), 'assessment_events', v_id::text,
    case when p_id is null then 'CREATE_ASSESSMENT_EVENT' else 'UPDATE_ASSESSMENT_EVENT' end,
    jsonb_build_object('type', v_type, 'scope', v_scope, 'title', v_title, 'status', v_status),
    jsonb_build_object('source', 'assessment_event_save')
  );

  return v_id;
end;
$$;
revoke all on function public.assessment_event_save(uuid, jsonb) from public;
grant execute on function public.assessment_event_save(uuid, jsonb) to authenticated;

create or replace function public.assessment_event_delete(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
begin
  if not public.can_manage_assessment_event(p_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.assessment_answers
    where event_id = p_id and status <> 'draft'
  ) then
    raise exception 'KEGIATAN_SUDAH_MEMILIKI_JAWABAN' using errcode = '22023';
  end if;
  delete from public.assessment_events where id = p_id and school_id = v_school;
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.assessment_event_delete(uuid) from public;
grant execute on function public.assessment_event_delete(uuid) to authenticated;

create or replace function public.assessment_event_overview(
  p_academic_year_id uuid default null,
  p_semester_id uuid default null
) returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.start_date desc nulls last, x.created_at desc), '[]'::jsonb)
  into v_result
  from (
    select
      e.id,
      e.type,
      e.scope,
      e.title,
      e.description,
      e.status,
      e.start_date,
      e.end_date,
      e.academic_year_id,
      e.semester_id,
      e.classroom_id,
      e.created_by,
      e.created_at,
      public.can_manage_assessment_event(e.id) as can_manage,
      ay.code as academic_year_code,
      sem.name as semester_name,
      c.name as classroom_name,
      (select count(*) from public.assessment_subjects s where s.event_id = e.id) as subject_count,
      (select count(*) from public.assessment_participants p where p.event_id = e.id) as participant_count,
      (select count(*) from public.assessment_participants p where p.event_id = e.id and p.attendance_status = 'hadir') as present_count
    from public.assessment_events e
    join public.academic_years ay on ay.id = e.academic_year_id
    join public.semesters sem on sem.id = e.semester_id
    left join public.classrooms c on c.id = e.classroom_id
    where e.school_id = public.current_school_id()
      and (p_academic_year_id is null or e.academic_year_id = p_academic_year_id)
      and (p_semester_id is null or e.semester_id = p_semester_id)
      and public.can_view_assessment_event(e.id)
  ) x;
  return v_result;
end;
$$;
revoke all on function public.assessment_event_overview(uuid, uuid) from public;
grant execute on function public.assessment_event_overview(uuid, uuid) to authenticated;

create or replace function public.assessment_subject_save(
  p_id uuid,
  p_payload jsonb
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_id uuid;
  v_event uuid := nullif(p_payload->>'event_id', '')::uuid;
  v_subject uuid := nullif(p_payload->>'subject_id', '')::uuid;
  v_grade integer := nullif(p_payload->>'grade_level', '')::integer;
  v_starts timestamptz := nullif(p_payload->>'starts_at', '')::timestamptz;
  v_ends timestamptz := nullif(p_payload->>'ends_at', '')::timestamptz;
  v_question integer := coalesce(nullif(p_payload->>'question_count', '')::integer, 40);
  v_per_page integer := coalesce(nullif(p_payload->>'per_page', '')::integer, 10);
  v_options integer := coalesce(nullif(p_payload->>'options_count', '')::integer, 4);
  v_max numeric := coalesce(nullif(p_payload->>'max_score', '')::numeric, 100);
  v_key_mode text := lower(coalesce(p_payload->>'key_mode', 'delimiter'));
  v_key text := coalesce(p_payload->>'answer_key', '');
  v_survey jsonb := case
    when p_payload ? 'survey_schema' and jsonb_typeof(p_payload->'survey_schema') <> 'null'
      then p_payload->'survey_schema'
    else null
  end;
begin
  if not public.can_manage_assessment_event(v_event) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if not exists (select 1 from public.assessment_events where id = v_event and school_id = v_school) then
    raise exception 'KEGIATAN_TIDAK_DITEMUKAN' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.subjects where id = v_subject and school_id = v_school) then
    raise exception 'MAPEL_TIDAK_DITEMUKAN' using errcode = 'P0002';
  end if;
  if v_starts is null or v_ends is null or v_ends <= v_starts then
    raise exception 'WAKTU_JADWAL_TIDAK_VALID' using errcode = '22023';
  end if;
  if v_question < 1 or v_question > 200 then
    raise exception 'JUMLAH_SOAL_TIDAK_VALID' using errcode = '22023';
  end if;
  if v_per_page < 1 or v_per_page > 100 then
    raise exception 'SOAL_PER_HALAMAN_TIDAK_VALID' using errcode = '22023';
  end if;
  if v_options < 2 or v_options > 10 then
    raise exception 'JUMLAH_PILIHAN_TIDAK_VALID' using errcode = '22023';
  end if;
  if v_max <= 0 then
    raise exception 'SKOR_MAKSIMAL_TIDAK_VALID' using errcode = '22023';
  end if;
  if v_key_mode not in ('delimiter', 'string') then
    raise exception 'MODE_KUNCI_TIDAK_VALID' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.assessment_subjects
      (school_id, event_id, subject_id, grade_level, starts_at, ends_at,
       question_count, per_page, options_count, max_score, allow_essay,
       essay_prompt, survey_schema, is_active)
    values
      (v_school, v_event, v_subject, v_grade, v_starts, v_ends,
       v_question, v_per_page, v_options, v_max,
       coalesce((p_payload->>'allow_essay')::boolean, false),
       nullif(trim(coalesce(p_payload->>'essay_prompt', '')), ''),
       v_survey,
       coalesce((p_payload->>'is_active')::boolean, true))
    returning id into v_id;
  else
    if not exists (
      select 1 from public.assessment_subjects
      where id = p_id and event_id = v_event and school_id = v_school
    ) then
      raise exception 'JADWAL_TIDAK_DITEMUKAN' using errcode = 'P0002';
    end if;
    update public.assessment_subjects
    set event_id = v_event,
        subject_id = v_subject,
        grade_level = v_grade,
        starts_at = v_starts,
        ends_at = v_ends,
        question_count = v_question,
        per_page = v_per_page,
        options_count = v_options,
        max_score = v_max,
        allow_essay = coalesce((p_payload->>'allow_essay')::boolean, false),
        essay_prompt = nullif(trim(coalesce(p_payload->>'essay_prompt', '')), ''),
        survey_schema = v_survey,
        is_active = coalesce((p_payload->>'is_active')::boolean, true),
        updated_at = now()
    where id = p_id and school_id = v_school
    returning id into v_id;
  end if;

  insert into public.assessment_answer_keys
    (assessment_subject_id, school_id, key_mode, answer_key)
  values (v_id, v_school, v_key_mode, trim(v_key))
  on conflict (assessment_subject_id) do update
  set key_mode = excluded.key_mode,
      answer_key = excluded.answer_key,
      updated_at = now();

  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, new_values, metadata)
  values (
    v_school, auth.uid(), 'assessment_subjects', v_id::text,
    case when p_id is null then 'CREATE_ASSESSMENT_SUBJECT' else 'UPDATE_ASSESSMENT_SUBJECT' end,
    jsonb_build_object('event_id', v_event, 'subject_id', v_subject, 'question_count', v_question),
    jsonb_build_object('source', 'assessment_subject_save')
  );

  return v_id;
end;
$$;
revoke all on function public.assessment_subject_save(uuid, jsonb) from public;
grant execute on function public.assessment_subject_save(uuid, jsonb) to authenticated;

create or replace function public.assessment_subject_delete(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event uuid;
begin
  select event_id into v_event
  from public.assessment_subjects
  where id = p_id and school_id = public.current_school_id();
  if v_event is null then
    raise exception 'JADWAL_TIDAK_DITEMUKAN' using errcode = 'P0002';
  end if;
  if not public.can_manage_assessment_event(v_event) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if exists (select 1 from public.assessment_answers where assessment_subject_id = p_id and status <> 'draft') then
    raise exception 'JADWAL_SUDAH_MEMILIKI_JAWABAN' using errcode = '22023';
  end if;
  delete from public.assessment_subjects
  where id = p_id and school_id = public.current_school_id();
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.assessment_subject_delete(uuid) from public;
grant execute on function public.assessment_subject_delete(uuid) to authenticated;

create or replace function public.assessment_generate_participants(
  p_event_id uuid,
  p_prefix text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_event public.assessment_events%rowtype;
  v_prefix text;
  v_seq integer := 0;
  v_no text;
  v_inserted integer := 0;
  v_room uuid;
  v_student record;
  v_year integer;
begin
  if not public.can_manage_assessment_event(p_event_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select * into v_event
  from public.assessment_events
  where id = p_event_id and school_id = v_school;
  if not found then
    raise exception 'KEGIATAN_TIDAK_DITEMUKAN' using errcode = 'P0002';
  end if;

  select extract(year from ay.start_date)::int into v_year
  from public.academic_years ay where ay.id = v_event.academic_year_id;

  v_prefix := nullif(trim(coalesce(p_prefix, '')), '');
  if v_prefix is null then
    v_prefix := v_event.type || '-' || lpad((coalesce(v_year, extract(year from now())::int) % 100)::text, 2, '0')
      || lpad(((coalesce(v_year, extract(year from now())::int) + 1) % 100)::text, 2, '0');
  end if;

  for v_student in
    select
      s.id as student_id,
      cm.classroom_id as classroom_id,
      cl.room_id as room_id
    from public.students s
    left join lateral (
      select m.classroom_id
      from public.class_memberships m
      join public.classrooms c on c.id = m.classroom_id
      where m.student_id = s.id
        and m.is_active
        and c.academic_year_id = v_event.academic_year_id
      order by c.name
      limit 1
    ) cm on true
    left join public.classrooms cl on cl.id = cm.classroom_id
    where s.school_id = v_school
      and s.is_active
      and (
        v_event.scope = 'SEKOLAH'
        or cm.classroom_id = v_event.classroom_id
      )
    order by cl.name nulls last, s.full_name
  loop
    if not exists (
      select 1 from public.assessment_participants
      where event_id = p_event_id and student_id = v_student.student_id
    ) then
      v_room := coalesce(
        v_student.room_id,
        (select room_id from public.classrooms where id = v_event.classroom_id)
      );
      loop
        v_seq := v_seq + 1;
        v_no := v_prefix || '-' || lpad(v_seq::text, 4, '0');
        exit when not exists (
          select 1 from public.assessment_participants
          where event_id = p_event_id and participant_no = v_no
        );
      end loop;
      insert into public.assessment_participants
        (school_id, event_id, student_id, participant_no, room_id)
      values
        (v_school, p_event_id, v_student.student_id, v_no, v_room);
      v_inserted := v_inserted + 1;
    end if;
  end loop;

  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, new_values, metadata)
  values (
    v_school, auth.uid(), 'assessment_participants', p_event_id::text, 'GENERATE_PARTICIPANTS',
    jsonb_build_object('inserted', v_inserted, 'prefix', v_prefix),
    jsonb_build_object('source', 'assessment_generate_participants')
  );

  return jsonb_build_object(
    'ok', true,
    'inserted', v_inserted,
    'total', (select count(*) from public.assessment_participants where event_id = p_event_id),
    'prefix', v_prefix
  );
end;
$$;
revoke all on function public.assessment_generate_participants(uuid, text) from public;
grant execute on function public.assessment_generate_participants(uuid, text) to authenticated;

-- Hasil terfilter: Admin/staf semua; walas semua mapel kelasnya; guru mapel/kelas yang diampu.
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
      s.question_count,
      s.max_score,
      p.student_id,
      st.nisd,
      st.nisn,
      st.full_name,
      c.name as classroom_name,
      c.id as classroom_id,
      p.participant_no,
      p.attendance_status,
      coalesce(a.status, 'not_started') as status,
      a.score,
      a.correct_count,
      a.submitted_at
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
      and public.can_view_assessment_answer(s.id, p.student_id)
  ) x;

  return v_result;
end;
$$;
revoke all on function public.assessment_results_rows(uuid, uuid, uuid) from public;
grant execute on function public.assessment_results_rows(uuid, uuid, uuid) to authenticated;
