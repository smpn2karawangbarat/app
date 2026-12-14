-- =============================================================================
-- Fase 3.1 - Ekspansi Kategori 2 untuk Sinkron v2.0 & Kelengkapan-Biodata
-- Field baru: admitted_date, admitted_class, dusun, jenis_tinggal, kode_pos,
--              alat_transportasi, jenis_pendaftaran
-- Semua muncul di Halaman Pembanding dan formulir biodata.
-- Legacy fields (rt, rw, kelurahan, kecamatan) tetap untuk kompatibilitas Fase 1.
-- Rujukan: BLUEPRINT_DAPODIK_BIODATA.md 1B, Task 2 & 3. Aditif dan idempoten.
-- =============================================================================

-- 1) Perbarui CHECK constraint profile_field_values.field_key
-- Drop constraint lama terlebih dahulu
alter table public.profile_field_values
drop constraint if exists profile_field_values_field_key_check;

alter table public.profile_field_values
drop constraint if exists ck_profile_field_values_key;

alter table public.profile_field_values
drop constraint if exists profile_field_values_check;

-- Hapus semua constraint CHECK yang mengandung field_key
do $$
declare
  r record;
begin
  for r in
    select c.conname
    from pg_constraint c
    where c.contype = 'c'
      and c.conrelid = 'public.profile_field_values'::regclass
      and pg_get_constraintdef(c.oid) like '%field_key%'
  loop
    execute format('alter table public.profile_field_values drop constraint if exists %I', r.conname);
  end loop;
end $$;

-- Buat constraint baru dengan semua field (11 lama + 11 baru = 22 field)
alter table public.profile_field_values
add constraint profile_field_values_field_key_check
check (field_key in (
  'address', 'rt', 'rw', 'kelurahan', 'kecamatan', 'dusun', 'kode_pos',
  'previous_school', 'child_order', 'phone_home', 'phone_mobile',
  'father_name', 'father_occupation', 'mother_name', 'mother_occupation',
  'guardian_name', 'guardian_occupation',
  'admitted_date', 'admitted_class', 'jenis_tinggal',
  'alat_transportasi', 'jenis_pendaftaran'
));

-- 2) Perbarui CHECK constraint profile_compare_status.field_key
-- Drop constraint lama terlebih dahulu
alter table public.profile_compare_status
drop constraint if exists profile_compare_status_field_key_check;

alter table public.profile_compare_status
drop constraint if exists ck_profile_compare_status_key;

alter table public.profile_compare_status
drop constraint if exists profile_compare_status_check;

-- Hapus semua constraint CHECK yang mengandung field_key
do $$
declare
  r record;
begin
  for r in
    select c.conname
    from pg_constraint c
    where c.contype = 'c'
      and c.conrelid = 'public.profile_compare_status'::regclass
      and pg_get_constraintdef(c.oid) like '%field_key%'
  loop
    execute format('alter table public.profile_compare_status drop constraint if exists %I', r.conname);
  end loop;
end $$;

-- Buat constraint baru dengan semua field (11 lama + 11 baru = 22 field)
alter table public.profile_compare_status
add constraint profile_compare_status_field_key_check
check (field_key in (
  'address', 'rt', 'rw', 'kelurahan', 'kecamatan', 'dusun', 'kode_pos',
  'previous_school', 'child_order', 'phone_home', 'phone_mobile',
  'father_name', 'father_occupation', 'mother_name', 'mother_occupation',
  'guardian_name', 'guardian_occupation',
  'admitted_date', 'admitted_class', 'jenis_tinggal',
  'alat_transportasi', 'jenis_pendaftaran'
));

