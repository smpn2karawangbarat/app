-- =============================================================================
-- 0017 — Grant DML untuk tabel baru
-- Supabase pada proyek ini tidak otomatis memberi SELECT/INSERT/UPDATE/DELETE
-- kepada role authenticated untuk tabel yang dibuat lewat migrasi. RLS saja
-- tidak cukup: tanpa GRANT, PostgREST mengembalikan
-- "permission denied for table ...".
-- =============================================================================

grant usage on schema public to authenticated;

grant select, insert, update, delete
  on public.student_learning_emails
  to authenticated;
grant all
  on public.student_learning_emails
  to service_role;

grant select, insert, update, delete
  on public.extracurriculars
  to authenticated;
grant all
  on public.extracurriculars
  to service_role;

grant select, insert, update, delete
  on public.extracurricular_members
  to authenticated;
grant all
  on public.extracurricular_members
  to service_role;
