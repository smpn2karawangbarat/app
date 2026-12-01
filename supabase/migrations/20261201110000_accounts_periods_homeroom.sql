-- =============================================================================
-- 0013 — Periode login, generator akun, dan penetapan wali kelas
--   * login_period_options(): opsi sekolah/tahun/semester untuk halaman login
--     (dapat dipanggil anon, hanya mengembalikan data referensi periode).
--   * admin_set_homeroom(): menetapkan wali kelas pada teaching_assignments.
--   * admin_generate_person_accounts(): pembuatan akun massal guru/siswa.
--   * Penyiapan periode 2026/2027 + semester 20261/20262 (additive).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Normalisasi username dari nama (fallback bila NIP/NUPTK/NIPD/NISN kosong).
-- ---------------------------------------------------------------------------
create or replace function public.slugify_username(p_text text)
returns text
language sql immutable
as $$
  select trim(both '-' from regexp_replace(
    lower(coalesce(p_text, '')),
    '[^a-z0-9]+', '-', 'g'
  ))
$$;

-- ---------------------------------------------------------------------------
-- Opsi periode untuk halaman login (anon) dan seluruh aplikasi.
-- ---------------------------------------------------------------------------
create or replace function public.login_period_options()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_school public.schools%rowtype;
  v_result jsonb;
begin
  select * into v_school
  from public.schools
  where is_active
  order by created_at
  limit 1;

  if v_school.id is null then
    return null;
  end if;

  select jsonb_build_object(
    'school', jsonb_build_object(
      'id', v_school.id,
      'name', v_school.name,
      'npsn', v_school.npsn
    ),
    'academic_years', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', ay.id,
          'code', ay.code,
          'name', ay.name,
          'is_active', ay.is_active
        ) order by ay.code desc
      )
      from public.academic_years ay
      where ay.school_id = v_school.id
    ), '[]'::jsonb),
    'semesters', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', se.id,
          'academic_year_id', se.academic_year_id,
          'code', se.code,
          'name', se.name,
          'semester_no', se.semester_no,
          'is_active', se.is_active
        ) order by se.code desc
      )
      from public.semesters se
      where se.school_id = v_school.id
    ), '[]'::jsonb),
    'active_academic_year_id', (
      select ay.id from public.academic_years ay
      where ay.school_id = v_school.id and ay.is_active
      order by ay.code desc limit 1
    ),
    'active_semester_id', (
      select se.id from public.semesters se
      where se.school_id = v_school.id and se.is_active
      order by se.code desc limit 1
    )
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.login_period_options() from public;
grant execute on function public.login_period_options() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Pastikan periode 2026/2027 + semester 20261/20262 tersedia untuk sekolah
-- percontohan. Hanya menyentuh sekolah dengan NPSN placeholder/asli proyek.
-- ---------------------------------------------------------------------------
do $$
declare
  v_school uuid;
  v_ay uuid;
begin
  select id into v_school
  from public.schools
  where npsn in ('00000000', '20217931')
  order by created_at
  limit 1;

  if v_school is not null then
    select id into v_ay
    from public.academic_years
    where school_id = v_school and code = '2026/2027'
    limit 1;

    if v_ay is null then
      insert into public.academic_years (school_id, code, name, start_date, end_date, is_active)
      values (v_school, '2026/2027', 'Tahun Pelajaran 2026/2027', '2026-07-01', '2027-06-30', true)
      returning id into v_ay;
    end if;

    insert into public.semesters
      (school_id, academic_year_id, code, semester_no, name, start_date, end_date, is_active)
    values
      (v_school, v_ay, '20261', 1, 'Ganjil', '2026-07-01', '2026-12-31', true)
    on conflict (academic_year_id, code) do nothing;

    insert into public.semesters
      (school_id, academic_year_id, code, semester_no, name, start_date, end_date, is_active)
    values
      (v_school, v_ay, '20262', 2, 'Genap', '2027-01-01', '2027-06-30', false)
    on conflict (academic_year_id, code) do nothing;

    -- Jadikan 2026/2027 dan Ganjil sebagai periode aktif.
    update public.academic_years
    set is_active = (id = v_ay)
    where school_id = v_school;

    update public.semesters
    set is_active = (academic_year_id = v_ay and code = '20261')
    where school_id = v_school;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Tetapkan wali kelas pada teaching_assignments (satu per kelas/semester).
