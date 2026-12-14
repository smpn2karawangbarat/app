-- =============================================================================
-- Fase 4 - RPC Portal Orang Tua & Generator Akun (ortu-<NIPD>)
--   * guardian_generate_accounts(student_ids[], p_password): buat akun ortu massal (maks 50/batch)
--   * guardian_reset_password(user_id, p_password): reset password akun orang tua (Admin)
--   * guardian_list_accounts(classroom_id, search): daftar siswa + status akun ortu & tautan
--   * guardian_create_link_code(student_id, relation): kode tautan 8 char (hash, 14 hari)
--   * guardian_redeem_link_code(code, birth_date): tebus kode + verifikasi tanggal lahir (rate limit 5x)
--   * guardian_set_active(link_id, is_active, reason): nonaktifkan tautan per anak
--   * parent_children_overview(): daftar anak tertaut dengan foto/kelas/walas
--   * parent_child_profile(student_id): profil akademik ringkas (rombel/walas/mapel/ekskul)
--   * parent_child_biodata(student_id, academic_year_id): biodata untuk dilihat/edit (RBAC Fase 3)
--   * parent_child_assessment_results(student_id): hasil penilaian publik (tanpa kunci jawaban)
-- Rujukan: BLUEPRINT_DAPODIK_BIODATA.md bagian 5.1-5.5, Fase 4 checklist 4.1-4.6.
-- Aditif dan idempoten.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1) Generator akun orang tua massal (Admin/Operator): username ortu-<NIPD>
--    1 akun per siswa, otomatis membuat tautan primer ke siswa tersebut.
-- ---------------------------------------------------------------------------
create or replace function public.guardian_generate_accounts(
  p_student_ids uuid[],
  p_password text default null
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_school uuid := public.current_school_id();
  v_actor uuid := auth.uid();
  v_total int;
  v_created int := 0;
  v_skipped int := 0;
  v_errors int := 0;
  v_results jsonb := '[]'::jsonb;
  v_student record;
  v_nisd_clean text;
  v_username text;
  v_email text;
  v_password text;
  v_user_id uuid;
  v_account_id uuid;
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  v_i int;
begin
  if v_actor is null or v_school is null then
    raise exception 'UNAUTHORIZED' using errcode = '42501';
  end if;
  if not public.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  v_total := coalesce(array_length(p_student_ids, 1), 0);
  if v_total = 0 then
    return jsonb_build_object('ok', true, 'total', 0, 'created', 0, 'skipped', 0, 'errors', 0, 'password', null, 'results', '[]'::jsonb);
  end if;
  if v_total > 50 then
    raise exception 'MAKSIMAL_50_AKUN_PER_BATCH' using errcode = '22023';
  end if;

  if p_password is not null and length(trim(p_password)) > 0 then
    v_password := p_password;
    if length(v_password) < 8 then
      raise exception 'PASSWORD_MINIMAL_8_KARAKTER' using errcode = '22023';
    end if;
  else
    v_password := '';
    for v_i in 1..12 loop
      v_password := v_password || substr(v_alphabet, 1 + (get_byte(gen_random_bytes(1), 0) % length(v_alphabet)), 1);
    end loop;
  end if;

  for v_student in
    select s.id, s.nisd, s.full_name
    from public.students s
    where s.id = any(p_student_ids)
      and s.school_id = v_school
      and s.is_active
    order by s.full_name
  loop
    v_nisd_clean := regexp_replace(lower(trim(coalesce(v_student.nisd, ''))), '[^a-z0-9._-]', '', 'g');
    if length(v_nisd_clean) = 0 then
      v_errors := v_errors + 1;
      v_results := v_results || jsonb_build_object(
        'student_id', v_student.id,
        'full_name', v_student.full_name,
        'nisd', v_student.nisd,
        'status', 'error',
        'message', 'NIPD siswa kosong'
      );
      continue;
    end if;

    v_username := 'ortu-' || v_nisd_clean;
    v_email := v_username || '@ortu.sekolah.local';

    -- Skip jika sudah ada akun dengan username atau email ini
    if exists (
      select 1 from public.user_identities ui
      where ui.school_id = v_school
        and ui.identity_type = 'username'
        and lower(ui.value) = v_username
    ) or exists (
      select 1 from auth.users au where lower(au.email) = v_email
    ) then
      v_skipped := v_skipped + 1;
      v_results := v_results || jsonb_build_object(
        'student_id', v_student.id,
        'full_name', v_student.full_name,
        'nisd', v_student.nisd,
        'username', v_username,
        'status', 'skipped',
        'message', 'Akun orang tua sudah ada'
      );
      continue;
    end if;

    begin
      v_user_id := gen_random_uuid();

      -- Buat auth.users (pola GoTrue lengkap agar signInWithPassword valid)
      insert into auth.users (
        instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        created_at, updated_at, raw_app_meta_data, raw_user_meta_data,
        confirmation_token, recovery_token, email_change_token_new, email_change,
        is_sso_user, is_anonymous
      ) values (
        '00000000-0000-0000-0000-000000000000',
        v_user_id,
        'authenticated',
        'authenticated',
        v_email,
        crypt(v_password, gen_salt('bf')),
        now(), now(), now(),
        '{"provider":"email","providers":["email"]}'::jsonb,
        jsonb_build_object('full_name', 'Orang Tua ' || v_student.full_name),
        '', '', '', '', false, false
      );

      insert into auth.identities (
        id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at
      ) values (
        gen_random_uuid(),
        v_user_id,
        jsonb_build_object('sub', v_user_id::text, 'email', v_email),
        'email',
        v_email,
        now(), now(), now()
      );

      -- Buat public.users
      insert into public.users (id, school_id, full_name, email, primary_role, is_active)
      values (v_user_id, v_school, 'Orang Tua ' || v_student.full_name, v_email, 'orang_tua', true);

      -- Buat user_roles
      insert into public.user_roles (user_id, role_id, school_id)
      select v_user_id, r.id, v_school
      from public.roles r
      where r.code = 'orang_tua';

      -- Buat username identity
      insert into public.user_identities (user_id, school_id, identity_type, value, is_primary)
      values (v_user_id, v_school, 'username', v_username, true);

      -- Buat guardian_accounts
      insert into public.guardian_accounts (school_id, user_id, full_name, relation_default, is_active)
      values (v_school, v_user_id, 'Orang Tua ' || v_student.full_name, 'ayah', true)
      returning id into v_account_id;

      -- Tautan primer otomatis ke siswa yang dibuatkan akunnya
      insert into public.guardian_student_links (
        school_id, guardian_user_id, student_id, relation, is_primary, verified_by, verified_at, is_active
      ) values (
        v_school, v_user_id, v_student.id, 'ayah', true, v_actor, now(), true
      );

      -- Audit
      insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, new_values, metadata)
      values (
        v_school, v_actor, 'guardian_accounts', v_account_id::text,
        'GENERATE_GUARDIAN_ACCOUNT',
        jsonb_build_object('user_id', v_user_id, 'username', v_username),
        jsonb_build_object('student_id', v_student.id, 'student_name', v_student.full_name)
      );

      v_created := v_created + 1;
      v_results := v_results || jsonb_build_object(
        'student_id', v_student.id,
        'full_name', v_student.full_name,
        'nisd', v_student.nisd,
        'username', v_username,
        'user_id', v_user_id,
        'status', 'created'
      );
    exception when others then
      v_errors := v_errors + 1;
      v_results := v_results || jsonb_build_object(
        'student_id', v_student.id,
        'full_name', v_student.full_name,
        'nisd', v_student.nisd,
        'status', 'error',
        'message', SQLERRM
      );
    end;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'total', v_total,
    'created', v_created,
    'skipped', v_skipped,
    'errors', v_errors,
    'password', v_password,
    'results', v_results
  );
