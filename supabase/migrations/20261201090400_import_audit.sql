-- =============================================================================
-- 0005 — Import tracking & audit
-- =============================================================================

create table if not exists public.dapodik_imports (
  id             uuid primary key default gen_random_uuid(),
  school_id      uuid not null references public.schools(id) on delete cascade,
  entity         public.import_entity not null,
  status         public.import_status not null default 'draft',
  file_name      text,
  file_hash      text,                    -- SHA-256 file asli
  row_count      integer not null default 0,
  success_count  integer not null default 0,
  update_count   integer not null default 0,
  skip_count     integer not null default 0,
  error_count    integer not null default 0,
  review_count   integer not null default 0,
  strategy       text not null default 'upsert',
  summary        jsonb not null default '{}'::jsonb,
  backup         jsonb not null default '{}'::jsonb,  -- snapshot before-image
  created_by     uuid references public.users(id) on delete set null,
  created_at     timestamptz not null default now(),
  rolled_back_at timestamptz,
  rolled_back_by uuid references public.users(id) on delete set null
);

create index if not exists idx_dapodik_imports_school on public.dapodik_imports(school_id, created_at desc);
create index if not exists idx_dapodik_imports_entity on public.dapodik_imports(entity);
-- Cegah impor file yang sama dua kali untuk entitas yang sama (idempotency).
-- Hanya status sukses yang dianggap final; file gagal/di-rollback boleh diimpor ulang.
create unique index if not exists uq_dapodik_imports_file
  on public.dapodik_imports(school_id, entity, file_hash)
  where file_hash is not null and file_hash <> ''
    and status in ('completed', 'completed_with_warnings');

create table if not exists public.import_issues (
  id           bigserial primary key,
  import_id    uuid not null references public.dapodik_imports(id) on delete cascade,
  row_number   integer,
  severity     text not null default 'error',  -- error | warning | review
  code         text not null,
  message      text not null,
  raw_row      jsonb,
  created_at   timestamptz not null default now()
);
create index if not exists idx_import_issues_import on public.import_issues(import_id);

create table if not exists public.audit_logs (
  id           bigserial primary key,
  school_id    uuid references public.schools(id) on delete set null,
  actor_id     uuid references public.users(id) on delete set null,
  table_name   text not null,
  record_id    text,
  action       text not null,                -- INSERT | UPDATE | DELETE | IMPORT | ROLLBACK
  old_values   jsonb,
  new_values   jsonb,
  metadata     jsonb not null default '{}'::jsonb,
  ip_address   inet,
  changed_at   timestamptz not null default now()
);
create index if not exists idx_audit_logs_school on public.audit_logs(school_id, changed_at desc);
create index if not exists idx_audit_logs_table on public.audit_logs(table_name, record_id);
create index if not exists idx_audit_logs_actor on public.audit_logs(actor_id, changed_at desc);
