-- =============================================================================
-- 0039 — KKM + Remedial, publikasi hasil, dan hasil publik (tanpa login)
--   * assessment_subjects.kkm          — KKM per jadwal (null = tidak tampil)
--   * assessment_events.is_public      — izin publikasi hasil
--   * assessment_results_rows          — kkm + remedial
--   * ljo_student_overview             — kkm + remedial untuk siswa
--   * assessment_event_set_public      — toggle publikasi (admin/guru pengelola)
--   * public_assessment_results        — data hasil publik (anon) 11 mapel
-- =============================================================================

alter table public.assessment_subjects
  add column if not exists kkm numeric(6, 2);

alter table public.assessment_events
  add column if not exists is_public boolean not null default false;

comment on column public.assessment_subjects.kkm is
  'KKM mapel; null/kosong berarti remedial tidak ditampilkan.';
comment on column public.assessment_events.is_public is
  'Izinkan halaman publik menampilkan hasil kegiatan ini.';

-- ---------------------------------------------------------------------------
-- Kegiatan: sertakan status publikasi.
-- ---------------------------------------------------------------------------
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
      coalesce(cu.full_name, u.email, '—') as created_by_name,
      e.created_at,
      e.is_public,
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
    left join public.users u on u.id = e.created_by
    left join public.teachers cu on cu.user_id = e.created_by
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

-- ---------------------------------------------------------------------------
-- Simpan jadwal: tambah KKM.
-- ---------------------------------------------------------------------------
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
  v_kkm numeric := nullif(p_payload->>'kkm', '')::numeric;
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
  if v_kkm is not null and (v_kkm < 0 or v_kkm > 100) then
    raise exception 'KKM_TIDAK_VALID' using errcode = '22023';
  end if;
  if v_key_mode not in ('delimiter', 'string') then
    raise exception 'MODE_KUNCI_TIDAK_VALID' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.assessment_subjects
      (school_id, event_id, subject_id, grade_level, starts_at, ends_at,
       question_count, per_page, options_count, max_score, kkm, allow_essay,
       essay_prompt, survey_schema, is_active)
    values
      (v_school, v_event, v_subject, v_grade, v_starts, v_ends,
       v_question, v_per_page, v_options, v_max, v_kkm,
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
        kkm = v_kkm,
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
    jsonb_build_object('event_id', v_event, 'subject_id', v_subject, 'question_count', v_question, 'kkm', v_kkm),
    jsonb_build_object('source', 'assessment_subject_save')
  );

  return v_id;
