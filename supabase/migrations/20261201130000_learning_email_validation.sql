-- =============================================================================
-- 0016 — Validasi Email Belajar
--   * Domain wajib @smp.belajar.id.
--   * Email harus cocok dengan nama siswa (minimal nama depan; nama kedua
--     menjadi peringatan bila tidak persis sama karena typo email).
--   * Nama pada file harus cocok dengan nama siswa yang dipilih via NIPD/NISN.
-- =============================================================================

create or replace function public.learning_email_check(p_email text, p_name text)
returns jsonb
language plpgsql
immutable
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_local text;
  v_flat text;
  v_tokens text[];
  v_first text;
  v_second text;
begin
  if v_email = '' or v_email in ('-', '—') then
    return jsonb_build_object('ok', false, 'reason', 'EMAIL_KOSONG');
  end if;

  if v_email !~ '^[a-z0-9._%+-]+@smp\.belajar\.id$' then
    return jsonb_build_object('ok', false, 'reason', 'DOMAIN_TIDAK_SESUAI');
  end if;

  v_local := split_part(v_email, '@', 1);
  v_flat := regexp_replace(v_local, '[^a-z]', '', 'g');
  v_tokens := regexp_split_to_array(public.normalize_name(p_name), '\s+');

  select t into v_first
  from unnest(v_tokens) t
  where length(t) >= 3
  limit 1;

  if v_first is null then
    select t into v_first
    from unnest(v_tokens) t
    where length(t) > 0
    limit 1;
  end if;

  if v_first is null then
    return jsonb_build_object('ok', false, 'reason', 'NAMA_KOSONG');
  end if;

  if position(left(v_first, 3) in v_flat) = 0 then
    return jsonb_build_object('ok', false, 'reason', 'EMAIL_TIDAK_COCOK_NAMA');
  end if;

  select t into v_second
  from unnest(v_tokens) t
  where length(t) >= 3 and t <> v_first
  limit 1;

  if v_second is null then
    return jsonb_build_object('ok', true, 'warning', false);
  end if;

  return jsonb_build_object(
    'ok', true,
    'warning', position(left(v_second, 3) in v_flat) = 0
  );
end;
$$;

revoke all on function public.learning_email_check(text, text) from public;
grant execute on function public.learning_email_check(text, text) to authenticated;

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
  v_warnings int := 0;
  v_errors int := 0;
  v_nisd text;
  v_nisn text;
  v_name_input text;
  v_email text;
  v_student uuid;
  v_student_name text;
  v_exists uuid;
  v_check jsonb;
  v_warning boolean;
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
    v_name_input := nullif(trim(coalesce(v_row ->> 'name', '')), '');
    v_email := lower(nullif(trim(coalesce(v_row ->> 'email', '')), ''));

    if v_email is null or v_email in ('-', '—') then
      v_errors := v_errors + 1;
      v_results := v_results || jsonb_build_object('row', v_i, 'status', 'error', 'message', 'Email kosong / strip');
      continue;
    end if;

    select s.id, s.full_name into v_student, v_student_name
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

    if v_name_input is not null and public.normalize_name(v_name_input) <> public.normalize_name(v_student_name) then
      v_errors := v_errors + 1;
      v_results := v_results || jsonb_build_object('row', v_i, 'status', 'error', 'message', 'Nama file tidak cocok dengan NIPD/NISN');
      continue;
    end if;

    v_check := public.learning_email_check(v_email, v_student_name);
    if not coalesce((v_check ->> 'ok')::boolean, false) then
      v_errors := v_errors + 1;
      v_results := v_results || jsonb_build_object(
        'row', v_i,
        'status', 'error',
        'message', case
          when v_check ->> 'reason' = 'DOMAIN_TIDAK_SESUAI' then 'Domain harus @smp.belajar.id'
          when v_check ->> 'reason' = 'EMAIL_TIDAK_COCOK_NAMA' then 'Email tidak cocok dengan nama siswa'
          when v_check ->> 'reason' = 'NAMA_KOSONG' then 'Nama siswa kosong'
          else 'Email tidak valid'
        end
      );
      continue;
    end if;

    v_warning := coalesce((v_check ->> 'warning')::boolean, false);
    if v_warning then
      v_warnings := v_warnings + 1;
    end if;

    begin
      select id into v_exists from public.student_learning_emails where student_id = v_student;
      if v_exists is not null then
        update public.student_learning_emails
        set email = v_email, is_active = true
        where id = v_exists;
        v_updated := v_updated + 1;
        v_results := v_results || jsonb_build_object(
          'row', v_i, 'status', 'updated', 'email', v_email,
          'warning', v_warning,
          'message', case when v_warning then 'Nama di email tidak sepenuhnya cocok' else null end
        );
      else
        insert into public.student_learning_emails (school_id, student_id, email, is_active)
        values (v_school, v_student, v_email, true);
        v_created := v_created + 1;
        v_results := v_results || jsonb_build_object(
          'row', v_i, 'status', 'created', 'email', v_email,
          'warning', v_warning,
          'message', case when v_warning then 'Nama di email tidak sepenuhnya cocok' else null end
        );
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
    'warnings', v_warnings,
    'errors', v_errors,
    'results', v_results
  );
end;
$$;

revoke all on function public.admin_import_learning_emails(jsonb) from public;
grant execute on function public.admin_import_learning_emails(jsonb) to authenticated;
