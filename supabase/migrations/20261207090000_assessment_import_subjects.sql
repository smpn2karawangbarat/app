-- =============================================================================
-- 0037 — Impor Jadwal Mapel (Excel/CSV) per kegiatan penilaian
--   Menerima baris yang sudah diparse klien (mapel, waktu, soal, kunci),
--   memakai assessment_subject_save agar validasi & audit tetap konsisten.
--   Impor bersifat idempoten: jadwal dengan mapel+tingkat yang sama di-update.
-- =============================================================================

create or replace function public.assessment_import_subjects(
  p_event_id uuid,
  p_rows jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_row jsonb;
  v_i int := 0;
  v_total int;
  v_created int := 0;
  v_updated int := 0;
  v_errors int := 0;
  v_subject uuid;
  v_grade int;
  v_starts timestamptz;
  v_ends timestamptz;
  v_existing uuid;
  v_id uuid;
  v_results jsonb := '[]'::jsonb;
  v_subject_name text;
begin
  if not public.can_manage_assessment_event(p_event_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'PAYLOAD_ARRAY' using errcode = '22023';
  end if;

  v_total := jsonb_array_length(p_rows);

  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_i := v_i + 1;
    begin
      v_subject := nullif(v_row ->> 'subject_id', '')::uuid;
      v_grade := nullif(v_row ->> 'grade_level', '')::integer;
      v_starts := nullif(v_row ->> 'starts_at', '')::timestamptz;
      v_ends := nullif(v_row ->> 'ends_at', '')::timestamptz;

      if v_subject is null then
        raise exception 'MAPEL_TIDAK_DITEMUKAN (baris %)', v_i using errcode = 'P0002';
      end if;
      if not exists (
        select 1 from public.subjects
        where id = v_subject and school_id = v_school
      ) then
        raise exception 'MAPEL_TIDAK_DITEMUKAN (baris %)', v_i using errcode = 'P0002';
      end if;
      if v_starts is null or v_ends is null or v_ends <= v_starts then
        raise exception 'WAKTU_JADWAL_TIDAK_VALID (baris %)', v_i using errcode = '22023';
      end if;

      select name into v_subject_name from public.subjects where id = v_subject;

      select id into v_existing
      from public.assessment_subjects
      where event_id = p_event_id
        and subject_id = v_subject
        and coalesce(grade_level, 0) = coalesce(v_grade, 0)
      limit 1;

      v_id := public.assessment_subject_save(
        v_existing,
        jsonb_build_object(
          'event_id', p_event_id,
          'subject_id', v_subject,
          'grade_level', v_grade,
          'starts_at', v_starts,
          'ends_at', v_ends,
          'question_count', coalesce(nullif(v_row ->> 'question_count', '')::integer, 40),
          'per_page', coalesce(nullif(v_row ->> 'per_page', '')::integer, 10),
          'options_count', coalesce(nullif(v_row ->> 'options_count', '')::integer, 4),
          'max_score', coalesce(nullif(v_row ->> 'max_score', '')::numeric, 100),
          'allow_essay', coalesce((v_row ->> 'allow_essay')::boolean, false),
          'essay_prompt', nullif(trim(coalesce(v_row ->> 'essay_prompt', '')), ''),
          'answer_key', coalesce(v_row ->> 'answer_key', ''),
          'key_mode', coalesce(nullif(v_row ->> 'key_mode', ''), 'delimiter'),
          'is_active', true
        )
      );

      if v_existing is null then
        v_created := v_created + 1;
        v_results := v_results || jsonb_build_object(
          'row', v_i, 'status', 'created', 'id', v_id, 'subject_name', v_subject_name
        );
      else
        v_updated := v_updated + 1;
        v_results := v_results || jsonb_build_object(
          'row', v_i, 'status', 'updated', 'id', v_id, 'subject_name', v_subject_name
        );
      end if;
    exception when others then
      v_errors := v_errors + 1;
      v_results := v_results || jsonb_build_object(
        'row', v_i, 'status', 'error', 'message', sqlerrm
      );
    end;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'total', v_total,
    'created', v_created,
    'updated', v_updated,
    'errors', v_errors,
    'results', v_results
  );
end;
$$;
revoke all on function public.assessment_import_subjects(uuid, jsonb) from public;
grant execute on function public.assessment_import_subjects(uuid, jsonb) to authenticated;
