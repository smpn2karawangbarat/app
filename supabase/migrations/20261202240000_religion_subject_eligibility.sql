-- =============================================================================
-- 0032 — Mapel Pendidikan Agama sesuai agama peserta
--
--   * subjects.religion                — penanda agama untuk mapel PA
--   * normalize_religion()             — normalisasi nama agama
--   * subject_applies_to_student()     — apakah mapel berlaku untuk siswa
--   * Mapel PA non-Muslim dibuat otomatis (Kristen, Katolik, Hindu, Buddha,
--     Khonghucu) agar Admin dapat menambahkannya ke Kegiatan PSAS/PSAT.
--   * LJO hanya menampilkan mapel yang sesuai agama siswa.
--   * Hasil penilaian menyaring siswa yang tidak berhak.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Normalisasi nama agama (tahan variasi penulisan Dapodik)
-- ---------------------------------------------------------------------------
create or replace function public.normalize_religion(p_value text)
returns text
language sql
immutable
as $$
  select case
    when p_value is null or trim(p_value) = '' then null
    when lower(trim(p_value)) in ('islam', 'muslim', 'islamic') then 'Islam'
    when lower(trim(p_value)) in ('kristen', 'protestan', 'kristen protestan', 'christian')
      then 'Kristen'
    when lower(trim(p_value)) in ('katolik', 'katholik', 'katolik roma', 'catholic')
      then 'Katolik'
    when lower(trim(p_value)) in ('buddha', 'budha', 'buda', 'buddhist') then 'Buddha'
    when lower(trim(p_value)) in ('hindu') then 'Hindu'
    when lower(trim(p_value)) in ('konghucu', 'khonghucu', 'konghuchu', 'kong hu chu', 'confucian')
      then 'Konghucu'
    else trim(p_value)
  end
$$;
grant execute on function public.normalize_religion(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Kolom agama pada mata pelajaran
--   null / kosong = mapel umum (berlaku untuk semua siswa)
-- ---------------------------------------------------------------------------
alter table public.subjects
  add column if not exists religion text;

comment on column public.subjects.religion is
  'Agama untuk mapel Pendidikan Agama; null berarti mapel umum.';

-- Isi agama untuk mapel Pendidikan Agama yang sudah ada.
update public.subjects
set religion = case
  when name ilike '%agama islam%' then 'Islam'
  when name ilike '%agama kristen%' then 'Kristen'
  when name ilike '%agama katolik%' or name ilike '%agama katholik%' then 'Katolik'
  when name ilike '%agama hindu%' then 'Hindu'
  when name ilike '%agama buddha%' or name ilike '%agama budha%' then 'Buddha'
  when name ilike '%agama konghucu%' or name ilike '%agama khonghucu%'
    or name ilike '%agama konghuchu%' then 'Konghucu'
  else religion
end
where name ilike '%pendidikan agama%';

-- Buat mapel PA non-Muslim bila belum ada (kode Dapodik resmi).
with pa_subjects(code, name, religion) as (
  values
    ('100011070', 'Pendidikan Agama Islam dan Budi Pekerti', 'Islam'),
    ('100021070', 'Pendidikan Agama Kristen dan Budi Pekerti', 'Kristen'),
    ('100031070', 'Pendidikan Agama Katolik dan Budi Pekerti', 'Katolik'),
    ('100041070', 'Pendidikan Agama Hindu dan Budi Pekerti', 'Hindu'),
    ('100051070', 'Pendidikan Agama Buddha dan Budi Pekerti', 'Buddha'),
    ('100061070', 'Pendidikan Agama Khonghucu dan Budi Pekerti', 'Konghucu')
)
insert into public.subjects (school_id, code, name, curriculum, is_active, religion)
select sc.id, v.code, v.name, 'Kurikulum SMP Merdeka', true, v.religion
from public.schools sc
cross join pa_subjects v
where not exists (
  select 1
  from public.subjects x
  where x.school_id = sc.id
    and (
      x.code = v.code
      or lower(trim(x.name)) = lower(trim(v.name))
    )
);

-- Pastikan mapel yang baru dibuat/diimpor dengan nama PA punya penanda agama.
update public.subjects
set religion = case
  when name ilike '%agama islam%' then 'Islam'
  when name ilike '%agama kristen%' then 'Kristen'
  when name ilike '%agama katolik%' or name ilike '%agama katholik%' then 'Katolik'
  when name ilike '%agama hindu%' then 'Hindu'
  when name ilike '%agama buddha%' or name ilike '%agama budha%' then 'Buddha'
  when name ilike '%agama konghucu%' or name ilike '%agama khonghucu%'
    or name ilike '%agama konghuchu%' then 'Konghucu'
  else religion
end
where name ilike '%pendidikan agama%'
  and (religion is null or trim(religion) = '');

-- ---------------------------------------------------------------------------
-- Apakah sebuah mapel berlaku untuk siswa tertentu?
--   Mapel umum (religion null)  -> semua siswa
--   Mapel PA                    -> hanya siswa dengan agama yang sama
-- ---------------------------------------------------------------------------
create or replace function public.subject_applies_to_student(
  p_subject_id uuid,
  p_student_id uuid
) returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select case
      when sub.religion is null or trim(sub.religion) = '' then true
      else public.normalize_religion(st.religion) = sub.religion
    end
    from public.subjects sub
    join public.students st
      on st.id = p_student_id
     and st.school_id = sub.school_id
    where sub.id = p_subject_id
      and sub.school_id = public.current_school_id()
  ), false)
$$;
grant execute on function public.subject_applies_to_student(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Daftar jadwal mapel: sertakan penanda agama untuk UI Admin.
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
-- LJO: daftar kegiatan siswa hanya memuat mapel sesuai agama.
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
-- LJO: kertas jawaban menolak mapel agama yang tidak sesuai.
-- ---------------------------------------------------------------------------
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
  if not public.subject_applies_to_student(v_row.subject_id, v_student) then
    raise exception 'MAPEL_AGAMA_TIDAK_SESUAI' using errcode = '42501';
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

-- ---------------------------------------------------------------------------
-- LJO: simpan draf menolak mapel agama yang tidak sesuai.
-- ---------------------------------------------------------------------------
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
  if not public.subject_applies_to_student(v_row.subject_id, v_student) then
    raise exception 'MAPEL_AGAMA_TIDAK_SESUAI' using errcode = '42501';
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

-- ---------------------------------------------------------------------------
-- LJO: submit menolak mapel agama yang tidak sesuai.
-- ---------------------------------------------------------------------------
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
  if not public.subject_applies_to_student(v_row.subject_id, v_student) then
    raise exception 'MAPEL_AGAMA_TIDAK_SESUAI' using errcode = '42501';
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

-- ---------------------------------------------------------------------------
-- Hasil penilaian: sembunyikan siswa yang tidak berhak atas mapel agama.
-- Sertakan agama mapel & siswa untuk kebutuhan tampilan.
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
