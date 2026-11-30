-- =============================================================================
-- 0010 — Ringkasan keamanan (untuk halaman Sistem > Keamanan & RLS)
-- Membaca katalog pg sehingga frontend bisa menampilkan status RLS & policy.
-- =============================================================================
create or replace function public.security_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
declare
  v_tables jsonb;
  v_funcs jsonb;
begin
  if auth.uid() is not null and not public.is_staff() then
    raise exception 'FORBIDDEN: hanya staf sekolah yang dapat melihat ringkasan keamanan';
  end if;

  select coalesce(jsonb_agg(
           jsonb_build_object(
             'table', c.relname,
             'rls_enabled', c.relrowsecurity,
             'policy_count', (
               select count(*) from pg_policies p
               where p.schemaname = 'public' and p.tablename = c.relname
             )
           ) order by c.relname
         ), '[]'::jsonb)
    into v_tables
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r';

  select coalesce(jsonb_agg(
           jsonb_build_object(
             'function', p.proname,
             'security_definer', p.prosecdef
           ) order by p.proname
         ), '[]'::jsonb)
    into v_funcs
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname in (
      'resolve_login_identifier','current_user_context','import_apply',
      'import_rollback','current_school_id','is_admin','is_staff',
      'current_teacher_id','current_student_id'
    );

  return jsonb_build_object(
    'tables', v_tables,
    'functions', v_funcs,
    'checked_at', now()
  );
end $$;

revoke all on function public.security_overview() from public;
grant execute on function public.security_overview() to authenticated, service_role;
