-- =============================================================================
-- 0049 — Impor LJO: terima token E sebagai jawaban kosong (pilihan A-D)
--   E hanya diterima untuk mapel 4 pilihan; dihitung salah dan diberi
--   peringatan "jawaban kosong diisi E". Selain E, validasi tetap.
--   Kolom standar: Timestamp, Email Address, Score, Nama Lengkap, Nomor Peserta,
--   Kelas, Email_Belajar, Mata Pelajaran, Mulai, Jawaban, HP yg digunakan,
--   Selesai.
--   * Validasi + pencocokan peserta & mapel di server.
--   * Deteksi duplikat sumber, jawaban yang sudah ada, nama/kelas beda.
--   * Hitung ulang skor dari kunci resmi; bila kunci belum ada, pakai Score
--     dari sheet dan tandai peringatan.
--   * Mode pratinjau (dry run) dan mode impor.
-- =============================================================================

create or replace function public.assessment_ljo_parse_ts(p_text text)
returns timestamptz
language plpgsql
immutable
set search_path = public
as $$
declare
  v text := trim(coalesce(p_text, ''));
begin
  if v = '' then return null; end if;
  -- Nilai dengan zona waktu eksplisit (Z / +07:00) dipakai apa adanya.
  if v ~ '(Z|[+-][0-9]{2}:?[0-9]{2})$' then
    begin return v::timestamptz; exception when others then null; end;
  end if;
  -- Nilai tanpa zona waktu: perlakukan sebagai Asia/Jakarta (WIB).
  begin return (v::timestamp) at time zone 'Asia/Jakarta'; exception when others then null; end;
  begin return (to_timestamp(v, 'YYYY-MM-DD HH24:MI:SS')::timestamp) at time zone 'Asia/Jakarta'; exception when others then null; end;
  begin return (to_timestamp(v, 'YYYY-MM-DD HH24:MI')::timestamp) at time zone 'Asia/Jakarta'; exception when others then null; end;
  begin return (to_timestamp(v, 'MM/DD/YYYY HH24:MI:SS')::timestamp) at time zone 'Asia/Jakarta'; exception when others then null; end;
  begin return (to_timestamp(v, 'DD/MM/YYYY HH24:MI:SS')::timestamp) at time zone 'Asia/Jakarta'; exception when others then null; end;
  begin return (to_timestamp(v, 'MM/DD/YYYY HH24:MI')::timestamp) at time zone 'Asia/Jakarta'; exception when others then null; end;
  begin return (to_timestamp(v, 'DD/MM/YYYY HH24:MI')::timestamp) at time zone 'Asia/Jakarta'; exception when others then null; end;
  begin return (to_timestamp(v, 'DD-MM-YYYY HH24:MI:SS')::timestamp) at time zone 'Asia/Jakarta'; exception when others then null; end;
  begin return (to_timestamp(v, 'MM/DD/YYYY HH12:MI:SS AM')::timestamp) at time zone 'Asia/Jakarta'; exception when others then null; end;
  return null;
end;
$$;
revoke all on function public.assessment_ljo_parse_ts(text) from public;
grant execute on function public.assessment_ljo_parse_ts(text) to authenticated;

