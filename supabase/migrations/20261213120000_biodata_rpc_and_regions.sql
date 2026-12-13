-- =============================================================================
-- Fase 3 - Biodata Rapor Digital, Referensi Wilayah, & Pengaturan Kepsek
--   * biodata_supplements.dusun (aditif; tidak dicetak, hanya untuk formulir)
--   * Seed region_reference Kab. Karawang untuk sekolah NPSN 20217931
--   * Helper: is_biodata_period_open, resolve_active_kepsek
--   * RPC Pengaturan (Admin): biodata_settings_get, biodata_period_upsert,
--     biodata_print_settings_save, biodata_kepsek_save, biodata_kepsek_delete,
--     biodata_region_upsert, biodata_region_delete
--   * RPC Biodata (RBAC Admin/Kepsek/Walas/Siswa/Ortu):
--     biodata_list, biodata_detail, biodata_batch_print_data,
--     biodata_save_student, biodata_save_guardian,
--     biodata_submit, biodata_validate, biodata_finalize, biodata_unlock
--   * Policy baca foto untuk orang tua tertaut (persiapan Fase 3/4 cetak)
-- Rujukan: BLUEPRINT_DAPODIK_BIODATA.md bagian 4.1 - 4.5. Aditif & idempoten.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1) Kolom dusun pada biodata_supplements
-- ---------------------------------------------------------------------------
alter table public.biodata_supplements
  add column if not exists dusun text;

-- ---------------------------------------------------------------------------
-- 2) Izinkan orang tua tertaut membaca pas foto anak (storage + student_photos)
-- ---------------------------------------------------------------------------
create or replace function public.can_view_student_photo_path(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_staff()
      or public.is_walas_of_student(public.student_id_from_photo_path(p_name))
      or public.student_id_from_photo_path(p_name) = public.current_student_id()
      or public.is_guardian_of(public.student_id_from_photo_path(p_name))
$$;
grant execute on function public.can_view_student_photo_path(text) to authenticated;

drop policy if exists student_photos_select_ortu on public.student_photos;
create policy student_photos_select_ortu on public.student_photos
  for select to authenticated
  using (school_id = public.current_school_id() and public.is_guardian_of(student_id));

-- ---------------------------------------------------------------------------
-- 3) Seed region_reference Kab. Karawang (Perda 16/2023) untuk NPSN 20217931
-- ---------------------------------------------------------------------------
do $$
declare
  v_school uuid;
begin
  select id into v_school from public.schools where npsn = '20217931' limit 1;
  if v_school is not null then
    insert into public.region_reference (school_id, kecamatan, name, type) values
      -- Karawang Barat (Kelurahan)
      (v_school, 'Karawang Barat', 'Adiarsa Barat', 'Kelurahan'),
      (v_school, 'Karawang Barat', 'Karangpawitan', 'Kelurahan'),
      (v_school, 'Karawang Barat', 'Karawang Kulon', 'Kelurahan'),
      (v_school, 'Karawang Barat', 'Mekarjati', 'Kelurahan'),
      (v_school, 'Karawang Barat', 'Nagasari', 'Kelurahan'),
      (v_school, 'Karawang Barat', 'Tanjungmekar', 'Kelurahan'),
      (v_school, 'Karawang Barat', 'Tanjungpura', 'Kelurahan'),
      (v_school, 'Karawang Barat', 'Tunggakjati', 'Kelurahan'),
      -- Karawang Timur (Kelurahan & Desa)
      (v_school, 'Karawang Timur', 'Adiarsa Timur', 'Kelurahan'),
      (v_school, 'Karawang Timur', 'Karawang Wetan', 'Kelurahan'),
      (v_school, 'Karawang Timur', 'Palumbonsari', 'Kelurahan'),
      (v_school, 'Karawang Timur', 'Plawad', 'Kelurahan'),
      (v_school, 'Karawang Timur', 'Kondangjaya', 'Desa'),
      (v_school, 'Karawang Timur', 'Margasari', 'Desa'),
      (v_school, 'Karawang Timur', 'Tegalsawah', 'Desa'),
      (v_school, 'Karawang Timur', 'Warungbambu', 'Desa'),
      -- Telukjambe Timur (Desa)
      (v_school, 'Telukjambe Timur', 'Pinayungan', 'Desa'),
      (v_school, 'Telukjambe Timur', 'Purwadana', 'Desa'),
      (v_school, 'Telukjambe Timur', 'Puseurjaya', 'Desa'),
      (v_school, 'Telukjambe Timur', 'Sirnabaya', 'Desa'),
      (v_school, 'Telukjambe Timur', 'Sukaharja', 'Desa'),
      (v_school, 'Telukjambe Timur', 'Sukaluyu', 'Desa'),
      (v_school, 'Telukjambe Timur', 'Sukamakmur', 'Desa'),
      (v_school, 'Telukjambe Timur', 'Telukjambe', 'Desa'),
      (v_school, 'Telukjambe Timur', 'Wadas', 'Desa'),
      -- Telukjambe Barat (Desa)
      (v_school, 'Telukjambe Barat', 'Karangligar', 'Desa'),
      (v_school, 'Telukjambe Barat', 'Karangmulya', 'Desa'),
      (v_school, 'Telukjambe Barat', 'Margakaya', 'Desa'),
      (v_school, 'Telukjambe Barat', 'Margamulya', 'Desa'),
      (v_school, 'Telukjambe Barat', 'Mekarmulya', 'Desa'),
      (v_school, 'Telukjambe Barat', 'Mulyajaya', 'Desa'),
      (v_school, 'Telukjambe Barat', 'Parungsari', 'Desa'),
      (v_school, 'Telukjambe Barat', 'Wanajaya', 'Desa'),
      (v_school, 'Telukjambe Barat', 'Wanakerta', 'Desa'),
      (v_school, 'Telukjambe Barat', 'Wanasari', 'Desa'),
      -- Klari (Desa)
      (v_school, 'Klari', 'Anggadita', 'Desa'),
      (v_school, 'Klari', 'Belendung', 'Desa'),
      (v_school, 'Klari', 'Cibalongsari', 'Desa'),
      (v_school, 'Klari', 'Cimahi', 'Desa'),
      (v_school, 'Klari', 'Curug', 'Desa'),
      (v_school, 'Klari', 'Duren', 'Desa'),
      (v_school, 'Klari', 'Gintungkerta', 'Desa'),
      (v_school, 'Klari', 'Karanganyar', 'Desa'),
      (v_school, 'Klari', 'Kiarapayung', 'Desa'),
      (v_school, 'Klari', 'Klari', 'Desa'),
      (v_school, 'Klari', 'Pancawati', 'Desa'),
      (v_school, 'Klari', 'Sumurkondang', 'Desa'),
      (v_school, 'Klari', 'Walahar', 'Desa')
    on conflict (school_id, kecamatan, name) do nothing;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 4) Helper internal: periode, tahun pelajaran, kepsek aktif
-- ---------------------------------------------------------------------------
create or replace function public._biodata_resolve_ay(
  p_school_id uuid,
  p_academic_year_id uuid default null,
  p_student_id uuid default null
) returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_ay uuid := p_academic_year_id;
begin
  if v_ay is not null then
    return v_ay;
  end if;

  if p_student_id is not null then
    select c.academic_year_id into v_ay
    from public.class_memberships cm
    join public.classrooms c on c.id = cm.classroom_id
    join public.academic_years ay on ay.id = c.academic_year_id
    where cm.student_id = p_student_id
      and cm.is_active
      and c.school_id = p_school_id
    order by ay.start_date desc nulls last, ay.code desc
    limit 1;
    if v_ay is not null then
      return v_ay;
    end if;
  end if;

  select id into v_ay
  from public.academic_years
  where school_id = p_school_id and is_active
  order by start_date desc nulls last, code desc
  limit 1;

  if v_ay is null then
    select id into v_ay
    from public.academic_years
    where school_id = p_school_id
    order by start_date desc nulls last, code desc
    limit 1;
  end if;

  return v_ay;
end $$;

create or replace function public.is_biodata_period_open(
  p_school_id uuid,
  p_academic_year_id uuid
) returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.biodata_periods bp
    where bp.school_id = p_school_id
      and bp.academic_year_id = p_academic_year_id
      and bp.is_open = true
      and (bp.opens_at is null or now() >= bp.opens_at)
      and (bp.closes_at is null or now() <= bp.closes_at)
  )
