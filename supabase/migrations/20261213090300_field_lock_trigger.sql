-- =============================================================================
-- 0054 - Fase 1.3: trigger kunci field Kategori 1 pada public.students
--   Kategori 1 (mutlak = Dapodik, read-only di SIM):
--     full_name, normalized_name (turunan full_name), nisn, nisd,
--     birth_place, birth_date, gender, religion (D-7: agama terkunci)
--   Penegakan di database, bukan hanya UI:
--     * DITOLAK : UPDATE langsung dari klien (current_user = authenticated/anon),
--                 termasuk Admin yang memanipulasi UI.
--     * DIIZINKAN: (a) fungsi SECURITY DEFINER milik pemilik skema, yaitu RPC
--                 import lama (import_apply + rollback) dan RPC sinkron Fase 2;
--                 (b) sesi yang menyalakan set_config('app.sync_ctx','on',true).
--   Kolom user_id, status, is_active, dapodik_id TIDAK dikunci (generator akun,
--   kelulusan/pindah, dan pemetaan ID tetap berjalan).
--   Tabel inti tidak diubah strukturnya; hanya trigger ditambahkan. INSERT tidak
--   dibatasi di sini (siswa baru berasal dari import/sinkron lewat RPC).
--   Catatan audit: penolakan membatalkan transaksi sehingga tidak bisa menulis
--   audit_logs di dalam trigger ini; perubahan sah dicatat oleh RPC pemanggil.
-- Rujukan: BLUEPRINT_DAPODIK_BIODATA.md bagian 1A (D-7), 3.5, 4.3.
-- Aditif dan idempoten.
-- =============================================================================

create or replace function public.students_lock_category1()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_changed text[] := '{}';
begin
  -- Jalur sah 1: sesi sinkron/import menyalakan konteks secara eksplisit.
  if coalesce(current_setting('app.sync_ctx', true), '') = 'on' then
    return new;
  end if;

  -- Jalur sah 2: fungsi SECURITY DEFINER (current_user = pemilik fungsi).
  -- Hanya peran klien PostgREST yang ditolak.
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if new.full_name       is distinct from old.full_name       then v_changed := v_changed || text 'full_name'; end if;
  if new.normalized_name is distinct from old.normalized_name then v_changed := v_changed || text 'normalized_name'; end if;
  if new.nisn            is distinct from old.nisn            then v_changed := v_changed || text 'nisn'; end if;
  if new.nisd            is distinct from old.nisd            then v_changed := v_changed || text 'nisd'; end if;
  if new.birth_place     is distinct from old.birth_place     then v_changed := v_changed || text 'birth_place'; end if;
  if new.birth_date      is distinct from old.birth_date      then v_changed := v_changed || text 'birth_date'; end if;
  if new.gender          is distinct from old.gender          then v_changed := v_changed || text 'gender'; end if;
  if new.religion        is distinct from old.religion        then v_changed := v_changed || text 'religion'; end if;

  if array_length(v_changed, 1) is not null then
    raise exception 'FIELD_LOCKED: kolom Kategori 1 (%) hanya dapat diubah lewat Dapodik + sinkron ulang', array_to_string(v_changed, ', ')
      using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_students_lock_category1 on public.students;
create trigger trg_students_lock_category1
  before update on public.students
  for each row execute function public.students_lock_category1();

comment on function public.students_lock_category1() is
  'Fase 1.3: menolak perubahan langsung kolom Kategori 1 students dari peran klien; RPC definer dan app.sync_ctx=on diizinkan.';
