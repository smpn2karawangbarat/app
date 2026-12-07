-- =============================================================================
-- 0044 — Hasil publik: tandai mapel yang benar-benar dijadwalkan per tingkat
--   Halaman publik tetap menampilkan 11 kolom mapel. Daftar "belum mengirim"
--   memakai `scheduled` agar mapel yang tidak dijadwalkan tidak dihitung
--   sebagai seluruh siswa belum mengirim.
-- =============================================================================

create or replace function public.public_assessment_results(p_event_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_event jsonb;
  v_rows jsonb;
  v_subjects jsonb;
  v_scheduled jsonb;
begin
  select jsonb_build_object(
    'id', e.id,
    'title', e.title,
    'type', e.type,
    'status', e.status,
    'academic_year_code', ay.code,
    'semester_name', sem.name,
    'school_name', sc.name,
    'school_npsn', sc.npsn
  )
  into v_event
  from public.assessment_events e
  join public.academic_years ay on ay.id = e.academic_year_id
  join public.semesters sem on sem.id = e.semester_id
  join public.schools sc on sc.id = e.school_id
  where e.id = p_event_id
    and e.is_public;

  if v_event is null then
    raise exception 'HASIL_BELUM_DIPUBLIKASIKAN' using errcode = '42501';
  end if;

  select jsonb_agg(jsonb_build_object('code', short_code, 'name', full_name, 'sort', sort) order by sort)
  into v_subjects
  from (
    values
      ('PAI', 'Pendidikan Agama Islam dan Budi Pekerti', 1),
      ('PPS', 'Pendidikan Pancasila', 2),
      ('IND', 'Bahasa Indonesia', 3),
      ('SBP', 'Seni, Budaya dan Prakarya', 4),
      ('IPA', 'Ilmu Pengetahuan Alam (IPA)', 5),
      ('SUN', 'Muatan Lokal Bahasa Daerah', 6),
      ('IPS', 'Ilmu Pengetahuan Sosial (IPS)', 7),
      ('ING', 'Bahasa Inggris', 8),
      ('PJK', 'Pendidikan Jasmani, Olahraga, dan Kesehatan', 9),
      ('MTK', 'Matematika (Umum)', 10),
      ('INF', 'Informatika', 11)
  ) v(short_code, full_name, sort);

  -- Kode mapel yang dijadwalkan per tingkat (7/8/9).
  select coalesce(jsonb_object_agg(g::text, codes), '{}'::jsonb)
  into v_scheduled
  from (
    select g, jsonb_agg(distinct m.short_code) as codes
    from (values (7), (8), (9)) gs(g)
    join public.assessment_subjects s
      on s.event_id = p_event_id
     and s.is_active
     and (s.grade_level is null or s.grade_level = gs.g)
    join public.subjects sub on sub.id = s.subject_id
    join (
      values
        ('Pendidikan Agama Islam dan Budi Pekerti', 'PAI'),
        ('Pendidikan Pancasila', 'PPS'),
        ('Bahasa Indonesia', 'IND'),
        ('Seni, Budaya dan Prakarya', 'SBP'),
        ('Ilmu Pengetahuan Alam (IPA)', 'IPA'),
        ('Muatan Lokal Bahasa Daerah', 'SUN'),
        ('Ilmu Pengetahuan Sosial (IPS)', 'IPS'),
        ('Bahasa Inggris', 'ING'),
        ('Pendidikan Jasmani, Olahraga, dan Kesehatan', 'PJK'),
        ('Matematika (Umum)', 'MTK'),
        ('Informatika', 'INF')
    ) m(full_name, short_code) on m.full_name = sub.name
    group by g
  ) x;

  with mapel(short_code, full_name) as (
    values
      ('PAI', 'Pendidikan Agama Islam dan Budi Pekerti'),
      ('PPS', 'Pendidikan Pancasila'),
      ('IND', 'Bahasa Indonesia'),
      ('SBP', 'Seni, Budaya dan Prakarya'),
      ('IPA', 'Ilmu Pengetahuan Alam (IPA)'),
      ('SUN', 'Muatan Lokal Bahasa Daerah'),
      ('IPS', 'Ilmu Pengetahuan Sosial (IPS)'),
      ('ING', 'Bahasa Inggris'),
      ('PJK', 'Pendidikan Jasmani, Olahraga, dan Kesehatan'),
      ('MTK', 'Matematika (Umum)'),
      ('INF', 'Informatika')
  ),
  rows as (
    select
      p.participant_no,
      st.full_name,
      st.nisd as nipd,
      c.name as class_name,
      c.grade_level,
      coalesce(
        jsonb_object_agg(m.short_code, a.score)
          filter (where a.status = 'submitted' and m.short_code is not null),
        '{}'::jsonb
      ) as scores
    from public.assessment_participants p
    join public.students st on st.id = p.student_id
    left join lateral (
      select cl.name, cl.grade_level
      from public.class_memberships cm
      join public.classrooms cl on cl.id = cm.classroom_id
      join public.assessment_events ev on ev.id = p.event_id
      where cm.student_id = st.id
        and cm.is_active
        and cl.academic_year_id = ev.academic_year_id
      order by cl.name
      limit 1
    ) c on true
    left join public.assessment_answers a
      on a.event_id = p.event_id
     and a.student_id = p.student_id
     and a.status = 'submitted'
    left join public.assessment_subjects s on s.id = a.assessment_subject_id
    left join public.subjects sub on sub.id = s.subject_id
    left join mapel m on m.full_name = sub.name
    where p.event_id = p_event_id
      and p.is_active
    group by p.participant_no, st.full_name, st.nisd, c.name, c.grade_level
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'participant_no', participant_no,
        'name', full_name,
        'nipd', nipd,
        'class', class_name,
        'grade', grade_level,
        'scores', scores
      )
      order by class_name nulls last, full_name
    ),
    '[]'::jsonb
  )
  into v_rows
  from rows;

  return jsonb_build_object(
    'event', v_event,
    'subjects', v_subjects,
    'scheduled', v_scheduled,
    'rows', v_rows
  );
end;
$$;
revoke all on function public.public_assessment_results(uuid) from public;
grant execute on function public.public_assessment_results(uuid) to anon, authenticated;