$$;

create or replace function public.resolve_active_kepsek(
  p_school_id uuid,
  p_academic_year_id uuid default null
) returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_row public.kepala_sekolah_periode%rowtype;
  v_in_last_3 boolean := true;
begin
  if p_academic_year_id is not null then
    -- Cek apakah tahun pelajaran masih masuk 3 tahun pelajaran terakhir
    select exists (
      select 1 from (
        select id from public.academic_years
        where school_id = p_school_id
        order by start_date desc nulls last, code desc
        limit 3
      ) recent where recent.id = p_academic_year_id
    ) into v_in_last_3;

    select * into v_row
    from public.kepala_sekolah_periode
    where school_id = p_school_id
      and academic_year_id = p_academic_year_id
      and is_active = true
    order by updated_at desc
    limit 1;

    if v_row.id is not null then
      return jsonb_build_object(
        'id', v_row.id,
        'full_name', v_row.full_name,
        'nip', v_row.nip,
        'signature_path', v_row.signature_path,
        'is_default', v_row.is_default,
        'academic_year_id', v_row.academic_year_id,
        'valid_from', v_row.valid_from,
        'valid_to', v_row.valid_to
      );
    end if;
  end if;

  if v_in_last_3 then
    select * into v_row
    from public.kepala_sekolah_periode
    where school_id = p_school_id
      and is_default = true
      and is_active = true
    order by updated_at desc
    limit 1;

    if v_row.id is not null then
      return jsonb_build_object(
        'id', v_row.id,
        'full_name', v_row.full_name,
        'nip', v_row.nip,
        'signature_path', v_row.signature_path,
        'is_default', v_row.is_default,
        'academic_year_id', v_row.academic_year_id,
        'valid_from', v_row.valid_from,
        'valid_to', v_row.valid_to
      );
    end if;
  end if;

  -- Fallback: baris kepsek aktif terakhir jika ada
  select * into v_row
  from public.kepala_sekolah_periode
  where school_id = p_school_id and is_active = true
  order by is_default desc, updated_at desc
  limit 1;

  if v_row.id is null then
    return null;
  end if;

  return jsonb_build_object(
    'id', v_row.id,
    'full_name', v_row.full_name,
    'nip', v_row.nip,
    'signature_path', v_row.signature_path,
    'is_default', v_row.is_default,
    'academic_year_id', v_row.academic_year_id,
    'valid_from', v_row.valid_from,
    'valid_to', v_row.valid_to
  );
end $$;

-- ---------------------------------------------------------------------------
-- 5) RPC Pengaturan Admin: periode, cetak, kepsek, wilayah
-- ---------------------------------------------------------------------------
create or replace function public.biodata_settings_get(
  p_academic_year_id uuid default null
) returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_ay uuid;
  v_period jsonb;
  v_print jsonb;
begin
  if auth.uid() is null or v_school is null then
    raise exception 'UNAUTHORIZED' using errcode = '42501';
  end if;

  v_ay := public._biodata_resolve_ay(v_school, p_academic_year_id, null);

  select jsonb_build_object(
    'id', bp.id,
    'academic_year_id', bp.academic_year_id,
    'semester_id', bp.semester_id,
    'is_open', bp.is_open,
    'opens_at', bp.opens_at,
    'closes_at', bp.closes_at,
    'is_currently_open', public.is_biodata_period_open(v_school, bp.academic_year_id)
  ) into v_period
  from public.biodata_periods bp
  where bp.school_id = v_school and bp.academic_year_id = v_ay;

  if v_period is null and v_ay is not null then
    v_period := jsonb_build_object(
      'academic_year_id', v_ay,
      'is_open', false,
      'is_currently_open', false
    );
  end if;

  select jsonb_build_object(
    'id', ps.id,
    'city', ps.city,
    'signing_date', ps.signing_date,
    'logo_path', ps.logo_path,
    'stamp_path', ps.stamp_path
  ) into v_print
  from public.biodata_print_settings ps
  where ps.school_id = v_school;

  return jsonb_build_object(
    'academic_year_id', v_ay,
    'academic_years', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', ay.id,
        'code', ay.code,
        'name', ay.name,
        'is_active', ay.is_active,
        'start_date', ay.start_date
      ) order by ay.start_date desc nulls last, ay.code desc)
      from public.academic_years ay
      where ay.school_id = v_school
    ), '[]'::jsonb),
    'periods', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', bp.id,
        'academic_year_id', bp.academic_year_id,
        'is_open', bp.is_open,
        'opens_at', bp.opens_at,
        'closes_at', bp.closes_at,
        'is_currently_open', public.is_biodata_period_open(v_school, bp.academic_year_id)
      ))
      from public.biodata_periods bp
      where bp.school_id = v_school
    ), '[]'::jsonb),
    'period', v_period,
    'print_settings', coalesce(v_print, '{}'::jsonb),
    'active_kepsek', public.resolve_active_kepsek(v_school, v_ay),
    'kepsek_list', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', k.id,
        'academic_year_id', k.academic_year_id,
        'academic_year_code', ay.code,
        'full_name', k.full_name,
        'nip', k.nip,
        'signature_path', k.signature_path,
        'valid_from', k.valid_from,
        'valid_to', k.valid_to,
        'is_default', k.is_default,
        'is_active', k.is_active
      ) order by k.is_default desc, k.is_active desc, k.updated_at desc)
      from public.kepala_sekolah_periode k
      left join public.academic_years ay on ay.id = k.academic_year_id
      where k.school_id = v_school
    ), '[]'::jsonb),
    'regions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id,
        'kecamatan', r.kecamatan,
        'name', r.name,
        'type', r.type
      ) order by r.kecamatan, r.name)
      from public.region_reference r
      where r.school_id = v_school
    ), '[]'::jsonb)
  );
end $$;

revoke all on function public.biodata_settings_get(uuid) from public;
grant execute on function public.biodata_settings_get(uuid) to authenticated;

create or replace function public.biodata_period_upsert(
  p_academic_year_id uuid,
  p_is_open boolean,
  p_opens_at timestamptz default null,
  p_closes_at timestamptz default null,
  p_semester_id uuid default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_actor uuid := auth.uid();
  v_id uuid;
begin
  if v_actor is null then raise exception 'UNAUTHORIZED' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_academic_year_id is null or not exists (
    select 1 from public.academic_years where id = p_academic_year_id and school_id = v_school
  ) then
    raise exception 'TAHUN_PELAJARAN_TIDAK_VALID' using errcode = '22023';
  end if;
  if p_closes_at is not null and p_opens_at is not null and p_closes_at < p_opens_at then
    raise exception 'TANGGAL_TUTUP_SEBELUM_BUKA' using errcode = '22023';
  end if;

  insert into public.biodata_periods
    (school_id, academic_year_id, semester_id, opens_at, closes_at, is_open, created_by)
  values
    (v_school, p_academic_year_id, p_semester_id, p_opens_at, p_closes_at, coalesce(p_is_open, false), v_actor)
  on conflict (school_id, academic_year_id) do update set
    semester_id = excluded.semester_id,
    opens_at = excluded.opens_at,
    closes_at = excluded.closes_at,
    is_open = excluded.is_open
  returning id into v_id;

  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, metadata)
  values (
    v_school, v_actor, 'biodata_periods', v_id::text, 'UPDATE',
    jsonb_build_object('academic_year_id', p_academic_year_id, 'is_open', p_is_open)
  );

  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

revoke all on function public.biodata_period_upsert(uuid, boolean, timestamptz, timestamptz, uuid) from public;
grant execute on function public.biodata_period_upsert(uuid, boolean, timestamptz, timestamptz, uuid) to authenticated;

create or replace function public.biodata_print_settings_save(
  p_city text,
  p_signing_date date default null,
  p_logo_path text default null,
  p_stamp_path text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_actor uuid := auth.uid();
  v_id uuid;
  v_logo text := nullif(trim(coalesce(p_logo_path, '')), '');
  v_stamp text := nullif(trim(coalesce(p_stamp_path, '')), '');
begin
  if v_actor is null then raise exception 'UNAUTHORIZED' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;

  if v_logo is not null and v_logo not like (v_school::text || '/logo/%') then
    raise exception 'PATH_LOGO_TIDAK_VALID' using errcode = '22023';
  end if;
  if v_stamp is not null and v_stamp not like (v_school::text || '/stamp/%') then
    raise exception 'PATH_STEMPEL_TIDAK_VALID' using errcode = '22023';
  end if;

  insert into public.biodata_print_settings
    (school_id, city, signing_date, logo_path, stamp_path, updated_by)
  values
    (v_school, nullif(trim(coalesce(p_city, '')), ''), p_signing_date, v_logo, v_stamp, v_actor)
  on conflict (school_id) do update set
    city = excluded.city,
    signing_date = excluded.signing_date,
    logo_path = excluded.logo_path,
    stamp_path = excluded.stamp_path,
    updated_by = v_actor
  returning id into v_id;

  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, metadata)
  values (v_school, v_actor, 'biodata_print_settings', v_id::text, 'UPDATE', '{}'::jsonb);

  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

