-- =============================================================================
-- 0030 — Generate ruang/meja/kursi + impor nomor peserta lengkap
--   * p_use_classroom_room: ruang peserta = ruang Rombel siswa
--   * p_seat_mode: none | meja | kursi
--     - meja: 2 siswa per meja, urut kelas -> Meja-1, Meja-2, ...
--     - kursi: 1 siswa per kursi -> Kursi-1, Kursi-2, ...
--   * impor nomor peserta: NIPD, NoPeserta, Ruang, No.Meja/Kursi
-- =============================================================================

create or replace function public.assessment_apply_room_seats(
  p_event_id uuid,
  p_use_classroom_room boolean default true,
  p_seat_mode text default 'none'
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event public.assessment_events%rowtype;
  v_mode text := lower(coalesce(p_seat_mode, 'none'));
  v_count integer;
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
  if v_mode not in ('none', 'meja', 'kursi') then
    raise exception 'MODE_MEJA_KURSI_TIDAK_VALID' using errcode = '22023';
  end if;

  if p_use_classroom_room then
    update public.assessment_participants p
    set room_id = coalesce(
          c.room_id,
          (select room_id from public.classrooms where id = v_event.classroom_id)
        ),
        updated_at = now()
    from public.students s
    left join lateral (
      select cl.room_id
      from public.class_memberships cm
      join public.classrooms cl on cl.id = cm.classroom_id
      where cm.student_id = s.id
        and cm.is_active
        and cl.academic_year_id = v_event.academic_year_id
      order by cl.name
      limit 1
    ) c on true
    where p.event_id = p_event_id
      and p.student_id = s.id;
  end if;

  if v_mode <> 'none' then
    with ordered as (
      select
        p.id,
        row_number() over (
          partition by c.id
          order by s.full_name, p.id
        ) as seq
      from public.assessment_participants p
      join public.students s on s.id = p.student_id
      left join lateral (
        select cl.id
        from public.class_memberships cm
        join public.classrooms cl on cl.id = cm.classroom_id
        where cm.student_id = s.id
          and cm.is_active
          and cl.academic_year_id = v_event.academic_year_id
        order by cl.name
        limit 1
      ) c on true
      where p.event_id = p_event_id
    )
    update public.assessment_participants p
    set seat_no = case
          when v_mode = 'meja' then 'Meja-' || (ceil(o.seq / 2.0)::integer)::text
          else 'Kursi-' || o.seq::text
        end,
        updated_at = now()
    from ordered o
    where p.id = o.id;
  end if;

  select count(*) into v_count
  from public.assessment_participants
  where event_id = p_event_id;

  return jsonb_build_object(
    'ok', true,
    'total', v_count,
    'room_mode', p_use_classroom_room,
    'seat_mode', v_mode
  );
end;
$$;
revoke all on function public.assessment_apply_room_seats(uuid, boolean, text) from public;
grant execute on function public.assessment_apply_room_seats(uuid, boolean, text) to authenticated;

create or replace function public.assessment_generate_participants(
  p_event_id uuid,
  p_prefix text default null,
  p_use_classroom_room boolean default true,
  p_seat_mode text default 'none'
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
  v_mode text := lower(coalesce(p_seat_mode, 'none'));
begin
  if not public.can_manage_assessment_event(p_event_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_mode not in ('none', 'meja', 'kursi') then
    raise exception 'MODE_MEJA_KURSI_TIDAK_VALID' using errcode = '22023';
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
      v_room := case
        when p_use_classroom_room then coalesce(
          v_student.room_id,
          (select room_id from public.classrooms where id = v_event.classroom_id)
        )
        else (select room_id from public.classrooms where id = v_event.classroom_id)
      end;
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

  if p_use_classroom_room or v_mode <> 'none' then
    perform public.assessment_apply_room_seats(p_event_id, p_use_classroom_room, v_mode);
  end if;

  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, new_values, metadata)
  values (
    v_school, auth.uid(), 'assessment_participants', p_event_id::text, 'GENERATE_PARTICIPANTS',
    jsonb_build_object('inserted', v_inserted, 'format', 'YY-GGGG-KKK-T', 'room_mode', p_use_classroom_room, 'seat_mode', v_mode),
    jsonb_build_object('source', 'assessment_generate_participants')
  );

  return jsonb_build_object(
    'ok', true,
    'inserted', v_inserted,
    'total', (select count(*) from public.assessment_participants where event_id = p_event_id),
    'format', 'YY-GGGG-KKK-T',
    'room_mode', p_use_classroom_room,
    'seat_mode', v_mode
  );
end;
$$;
revoke all on function public.assessment_generate_participants(uuid, text, boolean, text) from public;
grant execute on function public.assessment_generate_participants(uuid, text, boolean, text) to authenticated;

-- Hapus signature lama agar pemanggilan 2 argumen memakai fungsi baru.
drop function if exists public.assessment_generate_participants(uuid, text);

create or replace function public.assessment_import_participant_numbers(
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
  v_identifier text;
  v_no text;
  v_room_text text;
  v_room uuid;
  v_seat text;
  v_participant uuid;
  v_updated integer := 0;
  v_errors integer := 0;
  v_results jsonb := '[]'::jsonb;
begin
  if not public.can_manage_assessment_event(p_event_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if not exists (select 1 from public.assessment_events where id = p_event_id and school_id = v_school) then
    raise exception 'KEGIATAN_TIDAK_DITEMUKAN' using errcode = 'P0002';
  end if;

  for v_row in select * from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb))
  loop
    v_identifier := trim(coalesce(v_row->>'identifier', v_row->>'nisd', v_row->>'nisn', ''));
    v_no := trim(coalesce(v_row->>'participant_no', v_row->>'no_peserta', ''));
    v_room_text := trim(coalesce(v_row->>'room', v_row->>'room_code', v_row->>'room_name', ''));
    v_seat := trim(coalesce(v_row->>'seat', v_row->>'seat_no', v_row->>'no_meja', v_row->>'no_kursi', ''));
    v_participant := null;
    v_room := null;

    if v_identifier <> '' then
      select p.id into v_participant
      from public.assessment_participants p
      join public.students s on s.id = p.student_id
      where p.event_id = p_event_id
        and (s.nisd = v_identifier or s.nisn = v_identifier)
      limit 1;
    end if;

    if v_participant is null then
      v_errors := v_errors + 1;
      v_results := v_results || jsonb_build_object(
        'identifier', v_identifier, 'participant_no', v_no,
        'status', 'error', 'message', 'Peserta tidak ditemukan'
      );
      continue;
    end if;

    if v_room_text <> '' then
      select r.id into v_room
      from public.rooms r
      where r.school_id = v_school
        and (lower(coalesce(r.code, '')) = lower(v_room_text)
          or lower(r.name) = lower(v_room_text))
      limit 1;
      if v_room is null then
        v_errors := v_errors + 1;
        v_results := v_results || jsonb_build_object(
          'identifier', v_identifier, 'participant_no', v_no, 'room', v_room_text,
          'status', 'error', 'message', 'Ruang tidak ditemukan'
        );
        continue;
      end if;
    end if;

    if v_no = '' and v_room is null and v_seat = '' then
      v_errors := v_errors + 1;
      v_results := v_results || jsonb_build_object(
        'identifier', v_identifier, 'status', 'error',
        'message', 'Tidak ada nomor peserta/ruang/meja-kursi yang diisi'
      );
      continue;
    end if;

    begin
      update public.assessment_participants
      set participant_no = case when v_no <> '' then v_no else participant_no end,
          room_id = case when v_room is not null then v_room else room_id end,
          seat_no = case when v_seat <> '' then v_seat else seat_no end,
          updated_at = now()
      where id = v_participant;
      v_updated := v_updated + 1;
      v_results := v_results || jsonb_build_object(
        'identifier', v_identifier, 'participant_no', v_no,
        'room', v_room_text, 'seat', v_seat, 'status', 'updated'
      );
    exception when unique_violation then
      v_errors := v_errors + 1;
      v_results := v_results || jsonb_build_object(
        'identifier', v_identifier, 'participant_no', v_no,
        'status', 'error', 'message', 'Nomor peserta sudah dipakai'
      );
    end;
  end loop;

  return jsonb_build_object('ok', true, 'updated', v_updated, 'errors', v_errors, 'results', v_results);
end;
$$;
revoke all on function public.assessment_import_participant_numbers(uuid, jsonb) from public;
grant execute on function public.assessment_import_participant_numbers(uuid, jsonb) to authenticated;
