-- =============================================================================
-- 0022 — Perbaikan presence: event login tidak menimpa menu aktif
-- Heartbeat dari Layout yang mengisi current_path/current_label.
-- =============================================================================

create or replace function public.log_auth_event(
  p_event text,
  p_user_agent text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
begin
  if auth.uid() is null or v_school is null then
    return jsonb_build_object('ok', false);
  end if;
  if p_event not in ('login', 'logout') then
    raise exception 'EVENT_TIDAK_VALID' using errcode = '22023';
  end if;
  insert into public.user_login_events (school_id, user_id, event, user_agent)
  values (v_school, auth.uid(), p_event, left(p_user_agent, 300));
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.log_auth_event(text, text) from public;
grant execute on function public.log_auth_event(text, text) to authenticated;
