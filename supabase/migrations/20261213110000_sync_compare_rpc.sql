-- =============================================================================
-- Fase 2.6 - RPC Halaman Pembanding (rekonsiliasi Kategori 2)
--   dapodik_compare_rows : daftar selisih Kategori 2 per siswa/field
--   dapodik_compare_resolve : tandai status (acknowledged, pending_dapodik, match)
-- Hanya is_admin(). Kategori 1 tidak muncul (terkunci). Kategori 3 tidak dibandingkan.
-- Rujukan: BLUEPRINT_DAPODIK_BIODATA.md bagian 3.6. Aditif dan idempoten.
-- =============================================================================

create or replace function public.dapodik_compare_rows(
  p_grade_level int default null,
  p_classroom_id uuid default null,
  p_status text default null,
  p_field text default null
) returns table (
  student_id uuid,
  student_name text,
  student_nisd text,
  classroom_name text,
  grade_level int,
  field_key text,
  field_label text,
  value_dapodik text,
  value_sim text,
  status text,
  note text,
  resolved_at timestamptz,
  resolved_by_name text
)
language plpgsql
security definer
set search_path = public
stable
as $$
declare
  v_school uuid;
begin
  v_school := public.current_school_id();
  if v_school is null then raise exception 'NO_SCHOOL'; end if;
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;

  return query
  select
    s.id as student_id,
    s.full_name as student_name,
    s.nisd as student_nisd,
    c.name as classroom_name,
    c.grade_level::int,
    pcs.field_key,
    case pcs.field_key
      when 'address' then 'Alamat Siswa'
      when 'previous_school' then 'Sekolah Asal'
      when 'child_order' then 'Anak Ke-'
      when 'phone_home' then 'Telepon Rumah'
      when 'phone_mobile' then 'HP Siswa'
      when 'father_name' then 'Nama Ayah'
      when 'father_occupation' then 'Pekerjaan Ayah'
      when 'mother_name' then 'Nama Ibu'
      when 'mother_occupation' then 'Pekerjaan Ibu'
      when 'guardian_name' then 'Nama Wali'
      when 'guardian_occupation' then 'Pekerjaan Wali'
      else pcs.field_key
    end as field_label,
    pfv_dap.value as value_dapodik,
    pfv_sim.value as value_sim,
    pcs.status,
    pcs.note,
    pcs.resolved_at,
    u.full_name as resolved_by_name
  from public.profile_compare_status pcs
  join public.students s on s.id = pcs.student_id
  left join public.class_memberships cm on cm.student_id = s.id and cm.is_active
  left join public.classrooms c on c.id = cm.classroom_id
  left join public.profile_field_values pfv_dap on pfv_dap.student_id = s.id
    and pfv_dap.field_key = pcs.field_key and pfv_dap.source = 'dapodik'
  left join public.profile_field_values pfv_sim on pfv_sim.student_id = s.id
    and pfv_sim.field_key = pcs.field_key and pfv_sim.source = 'sim'
  left join public.users u on u.id = pcs.resolved_by
  where pcs.school_id = v_school
    and (p_grade_level is null or c.grade_level = p_grade_level)
    and (p_classroom_id is null or c.id = p_classroom_id)
    and (p_status is null or pcs.status = p_status)
    and (p_field is null or pcs.field_key = p_field)
  order by c.grade_level, c.name, s.full_name, pcs.field_key;
end;
$$;

create or replace function public.dapodik_compare_resolve(
  p_student_id uuid,
  p_field_key text,
  p_action text, -- 'acknowledge' | 'pending_dapodik' | 'copy_to_sim'
  p_note text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid;
  v_status text;
  v_dapodik_val text;
  v_sim_val text;
begin
  v_school := public.current_school_id();
  if v_school is null then raise exception 'NO_SCHOOL'; end if;
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;

  if p_action not in ('acknowledge', 'pending_dapodik', 'copy_to_sim') then
    raise exception 'INVALID_ACTION: pilihan acknowledge, pending_dapodik, atau copy_to_sim';
  end if;

  -- Ambil nilai saat ini
  select value into v_dapodik_val from public.profile_field_values
  where student_id = p_student_id and field_key = p_field_key and source = 'dapodik';
  
  select value into v_sim_val from public.profile_field_values
  where student_id = p_student_id and field_key = p_field_key and source = 'sim';

  if p_action = 'acknowledge' then
    v_status := 'acknowledged';
  elsif p_action = 'pending_dapodik' then
    v_status := 'pending_dapodik';
  elsif p_action = 'copy_to_sim' then
    -- Salin nilai Dapodik ke SIM
    if v_dapodik_val is null then
      delete from public.profile_field_values
      where student_id = p_student_id and field_key = p_field_key and source = 'sim';
    else
      insert into public.profile_field_values (school_id, student_id, field_key, source, value, updated_by)
      values (v_school, p_student_id, p_field_key, 'sim', v_dapodik_val, auth.uid())
      on conflict (student_id, field_key, source)
      do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();
    end if;
    
    -- Setelah disalin, nilai sama -> status match
    v_status := 'match';
  end if;

  -- Update status banding
  update public.profile_compare_status
  set status = v_status,
      note = coalesce(p_note, note),
      resolved_by = case when v_status in ('acknowledged', 'pending_dapodik') then auth.uid() else resolved_by end,
      resolved_at = case when v_status in ('acknowledged', 'pending_dapodik') then now() else resolved_at end
  where school_id = v_school and student_id = p_student_id and field_key = p_field_key;

  -- Audit
  insert into public.audit_logs (school_id, actor_id, action, table_name, record_id, metadata)
  values (
    v_school,
    auth.uid(),
    'COMPARE_RESOLVE',
    'profile_compare_status',
    p_student_id,
    jsonb_build_object(
      'field_key', p_field_key,
      'action', p_action,
      'new_status', v_status,
      'note', p_note
    )
  );

  return jsonb_build_object('ok', true, 'status', v_status);
end;
$$;

revoke all on function public.dapodik_compare_rows(int, uuid, text, text) from public;
grant execute on function public.dapodik_compare_rows(int, uuid, text, text) to authenticated;

revoke all on function public.dapodik_compare_resolve(uuid, text, text, text) from public;
grant execute on function public.dapodik_compare_resolve(uuid, text, text, text) to authenticated;
