-- =============================================================================
-- 0023 — Koreksi tanggal tahun pelajaran 2026/2027 & semester
-- Di staging, start_date 2026/2027 sempat tercatat 2027-07-01 sehingga
-- kode cohort foto menjadi 2728. Tanggal kanonik diperbaiki di sini.
-- =============================================================================

update public.academic_years
set start_date = '2026-07-01',
    end_date = '2027-06-30',
    updated_at = now()
where code = '2026/2027'
  and (start_date is null or start_date <> '2026-07-01' or end_date is null or end_date <> '2027-06-30');

update public.semesters
set start_date = '2026-07-01',
    end_date = '2026-12-31',
    updated_at = now()
where code = '20261'
  and (start_date is null or start_date <> '2026-07-01' or end_date is null or end_date <> '2026-12-31');

update public.semesters
set start_date = '2027-01-01',
    end_date = '2027-06-30',
    updated_at = now()
where code in ('20262')
  and (start_date is null or start_date <> '2027-01-01' or end_date is null or end_date <> '2027-06-30');
