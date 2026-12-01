-- =============================================================================
-- 0021 — Fase A: Ruang, Foto Profil, Monitoring Pengguna
--   * rooms + classrooms.room_id
--   * student_photos + Supabase Storage bucket privat student-photos
--   * user_presence + user_login_events
--   * RLS, helper, dan RPC
-- =============================================================================

-- ---------------------------------------------------------------------------
-- RUANG
-- ---------------------------------------------------------------------------
create table if not exists public.rooms (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references public.schools(id) on delete cascade,
  name        text not null,
  code        text,
  capacity    integer not null default 0 check (capacity >= 0),
  location    text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (school_id, name)
);
create index if not exists idx_rooms_school on public.rooms(school_id);

alter table public.classrooms
  add column if not exists room_id uuid references public.rooms(id) on delete set null;
create index if not exists idx_classrooms_room on public.classrooms(room_id);

drop trigger if exists trg_rooms_updated on public.rooms;
create trigger trg_rooms_updated before update on public.rooms
  for each row execute function public.set_updated_at();

alter table public.rooms enable row level security;

drop policy if exists rooms_select on public.rooms;
create policy rooms_select on public.rooms
  for select to authenticated
  using (school_id = public.current_school_id());

drop policy if exists rooms_write on public.rooms;
create policy rooms_write on public.rooms
  for all to authenticated
  using (school_id = public.current_school_id() and public.is_admin())
  with check (school_id = public.current_school_id() and public.is_admin());

-- ---------------------------------------------------------------------------
-- FOTO PROFIL
-- ---------------------------------------------------------------------------
create table if not exists public.student_photos (
  id           uuid primary key default gen_random_uuid(),
  school_id    uuid not null references public.schools(id) on delete cascade,
  student_id   uuid not null references public.students(id) on delete cascade,
  photo_type   text not null default 'profile'
               check (photo_type in ('profile', 'photo7', 'photo8', 'photo9', 'lainnya')),
  storage_path text not null,
  mime_type    text,
  size_bytes   integer,
  uploaded_by  uuid references public.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (student_id, photo_type)
);
create index if not exists idx_student_photos_school on public.student_photos(school_id);
create index if not exists idx_student_photos_student on public.student_photos(student_id);

drop trigger if exists trg_student_photos_updated on public.student_photos;
create trigger trg_student_photos_updated before update on public.student_photos
  for each row execute function public.set_updated_at();

-- Walas dari siswa (wali kelas aktif).
create or replace function public.is_walas_of_student(p_student uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.class_memberships cm
    join public.teaching_assignments ta
      on ta.classroom_id = cm.classroom_id
     and ta.is_homeroom
    where cm.student_id = p_student
      and cm.is_active
      and ta.teacher_id = public.current_teacher_id()
  )
$$;
grant execute on function public.is_walas_of_student(uuid) to authenticated;

-- Kode cohort YYZZ dari tahun masuk (kelas 7 = tahun ajaran berjalan).
create or replace function public.student_cohort_code(p_student uuid)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_grade int;
  v_year int;
  v_entry int;
begin
  select c.grade_level, extract(year from ay.start_date)::int
  into v_grade, v_year
  from public.class_memberships cm
  join public.classrooms c on c.id = cm.classroom_id
  join public.academic_years ay on ay.id = c.academic_year_id
  where cm.student_id = p_student and cm.is_active
  order by ay.start_date desc
  limit 1;

  if v_year is null then
    select extract(year from ay.start_date)::int
    into v_year
    from public.academic_years ay
    join public.students s on s.school_id = ay.school_id
    where s.id = p_student and ay.is_active
    order by ay.code desc
    limit 1;
    v_grade := 7;
  end if;

  if v_year is null then
    return null;
  end if;

  v_entry := v_year - (coalesce(v_grade, 7) - 7);
  return lpad((v_entry % 100)::text, 2, '0') || lpad(((v_entry + 1) % 100)::text, 2, '0');
end;
$$;
grant execute on function public.student_cohort_code(uuid) to authenticated;

-- Path Storage: <cohort>/<photo_type_dir>/<nisn-atau-nipd>.<ext>
create or replace function public.student_id_from_photo_path(p_name text)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select s.id
  from public.students s
  where s.school_id = public.current_school_id()
    and (
      s.nisn = split_part(regexp_replace(p_name, '^.*/', ''), '.', 1)
      or s.nisd = split_part(regexp_replace(p_name, '^.*/', ''), '.', 1)
    )
  limit 1
$$;
grant execute on function public.student_id_from_photo_path(text) to authenticated;

