-- =============================================================================
-- SEED DEMO (DATA DUMMY) — aman untuk pengujian, bukan data produksi.
-- Akun demo (password semua: Demo123!)
--   admin    -> SuperAdmin
--   operator -> Operator
--   kepsek   -> Kepala Sekolah
--   guru     -> Guru
--   siswa    -> Siswa
-- Login memakai USERNAME (bukan email).
-- =============================================================================
set search_path = public, extensions;

-- ------------------------------ Sekolah ------------------------------------
insert into public.schools (id, npsn, name, level, status, address, kelurahan, kecamatan, kabupaten, provinsi, kode_pos)
values (
  '11111111-1111-1111-1111-111111111111', '20217931', 'SMPN 2 Karawang Barat',
  'SMP', 'Negeri', null, null, 'Karawang Barat', 'Karawang', 'Jawa Barat', null
)
on conflict (npsn) do nothing;

-- --------------------------- Tahun & semester ------------------------------
insert into public.academic_years (id, school_id, code, name, start_date, end_date, is_active)
values ('22222222-2222-2222-2222-222222222222',
        '11111111-1111-1111-1111-111111111111',
        '2026/2027', 'Tahun Pelajaran 2026/2027', '2026-07-01', '2027-06-30', true)
on conflict (school_id, code) do nothing;

insert into public.semesters (id, school_id, academic_year_id, code, semester_no, name, start_date, end_date, is_active)
values
  ('33333333-3333-3333-3333-333333333333',
   '11111111-1111-1111-1111-111111111111',
   '22222222-2222-2222-2222-222222222222',
   '20261', 1, 'Ganjil', '2026-07-01', '2026-12-31', true),
  ('33333333-3333-3333-3333-333333333334',
   '11111111-1111-1111-1111-111111111111',
   '22222222-2222-2222-2222-222222222222',
   '20262', 2, 'Genap', '2027-01-01', '2027-06-30', false)
on conflict (academic_year_id, code) do nothing;

-- ------------------------------ Rombel -------------------------------------
insert into public.classrooms (id, school_id, academic_year_id, grade_level, parallel, name, student_count)
values
  ('44444444-0000-0000-0000-000000000001','11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222',7,'A','7.A',2),
  ('44444444-0000-0000-0000-000000000002','11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222',7,'B','7.B',2),
  ('44444444-0000-0000-0000-000000000003','11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222',8,'A','8.A',2)
on conflict (academic_year_id, grade_level, parallel) do nothing;

-- ------------------------------ Mapel --------------------------------------
insert into public.subjects (id, school_id, code, name)
values
  ('55555555-0000-0000-0000-000000000001','11111111-1111-1111-1111-111111111111','401000000','Matematika (Umum)'),
  ('55555555-0000-0000-0000-000000000002','11111111-1111-1111-1111-111111111111','300110000','Bahasa Indonesia'),
  ('55555555-0000-0000-0000-000000000003','11111111-1111-1111-1111-111111111111','401100000','Ilmu Pengetahuan Alam (IPA)')
on conflict (school_id, code) do nothing;

-- Mapel Pendidikan Agama (agama menentukan siapa yang boleh mengerjakan).
insert into public.subjects (id, school_id, code, name, religion)
values
  ('55555555-0000-0000-0000-000000000004','11111111-1111-1111-1111-111111111111','100011070','Pendidikan Agama Islam dan Budi Pekerti','Islam'),
  ('55555555-0000-0000-0000-000000000005','11111111-1111-1111-1111-111111111111','100021070','Pendidikan Agama Kristen dan Budi Pekerti','Kristen'),
  ('55555555-0000-0000-0000-000000000006','11111111-1111-1111-1111-111111111111','100031070','Pendidikan Agama Katolik dan Budi Pekerti','Katolik'),
  ('55555555-0000-0000-0000-000000000007','11111111-1111-1111-1111-111111111111','100041070','Pendidikan Agama Hindu dan Budi Pekerti','Hindu'),
  ('55555555-0000-0000-0000-000000000008','11111111-1111-1111-1111-111111111111','100051070','Pendidikan Agama Buddha dan Budi Pekerti','Buddha'),
  ('55555555-0000-0000-0000-000000000009','11111111-1111-1111-1111-111111111111','100061070','Pendidikan Agama Khonghucu dan Budi Pekerti','Konghucu')
