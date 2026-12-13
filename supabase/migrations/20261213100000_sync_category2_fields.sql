-- =============================================================================
-- Fase 2.0 - Penyesuaian skema Kategori 2 sesuai BLUEPRINT bagian 1B
--   * profile_field_values / profile_compare_status: tambah field_key ortu/wali
--     Kategori 2 (nama + pekerjaan). Kunci lama (rt, rw, kelurahan, kecamatan)
--     tetap diizinkan agar data dan tes Fase 1 tidak pecah; sinkron v2.0 tidak
--     lagi mengirimnya (Kategori 3).
--   * student_guardians.is_alive : status hidup Ayah/Ibu (Kategori 3)
--   * biodata_supplements.has_guardian : radio "Mempunyai Wali" (Kategori 3)
-- Aditif dan idempoten. Tabel inti tidak diubah.
-- =============================================================================

-- 1) Ganti CHECK field_key pada dua tabel (nama constraint dicari dinamis)
do $$
declare
  r record;
begin
  for r in
    select c.conrelid::regclass as tbl, c.conname
    from pg_constraint c
    where c.contype = 'c'
      and c.conrelid in ('public.profile_field_values'::regclass,
                         'public.profile_compare_status'::regclass)
      and pg_get_constraintdef(c.oid) ilike '%field_key%'
  loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
  end loop;
end $$;

alter table public.profile_field_values
  add constraint ck_profile_field_values_key check (field_key in (
    'address','previous_school','child_order','phone_home','phone_mobile',
    'father_name','father_occupation','mother_name','mother_occupation',
    'guardian_name','guardian_occupation',
    'rt','rw','kelurahan','kecamatan'));

alter table public.profile_compare_status
  add constraint ck_profile_compare_status_key check (field_key in (
    'address','previous_school','child_order','phone_home','phone_mobile',
    'father_name','father_occupation','mother_name','mother_occupation',
    'guardian_name','guardian_occupation',
    'rt','rw','kelurahan','kecamatan'));

-- 2) Kolom suplemen Kategori 3
alter table public.student_guardians
  add column if not exists is_alive boolean;

alter table public.biodata_supplements
  add column if not exists has_guardian boolean;