create or replace function public.assessment_import_ljo_results(
  p_event_id uuid,
  p_rows jsonb,
  p_options jsonb default '{}'::jsonb,
  p_dry_run boolean default true
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event public.assessment_events%rowtype;
  v_row jsonb;
  v_row_no int := 0;
  v_i int := 0;
  v_total int := 0;
  v_overwrite boolean := coalesce((p_options ->> 'overwrite_existing')::boolean, false);
  v_results jsonb := '[]'::jsonb;
  v_seen jsonb := '{}'::jsonb;
  v_seen_key text;
  v_p record;
  v_subject record;
  v_existing record;
  v_p_found boolean := false;
  v_subject_found boolean := false;
  v_existing_found boolean := false;
  v_match_count int;
  v_np text;
  v_name text;
  v_class text;
  v_email text;
  v_subject_name text;
  v_answer_text text;
  v_device text;
  v_score_text text;
  v_timestamp_text text;
  v_started_text text;
  v_submitted_text text;
  v_grade int;
  v_alnum text;
  v_canonical text;
  v_tokens text[];
  v_token text;
  v_q int;  v_answers jsonb;
  v_correct int;
  v_score numeric;
  v_sheet_score numeric;
  v_key_ready boolean;
  v_score_source text;
  v_started timestamptz;
  v_submitted timestamptz;
  v_messages text[];
  v_status text;
  v_action text;
  v_out_np text;
  v_out_name text;
  v_out_class text;
  v_out_subject text;
  v_key text;
  v_count_valid int := 0;
  v_count_warning int := 0;
  v_count_error int := 0;
  v_count_existing int := 0;
  v_count_duplicate int := 0;
  v_count_importable int := 0;
  v_count_skipped int := 0;
  v_count_imported int := 0;
  v_count_updated int := 0;
  v_count_score_computed int := 0;
  v_count_score_sheet int := 0;
  v_count_score_mismatch int := 0;
begin
  if not public.can_manage_assessment_event(p_event_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  select * into v_event
  from public.assessment_events
  where id = p_event_id and school_id = public.current_school_id();
  if not found then
    raise exception 'KEGIATAN_TIDAK_DITEMUKAN' using errcode = 'P0002';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'PAYLOAD_ARRAY' using errcode = '22023';
  end if;
  v_total := jsonb_array_length(p_rows);
  if v_total = 0 then
    raise exception 'TIDAK_ADA_BARIS' using errcode = '22023';
  end if;
  if v_total > 5000 then
    raise exception 'BARIS_TERLALU_BANYAK' using errcode = '22023';
  end if;

  -- Peserta + kelas + email (untuk fallback pencocokan).
  drop table if exists pg_temp.tmp_ljo_participants;
  create temp table tmp_ljo_participants on commit drop as
  select
    p.id as participant_id,
    p.student_id,
    p.school_id,
    p.participant_no,
    st.full_name,
    st.nisd,
    st.nisn,
    st.religion,
    st.normalized_name,
    c.id as classroom_id,
    c.name as classroom_name,
    c.grade_level,
    lower(coalesce(u.email, sle.email)) as email
  from public.assessment_participants p
  join public.students st on st.id = p.student_id
  left join public.users u on u.id = st.user_id
  left join lateral (
    select sle.email
    from public.student_learning_emails sle
    where sle.student_id = st.id and sle.is_active
    order by sle.email
    limit 1
  ) sle on true
  left join lateral (
    select cl.id, cl.name, cl.grade_level
    from public.class_memberships cm
    join public.classrooms cl on cl.id = cm.classroom_id
    where cm.student_id = st.id
      and cm.is_active
      and cl.academic_year_id = v_event.academic_year_id
    order by cl.name
    limit 1
  ) c on true
  where p.event_id = p_event_id and p.is_active;

  create index on tmp_ljo_participants (upper(participant_no));
  create index on tmp_ljo_participants (email);
  create index on tmp_ljo_participants (normalized_name);

  -- Mapel terjadwal + kunci (array).
  drop table if exists pg_temp.tmp_ljo_subjects;
  create temp table tmp_ljo_subjects on commit drop as
  select
    s.id,
    s.grade_level,
    s.question_count,
    s.per_page,
    s.options_count,
    s.max_score,
    s.kkm,
    s.allow_essay,
    sub.code,
    sub.name,
    sub.religion,
    regexp_replace(lower(sub.name), '[^a-z0-9]', '', 'g') as alnum,
    case
      when k.key_mode = 'string'
        then regexp_split_to_array(regexp_replace(coalesce(k.answer_key, ''), '\s', '', 'g'), '')
      else regexp_split_to_array(trim(coalesce(k.answer_key, '')), '\s*[,;/\s]+\s*')
    end as key_arr
  from public.assessment_subjects s
  join public.subjects sub on sub.id = s.subject_id
  left join public.assessment_answer_keys k on k.assessment_subject_id = s.id
  where s.event_id = p_event_id and s.is_active;

  create index on tmp_ljo_subjects (grade_level, alnum);

  -- Jawaban yang sudah ada (untuk deteksi konflik).
  drop table if exists pg_temp.tmp_ljo_existing;
  create temp table tmp_ljo_existing on commit drop as
  select
    assessment_subject_id,
    student_id,
    status,
    score,
    correct_count,
    started_at,
    submitted_at
  from public.assessment_answers
  where event_id = p_event_id;

  create unique index on tmp_ljo_existing (assessment_subject_id, student_id);

  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_row_no := v_row_no + 1;
    v_messages := '{}';
    v_status := 'valid';
    v_action := 'import';
    v_p := null;
    v_subject := null;
    v_existing := null;
    v_p_found := false;
    v_subject_found := false;
    v_existing_found := false;
    v_np := trim(coalesce(v_row ->> 'participant_no', ''));
    v_name := trim(coalesce(v_row ->> 'name', ''));
    v_class := trim(coalesce(v_row ->> 'class', ''));
    v_email := lower(trim(coalesce(v_row ->> 'email', v_row ->> 'email_learning', '')));
    v_subject_name := trim(coalesce(v_row ->> 'subject', ''));
    v_answer_text := trim(coalesce(v_row ->> 'answers', ''));
    v_device := nullif(trim(coalesce(v_row ->> 'device', '')), '');
    v_score_text := trim(coalesce(v_row ->> 'score', ''));
    v_timestamp_text := trim(coalesce(v_row ->> 'timestamp', ''));
    v_started_text := trim(coalesce(v_row ->> 'started', ''));
    v_submitted_text := trim(coalesce(v_row ->> 'submitted', ''));
    v_out_np := v_np;
    v_out_name := v_name;
    v_out_class := v_class;
    v_out_subject := v_subject_name;
    v_started := public.assessment_ljo_parse_ts(v_started_text);
    v_submitted := public.assessment_ljo_parse_ts(coalesce(nullif(v_submitted_text, ''), v_timestamp_text));
    if v_started is null then
      v_started := public.assessment_ljo_parse_ts(v_timestamp_text);
    end if;
    if v_started is null and (v_started_text <> '' or v_timestamp_text <> '') then
      v_messages := array_append(v_messages, 'Waktu mulai tidak terbaca');
    end if;
    if v_submitted is null then
      v_submitted := coalesce(v_started, now());
      if v_submitted_text <> '' or v_timestamp_text <> '' then
        v_messages := array_append(v_messages, 'Waktu selesai tidak terbaca; memakai waktu import');
      end if;
    end if;

    -- Peserta: No. Peserta, lalu email, lalu nama.
    select * into v_p
    from tmp_ljo_participants
    where upper(participant_no) = upper(v_np)
    limit 1;
    v_p_found := found;
    v_seen_key := '';
    if not v_p_found then
      if v_email <> '' then
        select count(*) into v_match_count from tmp_ljo_participants where email = v_email;
        if v_match_count > 1 then
          v_messages := array_append(v_messages, 'Email cocok ke lebih dari satu peserta');
          v_status := 'error';
          v_action := 'skip';
        elsif v_match_count = 1 then
          select * into v_p from tmp_ljo_participants where email = v_email limit 1;
          v_p_found := true;
          v_messages := array_append(v_messages, 'Peserta dicocokkan lewat email');
        end if;
      end if;
      if v_status <> 'error' and not v_p_found and v_name <> '' then
        select count(*) into v_match_count from tmp_ljo_participants where normalized_name = public.normalize_name(v_name);
        if v_match_count > 1 then
          v_messages := array_append(v_messages, 'Nama cocok ke lebih dari satu peserta');
          v_status := 'error';
          v_action := 'skip';
        elsif v_match_count = 1 then
          select * into v_p from tmp_ljo_participants where normalized_name = public.normalize_name(v_name) limit 1;
          v_p_found := true;
          v_messages := array_append(v_messages, 'Peserta dicocokkan lewat nama');
        end if;
      end if;
      if not v_p_found and v_status <> 'error' then
        v_messages := array_append(v_messages, 'Peserta tidak ditemukan');
        v_status := 'error';
        v_action := 'skip';
      end if;
    end if;

    if v_p_found then
      v_out_np := v_p.participant_no;
      v_out_name := v_p.full_name;
      v_out_class := v_p.classroom_name;
      if v_np <> '' and upper(v_p.participant_no) <> upper(v_np) then
        v_messages := array_append(v_messages, 'No. Peserta form beda: ' || v_np);
      end if;
      if v_name <> '' and public.normalize_name(v_name) <> v_p.normalized_name then
        v_messages := array_append(v_messages, 'Nama form beda: ' || v_name);
      end if;
      if v_class <> '' and lower(trim(v_class)) <> lower(coalesce(v_p.classroom_name, '')) then
        v_messages := array_append(v_messages, 'Kelas form beda: ' || v_class);
      end if;
      v_grade := v_p.grade_level;
      if v_grade is null and v_class ~ '(\d)' then
        v_grade := substring(v_class from '(\d)')::int;
      end if;
    end if;

    -- Mapel (alias nama LJO alternatif).
    if v_subject_name = '' then
      v_messages := array_append(v_messages, 'Mata Pelajaran kosong');
      v_status := 'error';
      v_action := 'skip';
    end if;
    if v_status <> 'error' then
      v_alnum := regexp_replace(lower(v_subject_name), '[^a-z0-9]', '', 'g');
      v_canonical := case
        when v_alnum = 'pai' or v_alnum like '%agamaislam%' then 'pendidikanagamaislamdanbudipekerti'
        when v_alnum = 'pps' or v_alnum like '%pancasila%' then 'pendidikanpancasila'
        when v_alnum = 'bin' or v_alnum like '%indonesia%' then 'bahasaindonesia'
        when v_alnum = 'sbp' or v_alnum like '%seni%' or v_alnum like '%prakarya%' then 'senibudayadanprakarya'
        when v_alnum = 'ipa' or v_alnum like '%pengetahuanalam%' then 'ilmupengetahuanalamipa'
        when v_alnum = 'sun' or v_alnum like '%sunda%' or v_alnum like '%bahasadaerah%' then 'muatanlokalbahasadaerah'
        when v_alnum = 'ips' or v_alnum like '%pengetahuansosial%' then 'ilmupengetahuansosialips'
        when v_alnum = 'ing' or v_alnum like '%inggris%' then 'bahasainggris'
        when v_alnum in ('pjk', 'pjok') or v_alnum like '%jasmani%' then 'pendidikanjasmaniolahragadankesehatan'
        when v_alnum = 'mtk' or v_alnum like '%matematika%' then 'matematikaumum'
        when v_alnum = 'inf' or v_alnum like '%informatika%' then 'informatika'
        else v_alnum
      end;
      select * into v_subject
      from tmp_ljo_subjects
      where (grade_level is null or grade_level = v_grade)
        and (alnum = v_canonical or alnum = v_alnum or alnum like '%' || v_canonical || '%')
        and (
          religion is null
          or trim(religion) = ''
          or public.normalize_religion(v_p.religion) = religion
        )
      order by (alnum = v_canonical) desc, (alnum = v_alnum) desc, grade_level nulls last
      limit 1;
      v_subject_found := found;
      if v_subject_found then
        v_out_subject := v_subject.name;
      end if;
      if not v_subject_found then
        v_messages := array_append(v_messages, 'Mapel tidak dijadwalkan: ' || v_subject_name);
        v_status := 'error';
        v_action := 'skip';
      end if;
    end if;

    -- Jawaban.
    v_answers := '{}'::jsonb;
    v_correct := 0;
    v_score := null;
    v_sheet_score := null;
    v_key_ready := false;
    v_score_source := null;
    if v_status <> 'error' then
      if v_answer_text = '' then
        v_messages := array_append(v_messages, 'Jawaban kosong');
        v_status := 'error';
        v_action := 'skip';
      else
        v_tokens := regexp_split_to_array(v_answer_text, '\s*[|,;/\s]+\s*');
        if coalesce(array_length(v_tokens, 1), 0) < v_subject.question_count then
          v_messages := array_append(v_messages,
            'Jawaban tidak lengkap: ' || coalesce(array_length(v_tokens, 1), 0) || '/' || v_subject.question_count);
          v_status := 'error';
          v_action := 'skip';
        else
          if array_length(v_tokens, 1) > v_subject.question_count then
            v_messages := array_append(v_messages, 'Jawaban lebih dari jumlah soal; kelebihan diabaikan');
          end if;
          for v_q in 1..v_subject.question_count loop
            v_token := upper(trim(coalesce(v_tokens[v_q], '')));
            if v_token = ''
               or length(v_token) <> 1
               or (v_token <> 'E' and (
                    ascii(v_token) < 65
                    or ascii(v_token) >= 65 + v_subject.options_count
                  ))
            then
              if v_token = 'E' and v_subject.options_count = 4 then
                v_messages := array_append(v_messages,
                  'Jawaban kosong diisi E pada nomor ' || v_q || '; dianggap salah');
              else
                v_messages := array_append(v_messages, 'Pilihan jawaban tidak valid pada nomor ' || v_q);
                v_status := 'error';
                v_action := 'skip';
                exit;
              end if;
            end if;
            v_answers := v_answers || jsonb_build_object(v_q::text, v_token);
          end loop;
        end if;
      end if;
    end if;

    -- Skor dari kunci resmi; fallback ke Score sheet bila kunci belum lengkap.
    if v_status <> 'error' then
      if v_score_text <> '' then
        begin
          v_sheet_score := replace(v_score_text, ',', '.')::numeric;
        exception when others then
          v_messages := array_append(v_messages, 'Score sheet bukan angka: ' || v_score_text);
        end;
      end if;
      v_key_ready := coalesce(array_length(v_subject.key_arr, 1), 0) >= v_subject.question_count;
      if v_key_ready then
        for v_q in 1..v_subject.question_count loop
          v_key := upper(trim(coalesce(v_subject.key_arr[v_q], '')));
          v_token := upper(trim(coalesce(v_answers ->> v_q::text, '')));
          if v_key = '-' then
            v_correct := v_correct + 1;
          elsif v_key <> '' and v_token = v_key then
            v_correct := v_correct + 1;
          end if;
        end loop;
        v_score := round((v_correct::numeric / v_subject.question_count::numeric) * v_subject.max_score, 2);
        v_score_source := 'computed';
        v_count_score_computed := v_count_score_computed + 1;
        if v_sheet_score is not null and abs(v_score - v_sheet_score) > 0.01 then
          v_count_score_mismatch := v_count_score_mismatch + 1;
          v_messages := array_append(v_messages,
            'Skor sheet ' || v_sheet_score || '; dihitung ' || v_score);
        end if;
      elsif v_sheet_score is not null then
        v_score := v_sheet_score;
        v_score_source := 'sheet';
        v_count_score_sheet := v_count_score_sheet + 1;
        v_messages := array_append(v_messages, 'Kunci belum lengkap; memakai Score sheet');
      else
        v_score_source := 'none';
        v_messages := array_append(v_messages, 'Kunci belum lengkap dan Score sheet kosong; nilai kosong');
      end if;
    end if;

    -- Jawaban yang sudah ada.
    if v_status <> 'error' and v_subject_found then
      select * into v_existing
      from tmp_ljo_existing
      where assessment_subject_id = v_subject.id and student_id = v_p.student_id;
      v_existing_found := found;
      if v_existing_found then
        v_count_existing := v_count_existing + 1;
        if v_existing.status = 'submitted' and not v_overwrite then
          v_messages := array_append(v_messages, 'Sudah ada jawaban terkirim');
          v_status := 'existing';
          v_action := 'skip';
        elsif not v_overwrite then
          v_messages := array_append(v_messages, 'Sudah ada draft; tidak ditimpa');
          v_status := 'existing';
          v_action := 'skip';
        else
          v_messages := array_append(v_messages, 'Menimpa jawaban yang sudah ada');
        end if;
      end if;
    end if;

    -- Duplikat dalam sumber.
    if v_status <> 'error' and v_p_found and v_subject_found then
      v_seen_key := v_subject.id::text || '|' || v_p.student_id::text;
      if v_seen ? v_seen_key then
        v_messages := array_append(v_messages, 'Duplikat dengan baris ' || (v_seen ->> v_seen_key));
        v_status := 'duplicate';
        v_action := 'skip';
        v_count_duplicate := v_count_duplicate + 1;
      else
        v_seen := jsonb_set(v_seen, array[v_seen_key], to_jsonb(v_row_no), true);
      end if;
    end if;

    if v_status = 'error' then
      v_count_error := v_count_error + 1;
      v_action := 'skip';
    elsif v_status = 'existing' then
      v_action := 'skip';
    elsif v_status = 'duplicate' then
      v_action := 'skip';
    elsif v_status = 'warning' or (v_status = 'valid' and v_messages <> '{}') then
      v_status := 'warning';
      v_count_warning := v_count_warning + 1;
    else
      v_status := 'valid';
      v_count_valid := v_count_valid + 1;
    end if;

    if v_action = 'import' then
      v_count_importable := v_count_importable + 1;
    else
      v_count_skipped := v_count_skipped + 1;
    end if;

    if not p_dry_run and v_action = 'import' then
      insert into public.assessment_answers
        (school_id, event_id, assessment_subject_id, student_id,
         answers, survey_answers, correct_count, score, status,
         started_at, submitted_at)
      values
        (v_event.school_id, p_event_id, v_subject.id, v_p.student_id,
         v_answers,
         jsonb_strip_nulls(jsonb_build_object(
           'ljo_hp', v_device,
           'import_source', 'ljo_alt',
           'ljo_email', nullif(v_email, ''),
           'ljo_subject', v_subject_name
         )),
         v_correct, v_score, 'submitted',
         coalesce(v_started, v_submitted, now()),
         coalesce(v_submitted, now()))
      on conflict (assessment_subject_id, student_id) do update
      set answers = excluded.answers,
          survey_answers = coalesce(public.assessment_answers.survey_answers, '{}'::jsonb)
                            || excluded.survey_answers,
          correct_count = excluded.correct_count,
          score = excluded.score,
          status = 'submitted',
          started_at = coalesce(excluded.started_at, public.assessment_answers.started_at),
          submitted_at = excluded.submitted_at,
          updated_at = now();

      if v_existing_found then
        v_count_updated := v_count_updated + 1;
      else
        v_count_imported := v_count_imported + 1;
      end if;
    end if;

    v_results := v_results || jsonb_build_object(
      'row_no', v_row_no,
      'status', v_status,
      'action', v_action,
      'message', array_to_string(v_messages, '; '),
      'participant_no', v_out_np,
      'name', v_out_name,
      'class', v_out_class,
      'subject', v_out_subject,
      'score', v_score,
      'correct_count', v_correct,
      'score_sheet', v_sheet_score,
      'score_source', v_score_source,
      'answers_count', case when v_answers is null then 0 else
        (select count(*) from jsonb_object_keys(v_answers)) end
    );
  end loop;

  if not p_dry_run then
    insert into public.audit_logs
      (school_id, actor_id, table_name, record_id, action, new_values, metadata)
    values
      (v_event.school_id, auth.uid(), 'assessment_answers', p_event_id::text,
       'IMPORT_LJO_RESULTS',
       jsonb_build_object(
         'imported', v_count_imported,
         'updated', v_count_updated,
         'skipped', v_count_skipped,
         'errors', v_count_error
       ),
       jsonb_build_object(
         'source', coalesce(p_options ->> 'source', 'ljo_alt'),
         'overwrite_existing', v_overwrite
       ));
  end if;

  return jsonb_build_object(
    'ok', true,
    'dry_run', p_dry_run,
    'total', v_total,
    'valid', v_count_valid,
    'warning', v_count_warning,
    'error', v_count_error,
    'existing', v_count_existing,
    'duplicate', v_count_duplicate,
    'importable', v_count_importable,
    'skipped', v_count_skipped,
    'imported', v_count_imported,
    'updated', v_count_updated,
    'score_computed', v_count_score_computed,
    'score_sheet_used', v_count_score_sheet,
    'score_mismatch', v_count_score_mismatch,
    'rows', v_results
  );
end;
$$;
revoke all on function public.assessment_import_ljo_results(uuid, jsonb, jsonb, boolean) from public;
grant execute on function public.assessment_import_ljo_results(uuid, jsonb, jsonb, boolean) to authenticated;
