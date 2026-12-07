-- =============================================================================
-- 0045 — Normalisasi kunci jawaban: pemisah PIPE "|" diubah menjadi koma
--   Berlaku untuk input manual, impor jadwal, maupun update langsung.
--   Hanya untuk mode "delimiter"; mode "string" tidak diubah.
-- =============================================================================

create or replace function public.trg_answer_key_normalize()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if lower(coalesce(new.key_mode, 'delimiter')) = 'delimiter' then
    new.answer_key := regexp_replace(coalesce(new.answer_key, ''), '\s*\|\s*', ',', 'g');
  end if;
  return new;
end;
$$;

drop trigger if exists trg_answer_key_normalize on public.assessment_answer_keys;
create trigger trg_answer_key_normalize
  before insert or update of answer_key, key_mode on public.assessment_answer_keys
  for each row execute function public.trg_answer_key_normalize();
