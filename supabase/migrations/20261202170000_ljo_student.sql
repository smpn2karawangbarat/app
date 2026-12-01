-- =============================================================================
-- 0025 — LJO Fase C: Lembar Jawaban Online siswa
--   * ljo_student_overview   — kegiatan/mapel milik siswa + status + kartu
--   * ljo_get_paper          — soal/kertas jawaban tanpa kunci
--   * ljo_save_answers       — simpan draf
--   * ljo_submit             — submit sekali + skor otomatis
--   * ljo_results            — hasil siswa (tanpa kunci)
--   * ljo_open_makeup        — buka akses susulan (Admin/Walas/Guru)
-- =============================================================================

create or replace function public.ljo_student_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_student uuid := public.current_student_id();
  v_grade integer;
  v_student_json jsonb;
  v_events jsonb;
begin
  if v_student is null then
    raise exception 'HANYA_SISWA' using errcode = '42501';
  end if;

  select c.grade_level into v_grade
  from public.class_memberships cm
  join public.classrooms c on c.id = cm.classroom_id
  join public.academic_years ay on ay.id = c.academic_year_id
  where cm.student_id = v_student and cm.is_active
  order by ay.start_date desc, c.name
  limit 1;

  select jsonb_build_object(
    'student_id', s.id,
    'nisd', s.nisd,
    'nisn', s.nisn,
    'full_name', s.full_name,
    'gender', s.gender,
    'birth_place', s.birth_place,
    'birth_date', s.birth_date,
    'religion', s.religion,
    'classroom_name', (
      select c.name
      from public.class_memberships cm
      join public.classrooms c on c.id = cm.classroom_id
      join public.academic_years ay on ay.id = c.academic_year_id
      where cm.student_id = s.id and cm.is_active
      order by ay.start_date desc, c.name
      limit 1
    ),
    'learning_email', (
      select e.email from public.student_learning_emails e
      where e.student_id = s.id and e.is_active limit 1
    ),
    'photo_path', (
      select p.storage_path from public.student_photos p
      where p.student_id = s.id and p.photo_type = 'profile' limit 1
    )
  )
  into v_student_json
  from public.students s
  where s.id = v_student;

  select coalesce(jsonb_agg(event_row order by event_start desc nulls last, event_created desc), '[]'::jsonb)
  into v_events
  from (
    select
      jsonb_build_object(
        'id', e.id,
        'type', e.type,
        'title', e.title,
        'status', e.status,
        'start_date', e.start_date,
        'end_date', e.end_date,
        'academic_year_code', ay.code,
        'semester_name', sem.name,
        'participant_no', p.participant_no,
        'room_name', r.name,
        'seat_no', p.seat_no,
        'subjects', coalesce((
          select jsonb_agg(
            jsonb_build_object(
              'subject_id', s.id,
              'subject_code', sub.code,
              'subject_name', sub.name,
              'starts_at', s.starts_at,
              'ends_at', s.ends_at,
              'question_count', s.question_count,
              'per_page', s.per_page,
              'options_count', s.options_count,
              'max_score', s.max_score,
              'allow_essay', s.allow_essay,
              'essay_prompt', s.essay_prompt,
              'survey_schema', s.survey_schema,
              'answer_status', coalesce(a.status, 'not_started'),
              'score', a.score,
              'correct_count', a.correct_count,
              'submitted_at', a.submitted_at,
              'makeup_until', m.allowed_until,
              'is_open', (
                a.status is distinct from 'submitted'
                and (
                  (e.status = 'active' and now() between s.starts_at and s.ends_at)
                  or (m.allowed_until is not null and m.allowed_until > now())
                )
              ),
              'status', case
                when a.status = 'submitted' then 'submitted'
                when (e.status = 'active' and now() between s.starts_at and s.ends_at)
                  or (m.allowed_until is not null and m.allowed_until > now()) then 'open'
                when now() < s.starts_at then 'upcoming'
                else 'closed'
              end
            )
            order by s.starts_at
          )
          from public.assessment_subjects s
          join public.subjects sub on sub.id = s.subject_id
          left join public.assessment_answers a
            on a.assessment_subject_id = s.id and a.student_id = v_student
          left join public.assessment_makeups m
            on m.assessment_subject_id = s.id and m.student_id = v_student
          where s.event_id = e.id
            and s.is_active
            and (s.grade_level is null or s.grade_level = v_grade)
        ), '[]'::jsonb)
      ) as event_row,
      e.start_date as event_start,
      e.created_at as event_created
    from public.assessment_events e
    join public.assessment_participants p
      on p.event_id = e.id and p.student_id = v_student and p.is_active
    join public.academic_years ay on ay.id = e.academic_year_id
    join public.semesters sem on sem.id = e.semester_id
    left join public.rooms r on r.id = p.room_id
    where e.school_id = public.current_school_id()
      and e.status in ('active', 'closed')
      and exists (
        select 1 from public.assessment_subjects s2
        where s2.event_id = e.id
          and s2.is_active
          and (s2.grade_level is null or s2.grade_level = v_grade)
      )
  ) x;

  return jsonb_build_object(
    'student', v_student_json,
    'events', v_events,
    'server_now', now()
  );
