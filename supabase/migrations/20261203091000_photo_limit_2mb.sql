-- =============================================================================
-- 0034 — Naikkan batas foto profil menjadi 2 MB
--   Foto kelas 9 (2425) sebagian berukuran 1,0–1,2 MB. Batas lama 1 MB membuat
--   foto tersebut tidak bisa diunggah. Bucket & validasi disesuaikan.
-- =============================================================================

update storage.buckets
set file_size_limit = 2097152
where id = 'student-photos';

create or replace function public.save_student_photo(
  p_student_id uuid,
  p_photo_type text,
  p_storage_path text,
  p_mime_type text,
  p_size_bytes integer
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid := public.current_school_id();
begin
  if not (public.is_admin() or public.is_walas_of_student(p_student_id)) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if not exists (select 1 from public.students where id = p_student_id and school_id = v_school) then
    raise exception 'SISWA_TIDAK_DITEMUKAN' using errcode = '23503';
  end if;
  if p_photo_type not in ('profile', 'photo7', 'photo8', 'photo9', 'lainnya') then
    raise exception 'TIPE_FOTO_TIDAK_VALID' using errcode = '22023';
  end if;
  if p_size_bytes is null or p_size_bytes > 2097152 then
    raise exception 'UKURAN_FOTO_MAKS_2MB' using errcode = '22023';
  end if;
  if p_mime_type not in ('image/jpeg', 'image/jpg', 'image/png') then
    raise exception 'FORMAT_FOTO_HARUS_JPG_PNG' using errcode = '22023';
  end if;

  insert into public.student_photos
    (school_id, student_id, photo_type, storage_path, mime_type, size_bytes, uploaded_by)
  values
    (v_school, p_student_id, p_photo_type, p_storage_path, p_mime_type, p_size_bytes, auth.uid())
  on conflict (student_id, photo_type) do update
  set storage_path = excluded.storage_path,
      mime_type = excluded.mime_type,
      size_bytes = excluded.size_bytes,
      uploaded_by = excluded.uploaded_by,
      updated_at = now();

  insert into public.audit_logs (school_id, actor_id, table_name, record_id, action, new_values, metadata)
  values (
    v_school, auth.uid(), 'student_photos', p_student_id::text, 'UPLOAD_PHOTO',
    jsonb_build_object('photo_type', p_photo_type, 'storage_path', p_storage_path),
    jsonb_build_object('source', 'save_student_photo')
  );

  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.save_student_photo(uuid, text, text, text, integer) from public;
grant execute on function public.save_student_photo(uuid, text, text, text, integer) to authenticated;
