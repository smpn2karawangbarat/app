-- =============================================================================
-- 0008 — Import engine (apply + rollback)
-- Atomic per import. Dummy-safe. Tidak mengimpor kolom sensitif.
-- =============================================================================

-- --------------------------- JSON helpers ----------------------------------
create or replace function public.json_text(j jsonb, k text)
returns text language sql immutable as $$
  select case
    when v is null then null
    when lower(v) in ('nan', 'null', 'undefined') then null
    else v
  end
  from (select nullif(btrim(j ->> k), '') as v) x
$$;

create or replace function public.json_int(j jsonb, k text)
returns integer language sql immutable as $$
  select case
    when public.json_text(j, k) ~ '^-?\d+$' then (public.json_text(j, k))::integer
    else null end
$$;

create or replace function public.json_bool(j jsonb, k text)
returns boolean language sql immutable as $$
  select case
    when lower(coalesce(public.json_text(j, k), '')) in ('true','1','ya','yes','y','induk') then true
    when lower(coalesce(public.json_text(j, k), '')) in ('false','0','tidak','no','n','non induk') then false
    else null end
$$;

create or replace function public.json_date(j jsonb, k text)
returns date language sql immutable as $$
  select case
    when public.json_text(j, k) ~ '^\d{4}-\d{2}-\d{2}$'
    then (public.json_text(j, k))::date else null end
$$;

create or replace function public.normalize_gender(p text)
returns public.gender_type language sql immutable as $$
  select case
    when upper(btrim(coalesce(p,''))) in ('L','LAKI-LAKI','LAKI LAKI','M','MALE') then 'L'::public.gender_type
    when upper(btrim(coalesce(p,''))) in ('P','PEREMPUAN','F','FEMALE') then 'P'::public.gender_type
    else null end
$$;

-- --------------------------- backup helper --------------------------------
create or replace function public._imp_add(bucket text, tbl text, value jsonb, backup jsonb)
returns jsonb language sql immutable as $$
  select jsonb_set(
           jsonb_set(backup, array[bucket], coalesce(backup -> bucket, '{}'::jsonb), true),
           array[bucket, tbl],
           coalesce(backup -> bucket -> tbl, '[]'::jsonb) || value,
           true
         )
$$;