on conflict (school_id, code) do nothing;

-- ------------------------------ Guru ---------------------------------------
insert into public.teachers (id, school_id, full_name, normalized_name, gender, nuptk, nip, employment_type, needs_review)
values
  ('66666666-0000-0000-0000-000000000001','11111111-1111-1111-1111-111111111111','Budi Santoso','budi santoso','L','1111222233334444','198001012005011001','PNS',false),
  ('66666666-0000-0000-0000-000000000002','11111111-1111-1111-1111-111111111111','Siti Aminah','siti aminah','P','5555666677778888',null,'PPPK',false),
  ('66666666-0000-0000-0000-000000000003','11111111-1111-1111-1111-111111111111','Rina Kartika','rina kartika','P',null,null,'GTY/PTY',true)
on conflict (id) do nothing;

-- ------------------------------ Siswa --------------------------------------
-- birth_date dipakai PIN LJO (DDMMYYYY); data demo = dummy.
insert into public.students (id, school_id, full_name, normalized_name, gender, nisd, nisn, birth_date)
values
  ('77777777-0000-0000-0000-000000000001','11111111-1111-1111-1111-111111111111','Ani Lestari','ani lestari','P','2400000001',null,'2012-01-15'),
  ('77777777-0000-0000-0000-000000000002','11111111-1111-1111-1111-111111111111','Bambang Wijaya','bambang wijaya','L','2400000002',null,'2012-02-20'),
  ('77777777-0000-0000-0000-000000000003','11111111-1111-1111-1111-111111111111','Citra Dewi','citra dewi','P','2400000003',null,'2012-03-25'),
  ('77777777-0000-0000-0000-000000000004','11111111-1111-1111-1111-111111111111','Dedi Kurnia','dedi kurnia','L','2400000004',null,'2012-04-30'),
  ('77777777-0000-0000-0000-000000000005','11111111-1111-1111-1111-111111111111','Eka Putra','eka putra','L','2400000005',null,'2012-05-05'),
  ('77777777-0000-0000-0000-000000000006','11111111-1111-1111-1111-111111111111','Fitri Handayani','fitri handayani','P','2400000006',null,'2012-06-10')
on conflict (school_id, nisd) do nothing;

-- --------------------------- Anggota rombel --------------------------------
insert into public.class_memberships (school_id, student_id, classroom_id, academic_year_id, is_active)
values
  ('11111111-1111-1111-1111-111111111111','77777777-0000-0000-0000-000000000001','44444444-0000-0000-0000-000000000001','22222222-2222-2222-2222-222222222222',true),
  ('11111111-1111-1111-1111-111111111111','77777777-0000-0000-0000-000000000002','44444444-0000-0000-0000-000000000001','22222222-2222-2222-2222-222222222222',true),
  ('11111111-1111-1111-1111-111111111111','77777777-0000-0000-0000-000000000003','44444444-0000-0000-0000-000000000002','22222222-2222-2222-2222-222222222222',true),
  ('11111111-1111-1111-1111-111111111111','77777777-0000-0000-0000-000000000004','44444444-0000-0000-0000-000000000002','22222222-2222-2222-2222-222222222222',true),
  ('11111111-1111-1111-1111-111111111111','77777777-0000-0000-0000-000000000005','44444444-0000-0000-0000-000000000003','22222222-2222-2222-2222-222222222222',true),
  ('11111111-1111-1111-1111-111111111111','77777777-0000-0000-0000-000000000006','44444444-0000-0000-0000-000000000003','22222222-2222-2222-2222-222222222222',true)
on conflict (student_id, classroom_id) do nothing;

-- --------------------------- Pembelajaran ----------------------------------
insert into public.teaching_assignments
  (school_id, semester_id, classroom_id, subject_id, teacher_id, teacher_nuptk_raw, teacher_name_raw, is_homeroom, jjm, sk_number, sk_date, curriculum_status)
