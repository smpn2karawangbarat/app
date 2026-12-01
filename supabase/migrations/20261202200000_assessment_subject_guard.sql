-- =============================================================================
-- 0028 — Guard mapel PH/PTS guru: hanya mapel yang diampu di kelas tersebut
-- =============================================================================

create or replace function public.assessment_subject_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_classroom uuid;
begin
  if public.is_admin() then
    return new;
  end if;

  select classroom_id into v_classroom
  from public.assessment_events
  where id = new.event_id;

  if v_classroom is null then
    raise exception 'MAPEL_HANYA_UNTUK_KELAS' using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.teaching_assignments ta
    where ta.teacher_id = public.current_teacher_id()
      and ta.classroom_id = v_classroom
      and ta.subject_id = new.subject_id
  ) then
    raise exception 'MAPEL_BUKAN_TUGAS_ANDA' using errcode = '42501';
  end if;

  return new;
end;
$$;
revoke all on function public.assessment_subject_guard() from public;

drop trigger if exists trg_assessment_subject_guard on public.assessment_subjects;
create trigger trg_assessment_subject_guard
  before insert or update of event_id, subject_id on public.assessment_subjects
  for each row execute function public.assessment_subject_guard();