create or replace function public.can_manage_student_photo_path(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_admin() or public.is_walas_of_student(public.student_id_from_photo_path(p_name))
$$;
grant execute on function public.can_manage_student_photo_path(text) to authenticated;

create or replace function public.can_view_student_photo_path(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_staff()
      or public.is_walas_of_student(public.student_id_from_photo_path(p_name))
      or public.student_id_from_photo_path(p_name) = public.current_student_id()
$$;
grant execute on function public.can_view_student_photo_path(text) to authenticated;

-- Storage bucket privat (1 MB, jpg/jpeg/png)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'student-photos', 'student-photos', false, 1048576,
  array['image/jpeg', 'image/jpg', 'image/png']
)
on conflict (id) do update
set public = false,
    file_size_limit = 1048576,
    allowed_mime_types = array['image/jpeg', 'image/jpg', 'image/png'];

drop policy if exists student_photos_storage_select on storage.objects;
create policy student_photos_storage_select on storage.objects
  for select to authenticated
  using (bucket_id = 'student-photos' and public.can_view_student_photo_path(name));

drop policy if exists student_photos_storage_insert on storage.objects;
create policy student_photos_storage_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'student-photos' and public.can_manage_student_photo_path(name));

drop policy if exists student_photos_storage_update on storage.objects;
create policy student_photos_storage_update on storage.objects
  for update to authenticated
  using (bucket_id = 'student-photos' and public.can_manage_student_photo_path(name))
  with check (bucket_id = 'student-photos' and public.can_manage_student_photo_path(name));

drop policy if exists student_photos_storage_delete on storage.objects;
create policy student_photos_storage_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'student-photos' and public.can_manage_student_photo_path(name));

alter table public.student_photos enable row level security;

drop policy if exists student_photos_select on public.student_photos;
create policy student_photos_select on public.student_photos
  for select to authenticated
  using (
    school_id = public.current_school_id()
    and (
      public.is_staff()
      or public.is_walas_of_student(student_id)
      or student_id = public.current_student_id()
    )
  );

drop policy if exists student_photos_write on public.student_photos;
create policy student_photos_write on public.student_photos
  for all to authenticated
  using (
    school_id = public.current_school_id()
    and (public.is_admin() or public.is_walas_of_student(student_id))
  )
  with check (
    school_id = public.current_school_id()
    and (public.is_admin() or public.is_walas_of_student(student_id))
  );

-- Konteks upload untuk UI (cohort, identifier, path existing, izin).
create or replace function public.student_photo_context(p_student_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'student_id', s.id,
    'full_name', s.full_name,
    'cohort_code', public.student_cohort_code(s.id),
    'identifier', coalesce(nullif(s.nisn, ''), s.nisd),
    'can_manage', public.is_admin() or public.is_walas_of_student(s.id),
    'photos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'photo_type', p.photo_type,
        'storage_path', p.storage_path,
        'mime_type', p.mime_type,
        'size_bytes', p.size_bytes
      ))
      from public.student_photos p
      where p.student_id = s.id
    ), '[]'::jsonb)
  )
  from public.students s
  where s.id = p_student_id
    and s.school_id = public.current_school_id()
$$;
grant execute on function public.student_photo_context(uuid) to authenticated;

create or replace function public.save_student_photo(
  p_student_id uuid,
  p_photo_type text,
  p_storage_path text,
  p_mime_type text,
  p_size_bytes integer
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
begin
  if not (public.is_admin() or public.is_walas_of_student(p_student_id)) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if not exists (select 1 from public.students where id = p_student_id and school_id = v_school) then
    raise exception 'SISWA_TIDAK_DITEMUKAN' using errcode = '23503';
  end if;
  if p_photo_type not in ('profile', 'photo7', 'photo8', 'photo9', 'lainnya') then
    raise exception 'TIPE_FOTO_TIDAK_VALID' using errcode = '22023';
  end if;
  if p_size_bytes is null or p_size_bytes > 1048576 then
    raise exception 'UKURAN_FOTO_MAKS_1MB' using errcode = '22023';
  end if;
  if p_mime_type not in ('image/jpeg', 'image/jpg', 'image/png') then
    raise exception 'FORMAT_FOTO_HARUS_JPG_PNG' using errcode = '22023';
  end if;

  insert into public.student_photos
    (school_id, student_id, photo_type, storage_path, mime_type, size_bytes, uploaded_by)
  values
    (v_school, p_student_id, p_photo_type, p_storage_path, p_mime_type, p_size_bytes, auth.uid())
  on conflict (student_id, photo_type) do update
  set storage_path = excluded.storage_path,
      mime_type = excluded.mime_type,
      size_bytes = excluded.size_bytes,
      uploaded_by = excluded.uploaded_by,
      updated_at = now();

  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, new_values, metadata)
  values (
    v_school, auth.uid(), 'student_photos', p_student_id::text, 'UPLOAD_PHOTO',
    jsonb_build_object('photo_type', p_photo_type, 'storage_path', p_storage_path),
    jsonb_build_object('source', 'save_student_photo')
  );

  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.save_student_photo(uuid, text, text, text, integer) from public;