end $$;

revoke all on function public.guardian_generate_accounts(uuid[], text) from public;
grant execute on function public.guardian_generate_accounts(uuid[], text) to authenticated;

-- ---------------------------------------------------------------------------
-- 2) Reset password akun orang tua (Admin/Operator)
-- ---------------------------------------------------------------------------
create or replace function public.guardian_reset_password(
  p_user_id uuid,
  p_password text
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_school uuid := public.current_school_id();
  v_actor uuid := auth.uid();
begin
  if v_actor is null or v_school is null then
    raise exception 'UNAUTHORIZED' using errcode = '42501';
  end if;
  if not public.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if length(coalesce(p_password, '')) < 8 then
    raise exception 'PASSWORD_MINIMAL_8_KARAKTER' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.guardian_accounts ga
    join public.users u on u.id = ga.user_id
    where ga.user_id = p_user_id
      and ga.school_id = v_school
      and u.primary_role = 'orang_tua'
  ) then
    raise exception 'AKUN_ORANG_TUA_TIDAK_DITEMUKAN' using errcode = '23503';
  end if;

  update auth.users
  set encrypted_password = crypt(p_password, gen_salt('bf')),
      updated_at = now()
  where id = p_user_id;

  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, metadata)
  values (
    v_school, v_actor, 'guardian_accounts', p_user_id::text,
    'RESET_GUARDIAN_PASSWORD',
    jsonb_build_object('source', 'guardian_reset_password')
  );

  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.guardian_reset_password(uuid, text) from public;
