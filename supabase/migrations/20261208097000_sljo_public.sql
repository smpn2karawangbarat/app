-- =============================================================================
-- 0047 — sLJO publik (simple LJO) berbagi data dengan aplikasi utama
--   * Tanpa login; identitas = event UUID + No. Peserta.
--   * Membaca/menulis tabel assessment_answers yang sama dengan LJO app,
--     sehingga draft, jawaban terkirim, nilai, KKM, dan remedial otomatis sinkron.
--   * Tidak pernah mengembalikan kunci jawaban.
--   * Hanya pilihan ganda; jadwal memakai starts_at/ends_at yang sudah
--     termasuk toleransi 120 menit dari aplikasi.
-- =============================================================================

create or replace function public.sljo_find_participant(
  p_event_id uuid,
  p_participant_no text
)
returns table (
  participant_id uuid,
  student_id uuid,
  school_id uuid,
  participant_no text,
  full_name text,
  nisd text,
  nisn text,
  classroom_id uuid,
  classroom_name text,
  grade_level integer,
  room_name text,
  seat_no text,
  religion text
)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.id, p.student_id, p.school_id, p.participant_no,
    st.full_name, st.nisd, st.nisn,
    c.id, c.name, c.grade_level,
    r.name, p.seat_no, st.religion
  from public.assessment_participants p
  join public.assessment_events e on e.id = p.event_id
  join public.students st on st.id = p.student_id
  left join lateral (
    select cl.id, cl.name, cl.grade_level
    from public.class_memberships cm
    join public.classrooms cl on cl.id = cm.classroom_id
    where cm.student_id = st.id
      and cm.is_active
      and cl.academic_year_id = e.academic_year_id
    order by cl.name
    limit 1
  ) c on true
  left join public.rooms r on r.id = p.room_id
  where p.event_id = p_event_id
    and p.is_active
    and upper(trim(p.participant_no)) = upper(trim(coalesce(p_participant_no, '')))
  limit 1
$$;
revoke all on function public.sljo_find_participant(uuid, text) from public;

