-- =============================================================================
-- 0051 - Fase 1.0: nilai enum app_role 'orang_tua' (Portal Orang Tua, D-3/D-4)
--   Sengaja dipisah dari migrasi lain: nilai enum baru tidak boleh dipakai di
--   transaksi yang sama dengan ALTER TYPE ... ADD VALUE. Seed baris roles untuk
--   orang_tua ada di migrasi berikutnya (20261213090100_guardian_accounts.sql).
--   Aditif dan idempoten; tabel inti tidak diubah.
-- Rujukan: BLUEPRINT_DAPODIK_BIODATA.md bagian 1A dan 5.
-- =============================================================================

alter type public.app_role add value if not exists 'orang_tua';
