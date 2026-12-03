-- =============================================================================
-- 0033 — Email belajar guru, detail perangkat monitoring, rekap penilaian
--   * teacher_learning_emails  — email belajar guru sebagai identitas login
--   * admin_import_teacher_learning_emails — impor email guru
--   * monitoring_presence      — sertakan user_agent untuk detail perangkat
--   * assessment_recap        — rekap peserta/nilai + distribusi
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Email belajar guru
-- ---------------------------------------------------------------------------
create table if not exists public.teacher_learning_emails (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references public.schools(id) on delete cascade,
  teacher_id  uuid not null references public.teachers(id) on delete cascade,
  email       text not null,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (teacher_id)
);
create unique index if not exists uq_teacher_learning_emails_email
  on public.teacher_learning_emails(school_id, lower(email));
create index if not exists idx_teacher_learning_emails_school
  on public.teacher_learning_emails(school_id);
create index if not exists idx_teacher_learning_emails_teacher
  on public.teacher_learning_emails(teacher_id);

drop trigger if exists trg_teacher_learning_emails_updated on public.teacher_learning_emails;
create trigger trg_teacher_learning_emails_updated
  before update on public.teacher_learning_emails
  for each row execute function public.set_updated_at();

alter table public.teacher_learning_emails enable row level security;

drop policy if exists teacher_learning_emails_select on public.teacher_learning_emails;
create policy teacher_learning_emails_select on public.teacher_learning_emails
  for select to authenticated
  using (
    school_id = public.current_school_id()
    and (
      public.is_staff()
      or teacher_id = public.current_teacher_id()
    )
  );

drop policy if exists teacher_learning_emails_write on public.teacher_learning_emails;
create policy teacher_learning_emails_write on public.teacher_learning_emails
  for all to authenticated
  using (school_id = public.current_school_id() and public.is_admin())
  with check (school_id = public.current_school_id() and public.is_admin());

grant select, insert, update, delete on public.teacher_learning_emails to authenticated;
grant all on public.teacher_learning_emails to service_role;

