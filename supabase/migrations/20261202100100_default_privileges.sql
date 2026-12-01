-- =============================================================================
-- 0018 — Default privileges untuk tabel/sequence baru
-- Mencegah error "permission denied for table ..." pada tabel yang dibuat
-- setelah migrasi ini. RLS tetap menjadi penjaga akses baris.
-- =============================================================================

alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;

alter default privileges in schema public
  grant all on tables to service_role;

alter default privileges in schema public
  grant usage, select on sequences to authenticated;

alter default privileges in schema public
  grant all on sequences to service_role;