revoke all on function public.biodata_print_settings_save(text, date, text, text) from public;
grant execute on function public.biodata_print_settings_save(text, date, text, text) to authenticated;

create or replace function public.biodata_kepsek_save(
  p_id uuid default null,
  p_full_name text default '',
  p_nip text default null,
  p_academic_year_id uuid default null,
  p_signature_path text default null,
  p_valid_from date default null,
  p_valid_to date default null,
  p_is_default boolean default true,
  p_is_active boolean default true
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_actor uuid := auth.uid();
  v_name text := trim(coalesce(p_full_name, ''));
  v_sig text := nullif(trim(coalesce(p_signature_path, '')), '');
  v_id uuid := p_id;
begin
  if v_actor is null then raise exception 'UNAUTHORIZED' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if v_name = '' then raise exception 'NAMA_KEPSEK_WAJIB' using errcode = '22023'; end if;
  if p_valid_to is not null and p_valid_from is not null and p_valid_to < p_valid_from then
    raise exception 'TANGGAL_KEPSEK_TIDAK_VALID' using errcode = '22023';
  end if;
  if v_sig is not null then
    if v_sig not like (v_school::text || '/signature/%') or lower(v_sig) not like '%.png' then
      raise exception 'TTD_HARUS_PNG_SCHOOL_ASSETS' using errcode = '22023';
    end if;
  end if;

  -- Jaga unique partial index uq_kepala_sekolah_default
  if coalesce(p_is_default, false) and coalesce(p_is_active, true) then
    update public.kepala_sekolah_periode
    set is_default = false
    where school_id = v_school
      and is_default = true
      and (v_id is null or id <> v_id);
  end if;

  if v_id is null then
    insert into public.kepala_sekolah_periode (
      school_id, academic_year_id, full_name, nip, signature_path,
      valid_from, valid_to, is_default, is_active, created_by
    ) values (
      v_school, p_academic_year_id, v_name, nullif(trim(coalesce(p_nip, '')), ''), v_sig,
      p_valid_from, p_valid_to, coalesce(p_is_default, false), coalesce(p_is_active, true), v_actor
    )
    returning id into v_id;
  else
    update public.kepala_sekolah_periode set
      academic_year_id = p_academic_year_id,
      full_name = v_name,
      nip = nullif(trim(coalesce(p_nip, '')), ''),
      signature_path = v_sig,
      valid_from = p_valid_from,
      valid_to = p_valid_to,
      is_default = coalesce(p_is_default, false),
      is_active = coalesce(p_is_active, true)
    where id = v_id and school_id = v_school;
    if not found then
      raise exception 'KEPSEK_TIDAK_DITEMUKAN' using errcode = '22023';
    end if;
  end if;

  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, metadata)
  values (
    v_school, v_actor, 'kepala_sekolah_periode', v_id::text, 'UPDATE',
    jsonb_build_object('is_default', coalesce(p_is_default, false), 'has_signature', v_sig is not null)
  );

  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

revoke all on function public.biodata_kepsek_save(uuid, text, text, uuid, text, date, date, boolean, boolean) from public;
grant execute on function public.biodata_kepsek_save(uuid, text, text, uuid, text, date, date, boolean, boolean) to authenticated;

create or replace function public.biodata_kepsek_delete(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_actor uuid := auth.uid();
begin
  if v_actor is null then raise exception 'UNAUTHORIZED' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;

  delete from public.kepala_sekolah_periode
  where id = p_id and school_id = v_school;

  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, metadata)
  values (v_school, v_actor, 'kepala_sekolah_periode', p_id::text, 'DELETE', '{}'::jsonb);

  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.biodata_kepsek_delete(uuid) from public;
grant execute on function public.biodata_kepsek_delete(uuid) to authenticated;