-- Bila guru belum punya penugasan di kelas itu, buat penugasan "Wali Kelas"
-- dengan JJM 0 agar sumber kebenaran tetap teaching_assignments.is_homeroom.
-- ---------------------------------------------------------------------------
create or replace function public.admin_set_homeroom(
  p_classroom_id uuid,
  p_semester_id uuid,
  p_teacher_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_actor uuid := auth.uid();
  v_class_year uuid;
  v_sem_year uuid;
  v_teacher_name text;
  v_teacher_nuptk text;
  v_assignment uuid;
  v_subject uuid;
  v_created boolean := false;
begin
  if v_actor is null then
    raise exception 'UNAUTHORIZED' using errcode = '42501';
  end if;
  if not public.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  select c.academic_year_id into v_class_year
  from public.classrooms c
  where c.id = p_classroom_id and c.school_id = v_school;

  if v_class_year is null then
    raise exception 'ROMBEL_TIDAK_DITEMUKAN' using errcode = '23503';
  end if;

  select se.academic_year_id into v_sem_year
  from public.semesters se
  where se.id = p_semester_id and se.school_id = v_school;

  if v_sem_year is null then
    raise exception 'SEMESTER_TIDAK_DITEMUKAN' using errcode = '23503';
  end if;
  if v_sem_year <> v_class_year then
    raise exception 'SEMESTER_TIDAK_COCOK_DENGAN_TAHUN_ROMBEL' using errcode = '22023';
  end if;

  select t.full_name, t.nuptk into v_teacher_name, v_teacher_nuptk
  from public.teachers t
  where t.id = p_teacher_id and t.school_id = v_school and t.is_active;

  if v_teacher_name is null then
    raise exception 'GURU_TIDAK_DITEMUKAN' using errcode = '23503';
  end if;

  -- Lepas wali kelas sebelumnya pada kelas & semester yang sama.
  update public.teaching_assignments
  set is_homeroom = false
  where school_id = v_school
    and classroom_id = p_classroom_id
    and semester_id = p_semester_id
    and is_homeroom;

  -- Gunakan penugasan guru yang sudah ada bila tersedia.
  select ta.id into v_assignment
  from public.teaching_assignments ta
  where ta.school_id = v_school
    and ta.classroom_id = p_classroom_id
    and ta.semester_id = p_semester_id
    and ta.teacher_id = p_teacher_id
  order by ta.jjm desc, ta.id
  limit 1;

  if v_assignment is not null then
    update public.teaching_assignments
    set is_homeroom = true
    where id = v_assignment;
  else
    insert into public.subjects (school_id, code, name, curriculum, is_active)
    values (v_school, 'WALI-KELAS', 'Wali Kelas', 'Internal', true)
    on conflict (school_id, code) do nothing;

    select id into v_subject
    from public.subjects
    where school_id = v_school and code = 'WALI-KELAS';

    insert into public.teaching_assignments (
      school_id, semester_id, classroom_id, subject_id, teacher_id,
      teacher_nuptk_raw, teacher_name_raw, is_homeroom, jjm, curriculum_status
    ) values (
      v_school, p_semester_id, p_classroom_id, v_subject, p_teacher_id,
      v_teacher_nuptk, v_teacher_name, true, 0, 'Wali Kelas'
    ) returning id into v_assignment;
    v_created := true;
  end if;

  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, new_values, metadata)
  values (
    v_school, v_actor, 'teaching_assignments', v_assignment::text,
    'SET_HOMEROOM',
    jsonb_build_object(
      'classroom_id', p_classroom_id,
      'semester_id', p_semester_id,
      'teacher_id', p_teacher_id,
      'created_assignment', v_created
    ),
    jsonb_build_object('source', 'admin_set_homeroom')
  );

  return jsonb_build_object(
    'ok', true,
    'assignment_id', v_assignment,
    'created_assignment', v_created
  );
end;
$$;