grant execute on function public.guardian_reset_password(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3) Daftar siswa & status akun/tautan orang tua (Admin/Staf/Walas)
-- ---------------------------------------------------------------------------
create or replace function public.guardian_list_accounts(
  p_classroom_id uuid default null,
  p_search text default null
) returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_actor uuid := auth.uid();
  v_is_staff boolean := public.is_staff();
  v_is_walas boolean := (select count(*) > 0 from public.teaching_assignments ta
                         join public.teachers t on t.id = ta.teacher_id
                         where t.user_id = auth.uid() and ta.is_homeroom);
  v_term text := nullif(lower(trim(coalesce(p_search, ''))), '');
  v_ay uuid := (select id from public.academic_years where school_id = v_school and is_active limit 1);
  v_rows jsonb;
begin
  if v_actor is null or v_school is null then
    raise exception 'UNAUTHORIZED' using errcode = '42501';
  end if;
  if not (v_is_staff or v_is_walas) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.grade_level nulls last, x.classroom_name nulls last, x.full_name), '[]'::jsonb)
  into v_rows
  from (
    select
      s.id as student_id,
      s.full_name,
      s.nisd,
      s.nisn,
      s.birth_date,
      c.id as classroom_id,
      c.name as classroom_name,
      c.grade_level::int as grade_level,
      (
        select jsonb_build_object(
          'user_id', u.id,
          'username', ui.value,
          'is_active', ga.is_active and u.is_active,
          'last_login_at', ga.last_login_at
        )
        from public.user_identities ui
        join public.users u on u.id = ui.user_id
        join public.guardian_accounts ga on ga.user_id = u.id
        where ui.school_id = v_school
          and ui.identity_type = 'username'
          and lower(ui.value) = lower('ortu-' || regexp_replace(trim(coalesce(s.nisd, '')), '[^a-zA-Z0-9._-]', '', 'g'))
        limit 1
      ) as own_account,
      coalesce((
        select jsonb_agg(jsonb_build_object(
          'link_id', l.id,
          'guardian_user_id', l.guardian_user_id,
          'username', ui2.value,
          'account_name', u2.full_name,
          'relation', l.relation,
          'is_primary', l.is_primary,
          'is_active', l.is_active,
          'deactivated_reason', l.deactivated_reason,
          'verified_at', l.verified_at
        ) order by l.is_primary desc, l.created_at)
        from public.guardian_student_links l
        join public.users u2 on u2.id = l.guardian_user_id
        left join public.user_identities ui2 on ui2.user_id = l.guardian_user_id and ui2.identity_type = 'username' and ui2.is_primary
        where l.student_id = s.id and l.school_id = v_school
      ), '[]'::jsonb) as links,
      (
        select count(*)::int
        from public.guardian_link_codes glc
        where glc.student_id = s.id
          and glc.school_id = v_school
          and glc.used_at is null
          and glc.expires_at > now()
      ) as active_codes_count
    from public.students s
    left join lateral (
      select cm.classroom_id
      from public.class_memberships cm
      join public.classrooms c2 on c2.id = cm.classroom_id
      where cm.student_id = s.id
        and cm.is_active
        and (v_ay is null or cm.academic_year_id = v_ay)
      order by c2.created_at desc
      limit 1
    ) mem on true
    left join public.classrooms c on c.id = mem.classroom_id
    where s.school_id = v_school
      and s.is_active
      and (p_classroom_id is null or c.id = p_classroom_id)
      and (v_is_staff or public.is_walas_of_student(s.id))
      and (
        v_term is null
        or lower(s.full_name) like '%' || v_term || '%'
        or lower(coalesce(s.nisd, '')) like '%' || v_term || '%'
        or lower(coalesce(s.nisn, '')) like '%' || v_term || '%'
      )
  ) x;

  return jsonb_build_object('students', v_rows);
