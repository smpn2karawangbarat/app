-- =============================================================================
-- 0015 — Email Belajar siswa + fondasi Ekstrakurikuler
--   * student_learning_emails: email belajar sebagai identitas login alternatif.
--   * Trigger sinkronisasi ke user_identities (identity_type = 'email').
--   * extracurriculars + extracurricular_members + Pembina.
--   * RPC import email, CRUD ekskul, anggota, copy/import anggota.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Email belajar siswa
-- ---------------------------------------------------------------------------
create table if not exists public.student_learning_emails (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references public.schools(id) on delete cascade,
  student_id  uuid not null references public.students(id) on delete cascade,
  email       text not null,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (student_id)
);
create unique index if not exists uq_student_learning_emails_email
  on public.student_learning_emails(school_id, lower(email));
create index if not exists idx_student_learning_emails_school
  on public.student_learning_emails(school_id);
create index if not exists idx_student_learning_emails_student
  on public.student_learning_emails(student_id);

drop trigger if exists trg_student_learning_emails_updated on public.student_learning_emails;
create trigger trg_student_learning_emails_updated before update on public.student_learning_emails
  for each row execute function public.set_updated_at();

alter table public.student_learning_emails enable row level security;

drop policy if exists student_learning_emails_select on public.student_learning_emails;
create policy student_learning_emails_select on public.student_learning_emails
  for select to authenticated
  using (
    school_id = public.current_school_id()
    and (
      public.is_staff()
      or student_id = public.current_student_id()
    )
  );

drop policy if exists student_learning_emails_write on public.student_learning_emails;
create policy student_learning_emails_write on public.student_learning_emails
  for all to authenticated
  using (school_id = public.current_school_id() and public.is_admin())
  with check (school_id = public.current_school_id() and public.is_admin());

-- Sinkronkan email belajar ke user_identities bila siswa sudah punya akun.
create or replace function public.sync_student_learning_email_identity(p_student_id uuid)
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
  select s.user_id, s.school_id into v_user, v_school
  from public.students s where s.id = p_student_id;

  if v_user is null then
    return;
  end if;

  for v_email in
    select lower(email) from public.student_learning_emails
    where student_id = p_student_id and is_active
  loop
    insert into public.user_identities (user_id, school_id, identity_type, value, is_primary)
    values (v_user, v_school, 'email', v_email, false)
    on conflict (school_id, identity_type, value) do nothing;
  end loop;
end;
$$;

create or replace function public.trg_learning_email_sync()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    delete from public.user_identities ui
    using public.students s
    where s.id = old.student_id
      and ui.user_id = s.user_id
      and ui.school_id = old.school_id
      and ui.identity_type = 'email'
      and lower(ui.value) = lower(old.email);
    return old;
  end if;

  if tg_op = 'UPDATE' and lower(old.email) <> lower(new.email) then
    delete from public.user_identities ui
    using public.students s
    where s.id = old.student_id
      and ui.user_id = s.user_id
      and ui.school_id = old.school_id
      and ui.identity_type = 'email'
      and lower(ui.value) = lower(old.email);
  end if;

  perform public.sync_student_learning_email_identity(new.student_id);
  return new;
end;
$$;

drop trigger if exists trg_student_learning_email_sync on public.student_learning_emails;
create trigger trg_student_learning_email_sync
  after insert or update or delete on public.student_learning_emails
  for each row execute function public.trg_learning_email_sync();

-- Saat siswa baru ditautkan ke akun, tambahkan identitas email yang sudah ada.
create or replace function public.trg_student_user_email_sync()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.user_id is not null then
    perform public.sync_student_learning_email_identity(new.id);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_student_user_email_sync on public.students;
create trigger trg_student_user_email_sync
  after update of user_id on public.students
  for each row execute function public.trg_student_user_email_sync();

