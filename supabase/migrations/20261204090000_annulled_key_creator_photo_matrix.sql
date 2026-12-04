-- =============================================================================
-- 0035 — Kunci dianulir, skor ulang, pembuat kegiatan, akses foto guru,
--        matriks rekap kelas × mapel
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Guru yang mengajar kelas siswa boleh MELIHAT foto (bukan mengunggah).
-- ---------------------------------------------------------------------------
create or replace function public.teaches_student(p_student_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.class_memberships cm
    join public.teaching_assignments ta on ta.classroom_id = cm.classroom_id
    where cm.student_id = p_student_id
      and cm.is_active
      and ta.teacher_id = public.current_teacher_id()
  )
$$;
grant execute on function public.teaches_student(uuid) to authenticated;

create or replace function public.can_view_student_photo_path(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_staff()
      or public.is_walas_of_student(public.student_id_from_photo_path(p_name))
      or public.teaches_student(public.student_id_from_photo_path(p_name))
      or public.student_id_from_photo_path(p_name) = public.current_student_id()
$$;
grant execute on function public.can_view_student_photo_path(text) to authenticated;

drop policy if exists student_photos_select on public.student_photos;
create policy student_photos_select on public.student_photos
  for select to authenticated
  using (
    school_id = public.current_school_id()
    and (
      public.is_staff()
      or public.is_walas_of_student(student_id)
      or public.teaches_student(student_id)
      or student_id = public.current_student_id()
    )
  );

-- ---------------------------------------------------------------------------
-- Pembuat kegiatan: sertakan nama pembuat.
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
-- Kunci dianulir: token "-" berarti semua jawaban dianggap benar.
-- Hitung ulang skor jawaban yang sudah submitted saat kunci berubah.
-- ---------------------------------------------------------------------------
create or replace function public.assessment_recompute_scores(p_subject_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_subject public.assessment_subjects%rowtype;
  v_key public.assessment_answer_keys%rowtype;
  v_key_arr text[];
  v_answer public.assessment_answers%rowtype;
  v_correct int;
  v_i int;
  v_expected text;
  v_count int := 0;
begin
  select * into v_subject
  from public.assessment_subjects
  where id = p_subject_id and school_id = public.current_school_id();
  if not found then
    return 0;
  end if;

  select * into v_key
  from public.assessment_answer_keys
  where assessment_subject_id = p_subject_id;
  if not found or trim(coalesce(v_key.answer_key, '')) = '' then
    return 0;
  end if;

  if v_key.key_mode = 'string' then
    v_key_arr := regexp_split_to_array(regexp_replace(v_key.answer_key, '\s', '', 'g'), '');
  else
    v_key_arr := regexp_split_to_array(trim(v_key.answer_key), '\s*[,;/\s]+\s*');
  end if;

  for v_answer in
    select * from public.assessment_answers
    where assessment_subject_id = p_subject_id and status = 'submitted'
  loop
    v_correct := 0;
    for v_i in 1..v_subject.question_count loop
      v_expected := upper(trim(coalesce(v_key_arr[v_i], '')));
      if v_expected = '-' then
        v_correct := v_correct + 1;
      elsif v_expected <> ''
        and upper(trim(coalesce(v_answer.answers ->> v_i::text, ''))) = v_expected
      then
        v_correct := v_correct + 1;
      end if;
    end loop;

    update public.assessment_answers
    set correct_count = v_correct,
        score = round((v_correct::numeric / v_subject.question_count::numeric) * v_subject.max_score, 2),
        updated_at = now()
    where id = v_answer.id;
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;
revoke all on function public.assessment_recompute_scores(uuid) from public;
grant execute on function public.assessment_recompute_scores(uuid) to authenticated;

create or replace function public.trg_answer_key_recompute()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.assessment_recompute_scores(new.assessment_subject_id);
  return new;
end;
$$;

drop trigger if exists trg_answer_key_recompute on public.assessment_answer_keys;
create trigger trg_answer_key_recompute
  after insert or update of answer_key, key_mode on public.assessment_answer_keys
  for each row execute function public.trg_answer_key_recompute();

-- ---------------------------------------------------------------------------
-- Submit LJO: kunci "-" dianggap benar untuk semua jawaban.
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
    if v_expected = '-' then
      v_correct := v_correct + 1;
    elsif v_expected <> '' and v_given = v_expected then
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
-- Rekap: tambah matriks kelas × mapel (submitted/belum) untuk pivot.
-- Matriks memakai seluruh kelas & mapel pada kegiatan (mengabaikan filter).
-- ---------------------------------------------------------------------------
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
    and public.can_view_assessment_answer(s.id, p.student_id);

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
    and public.can_view_assessment_answer(s.id, p.student_id)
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