end $$;

revoke all on function public.guardian_list_accounts(uuid, text) from public;
grant execute on function public.guardian_list_accounts(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4) Buat kode tautan anak (Admin/Walas): 8 char, hash, 14 hari
-- ---------------------------------------------------------------------------
create or replace function public.guardian_create_link_code(
  p_student_id uuid,
  p_relation text default 'ayah'
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_school uuid := public.current_school_id();
  v_actor uuid := auth.uid();
  v_rel text := lower(trim(coalesce(p_relation, 'ayah')));
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text := '';
  v_i int;
  v_hash text;
  v_code_id uuid;
  v_student_name text;
  v_expires timestamptz := now() + interval '14 days';
begin
  if v_actor is null or v_school is null then
    raise exception 'UNAUTHORIZED' using errcode = '42501';
  end if;
  if not (public.is_admin() or public.is_walas_of_student(p_student_id)) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_rel not in ('ayah','ibu','wali') then
    raise exception 'RELASI_TIDAK_VALID' using errcode = '22023';
  end if;

  select s.full_name into v_student_name
  from public.students s
  where s.id = p_student_id and s.school_id = v_school and s.is_active;

  if v_student_name is null then
    raise exception 'SISWA_TIDAK_DITEMUKAN' using errcode = '23503';
  end if;

  for v_i in 1..8 loop
    v_code := v_code || substr(v_alphabet, 1 + (get_byte(gen_random_bytes(1), 0) % length(v_alphabet)), 1);
  end loop;
  v_hash := encode(digest(v_code, 'sha256'), 'hex');

  insert into public.guardian_link_codes (
    school_id, student_id, relation, code_hash, expires_at, created_by
  ) values (
    v_school, p_student_id, v_rel, v_hash, v_expires, v_actor
  ) returning id into v_code_id;

  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, metadata)
  values (
    v_school, v_actor, 'guardian_link_codes', v_code_id::text,
    'CREATE_LINK_CODE',
    jsonb_build_object('student_id', p_student_id, 'relation', v_rel, 'expires_in_days', 14)
  );

  return jsonb_build_object(
    'ok', true,
    'code', v_code,
    'code_id', v_code_id,
    'relation', v_rel,
    'expires_at', v_expires::text,
    'student_name', v_student_name
  );
end $$;