create or replace function public.biodata_region_upsert(
  p_kecamatan text,
  p_name text,
  p_type text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_actor uuid := auth.uid();
  v_id uuid;
begin
  if v_actor is null then raise exception 'UNAUTHORIZED' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_type not in ('Kelurahan', 'Desa') then
    raise exception 'TIPE_WILAYAH_TIDAK_VALID' using errcode = '22023';
  end if;

  insert into public.region_reference (school_id, kecamatan, name, type)
  values (v_school, trim(p_kecamatan), trim(p_name), p_type)
  on conflict (school_id, kecamatan, name) do update set type = excluded.type
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

revoke all on function public.biodata_region_upsert(text, text, text) from public;
grant execute on function public.biodata_region_upsert(text, text, text) to authenticated;

create or replace function public.biodata_region_delete(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
begin
  if auth.uid() is null then raise exception 'UNAUTHORIZED' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  delete from public.region_reference where id = p_id and school_id = v_school;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.biodata_region_delete(uuid) from public;
grant execute on function public.biodata_region_delete(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 6) RPC Baca: biodata_list, biodata_detail, biodata_batch_print_data
-- ---------------------------------------------------------------------------
create or replace function public.biodata_list(
  p_academic_year_id uuid default null,
  p_grade_level int default null,
  p_classroom_id uuid default null,
  p_status text default null,
  p_search text default null
) returns table (
  student_id uuid,
  full_name text,
  nisd text,
  nisn text,
  gender text,
  classroom_id uuid,
  classroom_name text,
  grade_level int,
  status text,
  needs_review boolean,
  locked boolean,
  has_photo boolean,
  completeness_pct int,
  kelurahan text,
  kecamatan text,
  region_unlisted boolean,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_ay uuid;
  v_is_staff boolean := public.is_staff();
  v_has_regions boolean := false;
begin
  if auth.uid() is null or v_school is null then
    raise exception 'UNAUTHORIZED' using errcode = '42501';
  end if;

  v_ay := public._biodata_resolve_ay(v_school, p_academic_year_id, null);
  select exists (select 1 from public.region_reference rr where rr.school_id = v_school)
    into v_has_regions;

  return query
  with student_scope as (
    select
      s.id as sid,
      s.full_name,
      s.nisd,
      s.nisn,
      s.gender::text as gender,
      c.id as cid,
      c.name as cname,
      c.grade_level::int as glevel
    from public.students s
    left join lateral (
      select cm.classroom_id
      from public.class_memberships cm
      join public.classrooms c2 on c2.id = cm.classroom_id
      where cm.student_id = s.id
        and cm.is_active = true
        and (v_ay is null or c2.academic_year_id = v_ay)
      order by cm.created_at desc
      limit 1
    ) mem on true
    left join public.classrooms c on c.id = mem.classroom_id
    where s.school_id = v_school
      and s.is_active = true
      and (
        v_is_staff
        or public.is_walas_of_student(s.id)
        or s.id = public.current_student_id()
        or public.is_guardian_of(s.id)
      )
      and (p_grade_level is null or c.grade_level::int = p_grade_level)
      and (p_classroom_id is null or c.id = p_classroom_id)
      and (
        p_search is null
        or trim(p_search) = ''
        or s.full_name ilike '%' || trim(p_search) || '%'
        or s.nisd ilike '%' || trim(p_search) || '%'
        or coalesce(s.nisn, '') ilike '%' || trim(p_search) || '%'
      )
  ),
  cat2 as (
    select
      pfv.student_id as sid,
      coalesce(
        max(case when pfv.field_key = 'address' and pfv.source = 'sim' then nullif(trim(pfv.value), '') end),
        max(case when pfv.field_key = 'address' and pfv.source = 'dapodik' then nullif(trim(pfv.value), '') end)
      ) as address,
      coalesce(
        max(case when pfv.field_key = 'kelurahan' and pfv.source = 'sim' then nullif(trim(pfv.value), '') end),
        max(case when pfv.field_key = 'kelurahan' and pfv.source = 'dapodik' then nullif(trim(pfv.value), '') end)
      ) as kelurahan,
      coalesce(
        max(case when pfv.field_key = 'kecamatan' and pfv.source = 'sim' then nullif(trim(pfv.value), '') end),
        max(case when pfv.field_key = 'kecamatan' and pfv.source = 'dapodik' then nullif(trim(pfv.value), '') end)
      ) as kecamatan,
      coalesce(
        max(case when pfv.field_key = 'previous_school' and pfv.source = 'sim' then nullif(trim(pfv.value), '') end),
        max(case when pfv.field_key = 'previous_school' and pfv.source = 'dapodik' then nullif(trim(pfv.value), '') end)
      ) as previous_school,
      coalesce(
        max(case when pfv.field_key = 'child_order' and pfv.source = 'sim' then nullif(trim(pfv.value), '') end),
        max(case when pfv.field_key = 'child_order' and pfv.source = 'dapodik' then nullif(trim(pfv.value), '') end)
      ) as child_order,
      coalesce(
        max(case when pfv.field_key = 'phone_home' and pfv.source = 'sim' then nullif(trim(pfv.value), '') end),
        max(case when pfv.field_key = 'phone_mobile' and pfv.source = 'sim' then nullif(trim(pfv.value), '') end),
        max(case when pfv.field_key = 'phone_home' and pfv.source = 'dapodik' then nullif(trim(pfv.value), '') end),
        max(case when pfv.field_key = 'phone_mobile' and pfv.source = 'dapodik' then nullif(trim(pfv.value), '') end)
      ) as phone
    from public.profile_field_values pfv
    where pfv.school_id = v_school
    group by pfv.student_id
  ),
  guard as (
    select
      sg.student_id as sid,
      bool_or(sg.relation = 'ayah' and (nullif(trim(sg.full_name), '') is not null or sg.is_alive = false)) as has_ayah,
      bool_or(sg.relation = 'ibu' and (nullif(trim(sg.full_name), '') is not null or sg.is_alive = false)) as has_ibu
    from public.student_guardians sg
    where sg.school_id = v_school
    group by sg.student_id
  )
  select
    ss.sid,
    ss.full_name,
    ss.nisd,
    ss.nisn,
    ss.gender,
    ss.cid,
    ss.cname,
    ss.glevel,
    coalesce(bs.status, 'draft') as status,
    coalesce(bs.needs_review, false) as needs_review,
    coalesce(bs.locked, false) as locked,
    exists (
      select 1 from public.student_photos sp
      where sp.student_id = ss.sid and sp.photo_type = 'profile'
    ) as has_photo,
    (
      (
        (case when c2.address is not null then 1 else 0 end) +
        (case when c2.kelurahan is not null then 1 else 0 end) +
        (case when c2.kecamatan is not null then 1 else 0 end) +
        (case when c2.previous_school is not null then 1 else 0 end) +
        (case when c2.child_order is not null then 1 else 0 end) +
        (case when c2.phone is not null then 1 else 0 end) +
        (case when sup.status_dalam_keluarga is not null then 1 else 0 end) +
        (case when sup.jenis_tinggal is not null then 1 else 0 end) +
        (case when sup.admitted_class is not null then 1 else 0 end) +
        (case when sup.admitted_date is not null then 1 else 0 end) +
        (case when coalesce(g.has_ayah, false) then 1 else 0 end) +
        (case when coalesce(g.has_ibu, false) then 1 else 0 end)
      ) * 100 / 12
    )::int as completeness_pct,
    c2.kelurahan,
    c2.kecamatan,
    (
      v_has_regions
      and c2.kelurahan is not null
      and not exists (
        select 1 from public.region_reference rr
        where rr.school_id = v_school
          and lower(rr.name) = lower(regexp_replace(c2.kelurahan, '^(kelurahan|kel\.?|desa|ds\.?)\s+', '', 'i'))
      )
    ) as region_unlisted,
    coalesce(bs.updated_at, sup.updated_at) as updated_at
  from student_scope ss
  left join public.biodata_status bs
    on bs.student_id = ss.sid and bs.academic_year_id = v_ay
  left join public.biodata_supplements sup
    on sup.student_id = ss.sid
  left join cat2 c2 on c2.sid = ss.sid
  left join guard g on g.sid = ss.sid
  where (p_status is null or p_status = 'all' or coalesce(bs.status, 'draft') = p_status)
  order by ss.glevel nulls last, ss.cname nulls last, ss.full_name;
end $$;

revoke all on function public.biodata_list(uuid, int, uuid, text, text) from public;
grant execute on function public.biodata_list(uuid, int, uuid, text, text) to authenticated;

create or replace function public.biodata_detail(
  p_student_id uuid,
  p_academic_year_id uuid default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_actor uuid := auth.uid();
  v_is_admin boolean := public.is_admin();
  v_is_staff boolean := public.is_staff();
  v_is_walas boolean := public.is_walas_of_student(p_student_id);
  v_is_student boolean := (p_student_id = public.current_student_id());
  v_is_guardian boolean := public.is_guardian_of(p_student_id);
  v_ay uuid;
  v_ay_code text;
  v_student record;
  v_status record;
  v_period_open boolean := false;
  v_period jsonb;
  v_cat2 jsonb := '{}'::jsonb;
  v_key text;
  v_keys constant text[] := array[
    'address','rt','rw','kelurahan','kecamatan','previous_school','child_order',
    'phone_home','phone_mobile','father_name','father_occupation',
    'mother_name','mother_occupation','guardian_name','guardian_occupation'
  ];
  v_sim text;
  v_dap text;
  v_cmp text;
  v_sup jsonb;
  v_guardians jsonb := '{}'::jsonb;
  v_rel text;
  v_g record;
  v_photo jsonb;
  v_print jsonb;
  v_st_val text;
  v_locked boolean;
  v_can_edit boolean := false;
  v_can_submit boolean := false;
begin
  if v_actor is null or v_school is null then
    raise exception 'UNAUTHORIZED' using errcode = '42501';
  end if;
  if not (v_is_staff or v_is_walas or v_is_student or v_is_guardian) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  select
    s.id, s.full_name, s.nisd, s.nisn, s.gender::text as gender,
    s.birth_place, s.birth_date, s.religion, s.status, s.is_active,
    c.id as classroom_id, c.name as classroom_name, c.grade_level::int as grade_level,
    c.academic_year_id as membership_ay_id
  into v_student
  from public.students s
  left join lateral (
    select cm.classroom_id
    from public.class_memberships cm
    join public.classrooms c2 on c2.id = cm.classroom_id
    where cm.student_id = s.id and cm.is_active
    order by c2.created_at desc
    limit 1
  ) mem on true
  left join public.classrooms c on c.id = mem.classroom_id
  where s.id = p_student_id and s.school_id = v_school;

  if v_student.id is null then
    raise exception 'SISWA_TIDAK_DITEMUKAN' using errcode = '22023';
  end if;

  v_ay := public._biodata_resolve_ay(v_school, coalesce(p_academic_year_id, v_student.membership_ay_id), p_student_id);
  select code into v_ay_code from public.academic_years where id = v_ay;
  v_period_open := case when v_ay is not null then public.is_biodata_period_open(v_school, v_ay) else false end;

  select jsonb_build_object(
    'academic_year_id', v_ay,
    'academic_year_code', v_ay_code,
    'is_open', coalesce(bp.is_open, false),
    'opens_at', bp.opens_at,
    'closes_at', bp.closes_at,
    'is_currently_open', v_period_open
  ) into v_period
  from (select 1) dummy
  left join public.biodata_periods bp
    on bp.school_id = v_school and bp.academic_year_id = v_ay;

  select
    bs.status, bs.needs_review, bs.locked,
    bs.submitted_at, su.full_name as submitted_by_name,
    bs.validated_at, vu.full_name as validated_by_name
  into v_status
  from public.biodata_status bs
  left join public.users su on su.id = bs.submitted_by
  left join public.users vu on vu.id = bs.validated_by
  where bs.student_id = p_student_id and bs.academic_year_id = v_ay;

  v_st_val := coalesce(v_status.status, 'draft');
  v_locked := coalesce(v_status.locked, false) or v_st_val = 'final';

  foreach v_key in array v_keys loop
    select value into v_sim from public.profile_field_values
      where student_id = p_student_id and field_key = v_key and source = 'sim';
    select value into v_dap from public.profile_field_values
      where student_id = p_student_id and field_key = v_key and source = 'dapodik';
    select status into v_cmp from public.profile_compare_status
      where student_id = p_student_id and field_key = v_key;

    v_cat2 := v_cat2 || jsonb_build_object(
      v_key, jsonb_build_object(
        'sim', v_sim,
        'dapodik', v_dap,
        'effective', coalesce(nullif(trim(v_sim), ''), nullif(trim(v_dap), '')),
        'compare_status', v_cmp
      )
    );
  end loop;

  select jsonb_build_object(
    'status_dalam_keluarga', sup.status_dalam_keluarga,
    'jenis_tinggal', sup.jenis_tinggal,
    'admitted_class', sup.admitted_class,
    'admitted_date', sup.admitted_date,
    'dusun', sup.dusun,
    'has_guardian', sup.has_guardian,
    'notes', sup.notes
  ) into v_sup
  from public.biodata_supplements sup
  where sup.student_id = p_student_id;

  foreach v_rel in array array['ayah','ibu','wali'] loop
    select
      sg.id, sg.relation, sg.full_name, sg.occupation, sg.phone, sg.address,
      sg.birth_year, sg.education, sg.is_alive, sg.hubungan_wali, sg.hubungan_wali_lainnya, sg.source
    into v_g
    from public.student_guardians sg
    where sg.student_id = p_student_id and sg.relation = v_rel;

    if v_g.id is not null then
      v_guardians := v_guardians || jsonb_build_object(
        v_rel, jsonb_build_object(
          'id', v_g.id,
          'relation', v_g.relation,
          'full_name', v_g.full_name,
          'occupation', v_g.occupation,
          'phone', v_g.phone,
          'address', v_g.address,
          'birth_year', v_g.birth_year,
          'education', v_g.education,
          'is_alive', v_g.is_alive,
          'hubungan_wali', v_g.hubungan_wali,
          'hubungan_wali_lainnya', v_g.hubungan_wali_lainnya,
          'source', v_g.source
        )
      );
    else
      v_guardians := v_guardians || jsonb_build_object(v_rel, null);
    end if;
  end loop;

  select jsonb_build_object(
    'storage_path', sp.storage_path,
    'mime_type', sp.mime_type,
    'cohort_code', public.student_cohort_code(p_student_id),
    'identifier', coalesce(nullif(v_student.nisn, ''), v_student.nisd)
  ) into v_photo
  from public.student_photos sp
  where sp.student_id = p_student_id and sp.photo_type = 'profile'
  limit 1;

  select jsonb_build_object(
    'city', ps.city,
    'signing_date', ps.signing_date,
    'logo_path', ps.logo_path,
    'stamp_path', ps.stamp_path
  ) into v_print
  from public.biodata_print_settings ps
  where ps.school_id = v_school;

  if v_is_admin or v_is_walas then
    v_can_edit := not v_locked;
    v_can_submit := (v_st_val = 'draft' and not v_locked);
  elsif v_is_student or v_is_guardian then
    v_can_edit := v_period_open and v_st_val = 'draft' and not v_locked;
    v_can_submit := v_period_open and v_st_val = 'draft' and not v_locked;
  end if;

  if v_is_guardian and not v_is_staff and not v_is_walas then
    insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, metadata)
    values (
      v_school, v_actor, 'biodata_student', p_student_id::text, 'PARENT_VIEW',
      jsonb_build_object('source', 'biodata_detail')
    );
  end if;

  return jsonb_build_object(
    'student', jsonb_build_object(
      'id', v_student.id,
      'full_name', v_student.full_name,
      'nisd', v_student.nisd,
      'nisn', v_student.nisn,
      'gender', v_student.gender,
      'birth_place', v_student.birth_place,
      'birth_date', v_student.birth_date,
      'religion', v_student.religion,
      'classroom_id', v_student.classroom_id,
      'classroom_name', v_student.classroom_name,
      'grade_level', v_student.grade_level,
      'academic_year_id', v_ay,
      'academic_year_code', v_ay_code
    ),
    'cat2', v_cat2,
    'supplements', coalesce(v_sup, '{}'::jsonb),
    'guardians', v_guardians,
    'status', jsonb_build_object(
      'status', v_st_val,
      'needs_review', coalesce(v_status.needs_review, false),
      'locked', v_locked,
      'submitted_at', v_status.submitted_at,
      'submitted_by_name', v_status.submitted_by_name,
      'validated_at', v_status.validated_at,
      'validated_by_name', v_status.validated_by_name
    ),
    'period', v_period,
    'photo', coalesce(v_photo, jsonb_build_object(
      'storage_path', null,
      'cohort_code', public.student_cohort_code(p_student_id),
      'identifier', coalesce(nullif(v_student.nisn, ''), v_student.nisd)
    )),
    'print_settings', coalesce(v_print, '{}'::jsonb),
    'kepsek', public.resolve_active_kepsek(v_school, v_ay),
    'regions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'kecamatan', r.kecamatan, 'name', r.name, 'type', r.type
      ) order by r.kecamatan, r.name)
      from public.region_reference r where r.school_id = v_school
    ), '[]'::jsonb),
    'permissions', jsonb_build_object(
      'can_edit_cat2_cat3', v_can_edit,
      'can_submit', v_can_submit,
      'can_validate', (v_is_admin or v_is_walas) and v_st_val = 'diajukan' and not v_locked,
      'can_finalize', v_is_admin and v_st_val = 'divalidasi_walas',
      'can_unlock', v_is_admin and (v_locked or v_st_val <> 'draft'),
      'can_upload_photo', v_is_admin or v_is_walas,
      'can_print', true
    )
  );