-- Sinkronkan email guru ke user_identities (identity_type = 'email').
create or replace function public.sync_teacher_learning_email_identity(p_teacher_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid;
  v_school uuid;
  v_email text;
begin
  select t.user_id, t.school_id into v_user, v_school
  from public.teachers t where t.id = p_teacher_id;

  if v_user is null then
    return;
  end if;

  for v_email in
    select lower(email) from public.teacher_learning_emails
    where teacher_id = p_teacher_id and is_active
  loop
    insert into public.user_identities (user_id, school_id, identity_type, value, is_primary)
    values (v_user, v_school, 'email', v_email, false)
    on conflict (school_id, identity_type, value) do nothing;
  end loop;
end;
$$;

create or replace function public.trg_teacher_learning_email_sync()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    delete from public.user_identities ui
    using public.teachers t
    where t.id = old.teacher_id
      and ui.user_id = t.user_id
      and ui.school_id = old.school_id
      and ui.identity_type = 'email'
      and lower(ui.value) = lower(old.email);
    return old;
  end if;

  if tg_op = 'UPDATE' and lower(old.email) <> lower(new.email) then
    delete from public.user_identities ui
    using public.teachers t
    where t.id = old.teacher_id
      and ui.user_id = t.user_id
      and ui.school_id = old.school_id
      and ui.identity_type = 'email'
      and lower(ui.value) = lower(old.email);
  end if;

  perform public.sync_teacher_learning_email_identity(new.teacher_id);
  return new;
end;
$$;

drop trigger if exists trg_teacher_learning_email_sync on public.teacher_learning_emails;
create trigger trg_teacher_learning_email_sync
  after insert or update or delete on public.teacher_learning_emails
  for each row execute function public.trg_teacher_learning_email_sync();

-- Saat guru baru ditautkan ke akun, tambahkan identitas email yang sudah ada.
create or replace function public.trg_teacher_user_email_sync()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.user_id is not null then
    perform public.sync_teacher_learning_email_identity(new.id);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_teacher_user_email_sync on public.teachers;
create trigger trg_teacher_user_email_sync
  after update of user_id on public.teachers
  for each row execute function public.trg_teacher_user_email_sync();

-- Impor email guru (khusus admin/operator). Cocokkan berdasarkan NIP atau nama.
create or replace function public.admin_import_teacher_learning_emails(p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_actor uuid := auth.uid();
  v_row jsonb;
  v_i int := 0;
  v_total int;
  v_created int := 0;
  v_updated int := 0;
  v_errors int := 0;
  v_nip text;
  v_name text;
  v_email text;
  v_teacher uuid;
  v_exists uuid;
  v_results jsonb := '[]'::jsonb;
begin
  if v_actor is null then
    raise exception 'UNAUTHORIZED' using errcode = '42501';
  end if;
  if v_school is null then
    raise exception 'NO_SCHOOL' using errcode = '42501';
  end if;
  if not public.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'PAYLOAD_ARRAY' using errcode = '22023';
  end if;

  v_total := jsonb_array_length(p_rows);

  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_i := v_i + 1;
    v_nip := nullif(trim(coalesce(v_row ->> 'nip', '')), '');
    v_name := nullif(trim(coalesce(v_row ->> 'name', '')), '');
    v_email := lower(nullif(trim(coalesce(v_row ->> 'email', '')), ''));

    if v_email is null
       or v_email !~ '^[^@[:space:]]+@(guru|admin)\.smp\.belajar\.id$'
    then
      v_errors := v_errors + 1;
      v_results := v_results || jsonb_build_object(
        'row', v_i, 'status', 'error',
        'message', 'Email harus @guru.smp.belajar.id atau @admin.smp.belajar.id'
      );
      continue;
    end if;

    select t.id into v_teacher
    from public.teachers t
    where t.school_id = v_school
      and (
        (v_nip is not null and t.nip = v_nip)
        or (v_name is not null and lower(trim(t.full_name)) = lower(v_name))
      )
    limit 1;

    if v_teacher is null then
      v_errors := v_errors + 1;
      v_results := v_results || jsonb_build_object(
        'row', v_i, 'status', 'error', 'message', 'Guru tidak ditemukan (NIP/nama)'
      );
      continue;
    end if;

    begin
      select id into v_exists
      from public.teacher_learning_emails
      where teacher_id = v_teacher;

      if v_exists is not null then
        update public.teacher_learning_emails
        set email = v_email, is_active = true
        where id = v_exists;
        v_updated := v_updated + 1;
        v_results := v_results || jsonb_build_object('row', v_i, 'status', 'updated', 'email', v_email);
      else
        insert into public.teacher_learning_emails (school_id, teacher_id, email, is_active)
        values (v_school, v_teacher, v_email, true);
        v_created := v_created + 1;
        v_results := v_results || jsonb_build_object('row', v_i, 'status', 'created', 'email', v_email);
      end if;
    exception when unique_violation then
      v_errors := v_errors + 1;
      v_results := v_results || jsonb_build_object(
        'row', v_i, 'status', 'error', 'message', 'Email sudah dipakai guru lain'
      );
    end;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'total', v_total,
    'created', v_created,
    'updated', v_updated,
    'errors', v_errors,
    'results', v_results
  );
end;
$$;
revoke all on function public.admin_import_teacher_learning_emails(jsonb) from public;
grant execute on function public.admin_import_teacher_learning_emails(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Monitoring: sertakan user_agent + waktu presence untuk detail perangkat.
-- ---------------------------------------------------------------------------
create or replace function public.monitoring_presence(
  p_search text default null,
  p_only_online boolean default false
) returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_uid uuid := auth.uid();
  v_staff boolean := public.is_staff();
  v_teacher uuid := public.current_teacher_id();
  v_result jsonb;
begin
  if v_uid is null or v_school is null then
    raise exception 'UNAUTHORIZED' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.is_online desc, x.last_seen_at desc nulls last, x.full_name), '[]'::jsonb)
  into v_result
  from (
    select
      u.id as user_id,
      u.full_name,
      u.email,
      u.primary_role,
      u.is_active,
      pr.last_seen_at,
      pr.first_seen_at,
      pr.updated_at as presence_updated_at,
      pr.current_path,
      pr.current_label,
      pr.user_agent,
      (pr.last_seen_at is not null and pr.last_seen_at > now() - interval '5 minutes') as is_online,
      (select max(le.created_at) from public.user_login_events le where le.user_id = u.id and le.event = 'login') as last_login,
      st.nisd,
      st.nisn,
      cls.name as classroom_name
    from public.users u
    left join public.user_presence pr on pr.user_id = u.id
    left join public.students st on st.user_id = u.id
    left join lateral (
      select c.name
      from public.class_memberships cm
      join public.classrooms c on c.id = cm.classroom_id
      where cm.student_id = st.id and cm.is_active
      order by c.academic_year_id desc
      limit 1
    ) cls on true
    where u.school_id = v_school
      and (
        v_staff
        or u.id = v_uid
        or (
          v_teacher is not null and exists (
            select 1
            from public.students s2
            join public.class_memberships cm2 on cm2.student_id = s2.id and cm2.is_active
            join public.teaching_assignments ta2 on ta2.classroom_id = cm2.classroom_id
            where s2.user_id = u.id and ta2.teacher_id = v_teacher
          )
        )
      )
      and (
        p_search is null
        or trim(p_search) = ''
        or u.full_name ilike '%' || trim(p_search) || '%'
        or coalesce(u.email, '') ilike '%' || trim(p_search) || '%'
        or coalesce(st.nisd, '') ilike '%' || trim(p_search) || '%'
        or coalesce(st.nisn, '') ilike '%' || trim(p_search) || '%'
      )
      and (not p_only_online or (pr.last_seen_at is not null and pr.last_seen_at > now() - interval '5 minutes'))
  ) x;

  return v_result;
end;
$$;
revoke all on function public.monitoring_presence(text, boolean) from public;
grant execute on function public.monitoring_presence(text, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Rekap penilaian: peserta sudah/belum kirim + statistik nilai + distribusi.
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
    'server_now', now()
  );
end;
$$;
revoke all on function public.assessment_recap(uuid, uuid, uuid) from public;
grant execute on function public.assessment_recap(uuid, uuid, uuid) to authenticated;