revoke all on function public.guardian_create_link_code(uuid, text) from public;
grant execute on function public.guardian_create_link_code(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5) Tebus kode tautan (Orang Tua): verifikasi birth_date + rate limit 5x
--    Mengembalikan { ok: false, error, ... } pada kegagalan agar hitungan
--    percobaan gagal (attempts / locked_until) benar-benar tersimpan (tidak di-rollback).
--    p_birth_date menerima format 'YYYY-MM-DD' atau 'DDMMYYYY'.
-- ---------------------------------------------------------------------------
create or replace function public.guardian_redeem_link_code(
  p_code text,
  p_birth_date text
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_school uuid := public.current_school_id();
  v_actor uuid := auth.uid();
  v_code_clean text := upper(regexp_replace(trim(coalesce(p_code, '')), '[^A-Za-z0-9]', '', 'g'));
  v_hash text;
  v_code_row public.guardian_link_codes%rowtype;
  v_birth_raw text := trim(coalesce(p_birth_date, ''));
  v_parsed_birth date;
  v_student record;
  v_existing_link public.guardian_student_links%rowtype;
  v_link_id uuid;
  v_new_attempts int;
  v_locked timestamptz;
begin
  if v_actor is null or v_school is null then
    raise exception 'UNAUTHORIZED' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.guardian_accounts ga
    where ga.user_id = v_actor and ga.school_id = v_school and ga.is_active
  ) then
    raise exception 'BUKAN_AKUN_ORANG_TUA' using errcode = '42501';
  end if;

  if length(v_code_clean) < 6 then
    return jsonb_build_object(
      'ok', false,
      'error', 'KODE_TIDAK_VALID',
      'message', 'Masukkan 8 karakter kode tautan.'
    );
  end if;

  begin
    if v_birth_raw ~ '^\d{8}$' then
      v_parsed_birth := to_date(v_birth_raw, 'DDMMYYYY');
    elsif v_birth_raw ~ '^\d{4}-\d{2}-\d{2}$' then
      v_parsed_birth := v_birth_raw::date;
    else
      return jsonb_build_object(
        'ok', false,
        'error', 'FORMAT_TANGGAL_LAHIR_TIDAK_VALID',
        'message', 'Format tanggal lahir tidak valid. Gunakan YYYY-MM-DD atau DDMMYYYY.'
      );
    end if;
  exception when others then
    return jsonb_build_object(
      'ok', false,
      'error', 'FORMAT_TANGGAL_LAHIR_TIDAK_VALID',
      'message', 'Tanggal lahir tidak valid.'
    );
  end;

  v_hash := encode(digest(v_code_clean, 'sha256'), 'hex');

  select * into v_code_row
  from public.guardian_link_codes
  where school_id = v_school
    and code_hash = v_hash
    and used_at is null
    and expires_at > now()
  order by created_at desc
  limit 1
  for update;

  if v_code_row.id is null then
    return jsonb_build_object(
      'ok', false,
      'error', 'KODE_TIDAK_VALID_ATAU_KEDALUWARSA',
      'message', 'Kode tautan tidak valid, sudah digunakan, atau kedaluwarsa.'
    );
  end if;

  -- Cek rate limit kunci sementara
  if v_code_row.locked_until is not null and v_code_row.locked_until > now() then
    return jsonb_build_object(
      'ok', false,
      'error', 'KODE_TERKUNCI',
      'message', 'Kode terkunci karena 5 kali percobaan gagal. Coba lagi setelah ' ||
        to_char(v_code_row.locked_until at time zone 'Asia/Jakarta', 'HH24:MI') || ' WIB.',
      'attempts_left', 0,
      'locked_until', v_code_row.locked_until
    );
  end if;

  -- Jika masa kunci sudah lewat, reset counter
  if v_code_row.locked_until is not null and v_code_row.locked_until <= now() then
    update public.guardian_link_codes
    set attempts = 0, locked_until = null
    where id = v_code_row.id;
    v_code_row.attempts := 0;
  end if;

  select s.id, s.full_name, s.birth_date into v_student
  from public.students s
  where s.id = v_code_row.student_id and s.school_id = v_school and s.is_active;

  if v_student.id is null then
    return jsonb_build_object(
      'ok', false,
      'error', 'SISWA_TIDAK_DITEMUKAN',
      'message', 'Data siswa untuk kode ini tidak aktif atau tidak ditemukan.'
    );
  end if;

  if v_student.birth_date is null or v_student.birth_date <> v_parsed_birth then
    v_new_attempts := coalesce(v_code_row.attempts, 0) + 1;
    v_locked := case when v_new_attempts >= 5 then now() + interval '15 minutes' else null end;

    update public.guardian_link_codes
    set attempts = v_new_attempts,
        locked_until = v_locked
    where id = v_code_row.id;

    insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, metadata)
    values (
      v_school, v_actor, 'guardian_link_codes', v_code_row.id::text,
      'REDEEM_LINK_CODE_FAILED',
      jsonb_build_object('attempts', v_new_attempts, 'locked', v_locked is not null)
    );

    return jsonb_build_object(
      'ok', false,
      'error', case when v_new_attempts >= 5 then 'KODE_TERKUNCI' else 'TANGGAL_LAHIR_TIDAK_COCOK' end,
      'message', case
        when v_new_attempts >= 5 then 'Tanggal lahir salah 5 kali. Kode dikunci selama 15 menit.'
        else 'Tanggal lahir tidak cocok. Sisa percobaan: ' || (5 - v_new_attempts) || '.'
      end,
      'attempts', v_new_attempts,
      'attempts_left', greatest(0, 5 - v_new_attempts),
      'locked_until', v_locked
    );
  end if;

  -- Cek apakah sudah pernah ditautkan
  select * into v_existing_link
  from public.guardian_student_links gsl
  where gsl.guardian_user_id = v_actor
    and gsl.student_id = v_code_row.student_id;

  if v_existing_link.id is not null then
    if v_existing_link.is_active then
      return jsonb_build_object(
        'ok', false,
        'error', 'ANAK_SUDAH_TERTAUT',
        'message', 'Siswa ini sudah tertaut pada akun Anda.'
      );
    else
      return jsonb_build_object(
        'ok', false,
        'error', 'TAUTAN_DINONAKTIFKAN_ADMIN',
        'message', 'Tautan untuk siswa ini telah dinonaktifkan oleh sekolah. Hubungi operator.'
      );
    end if;
  end if;

  -- Buat tautan baru
  insert into public.guardian_student_links (
    school_id, guardian_user_id, student_id, relation, is_primary, verified_by, verified_at, is_active
  ) values (
    v_school, v_actor, v_code_row.student_id, v_code_row.relation,
    not exists (select 1 from public.guardian_student_links where guardian_user_id = v_actor and is_active),
    v_code_row.created_by, now(), true
  ) returning id into v_link_id;

  -- Tandai kode terpakai
  update public.guardian_link_codes
  set used_at = now(), used_by = v_actor
  where id = v_code_row.id;

  -- Audit
  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, metadata)
  values (
    v_school, v_actor, 'guardian_student_links', v_link_id::text,
    'REDEEM_LINK_CODE',
    jsonb_build_object('student_id', v_code_row.student_id, 'relation', v_code_row.relation, 'code_id', v_code_row.id)
  );

  return jsonb_build_object(
    'ok', true,
    'link_id', v_link_id,
    'student_id', v_code_row.student_id,
    'student_name', v_student.full_name,
    'relation', v_code_row.relation
  );
