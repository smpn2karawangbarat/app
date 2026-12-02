-- =============================================================================
-- 0031 — Analisis Butir Soal + reset jawaban siswa
--   * assessment_analysis_runs  — snapshot analisis per mapel/kelas
--   * assessment_item_stats     — statistik per butir soal
--   * assessment_item_analysis  — hitung P, D, validitas, reliabilitas, pengecoh
--   * ljo_reset_answer          — hapus jawaban siswa (izin Admin/Guru/Walas)
-- =============================================================================

create table if not exists public.assessment_analysis_runs (
  id                    uuid primary key default gen_random_uuid(),
  school_id             uuid not null references public.schools(id) on delete cascade,
  event_id              uuid not null references public.assessment_events(id) on delete cascade,
  assessment_subject_id uuid not null references public.assessment_subjects(id) on delete cascade,
  classroom_id          uuid references public.classrooms(id) on delete set null,
  n_students            integer not null default 0,
  n_items               integer not null default 0,
  mean_total            numeric(10, 4),
  sd_total              numeric(10, 4),
  reliability           numeric(10, 6),
  method                text not null default 'KR-20',
  computed_by           uuid references public.users(id) on delete set null,
  computed_at           timestamptz not null default now(),
  metadata              jsonb
);
create index if not exists idx_analysis_runs_subject
  on public.assessment_analysis_runs(assessment_subject_id, computed_at desc);
create index if not exists idx_analysis_runs_school
  on public.assessment_analysis_runs(school_id, computed_at desc);

create table if not exists public.assessment_item_stats (
  id                   uuid primary key default gen_random_uuid(),
  analysis_id          uuid not null references public.assessment_analysis_runs(id) on delete cascade,
  item_no              integer not null,
  key_option           text,
  correct_count        integer not null default 0,
  p_value              numeric(8, 6),
  p_category           text,
  d_value              numeric(8, 6),
  d_category           text,
  r_value              numeric(8, 6),
  r_pvalue             numeric(10, 8),
  validity             text,
  distractor_counts    jsonb not null default '{}'::jsonb,
  distractor_effective jsonb not null default '{}'::jsonb,
  flag                 text,
  recommendation       text,
  created_at           timestamptz not null default now(),
  unique (analysis_id, item_no)
);
create index if not exists idx_item_stats_analysis
  on public.assessment_item_stats(analysis_id, item_no);

alter table public.assessment_analysis_runs enable row level security;
alter table public.assessment_item_stats enable row level security;

drop policy if exists analysis_runs_select on public.assessment_analysis_runs;
create policy analysis_runs_select on public.assessment_analysis_runs
  for select to authenticated
  using (
    school_id = public.current_school_id()
    and (
      public.is_staff()
      or (
        classroom_id is not null
        and (public.is_homeroom_of(classroom_id) or public.teaches_classroom(classroom_id))
      )
    )
  );

drop policy if exists analysis_item_stats_select on public.assessment_item_stats;
create policy analysis_item_stats_select on public.assessment_item_stats
  for select to authenticated
  using (
    exists (
      select 1
      from public.assessment_analysis_runs r
      where r.id = analysis_id
        and r.school_id = public.current_school_id()
        and (
          public.is_staff()
          or (
            r.classroom_id is not null
            and (public.is_homeroom_of(r.classroom_id) or public.teaches_classroom(r.classroom_id))
          )
        )
    )
  );

grant select on public.assessment_analysis_runs to authenticated;
grant select on public.assessment_item_stats to authenticated;