-- --------------------------- guard ----------------------------------------
create or replace function public._import_guard(p_school uuid, p_meta jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_role text := coalesce(auth.role(), '');
begin
  -- izin sistem / service role / superuser DB (untuk pengujian)
  if v_role = 'service_role'
     or session_user in ('postgres', 'supabase_admin')
     or coalesce(p_meta ->> 'allow_system', 'false') = 'true' then
    return;
  end if;

  if v_uid is null then
    raise exception 'IMPORT_UNAUTHORIZED: belum login';
  end if;

  if not exists (
    select 1 from public.users u
    where u.id = v_uid and u.school_id = p_school and u.is_active
  ) then
    raise exception 'IMPORT_UNAUTHORIZED: beda sekolah / tidak aktif';
  end if;

  if not public.is_admin() then
    raise exception 'IMPORT_FORBIDDEN: hanya SuperAdmin/Operator';
  end if;
end $$;

-- =============================================================================
-- IMPORT APPLY
-- p_entity : jenis entitas
-- p_rows   : array JSON baris yang sudah dimapping klien
-- p_meta   : { school_id?, file_name?, file_hash?, strategy? }
-- =============================================================================
create or replace function public.import_apply(
  p_entity public.import_entity,
  p_rows jsonb,
  p_meta jsonb default '{}'::jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school        uuid;
  v_actor         uuid := auth.uid();
  v_import_id     uuid;
  v_file_hash     text := nullif(p_meta ->> 'file_hash', '');
  v_file_name     text := p_meta ->> 'file_name';
  v_strategy      text := coalesce(nullif(p_meta ->> 'strategy', ''), 'upsert');
  v_total         int := coalesce(jsonb_array_length(p_rows), 0);
  v_ok            int := 0;
  v_upd           int := 0;
  v_skip          int := 0;
  v_err           int := 0;
  v_rev           int := 0;
  v_backup        jsonb := '{"before":{},"inserted":{},"updated":{}}'::jsonb;
  v_issues        jsonb := '[]'::jsonb;
  v_row           jsonb;
  v_i             int := 0;
  v_id            uuid;
  v_tmp           uuid;
  v_n             int;
  v_txt           text;
  v_txt2          text;
  v_name          text;
  v_norm          text;
  v_gender        public.gender_type;
  v_nuptk         text;
  v_nisd          text;
  v_code          text;
  v_ay_id         uuid;
  v_sem_id        uuid;
  v_class_id      uuid;
  v_subject_id    uuid;
  v_teacher_id    uuid;
  v_student_id    uuid;
  v_before        jsonb;
  v_ins           jsonb;
  v_up            jsonb;
  v_grade         int;
  v_parallel      text;
  v_report        jsonb;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'IMPORT_BAD_PAYLOAD: p_rows harus array JSON';
  end if;

  v_school := coalesce(
    public.current_school_id(),
    nullif(p_meta ->> 'school_id', '')::uuid
  );
  if v_school is null then
    raise exception 'IMPORT_NO_SCHOOL: school_id tidak diketahui';
  end if;

  perform public._import_guard(v_school, p_meta);

  -- Idempotensi: tolak file_hash yang sama hanya jika sudah sukses untuk entitas ini
  if v_file_hash is not null and exists (
    select 1 from public.dapodik_imports
    where school_id = v_school and entity = p_entity
      and file_hash = v_file_hash
      and status in ('completed', 'completed_with_warnings')
  ) then
    return jsonb_build_object(
      'ok', false, 'error', 'duplicate_file',
      'message', 'File dengan hash sama sudah pernah diimpor untuk entitas ini.'
    );
  end if;

  insert into public.dapodik_imports
    (school_id, entity, status, file_name, file_hash, row_count, strategy, created_by, summary)
  values
    (v_school, p_entity, 'validating', v_file_name, v_file_hash, v_total, v_strategy, v_actor,
     jsonb_build_object('started_at', now()))
  returning id into v_import_id;

  -- -------------------------------------------------------------------------
  -- Terapkan dalam sub-blok. Jika exception, sub-blok rollback, lalu kita
  -- menandai impor GAGAL tanpa kehilangan record riwayat.
  -- -------------------------------------------------------------------------
  begin
    for v_row in select value from jsonb_array_elements(p_rows) loop
      v_i := v_i + 1;

      if v_row is null or jsonb_typeof(v_row) <> 'object' then
        v_skip := v_skip + 1;
        v_issues := v_issues || jsonb_build_object('row', v_i, 'severity', 'warning', 'code', 'row_not_object', 'message', 'Baris bukan objek, dilewati.');
        continue;
      end if;

      -- =====================================================================
      -- SCHOOL
      -- =====================================================================
      if p_entity = 'school' then
        v_txt := public.json_text(v_row, 'npsn');
        v_name := public.json_text(v_row, 'name');
        if v_txt is null or v_name is null then
          raise exception 'IMPORT_CRITICAL:school npsn/name wajib (baris %)', v_i;
        end if;

        select id into v_id from public.schools where npsn = v_txt;
        if v_id is not null then
          select to_jsonb(s) into v_before from public.schools s where s.id = v_id;
          v_backup := public._imp_add('before', 'schools', v_before, v_backup);
          v_backup := public._imp_add('updated', 'schools', to_jsonb(v_id::text), v_backup);
          update public.schools set
            name = v_name,
            level = coalesce(public.json_text(v_row,'level'), level),
            status = coalesce(public.json_text(v_row,'status'), status),
            address = coalesce(public.json_text(v_row,'address'), address),
            kelurahan = coalesce(public.json_text(v_row,'kelurahan'), kelurahan),
            kecamatan = coalesce(public.json_text(v_row,'kecamatan'), kecamatan),
            kabupaten = coalesce(public.json_text(v_row,'kabupaten'), kabupaten),
            provinsi = coalesce(public.json_text(v_row,'provinsi'), provinsi),
            kode_pos = coalesce(public.json_text(v_row,'kode_pos'), kode_pos),
            phone = coalesce(public.json_text(v_row,'phone'), phone),
            email = coalesce(public.json_text(v_row,'email'), email)
          where id = v_id;
          v_upd := v_upd + 1;
        else
          insert into public.schools (npsn, name, level, status, address, kelurahan, kecamatan, kabupaten, provinsi, kode_pos, phone, email)
          values (
            v_txt, v_name,
            coalesce(public.json_text(v_row,'level'),'SMP'),
            coalesce(public.json_text(v_row,'status'),'Negeri'),
            public.json_text(v_row,'address'), public.json_text(v_row,'kelurahan'),
            public.json_text(v_row,'kecamatan'), public.json_text(v_row,'kabupaten'),
            public.json_text(v_row,'provinsi'), public.json_text(v_row,'kode_pos'),
            public.json_text(v_row,'phone'), public.json_text(v_row,'email')
          ) returning id into v_id;
          v_backup := public._imp_add('inserted', 'schools', to_jsonb(v_id::text), v_backup);
          v_ok := v_ok + 1;
        end if;

      -- =====================================================================
      -- ACADEMIC PERIOD (tahun pelajaran + semester)
      -- =====================================================================
      elsif p_entity = 'academic_period' then
        v_code := public.json_text(v_row, 'academic_year_code');
        v_txt  := public.json_text(v_row, 'semester_code');
        if v_code is null or v_txt is null then
          raise exception 'IMPORT_CRITICAL:academic_year_code/semester_code wajib (baris %)', v_i;
        end if;

        select id into v_ay_id from public.academic_years where school_id = v_school and code = v_code;
        if v_ay_id is null then
          insert into public.academic_years (school_id, code, name, start_date, end_date, is_active)
          values (v_school, v_code,
                  coalesce(public.json_text(v_row,'academic_year_name'), v_code),
                  public.json_date(v_row,'academic_year_start'),
                  public.json_date(v_row,'academic_year_end'), false)
          returning id into v_ay_id;
          v_backup := public._imp_add('inserted', 'academic_years', to_jsonb(v_ay_id::text), v_backup);
          v_ok := v_ok + 1;
        else
          select to_jsonb(x) into v_before from public.academic_years x where x.id = v_ay_id;
          v_backup := public._imp_add('before', 'academic_years', v_before, v_backup);
          v_backup := public._imp_add('updated', 'academic_years', to_jsonb(v_ay_id::text), v_backup);
          update public.academic_years set
            name = coalesce(public.json_text(v_row,'academic_year_name'), name)
          where id = v_ay_id;
          v_upd := v_upd + 1;
        end if;

        select id into v_sem_id from public.semesters where academic_year_id = v_ay_id and code = v_txt;
        if v_sem_id is null then
          insert into public.semesters (school_id, academic_year_id, code, semester_no, name, start_date, end_date, is_active)
          values (v_school, v_ay_id, v_txt,
                  coalesce(public.json_int(v_row,'semester_no'),
                           case when right(v_txt,1) = '2' then 2 else 1 end),
                  coalesce(public.json_text(v_row,'semester_name'),
                           case when right(v_txt,1) = '2' then 'Genap' else 'Ganjil' end),
                  public.json_date(v_row,'semester_start'),
                  public.json_date(v_row,'semester_end'), false)
          returning id into v_sem_id;
          v_backup := public._imp_add('inserted', 'semesters', to_jsonb(v_sem_id::text), v_backup);
          v_ok := v_ok + 1;
        else
          select to_jsonb(x) into v_before from public.semesters x where x.id = v_sem_id;
          v_backup := public._imp_add('before', 'semesters', v_before, v_backup);
          v_backup := public._imp_add('updated', 'semesters', to_jsonb(v_sem_id::text), v_backup);
          v_upd := v_upd + 1;
        end if;

        if public.json_bool(v_row,'is_active') then
          update public.semesters set is_active = false
          where school_id = v_school and id <> v_sem_id and is_active;
          update public.semesters set is_active = true where id = v_sem_id;
          update public.academic_years set is_active = false
          where school_id = v_school and id <> v_ay_id and is_active;
          update public.academic_years set is_active = true where id = v_ay_id;
        end if;

      -- =====================================================================
      -- TEACHER
      -- =====================================================================
      elsif p_entity = 'teacher' then
        v_name := public.json_text(v_row, 'full_name');
        if v_name is null then
          raise exception 'IMPORT_CRITICAL:teacher full_name wajib (baris %)', v_i;
        end if;
        v_norm := public.normalize_name(v_name);
        v_gender := public.normalize_gender(public.json_text(v_row,'gender'));
        v_nuptk := public.json_text(v_row,'nuptk');
        if v_nuptk is not null and v_nuptk !~ '^\d{16}$' then
          v_issues := v_issues || jsonb_build_object('row', v_i, 'severity','warning','code','nuptk_invalid','message','NUPTK bukan 16 digit, disimpan kosong.');
          v_nuptk := null;
        end if;

        v_id := null;
        if v_nuptk is not null then
          select id into v_id from public.teachers where school_id = v_school and nuptk = v_nuptk limit 1;
        end if;
        if v_id is null then
          select count(*), (array_agg(id))[1] into v_n, v_tmp
          from public.teachers
          where school_id = v_school and normalized_name = v_norm
            and (v_gender is null or gender = v_gender or gender is null);
          if v_n = 1 then
            v_id := v_tmp;
          elsif v_n > 1 then
            v_rev := v_rev + 1;
            v_issues := v_issues || jsonb_build_object('row', v_i, 'severity','review','code','teacher_ambiguous','message','Lebih dari satu guru cocok dengan nama; perlu review manual.');
            continue;
          end if;
        end if;

        if v_id is not null then
          select to_jsonb(x) into v_before from public.teachers x where x.id = v_id;
          v_backup := public._imp_add('before', 'teachers', v_before, v_backup);
          v_backup := public._imp_add('updated', 'teachers', to_jsonb(v_id::text), v_backup);
          update public.teachers set
            full_name = v_name,
            normalized_name = v_norm,
            gender = coalesce(v_gender, gender),
            nuptk = coalesce(v_nuptk, nuptk),
            nip = coalesce(public.json_text(v_row,'nip'), nip),
            employment_type = coalesce(public.json_text(v_row,'employment_type'), employment_type),
            ptk_type = coalesce(public.json_text(v_row,'ptk_type'), ptk_type),
            email = coalesce(public.json_text(v_row,'email'), email),
            needs_review = case when v_nuptk is null then true else needs_review end
          where id = v_id;
          v_upd := v_upd + 1;
        else
          insert into public.teachers (school_id, full_name, normalized_name, gender, nuptk, nip, employment_type, ptk_type, email, needs_review)
          values (v_school, v_name, v_norm, v_gender, v_nuptk,
                  public.json_text(v_row,'nip'), public.json_text(v_row,'employment_type'),
                  public.json_text(v_row,'ptk_type'), public.json_text(v_row,'email'),
                  v_nuptk is null)
          returning id into v_id;
          v_backup := public._imp_add('inserted', 'teachers', to_jsonb(v_id::text), v_backup);
          if v_nuptk is null then v_rev := v_rev + 1; end if;
          v_ok := v_ok + 1;
        end if;

      -- =====================================================================
      -- SUBJECT
      -- =====================================================================
      elsif p_entity = 'subject' then
        v_code := public.json_text(v_row, 'code');
        v_name := public.json_text(v_row, 'name');
        if v_code is null or v_name is null then
          raise exception 'IMPORT_CRITICAL:subject code/name wajib (baris %)', v_i;
        end if;
        select id into v_id from public.subjects where school_id = v_school and code = v_code;
        if v_id is not null then
          select to_jsonb(x) into v_before from public.subjects x where x.id = v_id;
          v_backup := public._imp_add('before','subjects', v_before, v_backup);
          v_backup := public._imp_add('updated','subjects', to_jsonb(v_id::text), v_backup);
          update public.subjects set name = v_name,
            curriculum = coalesce(public.json_text(v_row,'curriculum'), curriculum)
          where id = v_id;
          v_upd := v_upd + 1;
        else
          insert into public.subjects (school_id, code, name, curriculum)
          values (v_school, v_code, v_name, coalesce(public.json_text(v_row,'curriculum'),'Kurikulum SMP Merdeka'))
          returning id into v_id;
          v_backup := public._imp_add('inserted','subjects', to_jsonb(v_id::text), v_backup);
          v_ok := v_ok + 1;
        end if;

      -- =====================================================================
      -- CLASSROOM
      -- =====================================================================
      elsif p_entity = 'classroom' then
        v_code := public.json_text(v_row, 'academic_year_code');
        v_grade := public.json_int(v_row, 'grade_level');
        v_parallel := public.json_text(v_row, 'parallel');
        if v_code is null or v_grade is null or v_parallel is null then
          raise exception 'IMPORT_CRITICAL:classroom academic_year_code/grade_level/parallel wajib (baris %)', v_i;
        end if;
        select id into v_ay_id from public.academic_years where school_id = v_school and code = v_code;
        if v_ay_id is null then
          raise exception 'IMPORT_CRITICAL:tahun pelajaran % belum ada (baris %)', v_code, v_i;
        end if;
        v_name := coalesce(public.json_text(v_row,'name'), v_grade::text || '.' || v_parallel);

        select id into v_id from public.classrooms
        where academic_year_id = v_ay_id and grade_level = v_grade and parallel = v_parallel;
        if v_id is not null then
          select to_jsonb(x) into v_before from public.classrooms x where x.id = v_id;
          v_backup := public._imp_add('before','classrooms', v_before, v_backup);
          v_backup := public._imp_add('updated','classrooms', to_jsonb(v_id::text), v_backup);
          update public.classrooms set
            name = v_name,
            class_type = coalesce(public.json_text(v_row,'class_type'), class_type),
            curriculum = coalesce(public.json_text(v_row,'curriculum'), curriculum),
            student_count = coalesce(public.json_int(v_row,'student_count'), student_count)
          where id = v_id;
          v_upd := v_upd + 1;
        else
          insert into public.classrooms (school_id, academic_year_id, grade_level, parallel, name, class_type, curriculum, student_count)
          values (v_school, v_ay_id, v_grade, v_parallel, v_name,
                  coalesce(public.json_text(v_row,'class_type'),'Kelas'),
                  coalesce(public.json_text(v_row,'curriculum'),'Kurikulum SMP Merdeka'),
                  coalesce(public.json_int(v_row,'student_count'), 0))
          returning id into v_id;
          v_backup := public._imp_add('inserted','classrooms', to_jsonb(v_id::text), v_backup);
          v_ok := v_ok + 1;
        end if;

      -- =====================================================================
      -- STUDENT
      -- =====================================================================
      elsif p_entity = 'student' then
        v_name := public.json_text(v_row, 'full_name');
        v_nisd := public.json_text(v_row, 'nisd');
        if v_name is null or v_nisd is null then
          raise exception 'IMPORT_CRITICAL:student full_name/nisd wajib (baris %)', v_i;
        end if;
        v_norm := public.normalize_name(v_name);
        v_gender := public.normalize_gender(public.json_text(v_row,'gender'));

        select id into v_id from public.students where school_id = v_school and nisd = v_nisd;
        if v_id is not null then
          select to_jsonb(x) into v_before from public.students x where x.id = v_id;
          v_backup := public._imp_add('before','students', v_before, v_backup);
          v_backup := public._imp_add('updated','students', to_jsonb(v_id::text), v_backup);
          update public.students set
            full_name = v_name,
            normalized_name = v_norm,
            gender = coalesce(v_gender, gender),
            nisn = coalesce(public.json_text(v_row,'nisn'), nisn),
            birth_place = coalesce(public.json_text(v_row,'birth_place'), birth_place),
            birth_date = coalesce(public.json_date(v_row,'birth_date'), birth_date),
            religion = coalesce(public.json_text(v_row,'religion'), religion)
          where id = v_id;
          v_upd := v_upd + 1;
        else
          insert into public.students (school_id, full_name, normalized_name, gender, nisn, nisd, birth_place, birth_date, religion)
          values (v_school, v_name, v_norm, v_gender,
                  public.json_text(v_row,'nisn'), v_nisd,
                  public.json_text(v_row,'birth_place'), public.json_date(v_row,'birth_date'),
                  public.json_text(v_row,'religion'))
          returning id into v_id;
          v_backup := public._imp_add('inserted','students', to_jsonb(v_id::text), v_backup);
          v_ok := v_ok + 1;
        end if;

      -- =====================================================================
      -- CLASS MEMBERSHIP
      -- =====================================================================
      elsif p_entity = 'class_membership' then
        v_nisd := public.json_text(v_row, 'student_nisd');
        v_name := public.json_text(v_row, 'classroom_name');
        v_code := public.json_text(v_row, 'academic_year_code');
        if v_nisd is null or v_name is null or v_code is null then
          raise exception 'IMPORT_CRITICAL:class_membership student_nisd/classroom_name/academic_year_code wajib (baris %)', v_i;
        end if;
        select id into v_student_id from public.students where school_id = v_school and nisd = v_nisd;
        select id into v_ay_id from public.academic_years where school_id = v_school and code = v_code;
        select id into v_class_id from public.classrooms where academic_year_id = v_ay_id and name = v_name;
        if v_student_id is null or v_ay_id is null or v_class_id is null then
          raise exception 'IMPORT_CRITICAL:referensi class_membership tidak ditemukan (baris %)', v_i;
        end if;

        select id into v_id from public.class_memberships
        where student_id = v_student_id and classroom_id = v_class_id;
        if v_id is not null then
          select to_jsonb(x) into v_before from public.class_memberships x where x.id = v_id;
          v_backup := public._imp_add('before','class_memberships', v_before, v_backup);
          v_backup := public._imp_add('updated','class_memberships', to_jsonb(v_id::text), v_backup);
          update public.class_memberships set
            academic_year_id = v_ay_id,
            is_active = coalesce(public.json_bool(v_row,'is_active'), true),
            start_date = coalesce(public.json_date(v_row,'start_date'), start_date),
            end_date = public.json_date(v_row,'end_date')
          where id = v_id;
          v_upd := v_upd + 1;
        else
          insert into public.class_memberships (school_id, student_id, classroom_id, academic_year_id, start_date, end_date, is_active)
          values (v_school, v_student_id, v_class_id, v_ay_id,
                  public.json_date(v_row,'start_date'), public.json_date(v_row,'end_date'),
                  coalesce(public.json_bool(v_row,'is_active'), true))
          returning id into v_id;
          v_backup := public._imp_add('inserted','class_memberships', to_jsonb(v_id::text), v_backup);
          v_ok := v_ok + 1;
        end if;

      -- =====================================================================
      -- TEACHING ASSIGNMENT
      -- =====================================================================
      elsif p_entity = 'teaching_assignment' then
        v_code := public.json_text(v_row, 'semester_code');
        v_name := public.json_text(v_row, 'classroom_name');
        v_txt := public.json_text(v_row, 'subject_code');
        if v_code is null or v_name is null or v_txt is null then
          raise exception 'IMPORT_CRITICAL:teaching_assignment semester/classroom/subject wajib (baris %)', v_i;
        end if;

        select id into v_sem_id from public.semesters where school_id = v_school and code = v_code;
        if v_sem_id is null then
          raise exception 'IMPORT_CRITICAL:semester % belum ada (baris %)', v_code, v_i;
        end if;
        select academic_year_id into v_ay_id from public.semesters where id = v_sem_id;
        select id into v_class_id from public.classrooms where academic_year_id = v_ay_id and name = v_name;
        select id into v_subject_id from public.subjects where school_id = v_school and code = v_txt;

        if v_class_id is null then
          raise exception 'IMPORT_CRITICAL:rombel % belum ada (baris %)', v_name, v_i;
        end if;
        if v_subject_id is null then
          v_txt2 := public.json_text(v_row, 'subject_name');
          if v_txt2 is null then
            raise exception 'IMPORT_CRITICAL:mapel % belum ada (baris %)', v_txt, v_i;
          end if;
          insert into public.subjects (school_id, code, name)
          values (v_school, v_txt, v_txt2) returning id into v_subject_id;
          v_backup := public._imp_add('inserted','subjects', to_jsonb(v_subject_id::text), v_backup);
          v_ok := v_ok + 1;
        end if;

        -- Resolusi guru: NUPTK -> nama+gender -> nama unik -> buat baru (review)
        v_nuptk := public.json_text(v_row, 'teacher_nuptk');
        v_txt2 := public.json_text(v_row, 'teacher_name');
        v_gender := public.normalize_gender(public.json_text(v_row,'teacher_gender'));
        v_teacher_id := null;
        if v_nuptk is not null then
          select id into v_teacher_id from public.teachers where school_id = v_school and nuptk = v_nuptk limit 1;
        end if;
        if v_teacher_id is null and v_txt2 is not null then
          select count(*), (array_agg(id))[1] into v_n, v_tmp
          from public.teachers
          where school_id = v_school and normalized_name = public.normalize_name(v_txt2)
            and (v_gender is null or gender = v_gender or gender is null);
          if v_n = 1 then
            v_teacher_id := v_tmp;
          elsif v_n > 1 then
            v_rev := v_rev + 1;
            v_issues := v_issues || jsonb_build_object('row', v_i, 'severity','review','code','teacher_ambiguous','message','Guru ambigu: ' || v_txt2);
            continue;
          end if;
        end if;
        if v_teacher_id is null then
          if v_txt2 is null then
            raise exception 'IMPORT_CRITICAL:guru tanpa identitas (baris %)', v_i;
          end if;
          insert into public.teachers (school_id, full_name, normalized_name, gender, nuptk, employment_type, needs_review)
          values (v_school, v_txt2, public.normalize_name(v_txt2), v_gender, v_nuptk,
                  public.json_text(v_row,'employment_type'), true)
          returning id into v_teacher_id;
          v_backup := public._imp_add('inserted','teachers', to_jsonb(v_teacher_id::text), v_backup);
          v_rev := v_rev + 1;
          v_issues := v_issues || jsonb_build_object('row', v_i, 'severity','review','code','teacher_created','message','Guru dibuat dari pembelajaran, perlu review: ' || v_txt2);
        end if;

        -- Wali kelas: pastikan hanya satu Induk per semester+rombel
        if coalesce(public.json_bool(v_row,'is_homeroom'), false) then
          update public.teaching_assignments set is_homeroom = false
          where semester_id = v_sem_id and classroom_id = v_class_id and is_homeroom;
        end if;

        select id into v_id from public.teaching_assignments
        where semester_id = v_sem_id and classroom_id = v_class_id
          and subject_id = v_subject_id and teacher_id = v_teacher_id;
        if v_id is not null then
          select to_jsonb(x) into v_before from public.teaching_assignments x where x.id = v_id;
          v_backup := public._imp_add('before','teaching_assignments', v_before, v_backup);
          v_backup := public._imp_add('updated','teaching_assignments', to_jsonb(v_id::text), v_backup);
          update public.teaching_assignments set
            teacher_nuptk_raw = v_nuptk,
            teacher_name_raw = v_txt2,
            is_homeroom = coalesce(public.json_bool(v_row,'is_homeroom'), is_homeroom),
            jjm = coalesce(public.json_int(v_row,'jjm'), jjm),
            sk_number = coalesce(public.json_text(v_row,'sk_number'), sk_number),
            sk_date = coalesce(public.json_date(v_row,'sk_date'), sk_date),
            curriculum_status = coalesce(public.json_text(v_row,'curriculum_status'), curriculum_status)
          where id = v_id;
          v_upd := v_upd + 1;
        else
          insert into public.teaching_assignments
            (school_id, semester_id, classroom_id, subject_id, teacher_id,
             teacher_nuptk_raw, teacher_name_raw, is_homeroom, jjm, sk_number, sk_date, curriculum_status)
          values
            (v_school, v_sem_id, v_class_id, v_subject_id, v_teacher_id,
             v_nuptk, v_txt2,
             coalesce(public.json_bool(v_row,'is_homeroom'), false),
             coalesce(public.json_int(v_row,'jjm'), 0),
             public.json_text(v_row,'sk_number'), public.json_date(v_row,'sk_date'),
             public.json_text(v_row,'curriculum_status'))
          returning id into v_id;
          v_backup := public._imp_add('inserted','teaching_assignments', to_jsonb(v_id::text), v_backup);
          v_ok := v_ok + 1;
        end if;

      else
        raise exception 'IMPORT_UNSUPPORTED_ENTITY: %', p_entity;
      end if;
    end loop;

    -- Sukses
    update public.dapodik_imports set
      status = case when v_rev > 0 or v_skip > 0 then 'completed_with_warnings'::public.import_status
                    else 'completed'::public.import_status end,
      success_count = v_ok,
      update_count = v_upd,
      skip_count = v_skip,
      error_count = v_err,
      review_count = v_rev,
      backup = v_backup,
      summary = jsonb_build_object(
        'total', v_total, 'success', v_ok, 'update', v_upd,
        'skip', v_skip, 'error', v_err, 'review', v_rev,
        'issues', v_issues, 'finished_at', now()
      )
    where id = v_import_id;

  exception when others then
    -- Sub-blok rollback. Tandai impor gagal, simpan issue.
    update public.dapodik_imports set
      status = 'failed',
      error_count = greatest(v_err, 1),
      success_count = 0,
      update_count = 0,
      backup = '{}'::jsonb,
      summary = jsonb_build_object(
        'total', v_total, 'error', 1, 'issues', v_issues,
        'failure', sqlerrm, 'finished_at', now()
      )
    where id = v_import_id;

    insert into public.import_issues (import_id, severity, code, message)
    values (v_import_id, 'error', 'import_failed', sqlerrm);

    return jsonb_build_object(
      'ok', false, 'import_id', v_import_id, 'status', 'failed',
      'error', sqlerrm, 'total', v_total, 'issues', v_issues
    );
  end;

  -- Catat issue non-kritis
  if jsonb_array_length(v_issues) > 0 then
    insert into public.import_issues (import_id, row_number, severity, code, message)
    select v_import_id,
           coalesce((x ->> 'row')::int, null),
           coalesce(x ->> 'severity', 'warning'),
           coalesce(x ->> 'code', 'issue'),
           coalesce(x ->> 'message', '')
    from jsonb_array_elements(v_issues) x;
  end if;

  -- Audit
  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, new_values, metadata)
  values (v_school, v_actor, 'dapodik_imports', v_import_id::text, 'IMPORT',
          jsonb_build_object('entity', p_entity, 'status', 'completed', 'total', v_total),
          jsonb_build_object('file_name', v_file_name, 'file_hash', v_file_hash));

  v_report := jsonb_build_object(
    'ok', true,
    'import_id', v_import_id,
    'entity', p_entity,
    'status', case when v_rev > 0 or v_skip > 0 then 'completed_with_warnings' else 'completed' end,
    'total', v_total,
    'success', v_ok,
    'update', v_upd,
    'skip', v_skip,
    'error', v_err,
    'review', v_rev,
    'issues', v_issues
  );
  return v_report;
end $$;

revoke all on function public.import_apply(public.import_entity, jsonb, jsonb) from public;
grant execute on function public.import_apply(public.import_entity, jsonb, jsonb) to authenticated, service_role;