revoke all on function public.admin_set_homeroom(uuid, uuid, uuid) from public;
grant execute on function public.admin_set_homeroom(uuid, uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Generator akun massal guru/siswa.
--   p_kind      : 'guru' | 'siswa'
--   p_ids       : id teachers/students (maks 50 per batch)
--   p_password  : password batch (minimal 8 karakter), dipakai semua akun batch
-- Hasil per baris: created / skipped / error.
-- ---------------------------------------------------------------------------
create or replace function public.admin_generate_person_accounts(
  p_kind text,
  p_ids uuid[],
  p_password text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.require_superadmin();
  v_kind text := lower(trim(coalesce(p_kind, '')));
  v_id uuid;
  v_name text;
  v_ident text;
  v_user_id uuid;
  v_username text;
  v_base text;
  v_suffix integer;
  v_email text;
  v_role public.app_role;
  v_results jsonb := '[]'::jsonb;
  v_created integer := 0;
  v_skipped integer := 0;
  v_errors integer := 0;
  v_total integer;
begin
  if v_kind not in ('guru', 'siswa') then
    raise exception 'JENIS_HARUS_GURU_ATAU_SISWA' using errcode = '22023';
  end if;
  if p_ids is null or array_length(p_ids, 1) is null then
    raise exception 'PILIH_MINIMAL_SATU_DATA' using errcode = '22023';
  end if;
  if array_length(p_ids, 1) > 50 then
    raise exception 'MAKSIMAL_50_AKUN_PER_BATCH' using errcode = '22023';
  end if;
  if length(coalesce(p_password, '')) < 8 then
    raise exception 'PASSWORD_MINIMAL_8_KARAKTER' using errcode = '22023';
  end if;

  v_role := case when v_kind = 'guru' then 'guru'::public.app_role else 'siswa'::public.app_role end;
  v_total := array_length(p_ids, 1);

  for v_id in select distinct unnest(p_ids) loop
    v_name := null;
    v_ident := null;
    v_user_id := null;

    if v_kind = 'guru' then
      select t.full_name,
             coalesce(nullif(trim(t.nip), ''), nullif(trim(t.nuptk), '')),
             t.user_id
      into v_name, v_ident, v_user_id
      from public.teachers t
      where t.id = v_id and t.school_id = v_school;
    else
      select s.full_name,
             coalesce(nullif(trim(s.nisd), ''), nullif(trim(s.nisn), '')),
             s.user_id
      into v_name, v_ident, v_user_id
      from public.students s
      where s.id = v_id and s.school_id = v_school;
    end if;

    if v_name is null then
      v_errors := v_errors + 1;
      v_results := v_results || jsonb_build_object(
        'record_id', v_id, 'status', 'error', 'message', 'Data tidak ditemukan'
      );
      continue;
    end if;

    if v_user_id is not null then
      v_skipped := v_skipped + 1;
      v_results := v_results || jsonb_build_object(
        'record_id', v_id, 'full_name', v_name, 'status', 'skipped',
        'message', 'Sudah memiliki akun'
      );
      continue;
    end if;

    -- Username: NIP/NUPTK/NIPD/NISN, fallback nama.
    v_base := regexp_replace(lower(trim(coalesce(v_ident, ''))), '[^a-z0-9._-]', '', 'g');
    if length(v_base) < 3 then
      v_base := public.slugify_username(v_name);
    end if;
    if length(v_base) < 3 then
      v_base := v_kind || '-' || substr(v_id::text, 1, 8);
    end if;
    v_base := substr(v_base, 1, 48);

    v_username := v_base;
    v_suffix := 1;
    while exists (
      select 1 from public.user_identities ui
      where ui.school_id = v_school and lower(ui.value) = v_username
    ) loop
      v_suffix := v_suffix + 1;
      v_username := v_base || '-' || v_suffix::text;
    end loop;

    v_email := v_username || '@sekolah.local';

    if exists (select 1 from auth.users au where lower(au.email) = v_email) then
      v_skipped := v_skipped + 1;
      v_results := v_results || jsonb_build_object(
        'record_id', v_id, 'full_name', v_name, 'username', v_username,
        'status', 'skipped', 'message', 'Email internal sudah dipakai'
      );
      continue;
    end if;

    begin
      perform public.admin_create_account(
        v_name,
        v_username,
        p_password,
        v_role,
        v_email,
        case when v_kind = 'guru' then v_id else null end,
        case when v_kind = 'siswa' then v_id else null end
      );
      v_created := v_created + 1;
      v_results := v_results || jsonb_build_object(
        'record_id', v_id, 'full_name', v_name, 'username', v_username,
        'status', 'created'
      );
    exception when others then
      v_errors := v_errors + 1;
      v_results := v_results || jsonb_build_object(
        'record_id', v_id, 'full_name', v_name, 'username', v_username,
        'status', 'error', 'message', SQLERRM
      );
    end;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'kind', v_kind,
    'total', v_total,
    'created', v_created,
    'skipped', v_skipped,
    'errors', v_errors,
    'password', p_password,
    'results', v_results
  );
end;
$$;

revoke all on function public.admin_generate_person_accounts(text, uuid[], text) from public;
grant execute on function public.admin_generate_person_accounts(text, uuid[], text) to authenticated;
