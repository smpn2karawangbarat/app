-- =============================================================================
-- 0011 — Manajemen akun (B-12)
-- Pembuatan/pengelolaan akun login oleh SuperAdmin TANPA service role di
-- frontend. Semua operasi lewat fungsi SECURITY DEFINER yang memeriksa role
-- pemanggil (harus superadmin di sekolah yang sama).
--
-- Membuat akun berarti menulis ke auth.users + auth.identities + public.users +
-- public.user_identities + public.user_roles secara atomik.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Verifikasi pemanggil adalah SuperAdmin yang aktif pada sekolahnya.
-- ---------------------------------------------------------------------------
create or replace function public.require_superadmin()
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_school uuid := public.current_school_id();
begin
  if v_uid is null then
    raise exception 'UNAUTHORIZED' using errcode = '42501';
  end if;
  if v_school is null then
    raise exception 'NO_SCHOOL' using errcode = '42501';
  end if;
  if not public.has_role('superadmin') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return v_school;
end;
$$;

revoke all on function public.require_superadmin() from public;
grant execute on function public.require_superadmin() to authenticated;

-- ---------------------------------------------------------------------------
-- Buat akun baru. Mengembalikan ringkasan (tanpa password).
-- ---------------------------------------------------------------------------
create or replace function public.admin_create_account(
  p_full_name text,
  p_username text,
  p_password text,
  p_role public.app_role,
  p_email text default null,
  p_teacher_id uuid default null,
  p_student_id uuid default null
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_school uuid := public.require_superadmin();
  v_actor uuid := auth.uid();
  v_user_id uuid := gen_random_uuid();
  v_username text := lower(trim(coalesce(p_username, '')));
  v_full_name text := trim(coalesce(p_full_name, ''));
  v_email text;
  v_teacher_nip text;
  v_student_nisd text;
begin
  if length(v_full_name) < 2 then
    raise exception 'NAMA_WAJIB_DIISI' using errcode = '22023';
  end if;
  if length(v_username) < 3 then
    raise exception 'USERNAME_MINIMAL_3_KARAKTER' using errcode = '22023';
  end if;
  if v_username !~ '^[a-z0-9._-]+$' then
    raise exception 'USERNAME_HANYA_HURUF_ANGKA_TITIK_GARIS' using errcode = '22023';
  end if;
  if length(coalesce(p_password, '')) < 8 then
    raise exception 'PASSWORD_MINIMAL_8_KARAKTER' using errcode = '22023';
  end if;
  if p_role is null then
    raise exception 'ROLE_WAJIB_DIPILIH' using errcode = '22023';
  end if;

  if exists (
    select 1 from public.user_identities ui
    where ui.school_id = v_school
      and ui.identity_type = 'username'
      and lower(ui.value) = v_username
  ) then
    raise exception 'USERNAME_SUDAH_DIPAKAI' using errcode = '23505';
  end if;

  v_email := nullif(lower(trim(coalesce(p_email, ''))), '');
  if v_email is null then
    v_email := v_username || '@sekolah.local';
  end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'EMAIL_TIDAK_VALID' using errcode = '22023';
  end if;
  if exists (select 1 from auth.users au where lower(au.email) = v_email) then
    raise exception 'EMAIL_SUDAH_DIPAKAI' using errcode = '23505';
  end if;

  if p_teacher_id is not null then
    if p_role not in ('guru', 'wali_kelas') then
      raise exception 'ROLE_TIDAK_COCOK_UNTUK_GURU' using errcode = '22023';
    end if;
    select t.nip into v_teacher_nip
    from public.teachers t
    where t.id = p_teacher_id and t.school_id = v_school and t.user_id is null;
    if not found then
      raise exception 'GURU_TIDAK_DITEMUKAN_ATAU_SUDAH_TAUT' using errcode = '23503';
    end if;
  end if;

  if p_student_id is not null then
    if p_role <> 'siswa' then
      raise exception 'ROLE_TIDAK_COCOK_UNTUK_SISWA' using errcode = '22023';
    end if;
    select s.nisd into v_student_nisd
    from public.students s
    where s.id = p_student_id and s.school_id = v_school and s.user_id is null;
    if not found then
      raise exception 'SISWA_TIDAK_DITEMUKAN_ATAU_SUDAH_TAUT' using errcode = '23503';
    end if;
  end if;

  -- Auth user (GoTrue). Pola sama dengan seed agar login email+password valid.
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    created_at, updated_at, raw_app_meta_data, raw_user_meta_data,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    is_sso_user, is_anonymous
  ) values (
    '00000000-0000-0000-0000-000000000000', v_user_id, 'authenticated', 'authenticated',
    v_email, crypt(p_password, gen_salt('bf')), now(), now(), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('full_name', v_full_name),
    '', '', '', '', false, false
  );

  insert into auth.identities (
    id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at
  ) values (
    gen_random_uuid(), v_user_id,
    jsonb_build_object('sub', v_user_id::text, 'email', v_email),
    'email', v_email, now(), now(), now()
  );

  insert into public.users (id, school_id, full_name, email, primary_role, is_active)
  values (v_user_id, v_school, v_full_name, v_email, p_role, true);

  insert into public.user_roles (user_id, role_id, school_id)
  select v_user_id, r.id, v_school from public.roles r where r.code = p_role;

  insert into public.user_identities (user_id, school_id, identity_type, value, is_primary)
  values (v_user_id, v_school, 'username', v_username, true);

  if v_teacher_nip is not null and length(trim(v_teacher_nip)) > 0 then
    insert into public.user_identities (user_id, school_id, identity_type, value, is_primary)
    values (v_user_id, v_school, 'nip', trim(v_teacher_nip), false)
    on conflict (school_id, identity_type, value) do nothing;
  end if;

  if v_student_nisd is not null and length(trim(v_student_nisd)) > 0 then
    insert into public.user_identities (user_id, school_id, identity_type, value, is_primary)
    values (v_user_id, v_school, 'nipd', trim(v_student_nisd), false)
    on conflict (school_id, identity_type, value) do nothing;
  end if;

  if p_teacher_id is not null then
    update public.teachers set user_id = v_user_id
    where id = p_teacher_id and school_id = v_school;
  end if;

  if p_student_id is not null then
    update public.students set user_id = v_user_id
    where id = p_student_id and school_id = v_school;
  end if;

  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, new_values, metadata)
  values (
    v_school, v_actor, 'users', v_user_id::text, 'CREATE_USER',
    jsonb_build_object('full_name', v_full_name, 'username', v_username, 'role', p_role),
    jsonb_build_object('source', 'admin_create_account')
  );

  return jsonb_build_object(
    'ok', true,
    'user_id', v_user_id,
    'username', v_username,
    'email', v_email,
    'role', p_role
  );
