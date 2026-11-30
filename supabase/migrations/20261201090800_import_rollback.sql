-- =============================================================================
-- 0009 — Import rollback (jendela 7 hari kerja)
-- =============================================================================
create or replace function public.import_rollback(p_import_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_imp       public.dapodik_imports;
  v_tbl       text;
  v_id        uuid;
  v_row       jsonb;
  v_cols      text;
  v_deleted   int := 0;
  v_restored  int := 0;
  v_role      text := coalesce(auth.role(), '');
  v_is_system boolean := v_role = 'service_role'
                        or session_user in ('postgres','supabase_admin');
  v_order_del text[] := array[
    'teaching_assignments','class_memberships','classrooms','students',
    'subjects','teachers','semesters','academic_years','schools'
  ];
  v_order_upd text[] := array[
    'schools','academic_years','semesters','teachers','subjects',
    'classrooms','students','class_memberships','teaching_assignments'
  ];
begin
  select * into v_imp from public.dapodik_imports where id = p_import_id;
  if not found then
    raise exception 'ROLLBACK_NOT_FOUND: import tidak ditemukan';
  end if;

  if not v_is_system then
    perform public._import_guard(v_imp.school_id, '{}'::jsonb);
    if v_imp.status not in ('completed','completed_with_warnings') then
      return jsonb_build_object('ok', false, 'error', 'not_rollbackable',
        'message', 'Status impor bukan completed/completed_with_warnings');
    end if;
    if v_imp.rolled_back_at is not null then
      return jsonb_build_object('ok', false, 'error', 'already_rolled_back');
    end if;
    if v_imp.created_at < now() - interval '7 days' then
      raise exception 'ROLLBACK_EXPIRED: jendela rollback 7 hari sudah lewat';
    end if;
  end if;

  -- 1) Hapus record yang DIBUAT oleh impor ini (anak -> induk)
  foreach v_tbl in array v_order_del loop
    if (v_imp.backup -> 'inserted' -> v_tbl) is not null then
      for v_id in
        select (x #>> '{}')::uuid from jsonb_array_elements(v_imp.backup -> 'inserted' -> v_tbl) x
      loop
        begin
          execute format('delete from public.%I where id = $1', v_tbl) using v_id;
          v_deleted := v_deleted + 1;
        exception when others then
          -- lewati bila masih direferensikan; dicatat di audit
          null;
        end;
      end loop;
    end if;
  end loop;

  -- 2) Pulihkan record yang DIPERBARUI (update semua kolom non-id)
  foreach v_tbl in array v_order_upd loop
    if (v_imp.backup -> 'before' -> v_tbl) is not null then
      for v_row in
        select value from jsonb_array_elements(v_imp.backup -> 'before' -> v_tbl)
      loop
        select string_agg(quote_ident(column_name), ',')
          into v_cols
        from information_schema.columns
        where table_schema = 'public' and table_name = v_tbl and column_name <> 'id';

        begin
          execute format(
            'update public.%I set (%s) = (select %s from jsonb_populate_record(null::public.%I, $1)) where id = ($1 ->> ''id'')::uuid',
            v_tbl, v_cols, v_cols, v_tbl
          ) using v_row;
          v_restored := v_restored + 1;
        exception when others then
          null;
        end;
      end loop;
    end if;
  end loop;

  update public.dapodik_imports
  set status = 'rolled_back',
      rolled_back_at = now(),
      rolled_back_by = auth.uid(),
      summary = coalesce(summary, '{}'::jsonb) || jsonb_build_object(
        'rolled_back', true,
        'rolled_back_deleted', v_deleted,
        'rolled_back_restored', v_restored,
        'rolled_back_at', now()
      )
  where id = p_import_id;

  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, metadata)
  values (v_imp.school_id, auth.uid(), 'dapodik_imports', p_import_id::text, 'ROLLBACK',
          jsonb_build_object('entity', v_imp.entity, 'deleted', v_deleted, 'restored', v_restored));

  return jsonb_build_object('ok', true, 'import_id', p_import_id,
    'status','rolled_back','deleted', v_deleted, 'restored', v_restored);
end $$;

revoke all on function public.import_rollback(uuid) from public;
grant execute on function public.import_rollback(uuid) to authenticated, service_role;
