-- =============================================================================
-- 0049 — Susulan semua mapel (setelah jadwal terakhir) + PIN tanggal lahir
--   * Admin dapat mengaktifkan susulan untuk SEMUA mapel bagi peserta yang
--     belum mengirim jawaban, hanya setelah jadwal mapel terakhir lewat.
--     Implementasi memakai assessment_makeups bertanda "[AUTO] ..." sehingga
--     seluruh alur sLJO/LJO (status, simpan, kirim) otomatis mengikuti.
--   * PIN = tanggal lahir siswa dengan format DDMMYYYY. Maksimal 5 percobaan,
--     lalu dikunci 5 menit. Percobaan disimpan per kegiatan + siswa.
--   * PIN diverifikasi di server saat membuka lembar jawaban; tanggal lahir
--     tidak pernah dikembalikan ke klien sLJO.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1) Percobaan PIN
-- ---------------------------------------------------------------------------
create table if not exists public.assessment_pin_attempts (
  id              uuid primary key default gen_random_uuid(),
  school_id       uuid not null references public.schools(id) on delete cascade,
  event_id        uuid not null references public.assessment_events(id) on delete cascade,
  student_id      uuid not null references public.students(id) on delete cascade,
  failed_count    integer not null default 0 check (failed_count >= 0),
  locked_until    timestamptz,
  last_attempt_at timestamptz not null default now(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (event_id, student_id)
);
create index if not exists idx_assessment_pin_attempts_event
  on public.assessment_pin_attempts(event_id, student_id);

drop trigger if exists trg_assessment_pin_attempts_updated on public.assessment_pin_attempts;
create trigger trg_assessment_pin_attempts_updated before update on public.assessment_pin_attempts
  for each row execute function public.set_updated_at();

alter table public.assessment_pin_attempts enable row level security;
-- Tidak ada policy: tabel hanya diakses lewat RPC SECURITY DEFINER.
grant select, insert, update, delete on public.assessment_pin_attempts to authenticated;

-- ---------------------------------------------------------------------------
-- 2) Verifikasi PIN (internal, hanya dipanggil fungsi SECURITY DEFINER lain)
-- ---------------------------------------------------------------------------
create or replace function public.assessment_verify_pin(
  p_event_id uuid,
  p_student_id uuid,
  p_pin text
) returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_school   uuid;
  v_birth    date;
  v_expected text;
  v_att      public.assessment_pin_attempts%rowtype;
  v_count    integer;
  v_locked   timestamptz;
begin
  if p_pin is null or regexp_replace(p_pin, '\D', '', 'g') = '' then
    return jsonb_build_object(
      'error', 'pin_required',
      'message', 'Masukkan PIN tanggal lahir (DDMMYYYY).'
    );
  end if;

  select p.school_id, st.birth_date
  into v_school, v_birth
  from public.assessment_participants p
  join public.students st on st.id = p.student_id
  where p.event_id = p_event_id
    and p.student_id = p_student_id
    and p.is_active
  limit 1;

  if v_school is null then
    return jsonb_build_object('error', 'not_found', 'message', 'Peserta tidak ditemukan.');
  end if;

  select * into v_att
  from public.assessment_pin_attempts
  where event_id = p_event_id and student_id = p_student_id
  for update;

  if found and v_att.locked_until is not null and v_att.locked_until > now() then
    return jsonb_build_object(
      'error', 'pin_locked',
      'message', 'Terlalu banyak percobaan. Coba lagi setelah ' ||
        to_char(v_att.locked_until at time zone 'Asia/Jakarta', 'DD Mon YYYY HH24:MI') || ' WIB.',
      'attempts_left', 0,
      'locked_until', v_att.locked_until
    );
  end if;

  -- Kunci sudah lewat: mulai hitungan baru.
  if found and v_att.locked_until is not null and v_att.locked_until <= now() then
    update public.assessment_pin_attempts
    set failed_count = 0, locked_until = null, last_attempt_at = now()
    where id = v_att.id;
    v_att.failed_count := 0;
  end if;

  if v_birth is null then
    return jsonb_build_object(
      'error', 'pin_unavailable',
      'message', 'Tanggal lahir belum diisi. Hubungi admin atau wali kelas.'
    );
  end if;

  v_expected := to_char(v_birth, 'DDMMYYYY');

  if regexp_replace(coalesce(p_pin, ''), '\D', '', 'g') = v_expected then
    if found then
      delete from public.assessment_pin_attempts where id = v_att.id;
    end if;
    return jsonb_build_object('ok', true);
  end if;

  v_count := coalesce(v_att.failed_count, 0) + 1;
  v_locked := case when v_count >= 5 then now() + interval '5 minutes' else null end;

  insert into public.assessment_pin_attempts
    (school_id, event_id, student_id, failed_count, locked_until, last_attempt_at)
  values
    (v_school, p_event_id, p_student_id, v_count, v_locked, now())
  on conflict (event_id, student_id) do update
    set failed_count = excluded.failed_count,
        locked_until = excluded.locked_until,
        last_attempt_at = now(),
        updated_at = now();

  return jsonb_build_object(
    'error', case when v_count >= 5 then 'pin_locked' else 'pin_invalid' end,
    'message', case
      when v_count >= 5 then 'PIN salah 5 kali. Coba lagi 5 menit lagi.'
      else 'PIN salah. Sisa percobaan: ' || (5 - v_count) || '.'
    end,
    'attempts_left', greatest(0, 5 - v_count),
    'locked_until', v_locked
  );