values
  ('11111111-1111-1111-1111-111111111111','33333333-3333-3333-3333-333333333333','44444444-0000-0000-0000-000000000001','55555555-0000-0000-0000-000000000001','66666666-0000-0000-0000-000000000001','1111222233334444','Budi Santoso',true,5,'SK/DEMO/001','2026-07-13','Matpel Wajib'),
  ('11111111-1111-1111-1111-111111111111','33333333-3333-3333-3333-333333333333','44444444-0000-0000-0000-000000000001','55555555-0000-0000-0000-000000000002','66666666-0000-0000-0000-000000000002','5555666677778888','Siti Aminah',false,5,'SK/DEMO/001','2026-07-13','Matpel Wajib'),
  ('11111111-1111-1111-1111-111111111111','33333333-3333-3333-3333-333333333333','44444444-0000-0000-0000-000000000001','55555555-0000-0000-0000-000000000003','66666666-0000-0000-0000-000000000003',null,'Rina Kartika',false,4,'SK/DEMO/001','2026-07-13','Matpel Wajib'),
  ('11111111-1111-1111-1111-111111111111','33333333-3333-3333-3333-333333333333','44444444-0000-0000-0000-000000000002','55555555-0000-0000-0000-000000000001','66666666-0000-0000-0000-000000000001','1111222233334444','Budi Santoso',false,5,'SK/DEMO/001','2026-07-13','Matpel Wajib')
on conflict (semester_id, classroom_id, subject_id, teacher_id) do nothing;

-- =============================================================================
-- AKUN & ROLE
-- =============================================================================
-- Buat auth.users + auth.identities untuk akun demo
do $$
declare
  r record;
begin
  for r in
    select * from (values
      ('88888888-0000-0000-0000-000000000001'::uuid, 'admin@demo.sekolah.local'),
      ('88888888-0000-0000-0000-000000000002'::uuid, 'operator@demo.sekolah.local'),
      ('88888888-0000-0000-0000-000000000003'::uuid, 'kepsek@demo.sekolah.local'),
      ('88888888-0000-0000-0000-000000000004'::uuid, 'guru@demo.sekolah.local'),
      ('88888888-0000-0000-0000-000000000005'::uuid, 'siswa@demo.sekolah.local')
    ) v(id, email)
  loop
    insert into auth.users
      (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
       created_at, updated_at, raw_app_meta_data, raw_user_meta_data,
       confirmation_token, recovery_token, email_change_token_new, email_change,
       is_sso_user, is_anonymous)
    values
      ('00000000-0000-0000-0000-000000000000', r.id, 'authenticated', 'authenticated',
       r.email, crypt('Demo123!', gen_salt('bf')), now(), now(), now(),
       '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb,
       '', '', '', '', false, false)
    on conflict (id) do nothing;

    begin
      insert into auth.identities
        (id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at)
      values
        (gen_random_uuid(), r.id,
         jsonb_build_object('sub', r.id::text, 'email', r.email),
         'email', r.email, now(), now(), now())
      on conflict do nothing;
    exception when others then
      null;
    end;
  end loop;
end $$;

-- public.users
insert into public.users (id, school_id, full_name, email, primary_role)
values
  ('88888888-0000-0000-0000-000000000001','11111111-1111-1111-1111-111111111111','Admin Sekolah','admin@demo.sekolah.local','superadmin'),
  ('88888888-0000-0000-0000-000000000002','11111111-1111-1111-1111-111111111111','Operator Sekolah','operator@demo.sekolah.local','operator'),
  ('88888888-0000-0000-0000-000000000003','11111111-1111-1111-1111-111111111111','Kepala Sekolah','kepsek@demo.sekolah.local','kepala_sekolah'),
  ('88888888-0000-0000-0000-000000000004','11111111-1111-1111-1111-111111111111','Budi Santoso','guru@demo.sekolah.local','guru'),
  ('88888888-0000-0000-0000-000000000005','11111111-1111-1111-1111-111111111111','Ani Lestari','siswa@demo.sekolah.local','siswa')
on conflict (id) do nothing;