end $$;

revoke all on function public.guardian_redeem_link_code(text, text) from public;
grant execute on function public.guardian_redeem_link_code(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 6) Aktif/nonaktifkan tautan anak (Admin): sengketa hak asuh
-- ---------------------------------------------------------------------------
create or replace function public.guardian_set_active(
  p_link_id uuid,
  p_is_active boolean,
  p_reason text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_actor uuid := auth.uid();
  v_link record;
begin
  if v_actor is null or v_school is null then
    raise exception 'UNAUTHORIZED' using errcode = '42501';
  end if;
  if not public.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  select * into v_link
  from public.guardian_student_links
  where id = p_link_id and school_id = v_school;

  if v_link.id is null then
    raise exception 'TAUTAN_TIDAK_DITEMUKAN' using errcode = '23503';
  end if;

  update public.guardian_student_links
  set is_active = p_is_active,
      deactivated_reason = case when not p_is_active then nullif(trim(coalesce(p_reason, '')), '') else null end
  where id = p_link_id;

  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, metadata)
  values (
    v_school, v_actor, 'guardian_student_links', p_link_id::text,
    case when p_is_active then 'ACTIVATE_LINK' else 'DEACTIVATE_LINK' end,
    jsonb_build_object('student_id', v_link.student_id, 'guardian_user_id', v_link.guardian_user_id, 'reason', p_reason)
  );

  return jsonb_build_object('ok', true, 'is_active', p_is_active);
end $$;

revoke all on function public.guardian_set_active(uuid, boolean, text) from public;
grant execute on function public.guardian_set_active(uuid, boolean, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 7) Daftar anak tertaut (Orang Tua) — VOLATILE (mencatat audit PARENT_VIEW)
-- ---------------------------------------------------------------------------
create or replace function public.parent_children_overview()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_actor uuid := auth.uid();
  v_ay uuid := (select id from public.academic_years where school_id = v_school and is_active limit 1);
  v_sem uuid := (select id from public.semesters where school_id = v_school and is_active limit 1);
  v_children jsonb;
