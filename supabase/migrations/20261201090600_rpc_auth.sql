-- =============================================================================
-- 0007 — RPC: login resolver, user context, import engine, rollback
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Normalisasi nama untuk pencocokan (bukan tampilan)
-- ---------------------------------------------------------------------------
create or replace function public.normalize_name(p_name text)
returns text
language sql immutable
as $$
  select regexp_replace(
           regexp_replace(lower(trim(coalesce(p_name, ''))), '[^a-z0-9 ]', ' ', 'g'),
           '\s+', ' ', 'g'
         )
$$;

-- ---------------------------------------------------------------------------
-- Resolusi login: username / NIP / NISN / NIPD -> email auth internal
-- Dapat dipanggil anon (belum login). Hanya mengembalikan email, bukan data lain.
-- ---------------------------------------------------------------------------
create or replace function public.resolve_login_identifier(p_identifier text)
returns text
language sql stable security definer set search_path = public
as $$
  select u.email
  from public.user_identities ui
  join public.users u on u.id = ui.user_id
  where lower(ui.value) = lower(trim(p_identifier))
    and u.is_active
  order by ui.is_primary desc
  limit 1
$$;

revoke all on function public.resolve_login_identifier(text) from public;
grant execute on function public.resolve_login_identifier(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Konteks pengguna untuk frontend (role, sekolah, entitas terkait)
-- ---------------------------------------------------------------------------
create or replace function public.current_user_context()
returns jsonb
language sql stable security definer set search_path = public
as $$
  select jsonb_build_object(
    'user_id', u.id,
    'full_name', u.full_name,
    'email', u.email,
    'school_id', u.school_id,
    'school_name', s.name,
    'school_npsn', s.npsn,
    'primary_role', u.primary_role,
    'roles', coalesce((
      select jsonb_agg(distinct r.code order by r.code)
      from public.user_roles ur
      join public.roles r on r.id = ur.role_id
      where ur.user_id = u.id
    ), '[]'::jsonb),
    'teacher_id', (select id from public.teachers t where t.user_id = u.id limit 1),
    'student_id', (select id from public.students t where t.user_id = u.id limit 1),
    'homeroom_classroom_ids', coalesce((
      select jsonb_agg(ta.classroom_id)
      from public.teaching_assignments ta
      join public.teachers t on t.id = ta.teacher_id
      where t.user_id = u.id and ta.is_homeroom
    ), '[]'::jsonb)
  )
  from public.users u
  join public.schools s on s.id = u.school_id
  where u.id = auth.uid() and u.is_active
$$;

grant execute on function public.current_user_context() to authenticated;