-- Import email belajar (khusus admin/operator).
create or replace function public.admin_import_learning_emails(p_rows jsonb)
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
  v_nisd text;
  v_nisn text;
  v_email text;
  v_student uuid;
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
    v_nisd := nullif(trim(coalesce(v_row ->> 'nisd', '')), '');
    v_nisn := nullif(trim(coalesce(v_row ->> 'nisn', '')), '');
    v_email := lower(nullif(trim(coalesce(v_row ->> 'email', '')), ''));

    if v_email is null or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
      v_errors := v_errors + 1;
      v_results := v_results || jsonb_build_object('row', v_i, 'status', 'error', 'message', 'Email tidak valid');
      continue;
    end if;

    select s.id into v_student
    from public.students s
    where s.school_id = v_school
      and (
        (v_nisd is not null and s.nisd = v_nisd)
        or (v_nisn is not null and s.nisn = v_nisn)
      )
    limit 1;

    if v_student is null then
      v_errors := v_errors + 1;
      v_results := v_results || jsonb_build_object('row', v_i, 'status', 'error', 'message', 'Siswa tidak ditemukan (NIPD/NISN)');
      continue;
    end if;

    begin
      select id into v_exists from public.student_learning_emails where student_id = v_student;
      if v_exists is not null then
        update public.student_learning_emails
        set email = v_email, is_active = true
        where id = v_exists;
        v_updated := v_updated + 1;
        v_results := v_results || jsonb_build_object('row', v_i, 'status', 'updated', 'email', v_email);
      else
        insert into public.student_learning_emails (school_id, student_id, email, is_active)
        values (v_school, v_student, v_email, true);
        v_created := v_created + 1;
        v_results := v_results || jsonb_build_object('row', v_i, 'status', 'created', 'email', v_email);
      end if;
    exception when unique_violation then
      v_errors := v_errors + 1;
      v_results := v_results || jsonb_build_object('row', v_i, 'status', 'error', 'message', 'Email sudah dipakai siswa lain');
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

revoke all on function public.admin_import_learning_emails(jsonb) from public;
grant execute on function public.admin_import_learning_emails(jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Ekstrakurikuler
-- ---------------------------------------------------------------------------
create table if not exists public.extracurriculars (
  id                  uuid primary key default gen_random_uuid(),
  school_id           uuid not null references public.schools(id) on delete cascade,
  academic_year_id    uuid not null references public.academic_years(id) on delete cascade,
  name                text not null,
  category            text not null default 'Lainnya',
  pembina_teacher_id  uuid references public.teachers(id) on delete set null,
  description         text,
  is_active           boolean not null default true,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (school_id, academic_year_id, name)
);

create table if not exists public.extracurricular_members (
  id                  uuid primary key default gen_random_uuid(),
  school_id           uuid not null references public.schools(id) on delete cascade,
  extracurricular_id  uuid not null references public.extracurriculars(id) on delete cascade,
  student_id          uuid not null references public.students(id) on delete cascade,
  is_active           boolean not null default true,
  joined_at           date not null default current_date,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (extracurricular_id, student_id)
);

create index if not exists idx_extracurriculars_school on public.extracurriculars(school_id);
create index if not exists idx_extracurriculars_year on public.extracurriculars(academic_year_id);
create index if not exists idx_extracurricular_members_ekskul on public.extracurricular_members(extracurricular_id);
create index if not exists idx_extracurricular_members_student on public.extracurricular_members(student_id);

drop trigger if exists trg_extracurriculars_updated on public.extracurriculars;
create trigger trg_extracurriculars_updated before update on public.extracurriculars
  for each row execute function public.set_updated_at();
drop trigger if exists trg_extracurricular_members_updated on public.extracurricular_members;
create trigger trg_extracurricular_members_updated before update on public.extracurricular_members
  for each row execute function public.set_updated_at();

alter table public.extracurriculars enable row level security;
alter table public.extracurricular_members enable row level security;

create or replace function public.is_ekskul_pembina(p_ekskul uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.extracurriculars e
    where e.id = p_ekskul
      and e.school_id = public.current_school_id()
      and e.pembina_teacher_id = public.current_teacher_id()
  )
$$;
grant execute on function public.is_ekskul_pembina(uuid) to authenticated;

drop policy if exists extracurriculars_select on public.extracurriculars;
create policy extracurriculars_select on public.extracurriculars
  for select to authenticated
  using (school_id = public.current_school_id());

drop policy if exists extracurriculars_write on public.extracurriculars;
create policy extracurriculars_write on public.extracurriculars
  for all to authenticated
  using (school_id = public.current_school_id() and public.is_admin())
  with check (school_id = public.current_school_id() and public.is_admin());

drop policy if exists extracurricular_members_select on public.extracurricular_members;
create policy extracurricular_members_select on public.extracurricular_members
  for select to authenticated
  using (
    school_id = public.current_school_id()
    and (
      public.is_staff()
      or public.is_ekskul_pembina(extracurricular_id)
      or student_id = public.current_student_id()
    )
  );

drop policy if exists extracurricular_members_write on public.extracurricular_members;
create policy extracurricular_members_write on public.extracurricular_members
  for all to authenticated
  using (
    school_id = public.current_school_id()
    and (public.is_admin() or public.is_ekskul_pembina(extracurricular_id))
  )
  with check (
    school_id = public.current_school_id()
    and (public.is_admin() or public.is_ekskul_pembina(extracurricular_id))
  );

-- Ringkasan ekskul + pembina + jumlah anggota.
create or replace function public.ekskul_overview(p_academic_year_id uuid default null)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', e.id,
    'name', e.name,
    'category', e.category,
    'description', e.description,
    'academic_year_id', e.academic_year_id,
    'pembina_teacher_id', e.pembina_teacher_id,
    'pembina_name', t.full_name,
    'is_active', e.is_active,
    'member_count', (
      select count(*) from public.extracurricular_members m
      where m.extracurricular_id = e.id and m.is_active
    )
  ) order by e.name), '[]'::jsonb)
  from public.extracurriculars e
  left join public.teachers t on t.id = e.pembina_teacher_id
  where e.school_id = public.current_school_id()
    and (p_academic_year_id is null or e.academic_year_id = p_academic_year_id)