begin
  if v_actor is null or v_school is null then
    raise exception 'UNAUTHORIZED' using errcode = '42501';
  end if;

  select jsonb_agg(jsonb_build_object(
    'student_id', s.id,
    'full_name', s.full_name,
    'nisd', s.nisd,
    'nisn', s.nisn,
    'gender', s.gender::text,
    'birth_date', s.birth_date,
    'birth_place', s.birth_place,
    'classroom_id', c.id,
    'classroom_name', c.name,
    'grade_level', c.grade_level::int,
    'homeroom_teacher_name', (
      select t.full_name
      from public.teaching_assignments ta
      join public.teachers t on t.id = ta.teacher_id
      where ta.classroom_id = c.id
        and ta.is_homeroom
        and ta.school_id = v_school
        and (v_sem is null or ta.semester_id = v_sem)
      limit 1
    ),
    'photo_path', p.storage_path,
    'biodata_status', coalesce(bs.status, 'draft'),
    'link_relation', l.relation,
    'is_primary', l.is_primary
  ) order by l.is_primary desc, s.full_name) into v_children
  from public.guardian_student_links l
  join public.guardian_accounts ga on ga.user_id = l.guardian_user_id and ga.is_active
  join public.students s on s.id = l.student_id
  left join lateral (
    select cm.classroom_id
    from public.class_memberships cm
    join public.classrooms c2 on c2.id = cm.classroom_id
    where cm.student_id = s.id
      and cm.school_id = v_school
      and cm.is_active
      and (v_ay is null or cm.academic_year_id = v_ay)
    order by c2.created_at desc
    limit 1
  ) mem on true
  left join public.classrooms c on c.id = mem.classroom_id
  left join public.student_photos p on p.student_id = s.id and p.school_id = v_school and p.photo_type = 'profile'
  left join public.biodata_status bs on bs.student_id = s.id and bs.academic_year_id = v_ay
  where l.guardian_user_id = v_actor
    and l.is_active
    and l.school_id = v_school
    and s.is_active;

  -- Audit PARENT_VIEW (hanya log akses, tanpa isi data)
  insert into public.audit_logs (school_id, actor_id, table_name, action, metadata)
  values (
    v_school, v_actor, 'students', 'PARENT_VIEW',
    jsonb_build_object('action', 'children_overview', 'count', jsonb_array_length(coalesce(v_children, '[]'::jsonb)))
  );

  return jsonb_build_object('children', coalesce(v_children, '[]'::jsonb));
end $$;

revoke all on function public.parent_children_overview() from public;
grant execute on function public.parent_children_overview() to authenticated;

-- ---------------------------------------------------------------------------
-- 8) Profil akademik anak (Orang Tua): rombel, walas, mapel, ekskul
-- ---------------------------------------------------------------------------
create or replace function public.parent_child_profile(p_student_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_actor uuid := auth.uid();
  v_ay uuid := (select id from public.academic_years where school_id = v_school and is_active limit 1);
  v_sem uuid := (select id from public.semesters where school_id = v_school and is_active limit 1);
  v_profile jsonb;
  v_classroom_id uuid;
  v_subjects jsonb;
  v_ekskul jsonb;
begin
  if v_actor is null or v_school is null then
    raise exception 'UNAUTHORIZED' using errcode = '42501';
  end if;
  if not public.is_guardian_of(p_student_id) then
    raise exception 'BUKAN_ANAK_TERTAUT' using errcode = '42501';
  end if;

  select c.id into v_classroom_id
  from public.class_memberships cm
  join public.classrooms c on c.id = cm.classroom_id
  where cm.student_id = p_student_id
    and cm.school_id = v_school
    and cm.is_active
    and (v_ay is null or cm.academic_year_id = v_ay)
  order by c.created_at desc
  limit 1;

  select jsonb_build_object(
    'student_id', s.id,
    'full_name', s.full_name,
    'nisd', s.nisd,
    'nisn', s.nisn,
    'gender', s.gender::text,
    'birth_place', s.birth_place,
    'birth_date', s.birth_date,
    'religion', s.religion,
    'classroom_name', c.name,
    'grade_level', c.grade_level::int,
    'academic_year', ay.name,
    'semester', sem.name,
    'photo_path', p.storage_path,
    'homeroom_teacher_name', (
      select t.full_name
      from public.teaching_assignments ta
      join public.teachers t on t.id = ta.teacher_id
      where ta.classroom_id = c.id
        and (v_sem is null or ta.semester_id = v_sem)
        and ta.is_homeroom
        and ta.school_id = v_school
      limit 1
    )
  ) into v_profile
  from public.students s
  left join public.classrooms c on c.id = v_classroom_id
  left join public.academic_years ay on ay.id = v_ay
  left join public.semesters sem on sem.id = v_sem
  left join public.student_photos p on p.student_id = s.id and p.school_id = v_school and p.photo_type = 'profile'
  where s.id = p_student_id and s.school_id = v_school and s.is_active;

  if v_profile is null then
    raise exception 'SISWA_TIDAK_DITEMUKAN' using errcode = '23503';
  end if;

  -- Mapel yang diampu di rombel siswa pada semester aktif
  if v_classroom_id is not null and v_sem is not null then
    select jsonb_agg(jsonb_build_object(
      'subject_name', subj.name,
      'subject_code', subj.code,
      'teacher_name', t.full_name
    ) order by subj.name) into v_subjects
    from public.teaching_assignments ta
    join public.subjects subj on subj.id = ta.subject_id
    join public.teachers t on t.id = ta.teacher_id
    where ta.classroom_id = v_classroom_id
      and ta.semester_id = v_sem
      and ta.school_id = v_school;
  end if;

  -- Ekskul aktif
  select jsonb_agg(jsonb_build_object(
    'name', e.name,
    'category', e.category,
    'joined_at', em.joined_at
  ) order by e.name) into v_ekskul
  from public.extracurricular_members em
  join public.extracurriculars e on e.id = em.extracurricular_id
  where em.student_id = p_student_id
    and em.school_id = v_school
    and em.is_active
    and e.is_active;

  -- Audit PARENT_VIEW
  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, metadata)
  values (
    v_school, v_actor, 'students', p_student_id::text, 'PARENT_VIEW',
    jsonb_build_object('action', 'child_profile')
  );

  return v_profile || jsonb_build_object(
    'subjects', coalesce(v_subjects, '[]'::jsonb),
    'extracurriculars', coalesce(v_ekskul, '[]'::jsonb)
  );