-- Konteks peserta + mapel untuk satu sesi sLJO.
create or replace function public.sljo_subject_context(
  p_event_id uuid,
  p_participant_no text,
  p_subject_id uuid
)
returns table (
  participant_id uuid,
  student_id uuid,
  school_id uuid,
  participant_no text,
  full_name text,
  nisd text,
  nisn text,
  classroom_id uuid,
  classroom_name text,
  grade_level integer,
  room_name text,
  seat_no text,
  religion text,
  event_status text,
  event_title text,
  subject_id uuid,
  base_subject_id uuid,
  subject_code text,
  subject_name text,
  starts_at timestamptz,
  ends_at timestamptz,
  question_count integer,
  per_page integer,
  options_count integer,
  max_score numeric,
  kkm numeric,
  allow_essay boolean,
  within_window boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.id, p.student_id, p.school_id, p.participant_no,
    st.full_name, st.nisd, st.nisn,
    c.id, c.name, c.grade_level,
    r.name, p.seat_no, st.religion,
    e.status, e.title,
    s.id, s.subject_id, sub.code, sub.name,
    s.starts_at, s.ends_at, s.question_count, s.per_page,
    s.options_count, s.max_score, s.kkm, s.allow_essay,
    (
      (e.status = 'active' and now() between s.starts_at and s.ends_at)
      or exists (
        select 1
        from public.assessment_makeups m
        where m.assessment_subject_id = s.id
          and m.student_id = p.student_id
          and m.allowed_until > now()
      )
    ) as within_window
  from public.assessment_participants p
  join public.assessment_events e on e.id = p.event_id
  join public.students st on st.id = p.student_id
  left join lateral (
    select cl.id, cl.name, cl.grade_level
    from public.class_memberships cm
    join public.classrooms cl on cl.id = cm.classroom_id
    where cm.student_id = st.id
      and cm.is_active
      and cl.academic_year_id = e.academic_year_id
    order by cl.name
    limit 1
  ) c on true
  join public.assessment_subjects s
    on s.event_id = p.event_id
   and s.is_active
   and s.id = p_subject_id
   and (s.grade_level is null or s.grade_level = c.grade_level)
  join public.subjects sub on sub.id = s.subject_id
  left join public.rooms r on r.id = p.room_id
  where p.event_id = p_event_id
    and p.is_active
    and upper(trim(p.participant_no)) = upper(trim(coalesce(p_participant_no, '')))
    and (
      sub.religion is null
      or trim(sub.religion) = ''
      or public.normalize_religion(st.religion) = sub.religion
    )
  limit 1
$$;
revoke all on function public.sljo_subject_context(uuid, text, uuid) from public;

-- ---------------------------------------------------------------------------
-- Info event + kelas yang punya peserta.
-- ---------------------------------------------------------------------------
create or replace function public.sljo_event(p_event_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_event record;
  v_classes jsonb;
begin
  select
    e.id, e.title, e.type, e.status, e.start_date, e.end_date,
    e.academic_year_id, e.semester_id,
    ay.code as academic_year_code,
    sem.name as semester_name,
    sc.name as school_name, sc.npsn as school_npsn
  into v_event
  from public.assessment_events e
  join public.academic_years ay on ay.id = e.academic_year_id
  join public.semesters sem on sem.id = e.semester_id
  join public.schools sc on sc.id = e.school_id
  where e.id = p_event_id
    and e.status in ('active', 'closed');

  if not found then
    return jsonb_build_object('error', 'not_found', 'message', 'Kegiatan tidak ditemukan atau belum dibuka.');
  end if;

  select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.grade_level, x.name), '[]'::jsonb)
  into v_classes
  from (
    select cl.id, cl.name, cl.grade_level, count(distinct p.student_id) as students
    from public.classrooms cl
    join public.class_memberships cm on cm.classroom_id = cl.id and cm.is_active
    join public.assessment_participants p
      on p.student_id = cm.student_id
     and p.event_id = p_event_id
     and p.is_active
    where cl.academic_year_id = v_event.academic_year_id
    group by cl.id, cl.name, cl.grade_level
  ) x;

  return jsonb_build_object(
    'event', jsonb_build_object(
      'id', v_event.id,
      'title', v_event.title,
      'type', v_event.type,
      'status', v_event.status,
      'start_date', v_event.start_date,
      'end_date', v_event.end_date,
      'academic_year_code', v_event.academic_year_code,
      'semester_name', v_event.semester_name,
      'school_name', v_event.school_name,
      'school_npsn', v_event.school_npsn
    ),
    'classes', v_classes,
    'server_now', now()
  );
end;
$$;
revoke all on function public.sljo_event(uuid) from public;
grant execute on function public.sljo_event(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Daftar / pencarian peserta (tanpa data nilai).
-- ---------------------------------------------------------------------------
create or replace function public.sljo_participants(
  p_event_id uuid,
  p_grade_level integer default null,
  p_classroom_id uuid default null,
  p_query text default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_event record;
  v_result jsonb;
  v_query text := nullif(trim(coalesce(p_query, '')), '');
begin
  select e.id, e.academic_year_id
  into v_event
  from public.assessment_events e
  where e.id = p_event_id
    and e.status in ('active', 'closed');
  if not found then
    return jsonb_build_object('error', 'not_found', 'message', 'Kegiatan tidak ditemukan.');
  end if;

  select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.classroom_name, x.full_name), '[]'::jsonb)
  into v_result
  from (
    select
      p.participant_no,
      st.full_name,
      st.nisd,
      c.name as classroom_name,
      c.grade_level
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
    where p.event_id = p_event_id
      and p.is_active
      and (p_grade_level is null or c.grade_level = p_grade_level)
      and (p_classroom_id is null or c.id = p_classroom_id)
      and (
        v_query is null
        or st.normalized_name like '%' || public.normalize_name(v_query) || '%'
        or st.nisd ilike '%' || v_query || '%'
        or p.participant_no ilike '%' || v_query || '%'
      )
    order by c.name, st.full_name
    limit case when v_query is null then 100 else 25 end
  ) x;

  return jsonb_build_object('participants', v_result);
