-- =============================================================================
-- Fase 2.2 + 2.3 - RPC sinkron Peserta Didik (Sinkron v1)
--   dapodik_sync_preview(p_rows, p_meta) : dry-run, TIDAK menulis
--   dapodik_sync_apply(p_rows, p_meta)   : upsert per chunk (klien: 400 baris)
-- p_meta: { run_id?, file_name?, file_hash?, semester_code?, finalize?, school_id? }
-- Aturan: kunci ID Dapodik (peserta_didik_id) lewat dapodik_id_map; bantu NIPD lalu NISN.
--   Tanpa DELETE. Kategori 1 ditulis dengan app.sync_ctx=on. Kategori 2 disimpan dua
--   nilai (dapodik/sim) + status banding. Akun (users/user_identities) tidak disentuh.
--   Pesan galat per baris tidak memuat data siswa.
-- Rujukan: BLUEPRINT_DAPODIK_BIODATA.md bagian 3.4, 3.5, 1B. Aditif dan idempoten.
-- =============================================================================

create or replace function public.dapodik_sync_preview(
  p_rows jsonb,
  p_meta jsonb default '{}'::jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid;
  v_row jsonb;
  v_i int := 0;
  v_ins int := 0; v_upd int := 0; v_same int := 0; v_conf int := 0; v_bad int := 0;
  v_cat2_diff int := 0;
  v_issues jsonb := '[]'::jsonb;
  v_pid text; v_nisd text; v_nisn text; v_name text;
  v_id uuid;
  v_st public.students%rowtype;
  v_key text;
  v_val text;
  v_sim text;
  v_row_diff boolean;
  v_keys constant text[] := array['address','previous_school','child_order','phone_home','phone_mobile',
    'father_name','father_occupation','mother_name','mother_occupation','guardian_name','guardian_occupation'];
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'SYNC_BAD_PAYLOAD: p_rows harus array JSON';
  end if;
  v_school := coalesce(public.current_school_id(), nullif(p_meta ->> 'school_id', '')::uuid);
  if v_school is null then raise exception 'SYNC_NO_SCHOOL: school_id tidak diketahui'; end if;
  perform public._import_guard(v_school, p_meta);

  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_i := v_i + 1;
    v_pid := public.json_text(v_row, 'peserta_didik_id');
    v_nisd := public.json_text(v_row, 'nisd');
    v_name := public.json_text(v_row, 'full_name');
    v_nisn := public.json_text(v_row, 'nisn');
    if v_pid is null or v_nisd is null or v_name is null then
      v_bad := v_bad + 1;
      v_issues := v_issues || jsonb_build_object('row', v_i, 'code', 'required_missing');
      continue;
    end if;

    v_id := null;
    select local_id into v_id from public.dapodik_id_map
      where school_id = v_school and entity = 'student' and dapodik_id = v_pid;
    if v_id is not null and not exists (select 1 from public.students where id = v_id) then v_id := null; end if;
    if v_id is null then
      select id into v_id from public.students where school_id = v_school and nisd = v_nisd;
      if v_id is not null and exists (
        select 1 from public.dapodik_id_map
        where school_id = v_school and entity = 'student' and local_id = v_id and dapodik_id <> v_pid
      ) then
        v_conf := v_conf + 1;
        v_issues := v_issues || jsonb_build_object('row', v_i, 'code', 'nisd_dipakai_id_lain');
        continue;
      end if;
      if v_id is null and v_nisn is not null then
        select id into v_id from public.students where school_id = v_school and nisn = v_nisn;
      end if;
    end if;

    if v_id is null then
      v_ins := v_ins + 1;
    else
      select * into v_st from public.students where id = v_id;
      if exists (select 1 from public.students where school_id = v_school and id <> v_id
                 and (nisd = v_nisd or (v_nisn is not null and nisn = v_nisn))) then
        v_conf := v_conf + 1;
        v_issues := v_issues || jsonb_build_object('row', v_i, 'code', 'konflik_nipd_nisn');
        continue;
      end if;
      if v_st.full_name is distinct from v_name
         or v_st.nisd is distinct from v_nisd
         or v_st.nisn is distinct from coalesce(v_nisn, v_st.nisn)
         or v_st.gender is distinct from coalesce(public.normalize_gender(public.json_text(v_row, 'gender')), v_st.gender)
         or v_st.birth_place is distinct from coalesce(public.json_text(v_row, 'birth_place'), v_st.birth_place)
         or v_st.birth_date is distinct from coalesce(public.json_date(v_row, 'birth_date'), v_st.birth_date)
         or v_st.religion is distinct from coalesce(public.json_text(v_row, 'religion'), v_st.religion)
         or v_st.dapodik_id is distinct from v_pid then
        v_upd := v_upd + 1;
      else
        v_same := v_same + 1;
      end if;

      -- selisih Kategori 2 terhadap nilai SIM yang ada
      v_row_diff := false;
      foreach v_key in array v_keys loop
        v_val := public.json_text(v_row, v_key);
        select value into v_sim from public.profile_field_values
          where student_id = v_id and field_key = v_key and source = 'sim';
        if found and v_sim is distinct from v_val then v_row_diff := true; end if;
      end loop;
      if v_row_diff then v_cat2_diff := v_cat2_diff + 1; end if;
    end if;
  end loop;

  return jsonb_build_object(
    'ok', true, 'dry_run', true, 'total', v_i,
    'insert', v_ins, 'update', v_upd, 'unchanged', v_same,
    'conflict', v_conf, 'invalid', v_bad,
    'rows_with_cat2_diff', v_cat2_diff,
    'issues', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (select x from jsonb_array_elements(v_issues) x limit 200) t)
  );