end;
$$;
revoke all on function public.assessment_verify_pin(uuid, uuid, text) from public;

-- ---------------------------------------------------------------------------
-- 3) Cek PIN dari sLJO (anon): event + nomor peserta
-- ---------------------------------------------------------------------------
create or replace function public.sljo_check_pin(
  p_event_id uuid,
  p_participant_no text,
  p_pin text
) returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_p record;
begin
  select * into v_p
  from public.sljo_find_participant(p_event_id, p_participant_no);
  if not found then
    return jsonb_build_object('error', 'not_found', 'message', 'Peserta tidak ditemukan.');
  end if;
  return public.assessment_verify_pin(p_event_id, v_p.student_id, p_pin);
end;
$$;
revoke all on function public.sljo_check_pin(uuid, text, text) from public;
grant execute on function public.sljo_check_pin(uuid, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4) sLJO: buka lembar jawaban dengan PIN
-- ---------------------------------------------------------------------------
drop function if exists public.sljo_paper(uuid, text, uuid);

create or replace function public.sljo_paper(
  p_event_id uuid,
  p_participant_no text,
  p_subject_id uuid,
  p_pin text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_ctx    record;
  v_answer public.assessment_answers%rowtype;
  v_pin    jsonb;
begin
  select * into v_ctx
  from public.sljo_subject_context(p_event_id, p_participant_no, p_subject_id);
  if not found then
    return jsonb_build_object('error', 'not_found', 'message', 'Peserta atau mapel tidak ditemukan.');
  end if;

  select * into v_answer
  from public.assessment_answers
  where assessment_subject_id = p_subject_id
    and student_id = v_ctx.student_id;

  if found and v_answer.status = 'submitted' then
    return jsonb_build_object(
      'submitted', true,
      'score', v_answer.score,
      'correct_count', v_answer.correct_count,
      'question_count', v_ctx.question_count,
      'max_score', v_ctx.max_score,
      'kkm', v_ctx.kkm,
      'remedial', case
        when v_ctx.kkm is not null and v_answer.score is not null
          then (v_answer.score < v_ctx.kkm)
        else null
      end,
      'submitted_at', v_answer.submitted_at
    );
  end if;

  if not v_ctx.within_window then
    return jsonb_build_object(
      'error', 'window',
      'message', 'Mapel ini di luar jadwal.',
      'starts_at', v_ctx.starts_at,
      'ends_at', v_ctx.ends_at
    );
  end if;
  if v_ctx.allow_essay then
    return jsonb_build_object('error', 'not_supported', 'message', 'Mapel ini memakai esai; gunakan LJO aplikasi.');
  end if;

  v_pin := public.assessment_verify_pin(p_event_id, v_ctx.student_id, p_pin);
  if coalesce((v_pin ->> 'ok')::boolean, false) is not true then
    return v_pin;
  end if;

  return jsonb_build_object(
    'student', jsonb_build_object(
      'participant_no', v_ctx.participant_no,
      'full_name', v_ctx.full_name,
      'nisd', v_ctx.nisd,
      'classroom_name', v_ctx.classroom_name,
      'grade_level', v_ctx.grade_level
    ),
    'subject', jsonb_build_object(
      'id', v_ctx.subject_id,
      'code', v_ctx.subject_code,
      'name', v_ctx.subject_name,
      'question_count', v_ctx.question_count,
      'per_page', v_ctx.per_page,
      'options_count', v_ctx.options_count,
      'max_score', v_ctx.max_score,
      'kkm', v_ctx.kkm,
      'starts_at', v_ctx.starts_at,
      'ends_at', v_ctx.ends_at
    ),
    'answers', coalesce(v_answer.answers, '{}'::jsonb),
    'device', coalesce(v_answer.survey_answers ->> 'sljo_device', ''),
    'started_at', v_answer.started_at,
    'resumed', v_answer.id is not null,
    'server_now', now()
  );
end;
$$;
revoke all on function public.sljo_paper(uuid, text, uuid, text) from public;
grant execute on function public.sljo_paper(uuid, text, uuid, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5) LJO aplikasi: buka lembar jawaban dengan PIN
-- ---------------------------------------------------------------------------
drop function if exists public.ljo_get_paper(uuid);

create or replace function public.ljo_get_paper(
  p_subject_id uuid,
  p_pin text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_student uuid := public.current_student_id();
  v_row     record;
  v_answer  public.assessment_answers%rowtype;
  v_open    boolean;
  v_pin     jsonb;
begin
  if v_student is null then
    raise exception 'HANYA_SISWA' using errcode = '42501';
  end if;

  select s.*, e.status as event_status, e.title as event_title, e.type as event_type,
         sub.name as subject_name, sub.code as subject_code, e.academic_year_id
  into v_row
  from public.assessment_subjects s
  join public.assessment_events e on e.id = s.event_id
  join public.subjects sub on sub.id = s.subject_id
  where s.id = p_subject_id
    and s.school_id = public.current_school_id();

  if not found then
    raise exception 'JADWAL_TIDAK_DITEMUKAN' using errcode = 'P0002';
  end if;
  if not exists (
    select 1 from public.assessment_participants p
    where p.event_id = v_row.event_id
      and p.student_id = v_student
      and p.is_active
  ) then
    raise exception 'BUKAN_PESERTA' using errcode = '42501';
  end if;
  if not public.subject_applies_to_student(v_row.subject_id, v_student) then
    raise exception 'MAPEL_AGAMA_TIDAK_SESUAI' using errcode = '42501';
  end if;
  if v_row.event_status = 'draft' then
    raise exception 'KEGIATAN_BELUM_AKTIF' using errcode = '22023';
  end if;

  select * into v_answer
  from public.assessment_answers
  where assessment_subject_id = p_subject_id and student_id = v_student;

  v_open := (
    v_row.event_status = 'active'
    and now() between v_row.starts_at and v_row.ends_at
  ) or exists (
    select 1 from public.assessment_makeups m
    where m.assessment_subject_id = p_subject_id
      and m.student_id = v_student
      and m.allowed_until > now()
  );

  if not v_open and coalesce(v_answer.status, '') <> 'submitted' then
    raise exception 'JADWAL_TIDAK_AKTIF' using errcode = '22023';
  end if;

  if coalesce(v_answer.status, '') <> 'submitted' then
    v_pin := public.assessment_verify_pin(v_row.event_id, v_student, p_pin);
    if coalesce((v_pin ->> 'ok')::boolean, false) is not true then
      return v_pin;
    end if;
  end if;

  return jsonb_build_object(
    'subject_id', v_row.id,
    'event_id', v_row.event_id,
    'event_type', v_row.event_type,
    'event_title', v_row.event_title,
    'subject_code', v_row.subject_code,
    'subject_name', v_row.subject_name,
    'starts_at', v_row.starts_at,
    'ends_at', v_row.ends_at,
    'question_count', v_row.question_count,
    'per_page', v_row.per_page,
    'options_count', v_row.options_count,
    'max_score', v_row.max_score,
    'allow_essay', v_row.allow_essay,
    'essay_prompt', v_row.essay_prompt,
    'survey_schema', v_row.survey_schema,
    'status', coalesce(v_answer.status, 'draft'),
    'submitted', coalesce(v_answer.status = 'submitted', false),
    'answers', coalesce(v_answer.answers, '{}'::jsonb),
    'essay_answer', v_answer.essay_answer,
    'survey_answers', v_answer.survey_answers,
    'score', v_answer.score,
    'correct_count', v_answer.correct_count,
    'submitted_at', v_answer.submitted_at,
    'is_open', v_open,
    'server_now', now()
  );
end;
$$;
revoke all on function public.ljo_get_paper(uuid, text) from public;
grant execute on function public.ljo_get_paper(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 6) Susulan semua mapel: status + aktif/matikan
-- ---------------------------------------------------------------------------
create or replace function public.assessment_makeup_all_status(p_event_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_school  uuid := public.current_school_id();
  v_last    timestamptz;
  v_enabled boolean;
  v_open    integer;
begin
  if not exists (
    select 1 from public.assessment_events
    where id = p_event_id and school_id = v_school
  ) then
    raise exception 'KEGIATAN_TIDAK_DITEMUKAN' using errcode = 'P0002';
  end if;

  select max(s.ends_at) into v_last
  from public.assessment_subjects s
  where s.event_id = p_event_id and s.is_active;

  select exists (
    select 1
    from public.assessment_makeups m
    join public.assessment_subjects s on s.id = m.assessment_subject_id
    where s.event_id = p_event_id
      and m.reason like '[AUTO]%'
  ) into v_enabled;

  select count(*) into v_open
  from public.assessment_makeups m
  join public.assessment_subjects s on s.id = m.assessment_subject_id
  where s.event_id = p_event_id
    and m.reason like '[AUTO]%'
    and m.allowed_until > now();

  return jsonb_build_object(
    'allowed', (v_last is not null and now() > v_last),
    'enabled', v_enabled,
    'last_ends_at', v_last,
    'open_count', v_open,
    'can_manage', public.can_manage_assessment_event(p_event_id)
  );
end;
$$;
revoke all on function public.assessment_makeup_all_status(uuid) from public;
grant execute on function public.assessment_makeup_all_status(uuid) to authenticated;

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

  if coalesce(p_enabled, false) then
    if v_last is null then
      raise exception 'JADWAL_MAPEL_KOSONG' using errcode = '22023';
    end if;
    if now() <= v_last then
      raise exception 'JADWAL_TERAKHIR_BELUM_LEWAT: susulan semua mapel baru bisa diaktifkan setelah %',
        to_char(v_last at time zone 'Asia/Jakarta', 'DD Mon YYYY HH24:MI')
      using errcode = '22023';
    end if;

    insert into public.assessment_makeups
      (school_id, assessment_subject_id, student_id, allowed_until, reason, approved_by)
    select
      s.school_id,
      s.id,
      p.student_id,
      now() + interval '365 days',
      '[AUTO] Susulan semua mapel',
      auth.uid()
    from public.assessment_subjects s
    join public.assessment_events e on e.id = s.event_id
    join public.assessment_participants p
      on p.event_id = e.id and p.is_active
    left join lateral (
      select cl.grade_level
      from public.class_memberships cm
      join public.classrooms cl on cl.id = cm.classroom_id
      where cm.student_id = p.student_id
        and cm.is_active
        and cl.academic_year_id = e.academic_year_id
      order by cl.name
      limit 1
    ) c on true
    where s.event_id = p_event_id
      and s.is_active
      and (s.grade_level is null or s.grade_level = c.grade_level)
      and public.subject_applies_to_student(s.subject_id, p.student_id)
      and not exists (
        select 1 from public.assessment_answers a
        where a.assessment_subject_id = s.id
          and a.student_id = p.student_id
          and a.status = 'submitted'
      )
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
    case when coalesce(p_enabled, false) then 'MAKEUP_ALL_ON' else 'MAKEUP_ALL_OFF' end,
    jsonb_build_object('enabled', coalesce(p_enabled, false), 'affected', v_count),
    jsonb_build_object('source', 'assessment_set_makeup_all')
  );

  return jsonb_build_object(
    'ok', true,
    'enabled', coalesce(p_enabled, false),
    'affected', v_count,
    'last_ends_at', v_last
  );
end;
$$;
revoke all on function public.assessment_set_makeup_all(uuid, boolean) from public;
grant execute on function public.assessment_set_makeup_all(uuid, boolean) to authenticated;