-- ---------------------------------------------------------------------------
-- Reset jawaban siswa (untuk salah kirim / mengulang)
-- ---------------------------------------------------------------------------
create or replace function public.ljo_reset_answer(
  p_subject_id uuid,
  p_student_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_event uuid;
  v_subject uuid;
begin
  select event_id, subject_id into v_event, v_subject
  from public.assessment_subjects
  where id = p_subject_id and school_id = v_school;
  if v_event is null then
    raise exception 'JADWAL_TIDAK_DITEMUKAN' using errcode = 'P0002';
  end if;

  if not (
    public.is_admin()
    or public.is_walas_of_student(p_student_id)
    or exists (
      select 1
      from public.teaching_assignments ta
      join public.class_memberships cm on cm.classroom_id = ta.classroom_id
      where ta.teacher_id = public.current_teacher_id()
        and ta.subject_id = v_subject
        and cm.student_id = p_student_id
        and cm.is_active
    )
  ) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  delete from public.assessment_answers
  where assessment_subject_id = p_subject_id
    and student_id = p_student_id;

  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, new_values, metadata)
  values (
    v_school, auth.uid(), 'assessment_answers', p_subject_id::text, 'RESET_LJO_ANSWER',
    jsonb_build_object('student_id', p_student_id, 'event_id', v_event),
    jsonb_build_object('source', 'ljo_reset_answer')
  );

  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.ljo_reset_answer(uuid, uuid) from public;
