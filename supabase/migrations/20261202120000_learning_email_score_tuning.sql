-- =============================================================================
-- 0020 — Tuning skor validasi email belajar
--   * 0 token nama cocok  -> ditolak (indikasi email milik siswa lain).
--   * 1 token nama cocok  -> diimpor dengan peringatan (nama tengah/inisial).
--   * 2+ token nama cocok -> valid (email biasanya memakai nama depan + tengah).
-- =============================================================================

create or replace function public.learning_email_check(p_email text, p_name text)
returns jsonb
language plpgsql
immutable
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_local text;
  v_flat text;
  v_tokens text[];
  v_sig_count int := 0;
  v_match_count int := 0;
begin
  if v_email = '' or v_email in ('-', '—') then
    return jsonb_build_object('ok', false, 'reason', 'EMAIL_KOSONG');
  end if;

  if v_email !~ '^[a-z0-9._%+-]+@smp\.belajar\.id$' then
    return jsonb_build_object('ok', false, 'reason', 'DOMAIN_TIDAK_SESUAI');
  end if;

  v_local := split_part(v_email, '@', 1);
  v_flat := regexp_replace(v_local, '[^a-z]', '', 'g');
  v_tokens := regexp_split_to_array(public.normalize_name(p_name), '\s+');

  select count(*) into v_sig_count
  from unnest(v_tokens) t
  where length(t) >= 3;

  if v_sig_count = 0 then
    select count(*) into v_match_count
    from unnest(v_tokens) t
    where length(t) > 0 and position(t in v_flat) > 0;

    if v_match_count = 0 then
      return jsonb_build_object('ok', false, 'reason', 'EMAIL_TIDAK_COCOK_NAMA');
    end if;
    return jsonb_build_object('ok', true, 'warning', false);
  end if;

  select count(*) into v_match_count
  from unnest(v_tokens) t
  where length(t) >= 3 and position(left(t, 3) in v_flat) > 0;

  if v_match_count = 0 then
    return jsonb_build_object('ok', false, 'reason', 'EMAIL_TIDAK_COCOK_NAMA');
  end if;

  return jsonb_build_object(
    'ok', true,
    'warning', v_match_count = 1 and v_sig_count > 1
  );
end;
$$;

revoke all on function public.learning_email_check(text, text) from public;
grant execute on function public.learning_email_check(text, text) to authenticated;