end;
$$;
revoke all on function public.sljo_participants(uuid, integer, uuid, text) from public;
grant execute on function public.sljo_participants(uuid, integer, uuid, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Detail siswa + status semua mapel (tanpa kunci jawaban).
-- ---------------------------------------------------------------------------
create or replace function public.sljo_student(
  p_event_id uuid,
  p_participant_no text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_p record;
  v_event record;
  v_subjects jsonb;
begin
  select * into v_p
  from public.sljo_find_participant(p_event_id, p_participant_no);
  if not found then
    return jsonb_build_object('error', 'not_found', 'message', 'Peserta tidak ditemukan.');
  end if;

  select
    e.id, e.title, e.type, e.status,
    ay.code as academic_year_code,
    sem.name as semester_name,
    sc.name as school_name, sc.npsn as school_npsn
  into v_event
  from public.assessment_events e
  join public.academic_years ay on ay.id = e.academic_year_id
  join public.semesters sem on sem.id = e.semester_id
  join public.schools sc on sc.id = e.school_id
  where e.id = p_event_id
    and e.status in ('active', 'closed');
  if not found then
    return jsonb_build_object('error', 'not_found', 'message', 'Kegiatan tidak ditemukan.');
  end if;

  select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.starts_at, x.code), '[]'::jsonb)
  into v_subjects
  from (
    select
      s.id as subject_id,
      sub.code,
      sub.name,
      s.starts_at,
      s.ends_at,
      s.question_count,
      s.per_page,
      s.max_score,
      s.kkm,
      s.allow_essay,
      coalesce(a.status, 'not_started') as answer_status,
      a.score,
      a.correct_count,
      a.submitted_at,
      a.started_at,
      (
        (e.status = 'active' and now() between s.starts_at and s.ends_at)
        or exists (
          select 1 from public.assessment_makeups m
          where m.assessment_subject_id = s.id
            and m.student_id = v_p.student_id
            and m.allowed_until > now()
        )
      ) as within_window,
      case
        when a.status = 'submitted' then 'submitted'
        when (e.status = 'active' and now() between s.starts_at and s.ends_at)
          or exists (
            select 1 from public.assessment_makeups m
            where m.assessment_subject_id = s.id
              and m.student_id = v_p.student_id
              and m.allowed_until > now()
          ) then 'open'
        when now() < s.starts_at then 'upcoming'
        else 'closed'
      end as status,
      case
        when s.kkm is not null and a.status = 'submitted' and a.score is not null
          then (a.score < s.kkm)
        else null
      end as remedial,
      (a.status = 'draft' and coalesce(a.answers, '{}'::jsonb) <> '{}'::jsonb) as in_progress
    from public.assessment_subjects s
    join public.subjects sub on sub.id = s.subject_id
    join public.assessment_events e on e.id = s.event_id
    left join public.assessment_answers a
      on a.assessment_subject_id = s.id
     and a.student_id = v_p.student_id
    where s.event_id = p_event_id
      and s.is_active
      and (s.grade_level is null or s.grade_level = v_p.grade_level)
      and (
        sub.religion is null
        or trim(sub.religion) = ''
        or public.normalize_religion(v_p.religion) = sub.religion
      )
  ) x;

  return jsonb_build_object(
    'student', jsonb_build_object(
      'participant_no', v_p.participant_no,
      'full_name', v_p.full_name,
      'nisd', v_p.nisd,
      'nisn', v_p.nisn,
      'classroom_name', v_p.classroom_name,
      'grade_level', v_p.grade_level,
      'room_name', v_p.room_name,
      'seat_no', v_p.seat_no,
      'religion', v_p.religion
    ),
    'event', jsonb_build_object(
      'id', v_event.id,
      'title', v_event.title,
      'type', v_event.type,
      'status', v_event.status,
      'academic_year_code', v_event.academic_year_code,
      'semester_name', v_event.semester_name,
      'school_name', v_event.school_name,
      'school_npsn', v_event.school_npsn
    ),
    'subjects', v_subjects,
    'server_now', now()
  );