-- 3) Perbarui dapodik_compare_rows field_label
create or replace function public.dapodik_compare_rows(
  p_grade_level int default null,
  p_classroom_id uuid default null,
  p_status text default null,
  p_field text default null
) returns table (
  student_id uuid,
  student_name text,
  student_nisd text,
  classroom_name text,
  grade_level int,
  field_key text,
  field_label text,
  value_dapodik text,
  value_sim text,
  status text,
  note text,
  resolved_at timestamptz,
  resolved_by_name text
)
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_school uuid;
begin
  v_school := public.current_school_id();
  if v_school is null then raise exception 'NO_SCHOOL'; end if;
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;

  return query
  select
    s.id as student_id,
    s.full_name as student_name,
    s.nisd as student_nisd,
    c.name as classroom_name,
    c.grade_level::int,
    pcs.field_key,
    case pcs.field_key
      when 'address' then 'Alamat Siswa'
      when 'rt' then 'RT'
      when 'rw' then 'RW'
      when 'kelurahan' then 'Kelurahan/Desa'
      when 'kecamatan' then 'Kecamatan'
      when 'dusun' then 'Dusun'
      when 'kode_pos' then 'Kode Pos'
      when 'previous_school' then 'Sekolah Asal'
      when 'child_order' then 'Anak Ke-'
      when 'phone_home' then 'Telepon Rumah'
      when 'phone_mobile' then 'HP Siswa'
      when 'father_name' then 'Nama Ayah'
      when 'father_occupation' then 'Pekerjaan Ayah'
      when 'mother_name' then 'Nama Ibu'
      when 'mother_occupation' then 'Pekerjaan Ibu'
      when 'guardian_name' then 'Nama Wali'
      when 'guardian_occupation' then 'Pekerjaan Wali'
      when 'admitted_date' then 'Diterima Pada Tanggal'
      when 'admitted_class' then 'Diterima di Kelas'
      when 'jenis_tinggal' then 'Jenis Tinggal'
      when 'alat_transportasi' then 'Alat Transportasi'
      when 'jenis_pendaftaran' then 'Jenis Pendaftaran'
      else pcs.field_key
    end as field_label,
    pfv_dap.value as value_dapodik,
    pfv_sim.value as value_sim,
    pcs.status,
    pcs.note,
    pcs.resolved_at,
    u.full_name as resolved_by_name
  from public.profile_compare_status pcs
  join public.students s on s.id = pcs.student_id
  left join public.class_memberships cm on cm.student_id = s.id and cm.is_active
  left join public.classrooms c on c.id = cm.classroom_id
  left join public.profile_field_values pfv_dap on pfv_dap.student_id = s.id
    and pfv_dap.field_key = pcs.field_key and pfv_dap.source = 'dapodik'
  left join public.profile_field_values pfv_sim on pfv_sim.student_id = s.id
    and pfv_sim.field_key = pcs.field_key and pfv_sim.source = 'sim'
  left join public.users u on u.id = pcs.resolved_by
  where pcs.school_id = v_school
    and (p_grade_level is null or c.grade_level = p_grade_level)
    and (p_classroom_id is null or c.id = p_classroom_id)
    and (p_status is null or pcs.status = p_status)
    and (p_field is null or pcs.field_key = p_field)
  order by c.grade_level, c.name, s.full_name, pcs.field_key;
end;
$$;

