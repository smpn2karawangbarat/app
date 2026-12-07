-- =============================================================================
-- 0040 — Pertahankan KKM saat jadwal disimpan tanpa field kkm
--   Impor jadwal lama tidak mengirim "kkm"; jangan menghapus KKM yang sudah ada.
-- =============================================================================

create or replace function public.assessment_subject_save(
  p_id uuid,
  p_payload jsonb
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_id uuid;
  v_event uuid := nullif(p_payload->>'event_id', '')::uuid;
  v_subject uuid := nullif(p_payload->>'subject_id', '')::uuid;
  v_grade integer := nullif(p_payload->>'grade_level', '')::integer;
  v_starts timestamptz := nullif(p_payload->>'starts_at', '')::timestamptz;
  v_ends timestamptz := nullif(p_payload->>'ends_at', '')::timestamptz;
  v_question integer := coalesce(nullif(p_payload->>'question_count', '')::integer, 40);
  v_per_page integer := coalesce(nullif(p_payload->>'per_page', '')::integer, 10);
  v_options integer := coalesce(nullif(p_payload->>'options_count', '')::integer, 4);
  v_max numeric := coalesce(nullif(p_payload->>'max_score', '')::numeric, 100);
  v_has_kkm boolean := p_payload ? 'kkm';
  v_kkm numeric := case
    when p_payload ? 'kkm' then nullif(p_payload->>'kkm', '')::numeric
    else null
  end;
  v_key_mode text := lower(coalesce(p_payload->>'key_mode', 'delimiter'));
  v_key text := coalesce(p_payload->>'answer_key', '');
  v_survey jsonb := case
    when p_payload ? 'survey_schema' and jsonb_typeof(p_payload->'survey_schema') <> 'null'
      then p_payload->'survey_schema'
    else null
  end;
begin
  if not public.can_manage_assessment_event(v_event) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if not exists (select 1 from public.assessment_events where id = v_event and school_id = v_school) then
    raise exception 'KEGIATAN_TIDAK_DITEMUKAN' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.subjects where id = v_subject and school_id = v_school) then
    raise exception 'MAPEL_TIDAK_DITEMUKAN' using errcode = 'P0002';
  end if;
  if v_starts is null or v_ends is null or v_ends <= v_starts then
    raise exception 'WAKTU_JADWAL_TIDAK_VALID' using errcode = '22023';
  end if;
  if v_question < 1 or v_question > 200 then
    raise exception 'JUMLAH_SOAL_TIDAK_VALID' using errcode = '22023';
  end if;
  if v_per_page < 1 or v_per_page > 100 then
    raise exception 'SOAL_PER_HALAMAN_TIDAK_VALID' using errcode = '22023';
  end if;
  if v_options < 2 or v_options > 10 then
    raise exception 'JUMLAH_PILIHAN_TIDAK_VALID' using errcode = '22023';
  end if;
  if v_max <= 0 then
    raise exception 'SKOR_MAKSIMAL_TIDAK_VALID' using errcode = '22023';
  end if;
  if v_has_kkm and v_kkm is not null and (v_kkm < 0 or v_kkm > 100) then
    raise exception 'KKM_TIDAK_VALID' using errcode = '22023';
  end if;
  if v_key_mode not in ('delimiter', 'string') then
    raise exception 'MODE_KUNCI_TIDAK_VALID' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.assessment_subjects
      (school_id, event_id, subject_id, grade_level, starts_at, ends_at,
       question_count, per_page, options_count, max_score, kkm, allow_essay,
       essay_prompt, survey_schema, is_active)
    values
      (v_school, v_event, v_subject, v_grade, v_starts, v_ends,
       v_question, v_per_page, v_options, v_max, v_kkm,
       coalesce((p_payload->>'allow_essay')::boolean, false),
       nullif(trim(coalesce(p_payload->>'essay_prompt', '')), ''),
       v_survey,
       coalesce((p_payload->>'is_active')::boolean, true))
    returning id into v_id;
  else
    if not exists (
      select 1 from public.assessment_subjects
      where id = p_id and event_id = v_event and school_id = v_school
    ) then
      raise exception 'JADWAL_TIDAK_DITEMUKAN' using errcode = 'P0002';
    end if;
    update public.assessment_subjects
    set event_id = v_event,
        subject_id = v_subject,
        grade_level = v_grade,
        starts_at = v_starts,
        ends_at = v_ends,
        question_count = v_question,
        per_page = v_per_page,
        options_count = v_options,
        max_score = v_max,
        kkm = case when v_has_kkm then v_kkm else kkm end,
        allow_essay = coalesce((p_payload->>'allow_essay')::boolean, false),
        essay_prompt = nullif(trim(coalesce(p_payload->>'essay_prompt', '')), ''),
        survey_schema = v_survey,
        is_active = coalesce((p_payload->>'is_active')::boolean, true),
        updated_at = now()
    where id = p_id and school_id = v_school
    returning id into v_id;
  end if;

  insert into public.assessment_answer_keys
    (assessment_subject_id, school_id, key_mode, answer_key)
  values (v_id, v_school, v_key_mode, trim(v_key))
  on conflict (assessment_subject_id) do update
  set key_mode = excluded.key_mode,
      answer_key = excluded.answer_key,
      updated_at = now();

  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, new_values, metadata)
  values (
    v_school, auth.uid(), 'assessment_subjects', v_id::text,
    case when p_id is null then 'CREATE_ASSESSMENT_SUBJECT' else 'UPDATE_ASSESSMENT_SUBJECT' end,
    jsonb_build_object('event_id', v_event, 'subject_id', v_subject, 'question_count', v_question, 'kkm', v_kkm),
    jsonb_build_object('source', 'assessment_subject_save')
  );

  return v_id;
end;
$$;
revoke all on function public.assessment_subject_save(uuid, jsonb) from public;
grant execute on function public.assessment_subject_save(uuid, jsonb) to authenticated;
