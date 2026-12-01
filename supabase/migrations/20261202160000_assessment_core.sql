-- =============================================================================
-- 0024 — LJO Fase B: Kegiatan Penilaian, Jadwal Mapel, Peserta, Kunci
--   * assessment_events         — payung kegiatan (PSAS/PSAT/PTS/PH/LAINNYA)
--   * assessment_subjects       — jadwal mapel + konfigurasi soal
--   * assessment_answer_keys    — kunci jawaban (admin-only, terpisah)
--   * assessment_participants   — peserta + no peserta + ruang
--   * assessment_answers        — jawaban siswa (dipakai Fase C)
--   * assessment_makeups        — akses susulan (dipakai Fase C/D)
-- =============================================================================

-- ---------------------------------------------------------------------------
-- KEGIATAN PENILAIAN
-- ---------------------------------------------------------------------------
create table if not exists public.assessment_events (
  id                uuid primary key default gen_random_uuid(),
  school_id         uuid not null references public.schools(id) on delete cascade,
  academic_year_id  uuid not null references public.academic_years(id) on delete cascade,
  semester_id       uuid not null references public.semesters(id) on delete cascade,
  classroom_id      uuid references public.classrooms(id) on delete set null,
  type              text not null check (type in ('PSAS', 'PSAT', 'PTS', 'PH', 'LAINNYA')),
  scope             text not null default 'SEKOLAH' check (scope in ('SEKOLAH', 'KELAS')),
  title             text not null,
  description       text,
  start_date        date,
  end_date          date,
  status            text not null default 'draft' check (status in ('draft', 'active', 'closed')),
  created_by        uuid references public.users(id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint assessment_events_scope_classroom
    check (scope <> 'KELAS' or classroom_id is not null),
  constraint assessment_events_dates
    check (end_date is null or start_date is null or end_date >= start_date),
  unique (school_id, academic_year_id, semester_id, type, title)
);
create index if not exists idx_assessment_events_school
  on public.assessment_events(school_id, academic_year_id, semester_id);
create index if not exists idx_assessment_events_status
  on public.assessment_events(school_id, status);

drop trigger if exists trg_assessment_events_updated on public.assessment_events;
create trigger trg_assessment_events_updated before update on public.assessment_events
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- JADWAL MAPEL
-- ---------------------------------------------------------------------------
create table if not exists public.assessment_subjects (
  id              uuid primary key default gen_random_uuid(),
  school_id       uuid not null references public.schools(id) on delete cascade,
  event_id        uuid not null references public.assessment_events(id) on delete cascade,
  subject_id      uuid not null references public.subjects(id) on delete restrict,
  grade_level     integer check (grade_level between 7 and 9),
  starts_at       timestamptz not null,
  ends_at         timestamptz not null,
  question_count  integer not null default 40 check (question_count between 1 and 200),
  per_page        integer not null default 10 check (per_page between 1 and 100),
  options_count   integer not null default 4 check (options_count between 2 and 10),
  max_score       numeric(8, 2) not null default 100 check (max_score > 0),
  allow_essay     boolean not null default false,
  essay_prompt    text,
  survey_schema   jsonb,
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint assessment_subjects_time check (ends_at > starts_at),
  constraint assessment_subjects_unique unique nulls not distinct (event_id, subject_id, grade_level)
);
create index if not exists idx_assessment_subjects_event
  on public.assessment_subjects(event_id, starts_at);
create index if not exists idx_assessment_subjects_subject
  on public.assessment_subjects(subject_id);

drop trigger if exists trg_assessment_subjects_updated on public.assessment_subjects;
create trigger trg_assessment_subjects_updated before update on public.assessment_subjects
  for each row execute function public.set_updated_at();

-- Kunci jawaban dipisah agar tidak pernah terbaca siswa/guru lewat RLS.
create table if not exists public.assessment_answer_keys (
  assessment_subject_id uuid primary key
    references public.assessment_subjects(id) on delete cascade,
  school_id       uuid not null references public.schools(id) on delete cascade,
  key_mode        text not null default 'delimiter' check (key_mode in ('delimiter', 'string')),
  answer_key      text not null default '',
  updated_at      timestamptz not null default now()
);

drop trigger if exists trg_assessment_answer_keys_updated on public.assessment_answer_keys;
create trigger trg_assessment_answer_keys_updated before update on public.assessment_answer_keys
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- PESERTA KEGIATAN
-- ---------------------------------------------------------------------------
create table if not exists public.assessment_participants (
  id                uuid primary key default gen_random_uuid(),
  school_id         uuid not null references public.schools(id) on delete cascade,
  event_id          uuid not null references public.assessment_events(id) on delete cascade,
  student_id        uuid not null references public.students(id) on delete cascade,
  participant_no    text,
  room_id           uuid references public.rooms(id) on delete set null,
  seat_no           text,
  attendance_status text not null default 'belum'
                    check (attendance_status in ('belum', 'hadir', 'sakit', 'izin', 'alfa')),
  notes             text,
  is_active         boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (event_id, student_id),
  unique (event_id, participant_no)
);
create index if not exists idx_assessment_participants_event
  on public.assessment_participants(event_id, participant_no);
create index if not exists idx_assessment_participants_student
  on public.assessment_participants(student_id);
create index if not exists idx_assessment_participants_room
  on public.assessment_participants(room_id);

drop trigger if exists trg_assessment_participants_updated on public.assessment_participants;
create trigger trg_assessment_participants_updated before update on public.assessment_participants
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- JAWABAN & SUSULAN (Fase C)
-- ---------------------------------------------------------------------------
create table if not exists public.assessment_answers (
  id                    uuid primary key default gen_random_uuid(),
  school_id             uuid not null references public.schools(id) on delete cascade,
  event_id              uuid not null references public.assessment_events(id) on delete cascade,
  assessment_subject_id uuid not null references public.assessment_subjects(id) on delete cascade,
  student_id            uuid not null references public.students(id) on delete cascade,
  answers               jsonb not null default '{}'::jsonb,
  essay_answer          text,
  survey_answers        jsonb,
  correct_count         integer not null default 0 check (correct_count >= 0),
  score                 numeric(8, 2),
  status                text not null default 'draft'
                        check (status in ('draft', 'submitted', 'graded')),
  started_at            timestamptz,
  submitted_at          timestamptz,
  graded_by             uuid references public.users(id) on delete set null,
  graded_at             timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (assessment_subject_id, student_id)
);
create index if not exists idx_assessment_answers_event
  on public.assessment_answers(event_id, student_id);
create index if not exists idx_assessment_answers_subject
  on public.assessment_answers(assessment_subject_id, status);

drop trigger if exists trg_assessment_answers_updated on public.assessment_answers;
create trigger trg_assessment_answers_updated before update on public.assessment_answers
  for each row execute function public.set_updated_at();

create table if not exists public.assessment_makeups (
  id                    uuid primary key default gen_random_uuid(),
  school_id             uuid not null references public.schools(id) on delete cascade,
  assessment_subject_id uuid not null references public.assessment_subjects(id) on delete cascade,
  student_id            uuid not null references public.students(id) on delete cascade,
  allowed_until         timestamptz not null,
  reason                text,
  approved_by           uuid references public.users(id) on delete set null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (assessment_subject_id, student_id)
);
create index if not exists idx_assessment_makeups_subject
  on public.assessment_makeups(assessment_subject_id, allowed_until);

drop trigger if exists trg_assessment_makeups_updated on public.assessment_makeups;
create trigger trg_assessment_makeups_updated before update on public.assessment_makeups
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- HELPER AKSES
-- ---------------------------------------------------------------------------
create or replace function public.is_assessment_participant(p_event uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.assessment_participants p
    where p.event_id = p_event
      and p.is_active
      and p.student_id = public.current_student_id()
  )
$$;
grant execute on function public.is_assessment_participant(uuid) to authenticated;

create or replace function public.teaches_assessment_event(p_event uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.assessment_participants p
    join public.class_memberships cm
      on cm.student_id = p.student_id and cm.is_active
    join public.teaching_assignments ta
      on ta.classroom_id = cm.classroom_id
    where p.event_id = p_event
      and ta.teacher_id = public.current_teacher_id()
  )
  or exists (
    select 1
    from public.assessment_events e
    where e.id = p_event
      and e.classroom_id is not null
      and public.is_homeroom_of(e.classroom_id)
  )
$$;
grant execute on function public.teaches_assessment_event(uuid) to authenticated;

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
$$;
grant execute on function public.can_view_assessment_event(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.assessment_events enable row level security;
alter table public.assessment_subjects enable row level security;
alter table public.assessment_answer_keys enable row level security;
alter table public.assessment_participants enable row level security;
alter table public.assessment_answers enable row level security;
alter table public.assessment_makeups enable row level security;

drop policy if exists assessment_events_select on public.assessment_events;
create policy assessment_events_select on public.assessment_events
  for select to authenticated
  using (
    school_id = public.current_school_id()
    and public.can_view_assessment_event(id)
  );

drop policy if exists assessment_events_write on public.assessment_events;
create policy assessment_events_write on public.assessment_events
  for all to authenticated
  using (school_id = public.current_school_id() and public.is_admin())
  with check (school_id = public.current_school_id() and public.is_admin());

drop policy if exists assessment_subjects_select on public.assessment_subjects;
create policy assessment_subjects_select on public.assessment_subjects
  for select to authenticated
  using (
    school_id = public.current_school_id()
    and public.can_view_assessment_event(event_id)
  );

drop policy if exists assessment_subjects_write on public.assessment_subjects;
create policy assessment_subjects_write on public.assessment_subjects
  for all to authenticated
  using (school_id = public.current_school_id() and public.is_admin())
  with check (school_id = public.current_school_id() and public.is_admin());

drop policy if exists assessment_answer_keys_admin on public.assessment_answer_keys;
create policy assessment_answer_keys_admin on public.assessment_answer_keys
  for all to authenticated
  using (school_id = public.current_school_id() and public.is_admin())
  with check (school_id = public.current_school_id() and public.is_admin());

drop policy if exists assessment_participants_select on public.assessment_participants;
create policy assessment_participants_select on public.assessment_participants
  for select to authenticated
  using (
    school_id = public.current_school_id()
    and (
      public.is_staff()
      or student_id = public.current_student_id()
      or public.teaches_assessment_event(event_id)
    )
  );

drop policy if exists assessment_participants_write on public.assessment_participants;
create policy assessment_participants_write on public.assessment_participants
  for all to authenticated
  using (
    school_id = public.current_school_id()
    and (public.is_admin() or public.is_walas_of_student(student_id))
  )
  with check (
    school_id = public.current_school_id()
    and (public.is_admin() or public.is_walas_of_student(student_id))
  );

drop policy if exists assessment_answers_select on public.assessment_answers;
create policy assessment_answers_select on public.assessment_answers
  for select to authenticated
  using (
    school_id = public.current_school_id()
    and (
      public.is_staff()
      or student_id = public.current_student_id()
      or public.teaches_assessment_event(event_id)
    )
  );

drop policy if exists assessment_answers_admin_write on public.assessment_answers;
create policy assessment_answers_admin_write on public.assessment_answers
  for all to authenticated
  using (school_id = public.current_school_id() and public.is_admin())
  with check (school_id = public.current_school_id() and public.is_admin());

drop policy if exists assessment_makeups_select on public.assessment_makeups;
create policy assessment_makeups_select on public.assessment_makeups
  for select to authenticated
  using (
    school_id = public.current_school_id()
    and (
      public.is_staff()
      or student_id = public.current_student_id()
      or public.teaches_assessment_event(
        (select s.event_id from public.assessment_subjects s where s.id = assessment_subject_id)
      )
    )
  );

drop policy if exists assessment_makeups_write on public.assessment_makeups;
create policy assessment_makeups_write on public.assessment_makeups
  for all to authenticated
  using (
    school_id = public.current_school_id()
    and (public.is_admin() or public.is_walas_of_student(student_id))
  )
  with check (
    school_id = public.current_school_id()
    and (public.is_admin() or public.is_walas_of_student(student_id))
  );

-- ---------------------------------------------------------------------------
-- RPC ADMIN: EVENT
-- ---------------------------------------------------------------------------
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
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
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
  if not public.is_admin() then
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
      e.created_at,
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

-- ---------------------------------------------------------------------------
-- RPC ADMIN: JADWAL MAPEL + KUNCI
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
  v_key_mode text := lower(coalesce(p_payload->>'key_mode', 'delimiter'));
  v_key text := coalesce(p_payload->>'answer_key', '');
  v_survey jsonb := case
    when p_payload ? 'survey_schema' and jsonb_typeof(p_payload->'survey_schema') <> 'null'
      then p_payload->'survey_schema'
    else null
  end;
begin
  if not public.is_admin() then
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
    if v_id is null then
      raise exception 'JADWAL_TIDAK_DITEMUKAN' using errcode = 'P0002';
    end if;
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
begin
  if not public.is_admin() then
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
-- RPC ADMIN: PESERTA
-- ---------------------------------------------------------------------------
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
  v_class uuid;
  v_student record;
  v_year integer;
begin
  if not public.is_admin() then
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

create or replace function public.assessment_import_participant_numbers(
  p_event_id uuid,
  p_rows jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_row jsonb;
  v_identifier text;
  v_no text;
  v_participant uuid;
  v_updated integer := 0;
  v_errors integer := 0;
  v_results jsonb := '[]'::jsonb;
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if not exists (select 1 from public.assessment_events where id = p_event_id and school_id = v_school) then
    raise exception 'KEGIATAN_TIDAK_DITEMUKAN' using errcode = 'P0002';
  end if;

  for v_row in select * from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb))
  loop
    v_identifier := trim(coalesce(v_row->>'identifier', v_row->>'nisd', v_row->>'nisn', ''));
    v_no := trim(coalesce(v_row->>'participant_no', v_row->>'no_peserta', ''));
    v_participant := null;
    if v_identifier <> '' and v_no <> '' then
      select p.id into v_participant
      from public.assessment_participants p
      join public.students s on s.id = p.student_id
      where p.event_id = p_event_id
        and (s.nisd = v_identifier or s.nisn = v_identifier)
      limit 1;
    end if;
    if v_participant is null then
      v_errors := v_errors + 1;
      v_results := v_results || jsonb_build_object(
        'identifier', v_identifier, 'participant_no', v_no,
        'status', 'error', 'message', 'Peserta tidak ditemukan'
      );
    else
      begin
        update public.assessment_participants
        set participant_no = v_no, updated_at = now()
        where id = v_participant;
        v_updated := v_updated + 1;
        v_results := v_results || jsonb_build_object(
          'identifier', v_identifier, 'participant_no', v_no, 'status', 'updated'
        );
      exception when unique_violation then
        v_errors := v_errors + 1;
        v_results := v_results || jsonb_build_object(
          'identifier', v_identifier, 'participant_no', v_no,
          'status', 'error', 'message', 'Nomor peserta sudah dipakai'
        );
      end;
    end if;
  end loop;

  return jsonb_build_object('ok', true, 'updated', v_updated, 'errors', v_errors, 'results', v_results);
end;
$$;
revoke all on function public.assessment_import_participant_numbers(uuid, jsonb) from public;
grant execute on function public.assessment_import_participant_numbers(uuid, jsonb) to authenticated;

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
  ) x;

  return v_result;
end;
$$;
revoke all on function public.assessment_participant_cards(uuid) from public;
grant execute on function public.assessment_participant_cards(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- GRANT DML
-- ---------------------------------------------------------------------------
grant select, insert, update, delete on public.assessment_events to authenticated;
grant select, insert, update, delete on public.assessment_subjects to authenticated;
grant select, insert, update, delete on public.assessment_answer_keys to authenticated;
grant select, insert, update, delete on public.assessment_participants to authenticated;
grant select, insert, update, delete on public.assessment_answers to authenticated;
grant select, insert, update, delete on public.assessment_makeups to authenticated;

grant all on public.assessment_events to service_role;
grant all on public.assessment_subjects to service_role;
grant all on public.assessment_answer_keys to service_role;
grant all on public.assessment_participants to service_role;
grant all on public.assessment_answers to service_role;
grant all on public.assessment_makeups to service_role;