end $$;

create or replace function public.dapodik_sync_apply(
  p_rows jsonb,
  p_meta jsonb default '{}'::jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid;
  v_actor uuid := auth.uid();
  v_run uuid := nullif(p_meta ->> 'run_id', '')::uuid;
  v_hash text := nullif(p_meta ->> 'file_hash', '');
  v_finalize boolean := coalesce((p_meta ->> 'finalize')::boolean, false);
  v_row jsonb;
  v_i int := 0;
  v_ins int := 0; v_upd int := 0; v_same int := 0; v_err int := 0;
  v_issues jsonb := '[]'::jsonb;
  v_pid text; v_nisd text; v_nisn text; v_name text;
  v_gender public.gender_type;
  v_bp text; v_bd date; v_rel text;
  v_id uuid;
  v_st public.students%rowtype;
  v_key text;
  v_val text;
  v_sim text;
  v_old_status text;
  v_new_status text;
  v_absent int := 0;
  v_prev jsonb;
  v_final_status text;
  v_keys constant text[] := array['address','previous_school','child_order','phone_home','phone_mobile',
    'father_name','father_occupation','mother_name','mother_occupation','guardian_name','guardian_occupation'];
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'SYNC_BAD_PAYLOAD: p_rows harus array JSON';
  end if;
  v_school := coalesce(public.current_school_id(), nullif(p_meta ->> 'school_id', '')::uuid);
  if v_school is null then raise exception 'SYNC_NO_SCHOOL: school_id tidak diketahui'; end if;
  perform public._import_guard(v_school, p_meta);

  -- Konteks sinkron: izinkan penulisan kolom Kategori 1 (trigger students_lock_category1)
  perform set_config('app.sync_ctx', 'on', true);

  if v_run is null then
    if v_hash is not null and exists (
      select 1 from public.dapodik_sync_runs
      where school_id = v_school and entity = 'student' and file_hash = v_hash
        and status in ('completed', 'completed_with_warnings')
    ) then
      return jsonb_build_object('ok', false, 'error', 'duplicate_file',
        'message', 'Berkas dengan hash sama sudah pernah diterapkan.');
    end if;
    insert into public.dapodik_sync_runs
      (school_id, entity, semester_code, package_version, file_name, file_hash, status, started_by)
    values
      (v_school, 'student', nullif(p_meta ->> 'semester_code', ''), '2.0', p_meta ->> 'file_name', v_hash, 'running', v_actor)
    returning id into v_run;
  else
    if not exists (select 1 from public.dapodik_sync_runs where id = v_run and school_id = v_school) then
      raise exception 'SYNC_RUN_NOT_FOUND: run_id tidak ditemukan';
    end if;
  end if;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_i := v_i + 1;
    begin
      v_pid := public.json_text(v_row, 'peserta_didik_id');
      v_nisd := public.json_text(v_row, 'nisd');
      v_name := public.json_text(v_row, 'full_name');
      v_nisn := public.json_text(v_row, 'nisn');
      if v_pid is null or v_nisd is null or v_name is null then
        raise exception 'SYNC_ROW: peserta_didik_id, nisd, full_name wajib';
      end if;
      v_gender := public.normalize_gender(public.json_text(v_row, 'gender'));
      v_bp := public.json_text(v_row, 'birth_place');
      v_bd := public.json_date(v_row, 'birth_date');
      v_rel := public.json_text(v_row, 'religion');

      -- 1) cari lokal: id_map -> NIPD -> NISN
      v_id := null;
      select local_id into v_id from public.dapodik_id_map
        where school_id = v_school and entity = 'student' and dapodik_id = v_pid;
      if v_id is not null and not exists (select 1 from public.students where id = v_id) then v_id := null; end if;
      if v_id is null then
        select id into v_id from public.students where school_id = v_school and nisd = v_nisd;
        if v_id is not null and exists (
          select 1 from public.dapodik_id_map
          where school_id = v_school and entity = 'student' and local_id = v_id and dapodik_id <> v_pid
        ) then
          raise exception 'SYNC_CONFLICT: NIPD sudah dipakai siswa lain yang terpetakan ke ID Dapodik berbeda';
        end if;
        if v_id is null and v_nisn is not null then
          select id into v_id from public.students where school_id = v_school and nisn = v_nisn;
        end if;
      end if;

      -- 2) insert / update Kategori 1 (+ dapodik_id)
      if v_id is null then
        insert into public.students
          (school_id, dapodik_id, full_name, normalized_name, gender, nisn, nisd, birth_place, birth_date, religion)
        values
          (v_school, v_pid, v_name, public.normalize_name(v_name), v_gender, v_nisn, v_nisd, v_bp, v_bd, v_rel)
        returning id into v_id;
        v_ins := v_ins + 1;
      else
        if exists (select 1 from public.students where school_id = v_school and id <> v_id
                   and (nisd = v_nisd or (v_nisn is not null and nisn = v_nisn))) then
          raise exception 'SYNC_CONFLICT: NIPD/NISN baru sudah dipakai siswa lain';
        end if;
        select * into v_st from public.students where id = v_id;
        if v_st.full_name is distinct from v_name
           or v_st.nisd is distinct from v_nisd
           or v_st.nisn is distinct from coalesce(v_nisn, v_st.nisn)
           or v_st.gender is distinct from coalesce(v_gender, v_st.gender)
           or v_st.birth_place is distinct from coalesce(v_bp, v_st.birth_place)
           or v_st.birth_date is distinct from coalesce(v_bd, v_st.birth_date)
           or v_st.religion is distinct from coalesce(v_rel, v_st.religion)
           or v_st.dapodik_id is distinct from v_pid then
          update public.students set
            dapodik_id = v_pid,
            full_name = v_name,
            normalized_name = public.normalize_name(v_name),
            nisd = v_nisd,
            nisn = coalesce(v_nisn, nisn),
            gender = coalesce(v_gender, gender),
            birth_place = coalesce(v_bp, birth_place),
            birth_date = coalesce(v_bd, birth_date),
            religion = coalesce(v_rel, religion)
          where id = v_id;
          v_upd := v_upd + 1;
        else
          v_same := v_same + 1;
        end if;
      end if;

      -- 3) peta ID Dapodik -> lokal
      insert into public.dapodik_id_map (school_id, entity, dapodik_id, local_id, first_seen_run, last_seen_run, is_present)
      values (v_school, 'student', v_pid, v_id, v_run, v_run, true)
      on conflict (school_id, entity, dapodik_id) do update set
        local_id = excluded.local_id, last_seen_run = excluded.last_seen_run, is_present = true;

      -- 4) Kategori 2: simpan nilai dapodik, benihkan nilai sim bila belum ada, hitung status
      foreach v_key in array v_keys loop
        v_val := public.json_text(v_row, v_key);

        insert into public.profile_field_values (school_id, student_id, field_key, source, value, updated_by)
        values (v_school, v_id, v_key, 'dapodik', v_val, v_actor)
        on conflict (student_id, field_key, source) do update set value = excluded.value, updated_by = excluded.updated_by;

        insert into public.profile_field_values (school_id, student_id, field_key, source, value, updated_by)
        values (v_school, v_id, v_key, 'sim', v_val, v_actor)
        on conflict (student_id, field_key, source) do nothing;

        select value into v_sim from public.profile_field_values
          where student_id = v_id and field_key = v_key and source = 'sim';
        select status into v_old_status from public.profile_compare_status
          where student_id = v_id and field_key = v_key;

        if v_sim is not distinct from v_val then
          v_new_status := 'match';
        elsif v_old_status = 'acknowledged' then
          v_new_status := 'acknowledged';
        else
          v_new_status := 'diff';
        end if;

        insert into public.profile_compare_status (school_id, student_id, field_key, status)
        values (v_school, v_id, v_key, v_new_status)
        on conflict (student_id, field_key) do update set
          status = excluded.status,
          resolved_by = case when excluded.status = 'match' then null else public.profile_compare_status.resolved_by end,
          resolved_at = case when excluded.status = 'match' then null else public.profile_compare_status.resolved_at end;
      end loop;
    exception when others then
      v_err := v_err + 1;
      -- Pesan hanya dari kode SYNC_*; galat DB mentah dapat memuat nilai data siswa.
      v_issues := v_issues || jsonb_build_object(
        'row', v_i,
        'code', case when sqlerrm like 'SYNC_%' then split_part(sqlerrm, ':', 1) else sqlstate end,
        'message', case when sqlerrm like 'SYNC_%' then sqlerrm else 'Galat basis data (lihat kode)' end);
    end;
  end loop;

  -- 5) akumulasi hitungan run
  select coalesce(counts, '{}'::jsonb), coalesce(issues, '[]'::jsonb) into v_prev, v_final_status
    from public.dapodik_sync_runs where id = v_run;

  update public.dapodik_sync_runs r set
    counts = jsonb_build_object(
      'rows',      coalesce((r.counts ->> 'rows')::int, 0) + v_i,
      'inserted',  coalesce((r.counts ->> 'inserted')::int, 0) + v_ins,
      'updated',   coalesce((r.counts ->> 'updated')::int, 0) + v_upd,
      'unchanged', coalesce((r.counts ->> 'unchanged')::int, 0) + v_same,
      'errors',    coalesce((r.counts ->> 'errors')::int, 0) + v_err),
    issues = (select coalesce(jsonb_agg(x), '[]'::jsonb)
              from (select x from jsonb_array_elements(r.issues || v_issues) x limit 200) t)
  where r.id = v_run;

  -- 6) chunk terakhir: tandai yang tidak muncul (tanpa DELETE) dan tutup run
  if v_finalize then
    update public.dapodik_id_map set is_present = false
    where school_id = v_school and entity = 'student' and is_present
      and last_seen_run is distinct from v_run;
    get diagnostics v_absent = row_count;

    update public.dapodik_sync_runs r set
      status = case when coalesce((r.counts ->> 'errors')::int, 0) > 0
                    then 'completed_with_warnings' else 'completed' end,
      counts = r.counts || jsonb_build_object('absent', v_absent)
    where r.id = v_run;
  end if;

  return jsonb_build_object(
    'ok', true, 'run_id', v_run, 'finalized', v_finalize,
    'rows', v_i, 'inserted', v_ins, 'updated', v_upd, 'unchanged', v_same,
    'errors', v_err, 'absent', v_absent,
    'issues', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (select x from jsonb_array_elements(v_issues) x limit 50) t)
  );
end $$;

revoke all on function public.dapodik_sync_preview(jsonb, jsonb) from public;
grant execute on function public.dapodik_sync_preview(jsonb, jsonb) to authenticated, service_role;
revoke all on function public.dapodik_sync_apply(jsonb, jsonb) from public;
grant execute on function public.dapodik_sync_apply(jsonb, jsonb) to authenticated, service_role;