-- hubungkan guru & siswa ke akun
update public.teachers set user_id = '88888888-0000-0000-0000-000000000004'
where id = '66666666-0000-0000-0000-000000000001' and user_id is null;
update public.students set user_id = '88888888-0000-0000-0000-000000000005'
where id = '77777777-0000-0000-0000-000000000001' and user_id is null;

-- user_roles (role utama)
insert into public.user_roles (user_id, role_id, school_id)
select u.id, r.id, u.school_id
from public.users u
join public.roles r on r.code = u.primary_role
on conflict (user_id, role_id, school_id, scope_classroom_id) do nothing;

-- wali kelas 7.A untuk guru
insert into public.user_roles (user_id, role_id, school_id, scope_classroom_id)
select '88888888-0000-0000-0000-000000000004', r.id,
       '11111111-1111-1111-1111-111111111111',
       '44444444-0000-0000-0000-000000000001'
from public.roles r where r.code = 'wali_kelas'
on conflict (user_id, role_id, school_id, scope_classroom_id) do nothing;

-- identities login (username + NIP/NISN/NIPD)
insert into public.user_identities (user_id, school_id, identity_type, value, is_primary)
values
  ('88888888-0000-0000-0000-000000000001','11111111-1111-1111-1111-111111111111','username','admin',true),
  ('88888888-0000-0000-0000-000000000002','11111111-1111-1111-1111-111111111111','username','operator',true),
  ('88888888-0000-0000-0000-000000000003','11111111-1111-1111-1111-111111111111','username','kepsek',true),
  ('88888888-0000-0000-0000-000000000004','11111111-1111-1111-1111-111111111111','username','guru',true),
  ('88888888-0000-0000-0000-000000000004','11111111-1111-1111-1111-111111111111','nip','198001012005011001',false),
  ('88888888-0000-0000-0000-000000000005','11111111-1111-1111-1111-111111111111','username','siswa',true),
  ('88888888-0000-0000-0000-000000000005','11111111-1111-1111-1111-111111111111','nipd','2400000001',false)
on conflict (school_id, identity_type, value) do nothing;