end;
$$;
revoke all on function public.ljo_student_overview() from public;
grant execute on function public.ljo_student_overview() to authenticated;

create or replace function public.ljo_get_paper(p_subject_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_student uuid := public.current_student_id();
  v_row record;
  v_answer public.assessment_answers%rowtype;
  v_open boolean;
begin
  if v_student is null then
    raise exception 'HANYA_SISWA' using errcode = '42501';
  end if;

  select s.*, e.status as event_status, e.title as event_title, e.type as event_type,
         sub.name as subject_name, sub.code as subject_code, e.academic_year_id
  into v_row
  from public.assessment_subjects s
  join public.assessment_events e on e.id = s.event_id
  join public.subjects sub on sub.id = s.subject_id
  where s.id = p_subject_id
    and s.school_id = public.current_school_id();

  if not found then
    raise exception 'JADWAL_TIDAK_DITEMUKAN' using errcode = 'P0002';
  end if;
  if not exists (
    select 1 from public.assessment_participants p
    where p.event_id = v_row.event_id
      and p.student_id = v_student
      and p.is_active
  ) then
    raise exception 'BUKAN_PESERTA' using errcode = '42501';
  end if;
  if v_row.event_status = 'draft' then
    raise exception 'KEGIATAN_BELUM_AKTIF' using errcode = '22023';
  end if;

  select * into v_answer
  from public.assessment_answers
  where assessment_subject_id = p_subject_id and student_id = v_student;

  v_open := (
    v_row.event_status = 'active'
    and now() between v_row.starts_at and v_row.ends_at
  ) or exists (
    select 1 from public.assessment_makeups m
    where m.assessment_subject_id = p_subject_id
      and m.student_id = v_student
      and m.allowed_until > now()
  );

  if not v_open and coalesce(v_answer.status, '') <> 'submitted' then
    raise exception 'JADWAL_TIDAK_AKTIF' using errcode = '22023';
  end if;

  return jsonb_build_object(
    'subject_id', v_row.id,
    'event_id', v_row.event_id,
    'event_type', v_row.event_type,
    'event_title', v_row.event_title,
    'subject_code', v_row.subject_code,
    'subject_name', v_row.subject_name,
    'starts_at', v_row.starts_at,
    'ends_at', v_row.ends_at,
    'question_count', v_row.question_count,
    'per_page', v_row.per_page,
    'options_count', v_row.options_count,
    'max_score', v_row.max_score,
    'allow_essay', v_row.allow_essay,
    'essay_prompt', v_row.essay_prompt,
    'survey_schema', v_row.survey_schema,
    'status', coalesce(v_answer.status, 'draft'),
    'submitted', coalesce(v_answer.status = 'submitted', false),
    'answers', coalesce(v_answer.answers, '{}'::jsonb),
    'essay_answer', v_answer.essay_answer,
    'survey_answers', v_answer.survey_answers,
    'score', v_answer.score,
    'correct_count', v_answer.correct_count,
    'submitted_at', v_answer.submitted_at,
    'is_open', v_open,
    'server_now', now()
  );
end;
$$;
revoke all on function public.ljo_get_paper(uuid) from public;
grant execute on function public.ljo_get_paper(uuid) to authenticated;

create or replace function public.ljo_save_answers(
  p_subject_id uuid,
  p_answers jsonb default '{}'::jsonb,
  p_essay text default null,
  p_survey jsonb default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student uuid := public.current_student_id();
  v_row record;
  v_answer public.assessment_answers%rowtype;
  v_key text;
  v_val text;
  v_num integer;
  v_open boolean;
begin
  if v_student is null then
    raise exception 'HANYA_SISWA' using errcode = '42501';
  end if;

  select s.*, e.status as event_status
  into v_row
  from public.assessment_subjects s
  join public.assessment_events e on e.id = s.event_id
  where s.id = p_subject_id and s.school_id = public.current_school_id();
  if not found then
    raise exception 'JADWAL_TIDAK_DITEMUKAN' using errcode = 'P0002';
  end if;
  if not exists (
    select 1 from public.assessment_participants p
    where p.event_id = v_row.event_id and p.student_id = v_student and p.is_active
  ) then
    raise exception 'BUKAN_PESERTA' using errcode = '42501';
  end if;

  select * into v_answer
  from public.assessment_answers
  where assessment_subject_id = p_subject_id and student_id = v_student;
  if v_answer.status = 'submitted' then
    raise exception 'SUDAH_DIKIRIM' using errcode = '22023';
  end if;

  v_open := (
    v_row.event_status = 'active'
    and now() between v_row.starts_at and v_row.ends_at
  ) or exists (
    select 1 from public.assessment_makeups m
    where m.assessment_subject_id = p_subject_id
      and m.student_id = v_student
      and m.allowed_until > now()
  );
  if not v_open then
    raise exception 'JADWAL_TIDAK_AKTIF' using errcode = '22023';
  end if;

  for v_key, v_val in select * from jsonb_each_text(coalesce(p_answers, '{}'::jsonb))
  loop
    if v_key !~ '^[0-9]+$' then
      raise exception 'NOMOR_SOAL_TIDAK_VALID' using errcode = '22023';
    end if;
    v_num := v_key::integer;
    if v_num < 1 or v_num > v_row.question_count then
      raise exception 'NOMOR_SOAL_TIDAK_VALID' using errcode = '22023';
    end if;
    if trim(v_val) <> '' then
      if length(trim(v_val)) <> 1
         or ascii(upper(trim(v_val))) - 64 < 1
         or ascii(upper(trim(v_val))) - 64 > v_row.options_count then
        raise exception 'PILIHAN_JAWABAN_TIDAK_VALID' using errcode = '22023';
      end if;
    end if;
  end loop;

  insert into public.assessment_answers
    (school_id, event_id, assessment_subject_id, student_id,
     answers, essay_answer, survey_answers, status, started_at)
  values
    (public.current_school_id(), v_row.event_id, p_subject_id, v_student,
     coalesce(p_answers, '{}'::jsonb), nullif(trim(coalesce(p_essay, '')), ''),
     p_survey, 'draft', now())
  on conflict (assessment_subject_id, student_id) do update
  set answers = excluded.answers,
      essay_answer = excluded.essay_answer,
      survey_answers = excluded.survey_answers,
      status = 'draft',
      updated_at = now();

  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.ljo_save_answers(uuid, jsonb, text, jsonb) from public;
grant execute on function public.ljo_save_answers(uuid, jsonb, text, jsonb) to authenticated;

create or replace function public.ljo_submit(
  p_subject_id uuid,
  p_answers jsonb default '{}'::jsonb,
  p_essay text default null,
  p_survey jsonb default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_student uuid := public.current_student_id();
  v_row record;
  v_answer public.assessment_answers%rowtype;
  v_key public.assessment_answer_keys%rowtype;
  v_key_arr text[];
  v_open boolean;
  v_correct integer := 0;
  v_answered integer := 0;
  v_i integer;
  v_expected text;
  v_given text;
  v_score numeric;
begin
  if v_student is null then
    raise exception 'HANYA_SISWA' using errcode = '42501';
  end if;

  select s.*, e.status as event_status
  into v_row
  from public.assessment_subjects s
  join public.assessment_events e on e.id = s.event_id
  where s.id = p_subject_id and s.school_id = public.current_school_id();
  if not found then
    raise exception 'JADWAL_TIDAK_DITEMUKAN' using errcode = 'P0002';
  end if;
  if not exists (
    select 1 from public.assessment_participants p
    where p.event_id = v_row.event_id and p.student_id = v_student and p.is_active
  ) then
    raise exception 'BUKAN_PESERTA' using errcode = '42501';
  end if;

  select * into v_answer
  from public.assessment_answers
  where assessment_subject_id = p_subject_id and student_id = v_student
  for update;
  if v_answer.status = 'submitted' then
    raise exception 'SUDAH_DIKIRIM' using errcode = '22023';
  end if;

  v_open := (
    v_row.event_status = 'active'
    and now() between v_row.starts_at and v_row.ends_at
  ) or exists (
    select 1 from public.assessment_makeups m
    where m.assessment_subject_id = p_subject_id
      and m.student_id = v_student
      and m.allowed_until > now()
  );
  if not v_open then
    raise exception 'JADWAL_TIDAK_AKTIF' using errcode = '22023';
  end if;

  if v_row.allow_essay and trim(coalesce(p_essay, '')) = '' then
    raise exception 'ESAI_WAJIB_DIISI' using errcode = '22023';
  end if;

  select * into v_key
  from public.assessment_answer_keys
  where assessment_subject_id = p_subject_id;
  if not found or trim(coalesce(v_key.answer_key, '')) = '' then
    raise exception 'KUNCI_BELUM_DIISI' using errcode = '22023';
  end if;

  if v_key.key_mode = 'string' then
    v_key_arr := regexp_split_to_array(regexp_replace(v_key.answer_key, '\s', '', 'g'), '');
  else
    v_key_arr := regexp_split_to_array(trim(v_key.answer_key), '\s*[,;/\s]+\s*');
  end if;
  if coalesce(array_length(v_key_arr, 1), 0) < v_row.question_count then
    raise exception 'KUNCI_BELUM_LENGKAP' using errcode = '22023';
  end if;

  for v_i in 1..v_row.question_count loop
    v_expected := upper(trim(coalesce(v_key_arr[v_i], '')));
    v_given := upper(trim(coalesce(p_answers ->> v_i::text, '')));
    if v_given <> '' then
      v_answered := v_answered + 1;
    end if;
    if v_expected <> '' and v_given = v_expected then
      v_correct := v_correct + 1;
    end if;
  end loop;

  v_score := round((v_correct::numeric / v_row.question_count::numeric) * v_row.max_score, 2);

  insert into public.assessment_answers
    (school_id, event_id, assessment_subject_id, student_id,
     answers, essay_answer, survey_answers, correct_count, score, status,
     started_at, submitted_at)
  values
    (public.current_school_id(), v_row.event_id, p_subject_id, v_student,
     coalesce(p_answers, '{}'::jsonb), nullif(trim(coalesce(p_essay, '')), ''),
     p_survey, v_correct, v_score, 'submitted', now(), now())
  on conflict (assessment_subject_id, student_id) do update
  set answers = excluded.answers,
      essay_answer = excluded.essay_answer,
      survey_answers = excluded.survey_answers,
      correct_count = excluded.correct_count,
      score = excluded.score,
      status = 'submitted',
      submitted_at = now(),
      updated_at = now();

  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, new_values, metadata)
  values (
    public.current_school_id(), auth.uid(), 'assessment_answers', p_subject_id::text, 'SUBMIT_LJO',
    jsonb_build_object('student_id', v_student, 'score', v_score, 'correct', v_correct),
    jsonb_build_object('source', 'ljo_submit')
  );

  return jsonb_build_object(
    'ok', true,
    'score', v_score,
    'correct_count', v_correct,
    'answered', v_answered,
    'question_count', v_row.question_count
  );
end;
$$;
revoke all on function public.ljo_submit(uuid, jsonb, text, jsonb) from public;
grant execute on function public.ljo_submit(uuid, jsonb, text, jsonb) to authenticated;

create or replace function public.ljo_results(p_subject_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_student uuid := public.current_student_id();
  v_answer public.assessment_answers%rowtype;
  v_row record;
begin
  if v_student is null then
    raise exception 'HANYA_SISWA' using errcode = '42501';
  end if;

  select s.*, e.title as event_title, e.type as event_type,
         sub.name as subject_name, sub.code as subject_code
  into v_row
  from public.assessment_subjects s
  join public.assessment_events e on e.id = s.event_id
  join public.subjects sub on sub.id = s.subject_id
  where s.id = p_subject_id and s.school_id = public.current_school_id();
  if not found then
    raise exception 'JADWAL_TIDAK_DITEMUKAN' using errcode = 'P0002';
  end if;
  if not exists (
    select 1 from public.assessment_participants p
    where p.event_id = v_row.event_id and p.student_id = v_student and p.is_active
  ) then
    raise exception 'BUKAN_PESERTA' using errcode = '42501';
  end if;

  select * into v_answer
  from public.assessment_answers
  where assessment_subject_id = p_subject_id and student_id = v_student;

  return jsonb_build_object(
    'subject_id', v_row.id,
    'event_title', v_row.event_title,
    'event_type', v_row.event_type,
    'subject_name', v_row.subject_name,
    'subject_code', v_row.subject_code,
    'question_count', v_row.question_count,
    'max_score', v_row.max_score,
    'allow_essay', v_row.allow_essay,
    'essay_prompt', v_row.essay_prompt,
    'status', coalesce(v_answer.status, 'not_started'),
    'answers', coalesce(v_answer.answers, '{}'::jsonb),
    'essay_answer', v_answer.essay_answer,
    'survey_answers', v_answer.survey_answers,
    'correct_count', v_answer.correct_count,
    'score', v_answer.score,
    'submitted_at', v_answer.submitted_at
  );
end;
$$;
revoke all on function public.ljo_results(uuid) from public;
grant execute on function public.ljo_results(uuid) to authenticated;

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
    or public.teaches_assessment_event(v_event)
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
