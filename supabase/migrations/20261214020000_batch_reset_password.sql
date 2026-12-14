-- =============================================================================
-- Fase 4.1 - Batch Reset Password untuk Guru, Siswa, dan Orang Tua
-- RPC: admin_batch_reset_password(user_ids[], p_password)
-- Hanya is_admin(). Tidak berlaku untuk akun admin/superadmin.
-- Rujukan: Request Blok B2. Aditif dan idempoten.
-- =============================================================================

create or replace function public.admin_batch_reset_password(
  p_user_ids uuid[],
  p_password text
) returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_school uuid := public.current_school_id();
  v_actor uuid := auth.uid();
  v_total int := 0;
  v_success int := 0;
  v_skipped int := 0;
  v_errors int := 0;
  v_user_id uuid;
  v_role text;
  v_full_name text;
  v_username text;
  v_results jsonb := '[]'::jsonb;
begin
  if v_actor is null or v_school is null then
    raise exception 'UNAUTHORIZED' using errcode = '42501';
  end if;
  if not public.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if length(coalesce(p_password, '')) < 8 then
    raise exception 'PASSWORD_MINIMAL_8_KARAKTER' using errcode = '22023';
  end if;
  if p_user_ids is null or array_length(p_user_ids, 1) is null then
    raise exception 'USER_IDS_KOSONG' using errcode = '22023';
  end if;
  if array_length(p_user_ids, 1) > 100 then
    raise exception 'MAKSIMAL_100_AKUN_PER_BATCH' using errcode = '22023';
  end if;

  v_total := array_length(p_user_ids, 1);

  foreach v_user_id in array p_user_ids loop
    begin
      select u.primary_role::text, u.full_name, ui.value
      into v_role, v_full_name, v_username
      from public.users u
      left join public.user_identities ui on ui.user_id = u.id and ui.identity_type = 'username' and ui.is_primary
      where u.id = v_user_id and u.school_id = v_school;

      if not found then
        v_skipped := v_skipped + 1;
        v_results := v_results || jsonb_build_object(
          'user_id', v_user_id,
          'status', 'skipped',
          'message', 'Akun tidak ditemukan atau bukan milik sekolah ini'
        );
        continue;
      end if;

      -- Tolak jika role admin/superadmin
      if v_role in ('superadmin', 'operator', 'kepala_sekolah') then
        v_skipped := v_skipped + 1;
        v_results := v_results || jsonb_build_object(
          'user_id', v_user_id,
          'full_name', v_full_name,
          'username', v_username,
          'status', 'skipped',
          'message', 'Akun admin tidak dapat direset massal'
        );
        continue;
      end if;

      -- Reset password
      update auth.users
      set encrypted_password = crypt(p_password, gen_salt('bf')),
          updated_at = now()
      where id = v_user_id;

      if not found then
        raise exception 'GAGAL_UPDATE_AUTH_USER';
      end if;

      -- Audit
      insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, metadata)
      values (
        v_school, v_actor, 'users', v_user_id::text,
        'BATCH_RESET_PASSWORD',
        jsonb_build_object('role', v_role, 'username', v_username)
      );

      v_success := v_success + 1;
      v_results := v_results || jsonb_build_object(
        'user_id', v_user_id,
        'full_name', v_full_name,
        'username', v_username,
        'role', v_role,
        'status', 'success'
      );

    exception when others then
      v_errors := v_errors + 1;
      v_results := v_results || jsonb_build_object(
        'user_id', v_user_id,
        'full_name', coalesce(v_full_name, ''),
        'username', coalesce(v_username, ''),
        'status', 'error',
        'message', SQLERRM
      );
    end;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'total', v_total,
    'success', v_success,
    'skipped', v_skipped,
    'errors', v_errors,
    'password', p_password,
    'results', v_results
  );
end $$;

revoke all on function public.admin_batch_reset_password(uuid[], text) from public;
grant execute on function public.admin_batch_reset_password(uuid[], text) to authenticated;
