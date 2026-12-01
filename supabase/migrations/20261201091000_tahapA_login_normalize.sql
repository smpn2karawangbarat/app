-- =============================================================================
-- 0010 — Tahap A: normalisasi identitas login (trim) + konsistensi resolver
-- =============================================================================
-- Sumber kebenaran wali kelas: public.teaching_assignments.is_homeroom = true.
-- public.user_roles.scope_classroom_id tetap dipakai untuk scoping role wali_kelas,
-- namun daftar kelas wali di current_user_context() diambil dari teaching_assignments.
-- =============================================================================

-- 1) Normalisasi data lama: buang spasi ujung pada value identitas.
update public.user_identities
set value = trim(value)
where value <> trim(value);

-- 2) resolver: trim kedua sisi (idempotent, create or replace).
create or replace function public.resolve_login_identifier(p_identifier text)
returns text
language sql stable security definer set search_path = public
as $$
  select u.email
  from public.user_identities ui
  join public.users u on u.id = ui.user_id
  where lower(trim(ui.value)) = lower(trim(p_identifier))
    and u.is_active
  order by ui.is_primary desc
  limit 1
$$;

revoke all on function public.resolve_login_identifier(text) from public;
grant execute on function public.resolve_login_identifier(text) to anon, authenticated;

-- 3) Pencegah spasi ujung saat insert/update identitas (trigger).
create or replace function public.trim_user_identity_value()
returns trigger
language plpgsql
as $$
begin
  new.value := trim(new.value);
  return new;
end $$;

do $$
begin
  drop trigger if exists trg_user_identities_trim on public.user_identities;
  create trigger trg_user_identities_trim
    before insert or update on public.user_identities
    for each row execute function public.trim_user_identity_value();
end $$;