end;
$$;

revoke all on function public.admin_create_account(text, text, text, public.app_role, text, uuid, uuid) from public;
grant execute on function public.admin_create_account(text, text, text, public.app_role, text, uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Ubah nama tampilan akun.
-- ---------------------------------------------------------------------------
create or replace function public.admin_update_account(
  p_user_id uuid,
  p_full_name text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.require_superadmin();
  v_actor uuid := auth.uid();
  v_name text := trim(coalesce(p_full_name, ''));
begin
  if length(v_name) < 2 then
    raise exception 'NAMA_WAJIB_DIISI' using errcode = '22023';
  end if;
  if not exists (select 1 from public.users u where u.id = p_user_id and u.school_id = v_school) then
    raise exception 'AKUN_TIDAK_DITEMUKAN' using errcode = '23503';
  end if;
  update public.users set full_name = v_name where id = p_user_id;
  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, new_values, metadata)
  values (v_school, v_actor, 'users', p_user_id::text, 'UPDATE_USER',
          jsonb_build_object('full_name', v_name), jsonb_build_object('source', 'admin_update_account'));
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.admin_update_account(uuid, text) from public;
grant execute on function public.admin_update_account(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Reset password akun.
-- ---------------------------------------------------------------------------
create or replace function public.admin_set_password(
  p_user_id uuid,
  p_password text
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_school uuid := public.require_superadmin();
  v_actor uuid := auth.uid();
begin
  if length(coalesce(p_password, '')) < 8 then
    raise exception 'PASSWORD_MINIMAL_8_KARAKTER' using errcode = '22023';
  end if;
  if not exists (select 1 from public.users u where u.id = p_user_id and u.school_id = v_school) then
    raise exception 'AKUN_TIDAK_DITEMUKAN' using errcode = '23503';
  end if;
  update auth.users
  set encrypted_password = crypt(p_password, gen_salt('bf')),
      updated_at = now()
  where id = p_user_id;
  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, metadata)
  values (v_school, v_actor, 'users', p_user_id::text, 'RESET_PASSWORD',
          jsonb_build_object('source', 'admin_set_password'));
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.admin_set_password(uuid, text) from public;
grant execute on function public.admin_set_password(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Aktif / nonaktifkan akun.
-- ---------------------------------------------------------------------------
create or replace function public.admin_set_account_active(
  p_user_id uuid,
  p_active boolean
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.require_superadmin();
  v_actor uuid := auth.uid();
  v_role public.app_role;
begin
  if not exists (select 1 from public.users u where u.id = p_user_id and u.school_id = v_school) then
    raise exception 'AKUN_TIDAK_DITEMUKAN' using errcode = '23503';
  end if;
  if p_user_id = v_actor and p_active = false then
    raise exception 'TIDAK_DAPAT_MENONAKTIFKAN_AKUN_SENDIRI' using errcode = '42501';
  end if;

  select primary_role into v_role from public.users where id = p_user_id;
  if p_active = false and v_role = 'superadmin' then
    if (select count(*) from public.users u
        where u.school_id = v_school and u.primary_role = 'superadmin' and u.is_active) <= 1 then
      raise exception 'MINIMAL_SATU_SUPERADMIN_AKTIF' using errcode = '42501';
    end if;
  end if;

  update public.users set is_active = p_active where id = p_user_id;

  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, new_values, metadata)
  values (v_school, v_actor, 'users', p_user_id::text,
          case when p_active then 'ACTIVATE_USER' else 'DEACTIVATE_USER' end,
          jsonb_build_object('is_active', p_active),
          jsonb_build_object('source', 'admin_set_account_active'));
  return jsonb_build_object('ok', true, 'is_active', p_active);
end;
$$;

revoke all on function public.admin_set_account_active(uuid, boolean) from public;
grant execute on function public.admin_set_account_active(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- Ubah role utama akun.
-- ---------------------------------------------------------------------------
create or replace function public.admin_set_account_role(
  p_user_id uuid,
  p_role public.app_role
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.require_superadmin();
  v_actor uuid := auth.uid();
  v_old public.app_role;
begin
  if p_role is null then
    raise exception 'ROLE_WAJIB_DIPILIH' using errcode = '22023';
  end if;
  if not exists (select 1 from public.users u where u.id = p_user_id and u.school_id = v_school) then
    raise exception 'AKUN_TIDAK_DITEMUKAN' using errcode = '23503';
  end if;
  select primary_role into v_old from public.users where id = p_user_id;

  if p_user_id = v_actor and v_old = 'superadmin' and p_role <> 'superadmin' then
    raise exception 'TIDAK_DAPAT_MENURUNKAN_ROLE_SENDIRI' using errcode = '42501';
  end if;
  if v_old = 'superadmin' and p_role <> 'superadmin' then
    if (select count(*) from public.users u
        where u.school_id = v_school and u.primary_role = 'superadmin' and u.is_active) <= 1 then
      raise exception 'MINIMAL_SATU_SUPERADMIN_AKTIF' using errcode = '42501';
    end if;
  end if;

  update public.users set primary_role = p_role where id = p_user_id;

  insert into public.user_roles (user_id, role_id, school_id)
  select p_user_id, r.id, v_school from public.roles r where r.code = p_role;

  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, old_values, new_values, metadata)
  values (v_school, v_actor, 'users', p_user_id::text, 'CHANGE_ROLE',
          jsonb_build_object('primary_role', v_old), jsonb_build_object('primary_role', p_role),
          jsonb_build_object('source', 'admin_set_account_role'));
  return jsonb_build_object('ok', true, 'role', p_role);
end;
$$;

revoke all on function public.admin_set_account_role(uuid, public.app_role) from public;
grant execute on function public.admin_set_account_role(uuid, public.app_role) to authenticated;

-- ---------------------------------------------------------------------------
-- Hapus akun (cascade ke public.users/identities/roles; tautan guru/siswa
-- menjadi null karena FK ON DELETE SET NULL).
-- ---------------------------------------------------------------------------
create or replace function public.admin_delete_account(
  p_user_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.require_superadmin();
  v_actor uuid := auth.uid();
  v_role public.app_role;
  v_name text;
begin
  if p_user_id = v_actor then
    raise exception 'TIDAK_DAPAT_MENGHAPUS_AKUN_SENDIRI' using errcode = '42501';
  end if;
  select primary_role, full_name into v_role, v_name
  from public.users where id = p_user_id and school_id = v_school;
  if v_role is null then
    raise exception 'AKUN_TIDAK_DITEMUKAN' using errcode = '23503';
  end if;
  if v_role = 'superadmin' then
    if (select count(*) from public.users u
        where u.school_id = v_school and u.primary_role = 'superadmin' and u.is_active) <= 1 then
      raise exception 'MINIMAL_SATU_SUPERADMIN_AKTIF' using errcode = '42501';
    end if;
  end if;

  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, old_values, metadata)
  values (v_school, v_actor, 'users', p_user_id::text, 'DELETE_USER',
          jsonb_build_object('full_name', v_name, 'primary_role', v_role),
          jsonb_build_object('source', 'admin_delete_account'));

  delete from auth.users where id = p_user_id;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.admin_delete_account(uuid) from public;
grant execute on function public.admin_delete_account(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Tautkan akun ke record guru/siswa (opsional, untuk akun yang sudah ada).
-- ---------------------------------------------------------------------------
create or replace function public.admin_link_account(
  p_user_id uuid,
  p_teacher_id uuid default null,
  p_student_id uuid default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.require_superadmin();
  v_actor uuid := auth.uid();
  v_teacher_nip text;
  v_student_nisd text;
begin
  if not exists (select 1 from public.users u where u.id = p_user_id and u.school_id = v_school) then
    raise exception 'AKUN_TIDAK_DITEMUKAN' using errcode = '23503';
  end if;

  if p_teacher_id is not null then
    select nip into v_teacher_nip from public.teachers
    where id = p_teacher_id and school_id = v_school and (user_id is null or user_id = p_user_id);
    if not found then
      raise exception 'GURU_TIDAK_DITEMUKAN_ATAU_SUDAH_TAUT' using errcode = '23503';
    end if;
    update public.teachers set user_id = null where user_id = p_user_id and id <> p_teacher_id;
    update public.teachers set user_id = p_user_id where id = p_teacher_id;
    if v_teacher_nip is not null and length(trim(v_teacher_nip)) > 0 then
      insert into public.user_identities (user_id, school_id, identity_type, value, is_primary)
      values (p_user_id, v_school, 'nip', trim(v_teacher_nip), false)
      on conflict (school_id, identity_type, value) do nothing;
    end if;
  end if;

  if p_student_id is not null then
    select nisd into v_student_nisd from public.students
    where id = p_student_id and school_id = v_school and (user_id is null or user_id = p_user_id);
    if not found then
      raise exception 'SISWA_TIDAK_DITEMUKAN_ATAU_SUDAH_TAUT' using errcode = '23503';
    end if;
    update public.students set user_id = null where user_id = p_user_id and id <> p_student_id;
    update public.students set user_id = p_user_id where id = p_student_id;
    if v_student_nisd is not null and length(trim(v_student_nisd)) > 0 then
      insert into public.user_identities (user_id, school_id, identity_type, value, is_primary)
      values (p_user_id, v_school, 'nipd', trim(v_student_nisd), false)
      on conflict (school_id, identity_type, value) do nothing;
    end if;
  end if;

  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, new_values, metadata)
  values (v_school, v_actor, 'users', p_user_id::text, 'LINK_ACCOUNT',
          jsonb_build_object('teacher_id', p_teacher_id, 'student_id', p_student_id),
          jsonb_build_object('source', 'admin_link_account'));
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.admin_link_account(uuid, uuid, uuid) from public;
grant execute on function public.admin_link_account(uuid, uuid, uuid) to authenticated;