$$;

grant execute on function public.ekskul_overview(uuid) to authenticated;

-- Simpan ekskul (admin/operator).
create or replace function public.ekskul_save(
  p_id uuid default null,
  p_name text default null,
  p_category text default 'Lainnya',
  p_pembina_teacher_id uuid default null,
  p_description text default null,
  p_academic_year_id uuid default null,
  p_is_active boolean default true
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_id uuid;
  v_name text := trim(coalesce(p_name, ''));
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if length(v_name) < 2 then
    raise exception 'NAMA_EKSKUL_WAJIB' using errcode = '22023';
  end if;
  if p_academic_year_id is null or not exists (
    select 1 from public.academic_years where id = p_academic_year_id and school_id = v_school
  ) then
    raise exception 'TAHUN_TIDAK_DITEMUKAN' using errcode = '23503';
  end if;
  if p_pembina_teacher_id is not null and not exists (
    select 1 from public.teachers where id = p_pembina_teacher_id and school_id = v_school
  ) then
    raise exception 'PEMBINA_TIDAK_DITEMUKAN' using errcode = '23503';
  end if;

  if p_id is null then
    insert into public.extracurriculars
      (school_id, academic_year_id, name, category, pembina_teacher_id, description, is_active)
    values
      (v_school, p_academic_year_id, v_name, coalesce(nullif(trim(p_category), ''), 'Lainnya'),
       p_pembina_teacher_id, nullif(trim(p_description), ''), coalesce(p_is_active, true))
    returning id into v_id;
  else
    update public.extracurriculars
    set name = v_name,
        category = coalesce(nullif(trim(p_category), ''), 'Lainnya'),
        pembina_teacher_id = p_pembina_teacher_id,
        description = nullif(trim(p_description), ''),
        academic_year_id = p_academic_year_id,
        is_active = coalesce(p_is_active, true)
    where id = p_id and school_id = v_school
    returning id into v_id;
    if v_id is null then
      raise exception 'EKSKUL_TIDAK_DITEMUKAN' using errcode = '23503';
    end if;
  end if;

  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

revoke all on function public.ekskul_save(uuid, text, text, uuid, text, uuid, boolean) from public;
grant execute on function public.ekskul_save(uuid, text, text, uuid, text, uuid, boolean) to authenticated;

create or replace function public.ekskul_delete(p_id uuid)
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
  delete from public.extracurriculars where id = p_id and school_id = v_school;
  if not found then
    raise exception 'EKSKUL_TIDAK_DITEMUKAN' using errcode = '23503';
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.ekskul_delete(uuid) from public;
grant execute on function public.ekskul_delete(uuid) to authenticated;

-- Daftar anggota ekskul (dengan kelas/rombel pada tahun ekskul).
create or replace function public.ekskul_members(p_ekskul_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_year uuid;
begin
  select academic_year_id into v_year
  from public.extracurriculars
  where id = p_ekskul_id and school_id = v_school;

  if v_year is null then
    raise exception 'EKSKUL_TIDAK_DITEMUKAN' using errcode = '23503';
  end if;

  if not (
    public.is_staff()
    or public.is_ekskul_pembina(p_ekskul_id)
    or exists (
      select 1 from public.extracurricular_members m
      where m.extracurricular_id = p_ekskul_id
        and m.student_id = public.current_student_id()
    )
  ) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'member_id', m.id,
      'student_id', s.id,
      'full_name', s.full_name,
      'nisd', s.nisd,
      'nisn', s.nisn,
      'rombel', (
        select c.name from public.class_memberships cm
        join public.classrooms c on c.id = cm.classroom_id
        where cm.student_id = s.id and cm.is_active and c.academic_year_id = v_year
        order by c.name limit 1
      ),
      'joined_at', m.joined_at,
      'is_active', m.is_active
    ) order by s.full_name)
    from public.extracurricular_members m
    join public.students s on s.id = m.student_id
    where m.extracurricular_id = p_ekskul_id and m.is_active
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.ekskul_members(uuid) from public;
grant execute on function public.ekskul_members(uuid) to authenticated;