end;
$$;
revoke all on function public.sljo_student(uuid, text) from public;
grant execute on function public.sljo_student(uuid, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Lembar jawaban (hanya draft milik peserta; tidak mengembalikan kunci).
-- ---------------------------------------------------------------------------
create or replace function public.sljo_paper(
  p_event_id uuid,
  p_participant_no text,
  p_subject_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_ctx record;
  v_answer public.assessment_answers%rowtype;
begin
  select * into v_ctx
  from public.sljo_subject_context(p_event_id, p_participant_no, p_subject_id);
  if not found then
    return jsonb_build_object('error', 'not_found', 'message', 'Peserta atau mapel tidak ditemukan.');
  end if;

  select * into v_answer
  from public.assessment_answers
  where assessment_subject_id = p_subject_id
    and student_id = v_ctx.student_id;

  if found and v_answer.status = 'submitted' then
    return jsonb_build_object(
      'submitted', true,
      'score', v_answer.score,
      'correct_count', v_answer.correct_count,
      'question_count', v_ctx.question_count,
      'max_score', v_ctx.max_score,
      'kkm', v_ctx.kkm,
      'remedial', case
        when v_ctx.kkm is not null and v_answer.score is not null
          then (v_answer.score < v_ctx.kkm)
        else null
      end,
      'submitted_at', v_answer.submitted_at
    );
  end if;

  if not v_ctx.within_window then
    return jsonb_build_object(
      'error', 'window',
      'message', 'Mapel ini di luar jadwal.',
      'starts_at', v_ctx.starts_at,
      'ends_at', v_ctx.ends_at
    );
  end if;
  if v_ctx.allow_essay then
    return jsonb_build_object('error', 'not_supported', 'message', 'Mapel ini memakai esai; gunakan LJO aplikasi.');
  end if;

  return jsonb_build_object(
    'student', jsonb_build_object(
      'participant_no', v_ctx.participant_no,
      'full_name', v_ctx.full_name,
      'nisd', v_ctx.nisd,
      'classroom_name', v_ctx.classroom_name,
      'grade_level', v_ctx.grade_level
    ),
    'subject', jsonb_build_object(
      'id', v_ctx.subject_id,
      'code', v_ctx.subject_code,
      'name', v_ctx.subject_name,
      'question_count', v_ctx.question_count,
      'per_page', v_ctx.per_page,
      'options_count', v_ctx.options_count,
      'max_score', v_ctx.max_score,
      'kkm', v_ctx.kkm,
      'starts_at', v_ctx.starts_at,
      'ends_at', v_ctx.ends_at
    ),
    'answers', coalesce(v_answer.answers, '{}'::jsonb),
    'device', coalesce(v_answer.survey_answers ->> 'sljo_device', ''),
    'started_at', v_answer.started_at,
    'resumed', v_answer.id is not null,
    'server_now', now()
  );
end;
$$;
revoke all on function public.sljo_paper(uuid, text, uuid) from public;
grant execute on function public.sljo_paper(uuid, text, uuid) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Simpan draft (dipakai juga oleh LJO aplikasi karena tabelnya sama).
-- ---------------------------------------------------------------------------
create or replace function public.sljo_save(
  p_event_id uuid,
  p_participant_no text,
  p_subject_id uuid,
  p_answers jsonb default '{}'::jsonb,
  p_device text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ctx record;
  v_answer public.assessment_answers%rowtype;
  v_clean jsonb := '{}'::jsonb;
  v_val text;
  v_i integer;
  v_device text := nullif(trim(coalesce(p_device, '')), '');
begin
  select * into v_ctx
  from public.sljo_subject_context(p_event_id, p_participant_no, p_subject_id);
  if not found then
    return jsonb_build_object('error', 'not_found', 'message', 'Peserta atau mapel tidak ditemukan.');
  end if;
  if not v_ctx.within_window then
    return jsonb_build_object('error', 'window', 'message', 'Mapel ini di luar jadwal.');
  end if;
  if v_ctx.allow_essay then
    return jsonb_build_object('error', 'not_supported', 'message', 'Mapel ini memakai esai; gunakan LJO aplikasi.');
  end if;

  select * into v_answer
  from public.assessment_answers
  where assessment_subject_id = p_subject_id
    and student_id = v_ctx.student_id
  for update;
  if found and v_answer.status = 'submitted' then
    return jsonb_build_object('error', 'submitted', 'message', 'Jawaban sudah dikirim.');
  end if;

  for v_i in 1..v_ctx.question_count loop
    v_val := upper(trim(coalesce(p_answers ->> v_i::text, '')));
    if v_val <> '' then
      if length(v_val) <> 1
         or ascii(v_val) < 65
         or ascii(v_val) >= 65 + v_ctx.options_count then
        return jsonb_build_object('error', 'invalid_answer', 'message', 'Pilihan jawaban tidak valid.');
      end if;
      v_clean := v_clean || jsonb_build_object(v_i::text, v_val);
    end if;
  end loop;

  insert into public.assessment_answers
    (school_id, event_id, assessment_subject_id, student_id,
     answers, survey_answers, status, started_at)
  values
    (v_ctx.school_id, p_event_id, p_subject_id, v_ctx.student_id,
     v_clean,
     case when v_device is null then '{}'::jsonb
          else jsonb_build_object('sljo_device', v_device) end,
     'draft', now())
  on conflict (assessment_subject_id, student_id) do update
  set answers = excluded.answers,
      survey_answers = case
        when v_device is null then coalesce(public.assessment_answers.survey_answers, '{}'::jsonb)
        else coalesce(public.assessment_answers.survey_answers, '{}'::jsonb)
             || jsonb_build_object('sljo_device', v_device)
      end,
      status = 'draft',
      updated_at = now();

  return jsonb_build_object('ok', true, 'saved_at', now());
end;
$$;
revoke all on function public.sljo_save(uuid, text, uuid, jsonb, text) from public;
grant execute on function public.sljo_save(uuid, text, uuid, jsonb, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Kirim jawaban + hitung nilai. Bila kunci belum lengkap, tetap tersimpan;
-- nilai diisi kemudian saat kunci diinput/diperbarui di aplikasi.
-- ---------------------------------------------------------------------------
create or replace function public.sljo_submit(
  p_event_id uuid,
  p_participant_no text,
  p_subject_id uuid,
  p_answers jsonb default '{}'::jsonb,
  p_device text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ctx record;
  v_answer public.assessment_answers%rowtype;
  v_key public.assessment_answer_keys%rowtype;
  v_key_arr text[];
  v_key_ready boolean := false;
  v_clean jsonb := '{}'::jsonb;
  v_unanswered jsonb := '[]'::jsonb;
  v_val text;
  v_expected text;
  v_i integer;
  v_correct integer := 0;
  v_score numeric;
  v_remedial boolean;
  v_device text := nullif(trim(coalesce(p_device, '')), '');
  v_submitted_at timestamptz := now();
begin
  select * into v_ctx
  from public.sljo_subject_context(p_event_id, p_participant_no, p_subject_id);
  if not found then
    return jsonb_build_object('error', 'not_found', 'message', 'Peserta atau mapel tidak ditemukan.');
  end if;
  if not v_ctx.within_window then
    return jsonb_build_object('error', 'window', 'message', 'Mapel ini di luar jadwal.');
  end if;
  if v_ctx.allow_essay then
    return jsonb_build_object('error', 'not_supported', 'message', 'Mapel ini memakai esai; gunakan LJO aplikasi.');
  end if;

  select * into v_answer
  from public.assessment_answers
  where assessment_subject_id = p_subject_id
    and student_id = v_ctx.student_id
  for update;
  if found and v_answer.status = 'submitted' then
    return jsonb_build_object(
      'error', 'submitted',
      'message', 'Jawaban sudah dikirim.',
      'score', v_answer.score,
      'submitted_at', v_answer.submitted_at
    );
  end if;

  for v_i in 1..v_ctx.question_count loop
    v_val := upper(trim(coalesce(p_answers ->> v_i::text, '')));
    if v_val = '' then
      v_unanswered := v_unanswered || to_jsonb(v_i);
    else
      if length(v_val) <> 1
         or ascii(v_val) < 65
         or ascii(v_val) >= 65 + v_ctx.options_count then
        return jsonb_build_object('error', 'invalid_answer', 'message', 'Pilihan jawaban tidak valid.');
      end if;
      v_clean := v_clean || jsonb_build_object(v_i::text, v_val);
    end if;
  end loop;

  if jsonb_array_length(v_unanswered) > 0 then
    return jsonb_build_object(
      'error', 'incomplete',
      'message', 'Masih ada soal yang belum dijawab.',
      'unanswered', v_unanswered
    );
  end if;

  select * into v_key
  from public.assessment_answer_keys
  where assessment_subject_id = p_subject_id;

  if found and trim(coalesce(v_key.answer_key, '')) <> '' then
    if v_key.key_mode = 'string' then
      v_key_arr := regexp_split_to_array(regexp_replace(v_key.answer_key, '\s', '', 'g'), '');
    else
      v_key_arr := regexp_split_to_array(trim(v_key.answer_key), '\s*[,;/\s]+\s*');
    end if;
    if coalesce(array_length(v_key_arr, 1), 0) >= v_ctx.question_count then
      v_key_ready := true;
      for v_i in 1..v_ctx.question_count loop
        v_expected := upper(trim(coalesce(v_key_arr[v_i], '')));
        v_val := upper(trim(coalesce(v_clean ->> v_i::text, '')));
        if v_expected = '-' then
          v_correct := v_correct + 1;
        elsif v_expected <> '' and v_val = v_expected then
          v_correct := v_correct + 1;
        end if;
      end loop;
      v_score := round((v_correct::numeric / v_ctx.question_count::numeric) * v_ctx.max_score, 2);
      v_remedial := case when v_ctx.kkm is not null then (v_score < v_ctx.kkm) else null end;
    end if;
  end if;

  insert into public.assessment_answers
    (school_id, event_id, assessment_subject_id, student_id,
     answers, survey_answers, correct_count, score, status,
     started_at, submitted_at)
  values
    (v_ctx.school_id, p_event_id, p_subject_id, v_ctx.student_id,
     v_clean,
     case when v_device is null then '{}'::jsonb
          else jsonb_build_object('sljo_device', v_device) end,
     v_correct,
     v_score,
     'submitted',
     coalesce(v_answer.started_at, v_submitted_at),
     v_submitted_at)
  on conflict (assessment_subject_id, student_id) do update
  set answers = excluded.answers,
      survey_answers = case
        when v_device is null then coalesce(public.assessment_answers.survey_answers, '{}'::jsonb)
        else coalesce(public.assessment_answers.survey_answers, '{}'::jsonb)
             || jsonb_build_object('sljo_device', v_device)
      end,
      correct_count = excluded.correct_count,
      score = excluded.score,
      status = 'submitted',
      submitted_at = excluded.submitted_at,
      updated_at = now();

  insert into public.audit_logs
    (school_id, actor_id, table_name, record_id, action, new_values, metadata)
  values
    (v_ctx.school_id, null, 'assessment_answers', p_subject_id::text, 'SLJO_SUBMIT',
     jsonb_build_object(
       'student_id', v_ctx.student_id,
       'participant_no', v_ctx.participant_no,
       'correct', v_correct,
       'score', v_score
     ),
     jsonb_build_object('source', 'sljo_public'));

  return jsonb_build_object(
    'ok', true,
    'score', v_score,
    'correct_count', v_correct,
    'question_count', v_ctx.question_count,
    'max_score', v_ctx.max_score,
    'kkm', v_ctx.kkm,
    'remedial', v_remedial,
    'key_ready', v_key_ready,
    'submitted_at', v_submitted_at
  );
end;
$$;
revoke all on function public.sljo_submit(uuid, text, uuid, jsonb, text) from public;
grant execute on function public.sljo_submit(uuid, text, uuid, jsonb, text) to anon, authenticated;