grant execute on function public.save_student_photo(uuid, text, text, text, integer) to authenticated;

create or replace function public.delete_student_photo(p_student_id uuid, p_photo_type text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_path text;
begin
  if not (public.is_admin() or public.is_walas_of_student(p_student_id)) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  delete from public.student_photos
  where student_id = p_student_id and photo_type = p_photo_type
  returning storage_path into v_path;
  return jsonb_build_object('ok', true, 'storage_path', v_path);
end;
$$;
revoke all on function public.delete_student_photo(uuid, text) from public;
grant execute on function public.delete_student_photo(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- MONITORING PENGGUNA
-- ---------------------------------------------------------------------------
create table if not exists public.user_presence (
  user_id       uuid primary key references public.users(id) on delete cascade,
  school_id     uuid not null references public.schools(id) on delete cascade,
  first_seen_at timestamptz not null default now(),
  last_seen_at  timestamptz not null default now(),
  current_path  text,
  current_label text,
  user_agent    text,
  updated_at    timestamptz not null default now()
);
create index if not exists idx_user_presence_school on public.user_presence(school_id, last_seen_at desc);

create table if not exists public.user_login_events (
  id         bigserial primary key,
  school_id  uuid not null references public.schools(id) on delete cascade,
  user_id    uuid not null references public.users(id) on delete cascade,
  event      text not null check (event in ('login', 'logout')),
  user_agent text,
  created_at timestamptz not null default now()
);
create index if not exists idx_user_login_events_user on public.user_login_events(user_id, created_at desc);

drop trigger if exists trg_user_presence_updated on public.user_presence;
create trigger trg_user_presence_updated before update on public.user_presence
  for each row execute function public.set_updated_at();

create or replace function public.can_view_presence(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_staff()
      or p_user = auth.uid()
      or exists (
        select 1
        from public.students s
        join public.class_memberships cm on cm.student_id = s.id and cm.is_active
        join public.teaching_assignments ta on ta.classroom_id = cm.classroom_id
        where s.user_id = p_user
          and ta.teacher_id = public.current_teacher_id()
      )
$$;
grant execute on function public.can_view_presence(uuid) to authenticated;

alter table public.user_presence enable row level security;
alter table public.user_login_events enable row level security;

drop policy if exists user_presence_select on public.user_presence;
create policy user_presence_select on public.user_presence
  for select to authenticated
  using (school_id = public.current_school_id() and public.can_view_presence(user_id));

drop policy if exists user_login_events_select on public.user_login_events;
create policy user_login_events_select on public.user_login_events
  for select to authenticated
  using (school_id = public.current_school_id() and public.can_view_presence(user_id));

-- Heartbeat dari aplikasi.
create or replace function public.touch_presence(
  p_path text,
  p_label text,
  p_user_agent text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_uid uuid := auth.uid();
begin
  if v_uid is null or v_school is null then
    raise exception 'UNAUTHORIZED' using errcode = '42501';
  end if;
  insert into public.user_presence
    (user_id, school_id, first_seen_at, last_seen_at, current_path, current_label, user_agent)
  values
    (v_uid, v_school, now(), now(), left(p_path, 300), left(p_label, 160), left(p_user_agent, 300))
  on conflict (user_id) do update
  set last_seen_at = now(),
      current_path = excluded.current_path,
      current_label = excluded.current_label,
      user_agent = coalesce(excluded.user_agent, public.user_presence.user_agent),
      updated_at = now();
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.touch_presence(text, text, text) from public;
grant execute on function public.touch_presence(text, text, text) to authenticated;

create or replace function public.log_auth_event(
  p_event text,
  p_user_agent text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
begin
  if auth.uid() is null or v_school is null then
    return jsonb_build_object('ok', false);
  end if;
  if p_event not in ('login', 'logout') then
    raise exception 'EVENT_TIDAK_VALID' using errcode = '22023';
  end if;
  insert into public.user_login_events (school_id, user_id, event, user_agent)
  values (v_school, auth.uid(), p_event, left(p_user_agent, 300));
  if p_event = 'login' then
    perform public.touch_presence(null, null, p_user_agent);
  end if;
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.log_auth_event(text, text) from public;
grant execute on function public.log_auth_event(text, text) to authenticated;

-- Daftar monitoring dengan pembatasan akses.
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
      pr.current_path,
      pr.current_label,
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
-- GRANT DML (eksplisit untuk tabel baru)
-- ---------------------------------------------------------------------------
grant select, insert, update, delete on public.rooms to authenticated;
grant select, insert, update, delete on public.student_photos to authenticated;
grant select on public.user_presence to authenticated;
grant select on public.user_login_events to authenticated;
grant all on public.rooms to service_role;
grant all on public.student_photos to service_role;
grant all on public.user_presence to service_role;
grant all on public.user_login_events to service_role;
grant usage, select on sequence public.user_login_events_id_seq to authenticated;