end $$;

revoke all on function public.biodata_detail(uuid, uuid) from public;
grant execute on function public.biodata_detail(uuid, uuid) to authenticated;

create or replace function public.biodata_batch_print_data(
  p_classroom_id uuid default null,
  p_student_ids uuid[] default null,
  p_academic_year_id uuid default null,
  p_include_draft boolean default false,
  p_offset int default 0,
  p_limit int default 50
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_is_staff boolean := public.is_staff();
  v_ay uuid;
  v_lim int := least(greatest(coalesce(p_limit, 50), 1), 50);
  v_off int := greatest(coalesce(p_offset, 0), 0);
  v_total int := 0;
  v_ids uuid[];
  v_items jsonb := '[]'::jsonb;
  v_sid uuid;
  v_print jsonb;
begin
  if auth.uid() is null or v_school is null then
    raise exception 'UNAUTHORIZED' using errcode = '42501';
  end if;
  if p_student_ids is not null and array_length(p_student_ids, 1) > 50 then
    raise exception 'MAKSIMAL_50_SISWA_PER_CHUNK' using errcode = '22023';
  end if;
  if p_classroom_id is not null and not (v_is_staff or public.is_homeroom_of(p_classroom_id)) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  v_ay := public._biodata_resolve_ay(v_school, p_academic_year_id, null);

  with candidates as (
    select s.id as sid, s.full_name, c.grade_level, c.name as cname
    from public.students s
    left join lateral (
      select cm.classroom_id
      from public.class_memberships cm
      join public.classrooms c2 on c2.id = cm.classroom_id
      where cm.student_id = s.id and cm.is_active
        and (v_ay is null or c2.academic_year_id = v_ay)
      order by cm.created_at desc
      limit 1
    ) mem on true
    left join public.classrooms c on c.id = mem.classroom_id
    left join public.biodata_status bs
      on bs.student_id = s.id and bs.academic_year_id = v_ay
    where s.school_id = v_school
      and s.is_active = true
      and (p_classroom_id is null or c.id = p_classroom_id)
      and (p_student_ids is null or s.id = any(p_student_ids))
      and (p_include_draft or coalesce(bs.status, 'draft') = 'final')
      and (
        v_is_staff
        or public.is_walas_of_student(s.id)
        or s.id = public.current_student_id()
        or public.is_guardian_of(s.id)
      )
    order by c.grade_level nulls last, c.name nulls last, s.full_name
  )
  select count(*), array(select sid from candidates offset v_off limit v_lim)
  into v_total, v_ids
  from candidates;

  if v_ids is not null then
    foreach v_sid in array v_ids loop
      v_items := v_items || jsonb_build_array(
        (select jsonb_build_object(
          'student', d->'student',
          'cat2', d->'cat2',
          'supplements', d->'supplements',
          'guardians', d->'guardians',
          'status', d->'status',
          'photo', d->'photo'
        ) from (select public.biodata_detail(v_sid, v_ay) as d) x)
      );
    end loop;
  end if;

  select jsonb_build_object(
    'city', ps.city,
    'signing_date', ps.signing_date,
    'logo_path', ps.logo_path,
    'stamp_path', ps.stamp_path
  ) into v_print
  from public.biodata_print_settings ps
  where ps.school_id = v_school;

  return jsonb_build_object(
    'total', v_total,
    'offset', v_off,
    'limit', v_lim,
    'academic_year_id', v_ay,
    'items', v_items,
    'print_settings', coalesce(v_print, '{}'::jsonb),
    'kepsek', public.resolve_active_kepsek(v_school, v_ay),
    'regions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'kecamatan', r.kecamatan, 'name', r.name, 'type', r.type
      ) order by r.kecamatan, r.name)
      from public.region_reference r where r.school_id = v_school
    ), '[]'::jsonb)
  );
