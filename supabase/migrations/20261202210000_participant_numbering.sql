-- =============================================================================
-- 0029 — Format No. Peserta: YY-GGGG-KKK-T
--   YY   = 2 digit tahun pelajaran (2026 -> 26)
--   GGGG = urutan semua peserta (4 digit)
--   KKK  = urutan peserta dalam kelas (3 digit)
--   T    = tingkat/grade (1 digit)
-- Contoh: 26-0001-001-7
-- =============================================================================

create or replace function public.assessment_generate_participants(
  p_event_id uuid,
  p_prefix text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_event public.assessment_events%rowtype;
  v_year2 text;
  v_global integer;
  v_class_seq integer;
  v_grade integer;
  v_no text;
  v_inserted integer := 0;
  v_room uuid;
  v_student record;
begin
  if not public.can_manage_assessment_event(p_event_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select * into v_event
  from public.assessment_events
  where id = p_event_id and school_id = v_school;
  if not found then
    raise exception 'KEGIATAN_TIDAK_DITEMUKAN' using errcode = 'P0002';
  end if;

  select to_char(ay.start_date, 'YY') into v_year2
  from public.academic_years ay where ay.id = v_event.academic_year_id;
  v_year2 := coalesce(v_year2, to_char(now(), 'YY'));

  for v_student in
    select
      s.id as student_id,
      cm.classroom_id as classroom_id,
      cl.room_id as room_id,
      cl.grade_level as grade_level
    from public.students s
    left join lateral (
      select m.classroom_id
      from public.class_memberships m
      join public.classrooms c on c.id = m.classroom_id
      where m.student_id = s.id
        and m.is_active
        and c.academic_year_id = v_event.academic_year_id
      order by c.name
      limit 1
    ) cm on true
    left join public.classrooms cl on cl.id = cm.classroom_id
    where s.school_id = v_school
      and s.is_active
      and (
        v_event.scope = 'SEKOLAH'
        or cm.classroom_id = v_event.classroom_id
      )
    order by cl.name nulls last, s.full_name, s.id
  loop
    if not exists (
      select 1 from public.assessment_participants
      where event_id = p_event_id and student_id = v_student.student_id
    ) then
      v_room := coalesce(
        v_student.room_id,
        (select room_id from public.classrooms where id = v_event.classroom_id)
      );
      v_global := (
        select count(*) from public.assessment_participants where event_id = p_event_id
      ) + 1;
      loop
        v_class_seq := (
          select count(*)
          from public.assessment_participants p2
          left join lateral (
            select c2.id
            from public.class_memberships m2
            join public.classrooms c2 on c2.id = m2.classroom_id
            where m2.student_id = p2.student_id
              and m2.is_active
              and c2.academic_year_id = v_event.academic_year_id
            order by c2.name
            limit 1
          ) c2 on true
          where p2.event_id = p_event_id
            and c2.id is not distinct from v_student.classroom_id
        ) + 1;
        v_grade := coalesce(v_student.grade_level, 0);
        v_no := v_year2 || '-' || lpad(v_global::text, 4, '0') || '-'
          || lpad(v_class_seq::text, 3, '0') || '-' || v_grade::text;
        exit when not exists (
          select 1 from public.assessment_participants
          where event_id = p_event_id and participant_no = v_no
        );
        v_global := v_global + 1;
      end loop;

      insert into public.assessment_participants
        (school_id, event_id, student_id, participant_no, room_id)
      values
        (v_school, p_event_id, v_student.student_id, v_no, v_room);
      v_inserted := v_inserted + 1;
    end if;
  end loop;

  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, new_values, metadata)
  values (
    v_school, auth.uid(), 'assessment_participants', p_event_id::text, 'GENERATE_PARTICIPANTS',
    jsonb_build_object('inserted', v_inserted, 'format', 'YY-GGGG-KKK-T'),
    jsonb_build_object('source', 'assessment_generate_participants')
  );

  return jsonb_build_object(
    'ok', true,
    'inserted', v_inserted,
    'total', (select count(*) from public.assessment_participants where event_id = p_event_id),
    'format', 'YY-GGGG-KKK-T'
  );
end;
$$;
revoke all on function public.assessment_generate_participants(uuid, text) from public;
grant execute on function public.assessment_generate_participants(uuid, text) to authenticated;

-- Format ulang nomor peserta yang sudah ada (mis. event lama dengan prefix).
create or replace function public.assessment_renumber_participants(p_event_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_event public.assessment_events%rowtype;
  v_year2 text;
  v_global integer := 0;
  v_class_seq integer;
  v_class_key text;
  v_class_seq_map jsonb := '{}'::jsonb;
  v_grade integer;
  v_no text;
  v_rec record;
  v_count integer := 0;
begin
  if not public.can_manage_assessment_event(p_event_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select * into v_event
  from public.assessment_events
  where id = p_event_id and school_id = v_school;
  if not found then
    raise exception 'KEGIATAN_TIDAK_DITEMUKAN' using errcode = 'P0002';
  end if;
  if exists (
    select 1 from public.assessment_answers
    where event_id = p_event_id and status <> 'draft'
  ) then
    raise exception 'SUDAH_ADA_JAWABAN_TIDAK_BISA_DINOMORI_ULANG' using errcode = '22023';
  end if;

  select to_char(ay.start_date, 'YY') into v_year2
  from public.academic_years ay where ay.id = v_event.academic_year_id;
  v_year2 := coalesce(v_year2, to_char(now(), 'YY'));

  update public.assessment_participants
  set participant_no = null, updated_at = now()
  where event_id = p_event_id;

  for v_rec in
    select
      p.id as participant_id,
      p.student_id,
      c.id as classroom_id,
      c.grade_level
    from public.assessment_participants p
    join public.students s on s.id = p.student_id
    left join lateral (
      select cl.id, cl.name, cl.grade_level
      from public.class_memberships m
      join public.classrooms cl on cl.id = m.classroom_id
      where m.student_id = p.student_id
        and m.is_active
        and cl.academic_year_id = v_event.academic_year_id
      order by cl.name
      limit 1
    ) c on true
    where p.event_id = p_event_id
    order by c.name nulls last, s.full_name, p.id
  loop
    v_global := v_global + 1;
    v_class_key := coalesce(v_rec.classroom_id::text, 'none');
    v_class_seq := coalesce((v_class_seq_map ->> v_class_key)::integer, 0) + 1;
    v_class_seq_map := jsonb_set(
      v_class_seq_map, array[v_class_key], to_jsonb(v_class_seq), true
    );
    v_grade := coalesce(v_rec.grade_level, 0);
    v_no := v_year2 || '-' || lpad(v_global::text, 4, '0') || '-'
      || lpad(v_class_seq::text, 3, '0') || '-' || v_grade::text;
    update public.assessment_participants
    set participant_no = v_no, updated_at = now()
    where id = v_rec.participant_id;
    v_count := v_count + 1;
  end loop;

  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, new_values, metadata)
  values (
    v_school, auth.uid(), 'assessment_participants', p_event_id::text, 'RENUMBER_PARTICIPANTS',
    jsonb_build_object('count', v_count, 'format', 'YY-GGGG-KKK-T'),
    jsonb_build_object('source', 'assessment_renumber_participants')
  );

  return jsonb_build_object('ok', true, 'renumbered', v_count, 'format', 'YY-GGGG-KKK-T');
end;
$$;
revoke all on function public.assessment_renumber_participants(uuid) from public;
grant execute on function public.assessment_renumber_participants(uuid) to authenticated;