end $$;

revoke all on function public.parent_child_profile(uuid) from public;
grant execute on function public.parent_child_profile(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 9) Biodata anak (Orang Tua): delegasi ke biodata_detail dengan pemeriksaan tautan
-- ---------------------------------------------------------------------------
create or replace function public.parent_child_biodata(
  p_student_id uuid,
  p_academic_year_id uuid default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_actor uuid := auth.uid();
  v_data jsonb;
begin
  if v_actor is null or v_school is null then
    raise exception 'UNAUTHORIZED' using errcode = '42501';
  end if;
  if not public.is_guardian_of(p_student_id) then
    raise exception 'BUKAN_ANAK_TERTAUT' using errcode = '42501';
  end if;

  -- biodata_detail memeriksa is_guardian_of dan menulis audit PARENT_VIEW
  v_data := public.biodata_detail(p_student_id, p_academic_year_id);

  return v_data;
end $$;

revoke all on function public.parent_child_biodata(uuid, uuid) from public;
grant execute on function public.parent_child_biodata(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 10) Hasil penilaian anak (Orang Tua): hanya kegiatan publik/closed, tanpa kunci jawaban
-- ---------------------------------------------------------------------------
create or replace function public.parent_child_assessment_results(p_student_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_actor uuid := auth.uid();
  v_results jsonb;
begin
  if v_actor is null or v_school is null then
    raise exception 'UNAUTHORIZED' using errcode = '42501';
  end if;
  if not public.is_guardian_of(p_student_id) then
    raise exception 'BUKAN_ANAK_TERTAUT' using errcode = '42501';
  end if;

  select jsonb_agg(jsonb_build_object(
    'event_id', ae.id,
    'event_title', ae.title,
    'event_type', ae.type,
    'subject_name', subj.name,
    'subject_code', subj.code,
    'score', ans.score,
    'max_score', asub.max_score,
    'submitted_at', ans.submitted_at,
    'kkm', asub.kkm,
    'is_remedial', (ans.score < asub.kkm and asub.kkm is not null)
  ) order by asub.starts_at desc) into v_results
  from public.assessment_events ae
  join public.assessment_subjects asub on asub.event_id = ae.id
  join public.subjects subj on subj.id = asub.subject_id
  join public.assessment_participants ap on ap.event_id = ae.id and ap.student_id = p_student_id and ap.is_active
  join public.assessment_answers ans on ans.assessment_subject_id = asub.id and ans.student_id = p_student_id
  where ae.school_id = v_school
    and (ae.is_public or ae.status = 'closed')
    and ans.submitted_at is not null;

  -- Audit PARENT_VIEW
  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, metadata)
  values (
    v_school, v_actor, 'students', p_student_id::text, 'PARENT_VIEW',
    jsonb_build_object('action', 'child_assessment_results', 'count', jsonb_array_length(coalesce(v_results, '[]'::jsonb)))
  );

  return jsonb_build_object('results', coalesce(v_results, '[]'::jsonb));
end $$;

revoke all on function public.parent_child_assessment_results(uuid) from public;
grant execute on function public.parent_child_assessment_results(uuid) to authenticated;