end $$;

revoke all on function public.biodata_batch_print_data(uuid, uuid[], uuid, boolean, int, int) from public;
grant execute on function public.biodata_batch_print_data(uuid, uuid[], uuid, boolean, int, int) to authenticated;

-- ---------------------------------------------------------------------------
-- 7) Helper internal: validasi izin tulis biodata & sinkron status pembanding
-- ---------------------------------------------------------------------------
create or replace function public._biodata_assert_writable(
  p_student_id uuid,
  p_academic_year_id uuid default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_actor uuid := auth.uid();
  v_is_admin boolean := public.is_admin();
  v_is_walas boolean := public.is_walas_of_student(p_student_id);
  v_is_student boolean := (p_student_id = public.current_student_id());
  v_is_guardian boolean := public.is_guardian_of(p_student_id);
  v_ay uuid;
  v_status text;
  v_locked boolean;
begin
  if v_actor is null or v_school is null then
    raise exception 'UNAUTHORIZED' using errcode = '42501';
  end if;
  if not exists (select 1 from public.students where id = p_student_id and school_id = v_school) then
    raise exception 'SISWA_TIDAK_DITEMUKAN' using errcode = '22023';
  end if;
  if not (v_is_admin or v_is_walas or v_is_student or v_is_guardian) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  v_ay := public._biodata_resolve_ay(v_school, p_academic_year_id, p_student_id);
  if v_ay is null then
    raise exception 'TAHUN_PELAJARAN_TIDAK_DITEMUKAN' using errcode = '22023';
  end if;

  select status, locked into v_status, v_locked
  from public.biodata_status
  where student_id = p_student_id and academic_year_id = v_ay;

  v_status := coalesce(v_status, 'draft');
  v_locked := coalesce(v_locked, false) or v_status = 'final';

  if v_locked then
    raise exception 'BIODATA_TERKUNCI' using errcode = '42501';
  end if;

  if not (v_is_admin or v_is_walas) then
    if not public.is_biodata_period_open(v_school, v_ay) then
      raise exception 'PERIODE_BIODATA_TUTUP' using errcode = '42501';
    end if;
    if v_status <> 'draft' then
      raise exception 'BIODATA_SUDAH_DIAJUKAN' using errcode = '42501';
    end if;
  end if;

  return jsonb_build_object(
    'school_id', v_school,
    'academic_year_id', v_ay,
    'status', v_status,
    'is_guardian_only', (v_is_guardian and not v_is_admin and not v_is_walas)
  );
end $$;

create or replace function public._biodata_upsert_cat2_sim(
  p_school_id uuid,
  p_student_id uuid,
  p_key text,
  p_value text,
  p_actor uuid
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_val text := nullif(trim(coalesce(p_value, '')), '');
  v_dap text;
  v_old_status text;
  v_new_status text;
begin
  insert into public.profile_field_values (school_id, student_id, field_key, source, value, updated_by)
  values (p_school_id, p_student_id, p_key, 'sim', v_val, p_actor)
  on conflict (student_id, field_key, source) do update set
    value = excluded.value,
    updated_by = excluded.updated_by;

  select value into v_dap
  from public.profile_field_values
  where student_id = p_student_id and field_key = p_key and source = 'dapodik';

  if found then
    select status into v_old_status
    from public.profile_compare_status
    where student_id = p_student_id and field_key = p_key;

    if v_dap is not distinct from v_val then
      v_new_status := 'match';
    elsif v_old_status = 'acknowledged' then
      v_new_status := 'acknowledged';
    else
      v_new_status := 'diff';
    end if;

    insert into public.profile_compare_status (school_id, student_id, field_key, status)
    values (p_school_id, p_student_id, p_key, v_new_status)
    on conflict (student_id, field_key) do update set
      status = case
        when excluded.status = 'match' then 'match'
        when profile_compare_status.status = 'acknowledged' then 'acknowledged'
        else excluded.status
      end;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 8) RPC Tulis & Alur Kerja Biodata
-- ---------------------------------------------------------------------------
create or replace function public.biodata_save_student(
  p_student_id uuid,
  p_payload jsonb,
  p_acting_as text default null,
  p_academic_year_id uuid default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ctx jsonb;
  v_school uuid;
  v_ay uuid;
  v_actor uuid := auth.uid();
  v_is_guardian_only boolean;
  v_cat1_keys constant text[] := array['full_name','nisd','nisn','gender','birth_place','birth_date','religion'];
  v_cat2_keys constant text[] := array['address','rt','rw','kelurahan','kecamatan','previous_school','child_order','phone_home','phone_mobile'];
  v_k text;
  v_changed text[] := array[]::text[];
  v_cur public.biodata_supplements%rowtype;
  v_status_kel text;
  v_jenis_tinggal text;
  v_admitted_class text;
  v_admitted_date date;
  v_dusun text;
  v_has_guardian boolean;
  v_notes text;
  v_act text := nullif(trim(coalesce(p_acting_as, '')), '');
begin
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'PAYLOAD_HARUS_OBJEK' using errcode = '22023';
  end if;

  foreach v_k in array v_cat1_keys loop
    if p_payload ? v_k then
      raise exception 'FIELD_LOCKED: kolom Kategori 1 (%) hanya dapat diubah lewat Dapodik', v_k using errcode = '42501';
    end if;
  end loop;

  v_ctx := public._biodata_assert_writable(p_student_id, p_academic_year_id);
  v_school := (v_ctx ->> 'school_id')::uuid;
  v_ay := (v_ctx ->> 'academic_year_id')::uuid;
  v_is_guardian_only := coalesce((v_ctx ->> 'is_guardian_only')::boolean, false);

  if v_act is not null and lower(v_act) not in ('ayah','ibu','wali') then
    raise exception 'ACTING_AS_TIDAK_VALID' using errcode = '22023';
  end if;

  -- Kategori 2
  foreach v_k in array v_cat2_keys loop
    if p_payload ? v_k then
      perform public._biodata_upsert_cat2_sim(v_school, p_student_id, v_k, p_payload ->> v_k, v_actor);
      v_changed := array_append(v_changed, v_k);
    end if;
  end loop;

  -- Kategori 3 suplemen
  if (p_payload ? 'status_dalam_keluarga') or (p_payload ? 'jenis_tinggal')
     or (p_payload ? 'admitted_class') or (p_payload ? 'admitted_date')
     or (p_payload ? 'dusun') or (p_payload ? 'has_guardian') or (p_payload ? 'notes') then
    select * into v_cur from public.biodata_supplements where student_id = p_student_id;

    v_status_kel := case when p_payload ? 'status_dalam_keluarga'
      then nullif(trim(coalesce(p_payload ->> 'status_dalam_keluarga', '')), '')
      else v_cur.status_dalam_keluarga end;
    v_jenis_tinggal := case when p_payload ? 'jenis_tinggal'
      then nullif(trim(coalesce(p_payload ->> 'jenis_tinggal', '')), '')
      else v_cur.jenis_tinggal end;
    v_admitted_class := case when p_payload ? 'admitted_class'
      then nullif(trim(coalesce(p_payload ->> 'admitted_class', '')), '')
      else v_cur.admitted_class end;
    v_admitted_date := case when p_payload ? 'admitted_date'
      then nullif(trim(coalesce(p_payload ->> 'admitted_date', '')), '')::date
      else v_cur.admitted_date end;
    v_dusun := case when p_payload ? 'dusun'
      then nullif(trim(coalesce(p_payload ->> 'dusun', '')), '')
      else v_cur.dusun end;
    v_has_guardian := case when p_payload ? 'has_guardian'
      then (p_payload ->> 'has_guardian')::boolean
      else v_cur.has_guardian end;
    v_notes := case when p_payload ? 'notes'
      then nullif(trim(coalesce(p_payload ->> 'notes', '')), '')
      else v_cur.notes end;

    if v_jenis_tinggal = 'Wali' then
      v_has_guardian := true;
    end if;

    insert into public.biodata_supplements (
      school_id, student_id, status_dalam_keluarga, jenis_tinggal,
      admitted_class, admitted_date, dusun, has_guardian, notes, updated_by
    ) values (
      v_school, p_student_id, v_status_kel, v_jenis_tinggal,
      v_admitted_class, v_admitted_date, v_dusun, v_has_guardian, v_notes, v_actor
    )
    on conflict (student_id) do update set
      status_dalam_keluarga = excluded.status_dalam_keluarga,
      jenis_tinggal = excluded.jenis_tinggal,
      admitted_class = excluded.admitted_class,
      admitted_date = excluded.admitted_date,
      dusun = excluded.dusun,
      has_guardian = excluded.has_guardian,
      notes = excluded.notes,
      updated_by = v_actor;

    foreach v_k in array array['status_dalam_keluarga','jenis_tinggal','admitted_class','admitted_date','dusun','has_guardian','notes'] loop
      if p_payload ? v_k then v_changed := array_append(v_changed, v_k); end if;
    end loop;
  end if;

  insert into public.biodata_status (school_id, student_id, academic_year_id, status, needs_review)
  values (v_school, p_student_id, v_ay, 'draft', v_is_guardian_only)
  on conflict (student_id, academic_year_id) do update set
    needs_review = case when v_is_guardian_only then true else biodata_status.needs_review end;

  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, metadata)
  values (
    v_school, v_actor, 'biodata_student', p_student_id::text, 'UPDATE',
    jsonb_build_object(
      'changed_fields', to_jsonb(v_changed),
      'acting_as', lower(v_act),
      'academic_year_id', v_ay
    )
  );

  return jsonb_build_object('ok', true, 'changed_fields', to_jsonb(v_changed));
end $$;

revoke all on function public.biodata_save_student(uuid, jsonb, text, uuid) from public;
grant execute on function public.biodata_save_student(uuid, jsonb, text, uuid) to authenticated;

create or replace function public.biodata_save_guardian(
  p_student_id uuid,
  p_relation text,
  p_payload jsonb,
  p_acting_as text default null,
  p_academic_year_id uuid default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ctx jsonb;
  v_school uuid;
  v_ay uuid;
  v_actor uuid := auth.uid();
  v_is_guardian_only boolean;
  v_rel text := lower(trim(coalesce(p_relation, '')));
  v_cur public.student_guardians%rowtype;
  v_full_name text;
  v_occupation text;
  v_phone text;
  v_address text;
  v_birth_year int;
  v_education text;
  v_is_alive boolean;
  v_hub text;
  v_hub_other text;
  v_act text := nullif(trim(coalesce(p_acting_as, '')), '');
  v_changed text[] := array[]::text[];
  v_k text;
begin
  if v_rel not in ('ayah','ibu','wali') then
    raise exception 'RELASI_TIDAK_VALID' using errcode = '22023';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'PAYLOAD_HARUS_OBJEK' using errcode = '22023';
  end if;
  if v_act is not null and lower(v_act) not in ('ayah','ibu','wali') then
    raise exception 'ACTING_AS_TIDAK_VALID' using errcode = '22023';
  end if;

  v_ctx := public._biodata_assert_writable(p_student_id, p_academic_year_id);
  v_school := (v_ctx ->> 'school_id')::uuid;
  v_ay := (v_ctx ->> 'academic_year_id')::uuid;
  v_is_guardian_only := coalesce((v_ctx ->> 'is_guardian_only')::boolean, false);

  select * into v_cur from public.student_guardians
  where student_id = p_student_id and relation = v_rel;

  v_full_name := case when p_payload ? 'full_name'
    then nullif(trim(coalesce(p_payload ->> 'full_name', '')), '') else v_cur.full_name end;
  v_occupation := case when p_payload ? 'occupation'
    then nullif(trim(coalesce(p_payload ->> 'occupation', '')), '') else v_cur.occupation end;
  v_phone := case when p_payload ? 'phone'
    then nullif(trim(coalesce(p_payload ->> 'phone', '')), '') else v_cur.phone end;
  v_address := case when p_payload ? 'address'
    then nullif(trim(coalesce(p_payload ->> 'address', '')), '') else v_cur.address end;
  v_birth_year := case when p_payload ? 'birth_year'
    then nullif(trim(coalesce(p_payload ->> 'birth_year', '')), '')::int else v_cur.birth_year end;
  v_education := case when p_payload ? 'education'
    then nullif(trim(coalesce(p_payload ->> 'education', '')), '') else v_cur.education end;
  v_is_alive := case when p_payload ? 'is_alive'
    then (p_payload ->> 'is_alive')::boolean else v_cur.is_alive end;

  if v_rel in ('ayah', 'ibu') and v_is_alive = false then
    v_occupation := 'Sudah Meninggal';
  end if;

  if v_rel = 'wali' then
    v_hub := case when p_payload ? 'hubungan_wali'
      then nullif(trim(coalesce(p_payload ->> 'hubungan_wali', '')), '') else v_cur.hubungan_wali end;
    v_hub_other := case when p_payload ? 'hubungan_wali_lainnya'
      then nullif(trim(coalesce(p_payload ->> 'hubungan_wali_lainnya', '')), '') else v_cur.hubungan_wali_lainnya end;
    if v_hub is distinct from 'Lainnya' then
      v_hub_other := null;
    end if;
  else
    v_hub := null;
    v_hub_other := null;
  end if;

  insert into public.student_guardians (
    school_id, student_id, relation, full_name, occupation, phone, address,
    birth_year, education, is_alive, hubungan_wali, hubungan_wali_lainnya, source, updated_by
  ) values (
    v_school, p_student_id, v_rel, v_full_name, v_occupation, v_phone, v_address,
    v_birth_year, v_education, v_is_alive, v_hub, v_hub_other, 'sim', v_actor
  )
  on conflict (student_id, relation) do update set
    full_name = excluded.full_name,
    occupation = excluded.occupation,
    phone = excluded.phone,
    address = excluded.address,
    birth_year = excluded.birth_year,
    education = excluded.education,
    is_alive = excluded.is_alive,
    hubungan_wali = excluded.hubungan_wali,
    hubungan_wali_lainnya = excluded.hubungan_wali_lainnya,
    source = 'sim',
    updated_by = v_actor;

  -- Sinkronkan field Kategori 2 nama/pekerjaan ortu/wali jika ada di pembanding
  if v_rel = 'ayah' then
    if (p_payload ? 'full_name') then
      perform public._biodata_upsert_cat2_sim(v_school, p_student_id, 'father_name', v_full_name, v_actor);
    end if;
    if (p_payload ? 'occupation') or (v_is_alive = false) then
      perform public._biodata_upsert_cat2_sim(v_school, p_student_id, 'father_occupation', v_occupation, v_actor);
    end if;
  elsif v_rel = 'ibu' then
    if (p_payload ? 'full_name') then
      perform public._biodata_upsert_cat2_sim(v_school, p_student_id, 'mother_name', v_full_name, v_actor);
    end if;
    if (p_payload ? 'occupation') or (v_is_alive = false) then
      perform public._biodata_upsert_cat2_sim(v_school, p_student_id, 'mother_occupation', v_occupation, v_actor);
    end if;
  elsif v_rel = 'wali' then
    if (p_payload ? 'full_name') then
      perform public._biodata_upsert_cat2_sim(v_school, p_student_id, 'guardian_name', v_full_name, v_actor);
    end if;
    if (p_payload ? 'occupation') then
      perform public._biodata_upsert_cat2_sim(v_school, p_student_id, 'guardian_occupation', v_occupation, v_actor);
    end if;
  end if;

  foreach v_k in array array['full_name','occupation','phone','address','birth_year','education','is_alive','hubungan_wali','hubungan_wali_lainnya'] loop
    if p_payload ? v_k then v_changed := array_append(v_changed, v_k); end if;
  end loop;

  insert into public.biodata_status (school_id, student_id, academic_year_id, status, needs_review)
  values (v_school, p_student_id, v_ay, 'draft', v_is_guardian_only)
  on conflict (student_id, academic_year_id) do update set
    needs_review = case when v_is_guardian_only then true else biodata_status.needs_review end;

  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, metadata)
  values (
    v_school, v_actor, 'student_guardians', p_student_id::text, 'UPDATE',
    jsonb_build_object(
      'relation', v_rel,
      'changed_fields', to_jsonb(v_changed),
      'acting_as', lower(v_act),
      'academic_year_id', v_ay
    )
  );

  return jsonb_build_object('ok', true, 'relation', v_rel);
end $$;

revoke all on function public.biodata_save_guardian(uuid, text, jsonb, text, uuid) from public;
grant execute on function public.biodata_save_guardian(uuid, text, jsonb, text, uuid) to authenticated;

create or replace function public.biodata_submit(
  p_student_id uuid,
  p_acting_as text default null,
  p_academic_year_id uuid default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ctx jsonb;
  v_school uuid;
  v_ay uuid;
  v_actor uuid := auth.uid();
  v_status text;
  v_sup public.biodata_supplements%rowtype;
  v_wali public.student_guardians%rowtype;
  v_act text := nullif(trim(coalesce(p_acting_as, '')), '');
begin
  v_ctx := public._biodata_assert_writable(p_student_id, p_academic_year_id);
  v_school := (v_ctx ->> 'school_id')::uuid;
  v_ay := (v_ctx ->> 'academic_year_id')::uuid;
  v_status := v_ctx ->> 'status';

  if v_status <> 'draft' then
    raise exception 'STATUS_HARUS_DRAFT' using errcode = '42501';
  end if;

  select * into v_sup from public.biodata_supplements where student_id = p_student_id;
  if coalesce(v_sup.has_guardian, false) or v_sup.jenis_tinggal = 'Wali' then
    select * into v_wali from public.student_guardians
    where student_id = p_student_id and relation = 'wali';

    if v_wali.id is null
       or nullif(trim(coalesce(v_wali.full_name, '')), '') is null
       or nullif(trim(coalesce(v_wali.hubungan_wali, '')), '') is null
       or (v_wali.hubungan_wali = 'Lainnya' and nullif(trim(coalesce(v_wali.hubungan_wali_lainnya, '')), '') is null)
       or nullif(trim(coalesce(v_wali.occupation, '')), '') is null
       or nullif(trim(coalesce(v_wali.phone, '')), '') is null
       or nullif(trim(coalesce(v_wali.address, '')), '') is null then
      raise exception 'DATA_WALI_BELUM_LENGKAP' using errcode = '22023';
    end if;
  end if;

  insert into public.biodata_status (
    school_id, student_id, academic_year_id, status, submitted_by, submitted_at
  ) values (
    v_school, p_student_id, v_ay, 'diajukan', v_actor, now()
  )
  on conflict (student_id, academic_year_id) do update set
    status = 'diajukan',
    submitted_by = v_actor,
    submitted_at = now();

  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, metadata)
  values (
    v_school, v_actor, 'biodata_status', p_student_id::text, 'SUBMIT',
    jsonb_build_object('academic_year_id', v_ay, 'acting_as', lower(v_act))
  );

  return jsonb_build_object('ok', true, 'status', 'diajukan');
end $$;

revoke all on function public.biodata_submit(uuid, text, uuid) from public;
grant execute on function public.biodata_submit(uuid, text, uuid) to authenticated;

create or replace function public.biodata_validate(
  p_student_id uuid,
  p_academic_year_id uuid default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_actor uuid := auth.uid();
  v_ay uuid;
  v_status text;
  v_locked boolean;
begin
  if v_actor is null or v_school is null then raise exception 'UNAUTHORIZED' using errcode = '42501'; end if;
  if not (public.is_admin() or public.is_walas_of_student(p_student_id)) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if not exists (select 1 from public.students where id = p_student_id and school_id = v_school) then
    raise exception 'SISWA_TIDAK_DITEMUKAN' using errcode = '22023';
  end if;

  v_ay := public._biodata_resolve_ay(v_school, p_academic_year_id, p_student_id);
  select status, locked into v_status, v_locked
  from public.biodata_status
  where student_id = p_student_id and academic_year_id = v_ay;

  if coalesce(v_locked, false) or coalesce(v_status, 'draft') = 'final' then
    raise exception 'BIODATA_TERKUNCI' using errcode = '42501';
  end if;
  if coalesce(v_status, 'draft') <> 'diajukan' then
    raise exception 'STATUS_HARUS_DIAJUKAN' using errcode = '22023';
  end if;

  update public.biodata_status set
    status = 'divalidasi_walas',
    needs_review = false,
    validated_by = v_actor,
    validated_at = now()
  where student_id = p_student_id and academic_year_id = v_ay;

  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, metadata)
  values (
    v_school, v_actor, 'biodata_status', p_student_id::text, 'VALIDATE',
    jsonb_build_object('academic_year_id', v_ay)
  );

  return jsonb_build_object('ok', true, 'status', 'divalidasi_walas');
end $$;

revoke all on function public.biodata_validate(uuid, uuid) from public;
grant execute on function public.biodata_validate(uuid, uuid) to authenticated;

create or replace function public.biodata_finalize(
  p_student_ids uuid[],
  p_academic_year_id uuid default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_actor uuid := auth.uid();
  v_sid uuid;
  v_ay uuid;
  v_status text;
  v_count int := 0;
begin
  if v_actor is null or v_school is null then raise exception 'UNAUTHORIZED' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_student_ids is null or array_length(p_student_ids, 1) is null then
    raise exception 'PILIH_MINIMAL_SATU_SISWA' using errcode = '22023';
  end if;

  foreach v_sid in array p_student_ids loop
    if not exists (select 1 from public.students where id = v_sid and school_id = v_school) then
      raise exception 'SISWA_TIDAK_DITEMUKAN' using errcode = '22023';
    end if;
    v_ay := public._biodata_resolve_ay(v_school, p_academic_year_id, v_sid);
    select status into v_status from public.biodata_status
    where student_id = v_sid and academic_year_id = v_ay;

    if coalesce(v_status, 'draft') <> 'divalidasi_walas' then
      raise exception 'STATUS_HARUS_DIVALIDASI_WALAS' using errcode = '22023';
    end if;

    update public.biodata_status set
      status = 'final',
      locked = true,
      needs_review = false
    where student_id = v_sid and academic_year_id = v_ay;

    insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, metadata)
    values (
      v_school, v_actor, 'biodata_status', v_sid::text, 'FINALIZE',
      jsonb_build_object('academic_year_id', v_ay)
    );
    v_count := v_count + 1;
  end loop;

  return jsonb_build_object('ok', true, 'finalized', v_count, 'status', 'final');
end $$;

revoke all on function public.biodata_finalize(uuid[], uuid) from public;
grant execute on function public.biodata_finalize(uuid[], uuid) to authenticated;

create or replace function public.biodata_unlock(
  p_student_id uuid,
  p_reason text,
  p_academic_year_id uuid default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
  v_actor uuid := auth.uid();
  v_ay uuid;
  v_reason text := trim(coalesce(p_reason, ''));
begin
  if v_actor is null or v_school is null then raise exception 'UNAUTHORIZED' using errcode = '42501'; end if;
  if not public.is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if v_reason = '' then raise exception 'ALASAN_BUKA_KUNCI_WAJIB' using errcode = '22023'; end if;
  if not exists (select 1 from public.students where id = p_student_id and school_id = v_school) then
    raise exception 'SISWA_TIDAK_DITEMUKAN' using errcode = '22023';
  end if;

  v_ay := public._biodata_resolve_ay(v_school, p_academic_year_id, p_student_id);

  insert into public.biodata_status (school_id, student_id, academic_year_id, status, locked)
  values (v_school, p_student_id, v_ay, 'draft', false)
  on conflict (student_id, academic_year_id) do update set
    status = 'draft',
    locked = false;

  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, metadata)
  values (
    v_school, v_actor, 'biodata_status', p_student_id::text, 'UNLOCK',
    jsonb_build_object('academic_year_id', v_ay, 'reason', v_reason)
  );

  return jsonb_build_object('ok', true, 'status', 'draft', 'locked', false);
end $$;

revoke all on function public.biodata_unlock(uuid, text, uuid) from public;
grant execute on function public.biodata_unlock(uuid, text, uuid) to authenticated;