grant execute on function public.ljo_reset_answer(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Analisis butir soal
-- ---------------------------------------------------------------------------
create or replace function public.assessment_item_analysis(
  p_subject_id uuid,
  p_classroom_id uuid default null,
  p_save boolean default true
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_subject public.assessment_subjects%rowtype;
  v_event public.assessment_events%rowtype;
  v_key public.assessment_answer_keys%rowtype;
  v_key_arr text[];
  v_class_name text;
  v_n integer := 0;
  v_k integer := 0;
  v_i integer;
  v_o integer;
  v_opt text;
  v_key_opt text;
  v_correct integer;
  v_key_correct integer;
  v_p numeric;
  v_p_cat text;
  v_d numeric;
  v_d_cat text;
  v_r numeric;
  v_pval numeric;
  v_validity text;
  v_g integer;
  v_sum_pq numeric := 0;
  v_mean numeric;
  v_sd numeric;
  v_reliability numeric;
  v_distractors jsonb;
  v_effective jsonb;
  v_note text;
  v_has_effective boolean;
  v_flag text;
  v_recommendation text;
  v_items jsonb := '[]'::jsonb;
  v_run_id uuid;
  v_total integer;
begin
  if not (public.is_staff() or public.current_teacher_id() is not null) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  select * into v_subject
  from public.assessment_subjects
  where id = p_subject_id and school_id = v_school;
  if not found then
    raise exception 'JADWAL_TIDAK_DITEMUKAN' using errcode = 'P0002';
  end if;
  select * into v_event from public.assessment_events where id = v_subject.event_id;
  if not public.can_view_assessment_event(v_event.id) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  if p_classroom_id is not null then
    if not (
      public.is_staff()
      or public.is_homeroom_of(p_classroom_id)
      or exists (
        select 1 from public.teaching_assignments ta
        where ta.teacher_id = public.current_teacher_id()
          and ta.subject_id = v_subject.subject_id
          and ta.classroom_id = p_classroom_id
      )
    ) then
      raise exception 'FORBIDDEN' using errcode = '42501';
    end if;
    select name into v_class_name from public.classrooms where id = p_classroom_id;
  end if;

  select * into v_key
  from public.assessment_answer_keys
  where assessment_subject_id = p_subject_id;

  if v_key.key_mode = 'string' then
    v_key_arr := regexp_split_to_array(regexp_replace(coalesce(v_key.answer_key, ''), '\s', '', 'g'), '');
  else
    v_key_arr := regexp_split_to_array(trim(coalesce(v_key.answer_key, '')), '\s*[,;/\s]+\s*');
  end if;
  v_k := v_subject.question_count;

  drop table if exists pg_temp.tmp_ljo_analysis;
  create temp table tmp_ljo_analysis on commit drop as
  select
    a.student_id,
    a.answers,
    coalesce(a.correct_count, 0) as total_score
  from public.assessment_answers a
  join public.assessment_participants p
    on p.event_id = a.event_id and p.student_id = a.student_id and p.is_active
  left join lateral (
    select cl.id
    from public.class_memberships cm
    join public.classrooms cl on cl.id = cm.classroom_id
    where cm.student_id = a.student_id
      and cm.is_active
      and cl.academic_year_id = v_event.academic_year_id
    order by cl.name
    limit 1
  ) c on true
  where a.assessment_subject_id = p_subject_id
    and a.status = 'submitted'
    and (p_classroom_id is null or c.id = p_classroom_id)
    and public.can_view_assessment_answer(p_subject_id, a.student_id);

  select count(*) into v_n from pg_temp.tmp_ljo_analysis;
  if v_n = 0 then
    raise exception 'BELUM_ADA_JAWABAN_TERKIRIM' using errcode = '22023';
  end if;

  select avg(total_score), stddev_samp(total_score)
  into v_mean, v_sd
  from pg_temp.tmp_ljo_analysis;

  drop table if exists pg_temp.tmp_ljo_item_p;
  create temp table tmp_ljo_item_p (item_no integer primary key, p numeric) on commit drop;

  for v_i in 1..v_k loop
    select count(*) into v_correct
    from pg_temp.tmp_ljo_analysis
    where upper(coalesce(answers ->> v_i::text, '')) = upper(coalesce(v_key_arr[v_i], ''));
    v_p := v_correct::numeric / v_n;
    insert into pg_temp.tmp_ljo_item_p values (v_i, v_p);
  end loop;

  select coalesce(sum(p * (1 - p)), 0) into v_sum_pq from pg_temp.tmp_ljo_item_p;
  if v_k > 1 and v_sd is not null and v_sd > 0 then
    v_reliability := round(
      ((v_k::numeric / (v_k - 1)) * (1 - (v_sum_pq / (v_sd * v_sd))))::numeric,
      6
    );
  end if;

  if p_save then
    insert into public.assessment_analysis_runs
      (school_id, event_id, assessment_subject_id, classroom_id, n_students, n_items,
       mean_total, sd_total, reliability, method, computed_by, metadata)
    values
      (v_school, v_event.id, p_subject_id, p_classroom_id, v_n, v_k,
       v_mean, v_sd, v_reliability, 'KR-20', auth.uid(),
       jsonb_build_object('classroom_name', v_class_name))
    returning id into v_run_id;
  end if;

  v_g := greatest(1, round(v_n * 0.27)::integer);

  for v_i in 1..v_k loop
    v_key_opt := upper(coalesce(v_key_arr[v_i], ''));
    select count(*) into v_correct
    from pg_temp.tmp_ljo_analysis
    where upper(coalesce(answers ->> v_i::text, '')) = v_key_opt;
    v_key_correct := v_correct;
    v_p := v_correct::numeric / v_n;

    if v_p < 0.30 then v_p_cat := 'Sukar';
    elsif v_p <= 0.70 then v_p_cat := 'Sedang';
    else v_p_cat := 'Mudah';
    end if;

    select
      (count(*) filter (where rn <= v_g and is_correct = 1))::numeric / v_g
      - (count(*) filter (where rn > v_n - v_g and is_correct = 1))::numeric / v_g
    into v_d
    from (
      select
        total_score,
        case when upper(coalesce(answers ->> v_i::text, '')) = v_key_opt then 1 else 0 end as is_correct,
        row_number() over (order by total_score desc, student_id) as rn
      from pg_temp.tmp_ljo_analysis
    ) x;

    if v_d >= 0.40 then v_d_cat := 'Sangat baik';
    elsif v_d >= 0.30 then v_d_cat := 'Baik';
    elsif v_d >= 0.20 then v_d_cat := 'Cukup';
    else v_d_cat := 'Kurang';
    end if;

    select
      case when denom = 0 then null else num / denom end
    into v_r
    from (
      select
        v_n * sum(x * y) - sum(x) * sum(y) as num,
        sqrt(
          (v_n * sum(x * x) - sum(x) * sum(x))
          * (v_n * sum(y * y) - sum(y) * sum(y))
        ) as denom
      from (
        select
          case when upper(coalesce(answers ->> v_i::text, '')) = v_key_opt then 1 else 0 end as x,
          total_score - case when upper(coalesce(answers ->> v_i::text, '')) = v_key_opt then 1 else 0 end as y
        from pg_temp.tmp_ljo_analysis
      ) z
    ) s;

    v_pval := null;
    if v_r is not null and abs(v_r) < 1 and v_n > 3 then
      v_pval := round(
        erfc(abs(atanh(v_r) * sqrt(v_n - 3)) / sqrt(2))::numeric,
        8
      );
    end if;
    v_validity := case
      when v_r is not null and v_pval is not null and v_pval < 0.05 and v_r > 0
        then 'Valid'
      else 'Tidak valid'
    end;

    v_distractors := '{}'::jsonb;
    v_effective := '{}'::jsonb;
    v_note := '';
    v_has_effective := false;
    for v_o in 1..v_subject.options_count loop
      v_opt := chr(64 + v_o);
      select count(*) into v_correct
      from pg_temp.tmp_ljo_analysis
      where upper(coalesce(answers ->> v_i::text, '')) = v_opt;
      v_distractors := v_distractors || jsonb_build_object(v_opt, v_correct);
      if v_opt <> v_key_opt then
        if v_correct::numeric / v_n >= 0.05 then
          v_effective := v_effective || jsonb_build_object(v_opt, true);
          v_has_effective := true;
          v_note := v_note || case when v_note <> '' then '; ' else '' end
            || v_opt || ' ' || round(100.0 * v_correct / v_n, 1) || '% efektif';
        else
          v_effective := v_effective || jsonb_build_object(v_opt, false);
          v_note := v_note || case when v_note <> '' then '; ' else '' end
            || v_opt || ' ' || round(100.0 * v_correct / v_n, 1) || '% kurang';
        end if;
      end if;
    end loop;

    v_recommendation := '';
    if v_d < 0.20 then v_recommendation := 'Daya pembeda rendah; tinjau ulang soal/opsi.'; end if;
    if v_p < 0.30 then
      v_recommendation := v_recommendation || case when v_recommendation <> '' then ' ' else '' end || 'Soal terlalu sukar.';
    elsif v_p > 0.90 then
      v_recommendation := v_recommendation || case when v_recommendation <> '' then ' ' else '' end || 'Soal terlalu mudah.';
    end if;
    if v_validity <> 'Valid' then
      v_recommendation := v_recommendation || case when v_recommendation <> '' then ' ' else '' end || 'Validitas butir rendah.';
    end if;
    if not v_has_effective and v_subject.options_count > 1 then
      v_recommendation := v_recommendation || case when v_recommendation <> '' then ' ' else '' end || 'Pengecoh kurang berfungsi.';
    end if;
    if v_recommendation = '' then v_recommendation := 'Baik'; end if;
    v_flag := case when v_recommendation = 'Baik' then 'Baik' else 'Perlu revisi' end;

    v_items := v_items || jsonb_build_object(
      'item_no', v_i,
      'key_option', v_key_opt,
      'correct_count', v_key_correct,
      'p_value', round(v_p, 6),
      'p_category', v_p_cat,
      'd_value', round(v_d::numeric, 6),
      'd_category', v_d_cat,
      'r_value', round(v_r::numeric, 6),
      'r_pvalue', v_pval,
      'validity', v_validity,
      'distractor_counts', v_distractors,
      'distractor_effective', v_effective,
      'flag', v_flag,
      'recommendation', v_recommendation
    );

    if p_save and v_run_id is not null then
      insert into public.assessment_item_stats
        (analysis_id, item_no, key_option, correct_count, p_value, p_category,
         d_value, d_category, r_value, r_pvalue, validity,
         distractor_counts, distractor_effective, flag, recommendation)
      values
        (v_run_id, v_i, v_key_opt, v_key_correct, round(v_p, 6), v_p_cat,
         round(v_d::numeric, 6), v_d_cat, round(v_r::numeric, 6), v_pval, v_validity,
         v_distractors, v_effective, v_flag, v_recommendation);
    end if;
  end loop;

  return jsonb_build_object(
    'run_id', v_run_id,
    'event_title', v_event.title,
    'subject_name', (select name from public.subjects where id = v_subject.subject_id),
    'classroom_name', v_class_name,
    'n_students', v_n,
    'n_items', v_k,
    'mean_total', v_mean,
    'sd_total', v_sd,
    'reliability', v_reliability,
    'method', 'KR-20',
    'computed_at', now(),
    'items', v_items
  );
end;
$$;
revoke all on function public.assessment_item_analysis(uuid, uuid, boolean) from public;
grant execute on function public.assessment_item_analysis(uuid, uuid, boolean) to authenticated;