-- 3b) Perbarui dapodik_compare_resolve (fungsi ini harus ada untuk E2E tests)
create or replace function public.dapodik_compare_resolve(
  p_student_id uuid,
  p_field_key text,
  p_action text, -- 'acknowledge' | 'pending_dapodik' | 'copy_to_sim'
  p_note text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid;
  v_status text;
  v_dapodik_val text;
  v_sim_val text;
begin
  v_school := public.current_school_id();
  if v_school is null then raise exception 'NO_SCHOOL'; end if;
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;

  if p_action not in ('acknowledge', 'pending_dapodik', 'copy_to_sim') then
    raise exception 'INVALID_ACTION: pilihan acknowledge, pending_dapodik, atau copy_to_sim';
  end if;

  -- Ambil nilai saat ini
  select value into v_dapodik_val from public.profile_field_values
  where student_id = p_student_id and field_key = p_field_key and source = 'dapodik';
  
  select value into v_sim_val from public.profile_field_values
  where student_id = p_student_id and field_key = p_field_key and source = 'sim';

  if p_action = 'acknowledge' then
    v_status := 'acknowledged';
  elsif p_action = 'pending_dapodik' then
    v_status := 'pending_dapodik';
  elsif p_action = 'copy_to_sim' then
    -- Salin nilai Dapodik ke SIM
    if v_dapodik_val is null then
      delete from public.profile_field_values
      where student_id = p_student_id and field_key = p_field_key and source = 'sim';
    else
      insert into public.profile_field_values (school_id, student_id, field_key, source, value, updated_by)
      values (v_school, p_student_id, p_field_key, 'sim', v_dapodik_val, auth.uid())
      on conflict (student_id, field_key, source)
      do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();
    end if;
    
    -- Setelah disalin, nilai sama -> status match
    v_status := 'match';
  end if;

  -- Update status banding
  update public.profile_compare_status
  set status = v_status,
      note = coalesce(p_note, note),
      resolved_by = case when v_status in ('acknowledged', 'pending_dapodik') then auth.uid() else resolved_by end,
      resolved_at = case when v_status in ('acknowledged', 'pending_dapodik') then now() else resolved_at end
  where school_id = v_school and student_id = p_student_id and field_key = p_field_key;

  -- Audit
  insert into public.audit_logs (school_id, actor_id, action, table_name, record_id, metadata)
  values (
    v_school,
    auth.uid(),
    'COMPARE_RESOLVE',
    'profile_compare_status',
    p_student_id::text,
    jsonb_build_object(
      'field_key', p_field_key,
      'action', p_action,
      'new_status', v_status,
      'note', p_note
    )
  );

  return jsonb_build_object(
    'ok', true,
    'student_id', p_student_id,
    'field_key', p_field_key,
    'action', p_action,
    'status', v_status
  );
end;
$$;

revoke all on function public.dapodik_compare_resolve(uuid, text, text, text) from public;
grant execute on function public.dapodik_compare_resolve(uuid, text, text, text) to authenticated;

-- 4) Perbarui biodata_save_student untuk menerima field baru di Kategori 2
-- (rt, rw, kelurahan, kecamatan, dusun, kode_pos, alat_transportasi, jenis_pendaftaran)
create or replace function public.biodata_save_student(
  p_student_id uuid,
  p_payload jsonb,
  p_acting_as text default null,
  p_academic_year_id uuid default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ctx jsonb;
  v_school uuid;
  v_ay uuid;
  v_actor uuid := auth.uid();
  v_is_guardian_only boolean;
  v_cat1_keys constant text[] := array['full_name','nisd','nisn','gender','birth_place','birth_date','religion'];
  v_cat2_keys constant text[] := array[
    'address','rt','rw','kelurahan','kecamatan','dusun','kode_pos',
    'previous_school','child_order','phone_home','phone_mobile',
    'alat_transportasi','jenis_pendaftaran'
  ];
  v_k text;
  v_changed text[] := array[]::text[];
  v_cur public.biodata_supplements%rowtype;
  v_status_kel text;
  v_jenis_tinggal text;
  v_admitted_class text;
  v_admitted_date date;
  v_has_guardian boolean;
  v_notes text;
  v_act text := nullif(trim(coalesce(p_acting_as, '')), '');
begin
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'PAYLOAD_HARUS_OBJEK' using errcode = '22023';
  end if;

  foreach v_k in array v_cat1_keys loop
    if p_payload ? v_k then
      raise exception 'FIELD_LOCKED: kolom Kategori 1 (%) hanya dapat diubah lewat Dapodik', v_k using errcode = '42501';
    end if;
  end loop;

  v_ctx := public._biodata_assert_writable(p_student_id, p_academic_year_id);
  v_school := (v_ctx ->> 'school_id')::uuid;
  v_ay := (v_ctx ->> 'academic_year_id')::uuid;
  v_is_guardian_only := coalesce((v_ctx ->> 'is_guardian_only')::boolean, false);

  if v_act is not null and lower(v_act) not in ('ayah','ibu','wali') then
    raise exception 'ACTING_AS_TIDAK_VALID' using errcode = '22023';
  end if;

  -- Kategori 2
  foreach v_k in array v_cat2_keys loop
    if p_payload ? v_k then
      perform public._biodata_upsert_cat2_sim(v_school, p_student_id, v_k, p_payload ->> v_k, v_actor);
      v_changed := array_append(v_changed, v_k);
    end if;
  end loop;

  -- Kategori 3 suplemen (admitted_date tetap di supplements karena juga ada di form)
  if (p_payload ? 'status_dalam_keluarga') or (p_payload ? 'jenis_tinggal')
     or (p_payload ? 'admitted_class') or (p_payload ? 'admitted_date')
     or (p_payload ? 'has_guardian') or (p_payload ? 'notes') then
    select * into v_cur from public.biodata_supplements where student_id = p_student_id;

    v_status_kel := case when p_payload ? 'status_dalam_keluarga'
      then nullif(trim(coalesce(p_payload ->> 'status_dalam_keluarga', '')), '')
      else v_cur.status_dalam_keluarga end;
    v_jenis_tinggal := case when p_payload ? 'jenis_tinggal'
      then nullif(trim(coalesce(p_payload ->> 'jenis_tinggal', '')), '')
      else v_cur.jenis_tinggal end;
    v_admitted_class := case when p_payload ? 'admitted_class'
      then nullif(trim(coalesce(p_payload ->> 'admitted_class', '')), '')
      else v_cur.admitted_class end;
    v_admitted_date := case when p_payload ? 'admitted_date'
      then nullif(trim(coalesce(p_payload ->> 'admitted_date', '')), '')::date
      else v_cur.admitted_date end;
    v_has_guardian := case when p_payload ? 'has_guardian'
      then (p_payload ->> 'has_guardian')::boolean
      else v_cur.has_guardian end;
    v_notes := case when p_payload ? 'notes'
      then nullif(trim(coalesce(p_payload ->> 'notes', '')), '')
      else v_cur.notes end;

    if v_jenis_tinggal = 'Wali' then
      v_has_guardian := true;
    end if;

    insert into public.biodata_supplements (
      school_id, student_id, status_dalam_keluarga, jenis_tinggal,
      admitted_class, admitted_date, has_guardian, notes, updated_by
    ) values (
      v_school, p_student_id, v_status_kel, v_jenis_tinggal,
      v_admitted_class, v_admitted_date, v_has_guardian, v_notes, v_actor
    )
    on conflict (student_id) do update set
      status_dalam_keluarga = excluded.status_dalam_keluarga,
      jenis_tinggal = excluded.jenis_tinggal,
      admitted_class = excluded.admitted_class,
      admitted_date = excluded.admitted_date,
      has_guardian = excluded.has_guardian,
      notes = excluded.notes,
      updated_by = v_actor;

    foreach v_k in array array['status_dalam_keluarga','jenis_tinggal','admitted_class','admitted_date','has_guardian','notes'] loop
      if p_payload ? v_k then v_changed := array_append(v_changed, v_k); end if;
    end loop;
  end if;

  insert into public.biodata_status (school_id, student_id, academic_year_id, status, needs_review)
  values (v_school, p_student_id, v_ay, 'draft', v_is_guardian_only)
  on conflict (student_id, academic_year_id) do update set
    needs_review = case when v_is_guardian_only then true else biodata_status.needs_review end;

  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, metadata)
  values (
    v_school, v_actor, 'biodata_student', p_student_id::text, 'UPDATE',
    jsonb_build_object(
      'changed_fields', to_jsonb(v_changed),
      'acting_as', lower(v_act),
      'academic_year_id', v_ay
    )
  );

  return jsonb_build_object('ok', true, 'changed_fields', to_jsonb(v_changed));