create or replace function public.ekskul_add_member(p_ekskul_id uuid, p_identifier text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_ident text := trim(coalesce(p_identifier, ''));
  v_student uuid;
  v_name text;
  v_exists boolean;
begin
  if not (public.is_admin() or public.is_ekskul_pembina(p_ekskul_id)) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_ident = '' then
    raise exception 'NIPD_NISN_WAJIB' using errcode = '22023';
  end if;
  if not exists (select 1 from public.extracurriculars where id = p_ekskul_id and school_id = v_school) then
    raise exception 'EKSKUL_TIDAK_DITEMUKAN' using errcode = '23503';
  end if;

  select s.id, s.full_name into v_student, v_name
  from public.students s
  where s.school_id = v_school and (s.nisd = v_ident or s.nisn = v_ident)
  limit 1;

  if v_student is null then
    raise exception 'SISWA_TIDAK_DITEMUKAN' using errcode = '23503';
  end if;

  select exists (
    select 1 from public.extracurricular_members
    where extracurricular_id = p_ekskul_id and student_id = v_student and is_active
  ) into v_exists;

  insert into public.extracurricular_members (school_id, extracurricular_id, student_id, is_active)
  values (v_school, p_ekskul_id, v_student, true)
  on conflict (extracurricular_id, student_id)
  do update set is_active = true, updated_at = now();

  return jsonb_build_object('ok', true, 'student_id', v_student, 'full_name', v_name, 'already_member', v_exists);
end;
$$;

revoke all on function public.ekskul_add_member(uuid, text) from public;
grant execute on function public.ekskul_add_member(uuid, text) to authenticated;

create or replace function public.ekskul_remove_member(p_member_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_ekskul uuid;
begin
  select m.extracurricular_id into v_ekskul
  from public.extracurricular_members m
  where m.id = p_member_id and m.school_id = v_school;

  if v_ekskul is null then
    raise exception 'ANGGOTA_TIDAK_DITEMUKAN' using errcode = '23503';
  end if;
  if not (public.is_admin() or public.is_ekskul_pembina(v_ekskul)) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  delete from public.extracurricular_members where id = p_member_id;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.ekskul_remove_member(uuid) from public;
grant execute on function public.ekskul_remove_member(uuid) to authenticated;

create or replace function public.ekskul_clear_members(p_ekskul_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_count int;
begin
  if not (public.is_admin() or public.is_ekskul_pembina(p_ekskul_id)) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  with d as (
    delete from public.extracurricular_members
    where extracurricular_id = p_ekskul_id and school_id = v_school
    returning 1
  )
  select count(*) into v_count from d;
  return jsonb_build_object('ok', true, 'deleted', v_count);
end;
$$;

revoke all on function public.ekskul_clear_members(uuid) from public;
grant execute on function public.ekskul_clear_members(uuid) to authenticated;

-- Import anggota ekskul (NISN/NIPD). Format copy/Excel dapat dimasukkan kembali.
create or replace function public.ekskul_import_members(p_ekskul_id uuid, p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_row jsonb;
  v_i int := 0;
  v_total int;
  v_created int := 0;
  v_skipped int := 0;
  v_errors int := 0;
  v_nisn text;
  v_nisd text;
  v_student uuid;
  v_name text;
  v_exists boolean;
  v_results jsonb := '[]'::jsonb;
begin
  if not (public.is_admin() or public.is_ekskul_pembina(p_ekskul_id)) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if not exists (select 1 from public.extracurriculars where id = p_ekskul_id and school_id = v_school) then
    raise exception 'EKSKUL_TIDAK_DITEMUKAN' using errcode = '23503';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'PAYLOAD_ARRAY' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) > 1000 then
    raise exception 'MAKSIMAL_1000_BARIS' using errcode = '22023';
  end if;

  v_total := jsonb_array_length(p_rows);

  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_i := v_i + 1;
    v_nisn := nullif(trim(coalesce(v_row ->> 'nisn', '')), '');
    v_nisd := nullif(trim(coalesce(v_row ->> 'nisd', '')), '');

    if v_nisn is null and v_nisd is null then
      v_errors := v_errors + 1;
      v_results := v_results || jsonb_build_object('row', v_i, 'status', 'error', 'message', 'NISN/NIPD kosong');
      continue;
    end if;

    select s.id, s.full_name into v_student, v_name
    from public.students s
    where s.school_id = v_school
      and (
        (v_nisn is not null and s.nisn = v_nisn)
        or (v_nisd is not null and s.nisd = v_nisd)
      )
    limit 1;

    if v_student is null then
      v_errors := v_errors + 1;
      v_results := v_results || jsonb_build_object('row', v_i, 'status', 'error', 'message', 'Siswa tidak ditemukan');
      continue;
    end if;

    select exists (
      select 1 from public.extracurricular_members
      where extracurricular_id = p_ekskul_id and student_id = v_student and is_active
    ) into v_exists;

    if v_exists then
      v_skipped := v_skipped + 1;
      v_results := v_results || jsonb_build_object('row', v_i, 'status', 'skipped', 'full_name', v_name, 'message', 'Sudah menjadi anggota');
    else
      insert into public.extracurricular_members (school_id, extracurricular_id, student_id, is_active)
      values (v_school, p_ekskul_id, v_student, true)
      on conflict (extracurricular_id, student_id)
      do update set is_active = true, updated_at = now();
      v_created := v_created + 1;
      v_results := v_results || jsonb_build_object('row', v_i, 'status', 'created', 'full_name', v_name);
    end if;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'total', v_total,
    'created', v_created,
    'skipped', v_skipped,
    'errors', v_errors,
    'results', v_results
  );
end;
$$;

revoke all on function public.ekskul_import_members(uuid, jsonb) from public;
grant execute on function public.ekskul_import_members(uuid, jsonb) to authenticated;
