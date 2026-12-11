-- =============================================================================
-- 0050 — Perbaikan performa "Susulan Semua Mapel"
--   Aksi aktifkan susulan sebelumnya memanggil subject_applies_to_student()
--   per baris dan subquery kelas per peserta, sehingga melewati statement
--   timeout saat jumlah peserta/mapel besar. Fungsi diganti dengan join
--   langsung ke students/subjects/class_memberships + CTE jawaban terkirim.
-- =============================================================================

-- Policy minimal agar tabel percobaan PIN tetap terpantau di security_overview.
-- Akses baca dibatasi staf admin sekolah; penulisan hanya lewat RPC SECURITY DEFINER.
drop policy if exists assessment_pin_attempts_admin_select on public.assessment_pin_attempts;
create policy assessment_pin_attempts_admin_select
  on public.assessment_pin_attempts
  for select to authenticated
  using (school_id = public.current_school_id() and public.is_admin());

create or replace function public.assessment_set_makeup_all(
  p_event_id uuid,
  p_enabled boolean
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school  uuid := public.current_school_id();
  v_last    timestamptz;
  v_count   integer := 0;
  v_enabled boolean := coalesce(p_enabled, false);
begin
  if not public.can_manage_assessment_event(p_event_id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.assessment_events
    where id = p_event_id and school_id = v_school
  ) then
    raise exception 'KEGIATAN_TIDAK_DITEMUKAN' using errcode = 'P0002';
  end if;

  select max(s.ends_at) into v_last
  from public.assessment_subjects s
  where s.event_id = p_event_id and s.is_active;

  if v_enabled then
    if v_last is null then
      raise exception 'JADWAL_MAPEL_KOSONG' using errcode = '22023';
    end if;
    if now() <= v_last then
      raise exception 'JADWAL_TERAKHIR_BELUM_LEWAT: susulan semua mapel baru bisa diaktifkan setelah %',
        to_char(v_last at time zone 'Asia/Jakarta', 'DD Mon YYYY HH24:MI')
      using errcode = '22023';
    end if;

    with target as (
      select e.id, e.school_id, e.academic_year_id
      from public.assessment_events e
      where e.id = p_event_id
    ),
    student_class as (
      select distinct on (p.student_id)
             p.student_id, cl.grade_level
      from public.assessment_participants p
      join target t on t.id = p.event_id
      join public.class_memberships cm
        on cm.student_id = p.student_id and cm.is_active
      join public.classrooms cl
        on cl.id = cm.classroom_id
       and cl.academic_year_id = t.academic_year_id
      where p.event_id = p_event_id and p.is_active
      order by p.student_id, cl.name
    ),
    participants as (
      select p.student_id, st.religion, sc.grade_level
      from public.assessment_participants p
      join target t on t.id = p.event_id
      join public.students st
        on st.id = p.student_id and st.school_id = t.school_id
      left join student_class sc on sc.student_id = p.student_id
      where p.event_id = p_event_id and p.is_active
    ),
    submitted as (
      select distinct a.assessment_subject_id, a.student_id
      from public.assessment_answers a
      join public.assessment_subjects s on s.id = a.assessment_subject_id
      join target t on t.id = s.event_id
      where a.status = 'submitted'
    ),
    candidates as (
      select s.school_id, s.id as assessment_subject_id, pa.student_id
      from public.assessment_subjects s
      join target t on t.id = s.event_id
      join public.subjects sub
        on sub.id = s.subject_id and sub.school_id = t.school_id
      join participants pa
        on (s.grade_level is null or s.grade_level = pa.grade_level)
       and (
         sub.religion is null
         or btrim(sub.religion) = ''
         or public.normalize_religion(pa.religion) = sub.religion
       )
      left join submitted sb
        on sb.assessment_subject_id = s.id
       and sb.student_id = pa.student_id
      where s.event_id = p_event_id
        and s.is_active
        and sb.student_id is null
    )
    insert into public.assessment_makeups
      (school_id, assessment_subject_id, student_id, allowed_until, reason, approved_by)
    select
      c.school_id,
      c.assessment_subject_id,
      c.student_id,
      now() + interval '365 days',
      '[AUTO] Susulan semua mapel',
      auth.uid()
    from candidates c
    on conflict (assessment_subject_id, student_id) do update
      set allowed_until = greatest(assessment_makeups.allowed_until, excluded.allowed_until),
          reason = excluded.reason,
          updated_at = now()
      where assessment_makeups.reason like '[AUTO]%';

    get diagnostics v_count = row_count;
  else
    delete from public.assessment_makeups m
    using public.assessment_subjects s
    where m.assessment_subject_id = s.id
      and s.event_id = p_event_id
      and m.reason like '[AUTO]%';
    get diagnostics v_count = row_count;
  end if;

  insert into public.audit_logs
    (school_id, actor_id, table_name, record_id, action, new_values, metadata)
  values (
    v_school,
    auth.uid(),
    'assessment_makeups',
    p_event_id::text,
    case when v_enabled then 'MAKEUP_ALL_ON' else 'MAKEUP_ALL_OFF' end,
    jsonb_build_object('enabled', v_enabled, 'affected', v_count),
    jsonb_build_object('source', 'assessment_set_makeup_all')
  );

  return jsonb_build_object(
    'ok', true,
    'enabled', v_enabled,
    'affected', v_count,
    'last_ends_at', v_last
  );
end;
$$;
revoke all on function public.assessment_set_makeup_all(uuid, boolean) from public;
grant execute on function public.assessment_set_makeup_all(uuid, boolean) to authenticated;