end;
$$;
revoke all on function public.assessment_subject_save(uuid, jsonb) from public;
grant execute on function public.assessment_subject_save(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Daftar jadwal: sertakan KKM.
-- ---------------------------------------------------------------------------
create or replace function public.assessment_subjects_list(p_event_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  if not public.can_view_assessment_event(p_event_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.starts_at), '[]'::jsonb)
  into v_result
  from (
    select
      s.id,
      s.event_id,
      s.subject_id,
      sub.code as subject_code,
      sub.name as subject_name,
      sub.religion,
      s.grade_level,
      s.starts_at,
      s.ends_at,
      s.question_count,
      s.per_page,
      s.options_count,
      s.max_score,
      s.kkm,
      s.allow_essay,
      s.essay_prompt,
      s.survey_schema,
      s.is_active,
      k.key_mode,
      case when public.is_admin() then k.answer_key else null end as answer_key,
      (k.answer_key is not null and length(trim(k.answer_key)) > 0) as key_set
    from public.assessment_subjects s
    join public.subjects sub on sub.id = s.subject_id
    left join public.assessment_answer_keys k on k.assessment_subject_id = s.id
    where s.event_id = p_event_id
      and s.school_id = public.current_school_id()
  ) x;
  return v_result;
end;
$$;
revoke all on function public.assessment_subjects_list(uuid) from public;
grant execute on function public.assessment_subjects_list(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Hasil: KKM + remedial. Staf tidak mengecek izin per baris.
-- ---------------------------------------------------------------------------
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
      and (public.is_staff() or public.can_view_assessment_answer(s.id, p.student_id))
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

-- ---------------------------------------------------------------------------
-- LJO siswa: KKM + remedial pada rekap mapel.
-- ---------------------------------------------------------------------------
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
              'subject_religion', sub.religion,
              'starts_at', s.starts_at,
              'ends_at', s.ends_at,
              'question_count', s.question_count,
              'per_page', s.per_page,
              'options_count', s.options_count,
              'max_score', s.max_score,
              'kkm', s.kkm,
              'allow_essay', s.allow_essay,
              'essay_prompt', s.essay_prompt,
              'survey_schema', s.survey_schema,
              'answer_status', coalesce(a.status, 'not_started'),
              'score', a.score,
              'correct_count', a.correct_count,
              'submitted_at', a.submitted_at,
              'remedial', case
                when s.kkm is not null and a.status = 'submitted' then (a.score < s.kkm)
                else null
              end,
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
            and public.subject_applies_to_student(s.subject_id, v_student)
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
          and public.subject_applies_to_student(s2.subject_id, v_student)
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

-- ---------------------------------------------------------------------------
-- Publikasi hasil: toggle oleh admin/guru pengelola.
-- ---------------------------------------------------------------------------
create or replace function public.assessment_event_set_public(
  p_event_id uuid,
  p_public boolean
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
begin
  if not public.can_manage_assessment_event(p_event_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.assessment_events where id = p_event_id and school_id = v_school
  ) then
    raise exception 'KEGIATAN_TIDAK_DITEMUKAN' using errcode = 'P0002';
  end if;

  update public.assessment_events
  set is_public = coalesce(p_public, false)
  where id = p_event_id and school_id = v_school;

  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, new_values, metadata)
  values (
    v_school, auth.uid(), 'assessment_events', p_event_id::text, 'SET_PUBLIC',
    jsonb_build_object('is_public', p_public),
    jsonb_build_object('source', 'assessment_event_set_public')
  );

  return jsonb_build_object('ok', true, 'is_public', coalesce(p_public, false));
end;
$$;
revoke all on function public.assessment_event_set_public(uuid, boolean) from public;
grant execute on function public.assessment_event_set_public(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Hasil publik (anon): semua 11 mapel, tabel per tingkat.
--   Tidak memuat email/NISN; hanya NIPD, nama, kelas, nomor peserta, nilai.
-- ---------------------------------------------------------------------------
create or replace function public.public_assessment_results(p_event_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_event jsonb;
  v_rows jsonb;
  v_subjects jsonb;
begin
  select jsonb_build_object(
    'id', e.id,
    'title', e.title,
    'type', e.type,
    'status', e.status,
    'academic_year_code', ay.code,
    'semester_name', sem.name,
    'school_name', sc.name,
    'school_npsn', sc.npsn
  )
  into v_event
  from public.assessment_events e
  join public.academic_years ay on ay.id = e.academic_year_id
  join public.semesters sem on sem.id = e.semester_id
  join public.schools sc on sc.id = e.school_id
  where e.id = p_event_id
    and e.is_public;

  if v_event is null then
    raise exception 'HASIL_BELUM_DIPUBLIKASIKAN' using errcode = '42501';
  end if;

  select jsonb_agg(jsonb_build_object('code', short_code, 'name', full_name, 'sort', sort) order by sort)
  into v_subjects
  from (
    values
      ('PAI', 'Pendidikan Agama Islam dan Budi Pekerti', 1),
      ('PPS', 'Pendidikan Pancasila', 2),
      ('IND', 'Bahasa Indonesia', 3),
      ('SBP', 'Seni, Budaya dan Prakarya', 4),
      ('IPA', 'Ilmu Pengetahuan Alam (IPA)', 5),
      ('SUN', 'Muatan Lokal Bahasa Daerah', 6),
      ('IPS', 'Ilmu Pengetahuan Sosial (IPS)', 7),
      ('ING', 'Bahasa Inggris', 8),
      ('PJK', 'Pendidikan Jasmani, Olahraga, dan Kesehatan', 9),
      ('MTK', 'Matematika (Umum)', 10),
      ('INF', 'Informatika', 11)
  ) v(short_code, full_name, sort);

  with mapel(short_code, full_name) as (
    values
      ('PAI', 'Pendidikan Agama Islam dan Budi Pekerti'),
      ('PPS', 'Pendidikan Pancasila'),
      ('IND', 'Bahasa Indonesia'),
      ('SBP', 'Seni, Budaya dan Prakarya'),
      ('IPA', 'Ilmu Pengetahuan Alam (IPA)'),
      ('SUN', 'Muatan Lokal Bahasa Daerah'),
      ('IPS', 'Ilmu Pengetahuan Sosial (IPS)'),
      ('ING', 'Bahasa Inggris'),
      ('PJK', 'Pendidikan Jasmani, Olahraga, dan Kesehatan'),
      ('MTK', 'Matematika (Umum)'),
      ('INF', 'Informatika')
  ),
  rows as (
    select
      p.participant_no,
      st.full_name,
      st.nisd as nipd,
      c.name as class_name,
      c.grade_level,
      coalesce(
        jsonb_object_agg(m.short_code, a.score)
          filter (where a.status = 'submitted' and m.short_code is not null),
        '{}'::jsonb
      ) as scores
    from public.assessment_participants p
    join public.students st on st.id = p.student_id
    left join lateral (
      select cl.name, cl.grade_level
      from public.class_memberships cm
      join public.classrooms cl on cl.id = cm.classroom_id
      join public.assessment_events ev on ev.id = p.event_id
      where cm.student_id = st.id
        and cm.is_active
        and cl.academic_year_id = ev.academic_year_id
      order by cl.name
      limit 1
    ) c on true
    left join public.assessment_answers a
      on a.event_id = p.event_id
     and a.student_id = p.student_id
     and a.status = 'submitted'
    left join public.assessment_subjects s on s.id = a.assessment_subject_id
    left join public.subjects sub on sub.id = s.subject_id
    left join mapel m on m.full_name = sub.name
    where p.event_id = p_event_id
      and p.is_active
    group by p.participant_no, st.full_name, st.nisd, c.name, c.grade_level
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'participant_no', participant_no,
        'name', full_name,
        'nipd', nipd,
        'class', class_name,
        'grade', grade_level,
        'scores', scores
      )
      order by class_name nulls last, full_name
    ),
    '[]'::jsonb
  )
  into v_rows
  from rows;

  return jsonb_build_object('event', v_event, 'subjects', v_subjects, 'rows', v_rows);
end;
$$;
revoke all on function public.public_assessment_results(uuid) from public;
grant execute on function public.public_assessment_results(uuid) to anon, authenticated;