-- Referensi Wilayah Kab. Karawang (untuk sekolah demo lokal NPSN 20217931)
insert into public.region_reference (school_id, kecamatan, name, type) values
  ('11111111-1111-1111-1111-111111111111', 'Karawang Barat', 'Adiarsa Barat', 'Kelurahan'),
  ('11111111-1111-1111-1111-111111111111', 'Karawang Barat', 'Karangpawitan', 'Kelurahan'),
  ('11111111-1111-1111-1111-111111111111', 'Karawang Barat', 'Karawang Kulon', 'Kelurahan'),
  ('11111111-1111-1111-1111-111111111111', 'Karawang Barat', 'Mekarjati', 'Kelurahan'),
  ('11111111-1111-1111-1111-111111111111', 'Karawang Barat', 'Nagasari', 'Kelurahan'),
  ('11111111-1111-1111-1111-111111111111', 'Karawang Barat', 'Tanjungmekar', 'Kelurahan'),
  ('11111111-1111-1111-1111-111111111111', 'Karawang Barat', 'Tanjungpura', 'Kelurahan'),
  ('11111111-1111-1111-1111-111111111111', 'Karawang Barat', 'Tunggakjati', 'Kelurahan'),
  ('11111111-1111-1111-1111-111111111111', 'Karawang Timur', 'Adiarsa Timur', 'Kelurahan'),
  ('11111111-1111-1111-1111-111111111111', 'Karawang Timur', 'Karawang Wetan', 'Kelurahan'),
  ('11111111-1111-1111-1111-111111111111', 'Karawang Timur', 'Palumbonsari', 'Kelurahan'),
  ('11111111-1111-1111-1111-111111111111', 'Karawang Timur', 'Plawad', 'Kelurahan'),
  ('11111111-1111-1111-1111-111111111111', 'Karawang Timur', 'Kondangjaya', 'Desa'),
  ('11111111-1111-1111-1111-111111111111', 'Karawang Timur', 'Margasari', 'Desa'),
  ('11111111-1111-1111-1111-111111111111', 'Karawang Timur', 'Tegalsawah', 'Desa'),
  ('11111111-1111-1111-1111-111111111111', 'Karawang Timur', 'Warungbambu', 'Desa'),
  ('11111111-1111-1111-1111-111111111111', 'Telukjambe Timur', 'Pinayungan', 'Desa'),
  ('11111111-1111-1111-1111-111111111111', 'Telukjambe Timur', 'Purwadana', 'Desa'),
  ('11111111-1111-1111-1111-111111111111', 'Telukjambe Timur', 'Puseurjaya', 'Desa'),
  ('11111111-1111-1111-1111-111111111111', 'Telukjambe Timur', 'Sirnabaya', 'Desa'),
  ('11111111-1111-1111-1111-111111111111', 'Telukjambe Timur', 'Sukaharja', 'Desa'),
  ('11111111-1111-1111-1111-111111111111', 'Telukjambe Timur', 'Sukaluyu', 'Desa'),
  ('11111111-1111-1111-1111-111111111111', 'Telukjambe Timur', 'Sukamakmur', 'Desa'),
  ('11111111-1111-1111-1111-111111111111', 'Telukjambe Timur', 'Telukjambe', 'Desa'),
  ('11111111-1111-1111-1111-111111111111', 'Telukjambe Timur', 'Wadas', 'Desa'),
  ('11111111-1111-1111-1111-111111111111', 'Telukjambe Barat', 'Karangligar', 'Desa'),
  ('11111111-1111-1111-1111-111111111111', 'Telukjambe Barat', 'Karangmulya', 'Desa'),
  ('11111111-1111-1111-1111-111111111111', 'Telukjambe Barat', 'Margakaya', 'Desa'),
  ('11111111-1111-1111-1111-111111111111', 'Telukjambe Barat', 'Margamulya', 'Desa'),
  ('11111111-1111-1111-1111-111111111111', 'Telukjambe Barat', 'Mekarmulya', 'Desa'),
  ('11111111-1111-1111-1111-111111111111', 'Telukjambe Barat', 'Mulyajaya', 'Desa'),
  ('11111111-1111-1111-1111-111111111111', 'Telukjambe Barat', 'Parungsari', 'Desa'),
  ('11111111-1111-1111-1111-111111111111', 'Telukjambe Barat', 'Wanajaya', 'Desa'),
  ('11111111-1111-1111-1111-111111111111', 'Telukjambe Barat', 'Wanakerta', 'Desa'),
  ('11111111-1111-1111-1111-111111111111', 'Telukjambe Barat', 'Wanasari', 'Desa'),
  ('11111111-1111-1111-1111-111111111111', 'Klari', 'Anggadita', 'Desa'),
  ('11111111-1111-1111-1111-111111111111', 'Klari', 'Belendung', 'Desa'),
  ('11111111-1111-1111-1111-111111111111', 'Klari', 'Cibalongsari', 'Desa'),
  ('11111111-1111-1111-1111-111111111111', 'Klari', 'Cimahi', 'Desa'),
  ('11111111-1111-1111-1111-111111111111', 'Klari', 'Curug', 'Desa'),
  ('11111111-1111-1111-1111-111111111111', 'Klari', 'Duren', 'Desa'),
  ('11111111-1111-1111-1111-111111111111', 'Klari', 'Gintungkerta', 'Desa'),
  ('11111111-1111-1111-1111-111111111111', 'Klari', 'Karanganyar', 'Desa'),
  ('11111111-1111-1111-1111-111111111111', 'Klari', 'Kiarapayung', 'Desa'),
  ('11111111-1111-1111-1111-111111111111', 'Klari', 'Klari', 'Desa'),
  ('11111111-1111-1111-1111-111111111111', 'Klari', 'Pancawati', 'Desa'),
  ('11111111-1111-1111-1111-111111111111', 'Klari', 'Sumurkondang', 'Desa'),
  ('11111111-1111-1111-1111-111111111111', 'Klari', 'Walahar', 'Desa')
on conflict (school_id, kecamatan, name) do nothing;
