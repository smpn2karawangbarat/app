-- =============================================================================
-- 0001 — Extensions & Enums
-- Sistem Informasi Sekolah
-- =============================================================================
create extension if not exists pgcrypto;

-- Role yang dipakai aplikasi
do $$ begin
  create type public.app_role as enum (
    'superadmin',      -- pemilik teknis, kelola semua
    'operator',        -- operator Dapodik / import
    'kepala_sekolah',  -- baca semua, approval
    'guru',            -- guru mata pelajaran
    'wali_kelas',      -- guru dengan amanah wali kelas
    'siswa'            -- peserta didik
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.gender_type as enum ('L', 'P');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.import_status as enum (
    'draft',
    'validating',
    'failed',
    'completed',
    'completed_with_warnings',
    'rolled_back'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.import_entity as enum (
    'school',
    'academic_period',
    'teacher',
    'student',
    'classroom',
    'class_membership',
    'subject',
    'teaching_assignment'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.identity_type as enum ('username', 'nip', 'nisn', 'nipd', 'email');
exception when duplicate_object then null; end $$;

-- Trigger updated_at generik
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