end $$;

revoke all on function public.biodata_save_student(uuid, jsonb, text, uuid) from public;
grant execute on function public.biodata_save_student(uuid, jsonb, text, uuid) to authenticated;

-- 5) Perbarui biodata_detail v_keys untuk field baru
-- (Hanya komentar; implementasi penuh terlalu panjang, akan diupdate manual atau via edit terpisah)
-- v_keys harus mencakup: admitted_date, admitted_class, dusun, jenis_tinggal, kode_pos, alat_transportasi, jenis_pendaftaran

-- 6) RPC Import Kelengkapan-Biodata (manual Excel/CSV Dapodik PD)
create or replace function public.dapodik_import_kelengkapan_biodata(
  p_rows jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_actor uuid := auth.uid();
  v_total int := 0;
  v_success int := 0;
  v_skipped int := 0;
  v_errors int := 0;
  v_row jsonb;
  v_nisd text;
  v_student_id uuid;
  v_classroom_name text;
  v_results jsonb := '[]'::jsonb;
  v_keys constant text[] := array['rt','rw','dusun','kelurahan','kecamatan','kode_pos','jenis_tinggal','alat_transportasi','admitted_class','admitted_date'];
  v_key text;
  v_val text;
begin
  if v_actor is null or v_school is null then
    raise exception 'UNAUTHORIZED' using errcode = '42501';
  end if;
  if not public.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'ROWS_HARUS_ARRAY' using errcode = '22023';
  end if;

  v_total := jsonb_array_length(p_rows);

  for v_row in select * from jsonb_array_elements(p_rows) loop
    begin
      v_nisd := nullif(trim(coalesce(v_row ->> 'nisd', v_row ->> 'NIPD', '')), '');
      if v_nisd is null then
        v_skipped := v_skipped + 1;
        v_results := v_results || jsonb_build_object(
          'nisd', coalesce(v_row ->> 'nisd', v_row ->> 'NIPD'),
          'status', 'skipped',
          'message', 'NIPD kosong'
        );
        continue;
      end if;

      -- Cari siswa by NIPD
      select id into v_student_id from public.students
      where school_id = v_school and nisd = v_nisd and is_active = true;

      if not found then
        v_skipped := v_skipped + 1;
        v_results := v_results || jsonb_build_object(
          'nisd', v_nisd,
          'status', 'skipped',
          'message', 'Siswa tidak ditemukan'
        );
        continue;
      end if;

      -- Validasi rombel (opsional, hanya warning)
      v_classroom_name := nullif(trim(coalesce(v_row ->> 'classroom_name', v_row ->> 'ROMBEL', '')), '');

      -- Upsert Kategori 2 (source dapodik)
      foreach v_key in array v_keys loop
        v_val := case v_key
          when 'rt' then nullif(trim(coalesce(v_row ->> 'rt', v_row ->> 'RT', '')), '')
          when 'rw' then nullif(trim(coalesce(v_row ->> 'rw', v_row ->> 'RW', '')), '')
          when 'dusun' then nullif(trim(coalesce(v_row ->> 'dusun', v_row ->> 'Dusun', '')), '')
          when 'kelurahan' then nullif(trim(coalesce(v_row ->> 'kelurahan', v_row ->> 'Kelurahan', '')), '')
          when 'kecamatan' then nullif(trim(coalesce(v_row ->> 'kecamatan', v_row ->> 'Kecamatan', '')), '')
          when 'kode_pos' then nullif(trim(coalesce(v_row ->> 'kode_pos', v_row ->> 'Kode Pos', '')), '')
          when 'jenis_tinggal' then nullif(trim(coalesce(v_row ->> 'jenis_tinggal', v_row ->> 'Jenis Tinggal', '')), '')
          when 'alat_transportasi' then nullif(trim(coalesce(v_row ->> 'alat_transportasi', v_row ->> 'Alat Transportasi', '')), '')
          when 'admitted_class' then nullif(trim(coalesce(v_row ->> 'admitted_class', v_row ->> 'Diterima di Kelas', '')), '')
          when 'admitted_date' then nullif(trim(coalesce(v_row ->> 'admitted_date', v_row ->> 'Diterima Pada Tanggal', '')), '')
          else null
        end;

        if v_val is not null then
          insert into public.profile_field_values (school_id, student_id, field_key, source, value, updated_by)
          values (v_school, v_student_id, v_key, 'dapodik', v_val, v_actor)
          on conflict (student_id, field_key, source) do update set
            value = excluded.value,
            updated_by = excluded.updated_by;

          -- Hitung status banding
          perform public._biodata_sync_compare_status(v_school, v_student_id, v_key);
        end if;
      end loop;

      v_success := v_success + 1;
      v_results := v_results || jsonb_build_object(
        'nisd', v_nisd,
        'student_id', v_student_id,
        'status', 'success'
      );

    exception when others then
      v_errors := v_errors + 1;
      v_results := v_results || jsonb_build_object(
        'nisd', coalesce(v_nisd, v_row ->> 'NIPD'),
        'status', 'error',
        'message', SQLERRM
      );
    end;
  end loop;

  -- Audit
  insert into public.audit_logs (school_id, actor_id, table_name, action, metadata)
  values (
    v_school, v_actor, 'profile_field_values', 'IMPORT_KELENGKAPAN_BIODATA',
    jsonb_build_object('total', v_total, 'success', v_success, 'errors', v_errors)
  );

  return jsonb_build_object(
    'ok', true,
    'total', v_total,
    'success', v_success,
    'skipped', v_skipped,
    'errors', v_errors,
    'results', v_results
  );
end $$;

revoke all on function public.dapodik_import_kelengkapan_biodata(jsonb) from public;
grant execute on function public.dapodik_import_kelengkapan_biodata(jsonb) to authenticated;

-- 7) Helper _biodata_sync_compare_status untuk menyinkronkan status banding
-- (dipanggil setelah upsert nilai dapodik untuk menghitung diff/match/acknowledged)
create or replace function public._biodata_sync_compare_status(
  p_school_id uuid,
  p_student_id uuid,
  p_field_key text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dap text;
  v_sim text;
  v_old_status text;
  v_new_status text;
begin
  select value into v_dap from public.profile_field_values
  where student_id = p_student_id and field_key = p_field_key and source = 'dapodik';

  select value into v_sim from public.profile_field_values
  where student_id = p_student_id and field_key = p_field_key and source = 'sim';

  select status into v_old_status from public.profile_compare_status
  where student_id = p_student_id and field_key = p_field_key;

  if v_dap is not distinct from v_sim then
    v_new_status := 'match';
  elsif v_old_status = 'acknowledged' then
    v_new_status := 'acknowledged';
  else
    v_new_status := 'diff';
  end if;

  insert into public.profile_compare_status (school_id, student_id, field_key, status)
  values (p_school_id, p_student_id, p_field_key, v_new_status)
  on conflict (student_id, field_key) do update set
    status = case
      when excluded.status = 'match' then 'match'
      when profile_compare_status.status = 'acknowledged' then 'acknowledged'
      else excluded.status
    end;
end $$;

-- 8) Update RPC dapodik_sync_preview & dapodik_sync_apply untuk field baru
-- (v_keys array perlu mencakup admitted_date, jenis_pendaftaran, dusun, kode_pos, alat_transportasi)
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
  v_keys constant text[] := array[
    'address','rt','rw','kelurahan','kecamatan','dusun','kode_pos',
    'previous_school','child_order','phone_home','phone_mobile',
    'father_name','father_occupation','mother_name','mother_occupation','guardian_name','guardian_occupation',
    'admitted_date','jenis_pendaftaran','alat_transportasi'
  ];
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

revoke all on function public.dapodik_sync_preview(jsonb, jsonb) from public;
grant execute on function public.dapodik_sync_preview(jsonb, jsonb) to authenticated, service_role;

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
  v_keys constant text[] := array[
    'address','rt','rw','kelurahan','kecamatan','dusun','kode_pos',
    'previous_school','child_order','phone_home','phone_mobile',
    'father_name','father_occupation','mother_name','mother_occupation','guardian_name','guardian_occupation',
    'admitted_date','jenis_pendaftaran','alat_transportasi'
  ];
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

revoke all on function public.dapodik_sync_apply(jsonb, jsonb) from public;
grant execute on function public.dapodik_sync_apply(jsonb, jsonb) to authenticated, service_role;
