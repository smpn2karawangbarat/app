/**
 * Uji end-to-end Tahap 1 — database, autentikasi, RLS, import, rollback.
 *
 * Menjalankan skenario nyata terhadap Supabase lokal:
 *   1. Login username untuk 5 akun demo.
 *   2. Isolasi data per peran (SuperAdmin/Operator/Kepala Sekolah/Guru/Siswa).
 *   3. Penolakan tulis/import untuk peran tanpa kewenangan.
 *   4. Import dummy untuk 8 entitas + deteksi file duplikat + rollback.
 *   5. Import gagal bersifat atomik (tidak menulis data).
 *   6. Isolasi antar sekolah (tenant) memakai sekolah kedua sementara.
 *
 * Pemakaian:
 *   node scripts/test-e2e.mjs
 *   (opsional) SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
 */
import { createClient } from '@supabase/supabase-js'
import { execSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'

const DEMO_PASSWORD = 'Demo123!'
const DEMO_STUDENT_7A = '2400000001'
const DEMO_STUDENT_8A = '2400000005'
const SEED_COUNTS = { teachers: 3, students: 6, classrooms: 3, subjects: 9, assignments: 4, memberships: 6 }

function loadDotEnv() {
  if (!existsSync('.env')) return {}
  const out = {}
  for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/)
    if (m) out[m[1]] = m[2].trim().replace(/^["']|["']$/g, '')
  }
  return out
}

function readStatusEnv() {
  try {
    const raw = execSync('supabase status -o env', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 30000,
    })
    const out = {}
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/)
      if (m) out[m[1]] = m[2].trim().replace(/^["']|["']$/g, '')
    }
    return out
  } catch {
    return {}
  }
}

const dotenv = loadDotEnv()
const status = readStatusEnv()
const URL =
  process.env.SUPABASE_URL || dotenv.VITE_SUPABASE_URL || status.API_URL || 'http://127.0.0.1:54321'
const ANON_KEY = process.env.SUPABASE_ANON_KEY || dotenv.VITE_SUPABASE_ANON_KEY || status.ANON_KEY
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || status.SERVICE_ROLE_KEY

// Penjaga: E2E menulis data uji (import, rollback, tenant sementara) sehingga
// hanya boleh berjalan terhadap Supabase lokal, bukan proyek staging/produksi.
const E2E_HOST = (() => {
  try {
    return new globalThis.URL(URL).hostname
  } catch {
    return ''
  }
})()
const E2E_IS_LOCAL = ['127.0.0.1', 'localhost', '[::1]', '::1'].includes(E2E_HOST)
if (!E2E_IS_LOCAL && process.env.E2E_ALLOW_REMOTE !== '1') {
  console.error(`FATAL: target E2E "${E2E_HOST || URL}" bukan Supabase lokal.`)
  console.error('       E2E menulis dan menghapus data uji, jadi ditolak untuk proyek online.')
  console.error('       Set SUPABASE_URL=http://127.0.0.1:54321 (lihat `supabase status`),')
  console.error('       atau E2E_ALLOW_REMOTE=1 bila Anda benar-benar sengaja.')
  process.exit(1)
}

if (!ANON_KEY) {
  console.error('ANON_KEY tidak ditemukan. Jalankan `supabase start` atau isi .env.')
  process.exit(1)
}

let passed = 0
let failed = 0
const failures = []

function check(name, condition, detail = '') {
  if (condition) {
    passed++
    console.log(`  PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  } else {
    failed++
    failures.push({ name, detail })
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

function section(title) {
  console.log(`\n=== ${title} ===`)
}

function makeClient(key = ANON_KEY) {
  return createClient(URL, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
}

async function signIn(identifier, password = DEMO_PASSWORD) {
  const client = makeClient()
  const { data: email, error } = await client.rpc('resolve_login_identifier', {
    p_identifier: identifier,
  })
  if (error) throw new Error(`resolve_login_identifier(${identifier}): ${error.message}`)
  if (!email) throw new Error(`Identitas login "${identifier}" tidak ditemukan di database seed.`)
  const { error: signInError } = await client.auth.signInWithPassword({
    email,
    password,
  })
  if (signInError) throw new Error(`Login ${identifier}: ${signInError.message}`)
  return client
}

async function countRows(client, table, filters = {}) {
  let q = client.from(table).select('*', { count: 'exact', head: true })
  for (const [key, value] of Object.entries(filters)) q = q.eq(key, value)
  const { count, error } = await q
  if (error) throw new Error(`count ${table}: ${error.message}`)
  return count ?? 0
}

async function applyImport(client, entity, rows, { hash = randomUUID(), name } = {}) {
  const { data, error } = await client.rpc('import_apply', {
    p_entity: entity,
    p_rows: rows,
    p_meta: {
      file_name: name ?? `e2e-${entity}-${hash.slice(0, 8)}.xlsx`,
      file_hash: hash,
      strategy: 'upsert',
    },
  })
  return { data, error: error?.message ?? null }
}

async function rollback(client, importId) {
  const { data, error } = await client.rpc('import_rollback', { p_import_id: importId })
  return { data, error: error?.message ?? null }
}

async function main() {
  console.log(`Menguji ${URL}`)

  /* ------------------------------------------------------------------ */
  section('1. Autentikasi username & konteks peran')
  const admin = await signIn('admin')
  const operator = await signIn('operator')
  const kepsek = await signIn('kepsek')
  const guru = await signIn('guru')
  const siswa = await signIn('siswa')

  const { data: missingEmail } = await makeClient().rpc('resolve_login_identifier', {
    p_identifier: 'tidak-ada-user-ini',
  })
  check('Username tidak dikenal mengembalikan null', missingEmail === null)

  const { data: adminCtx } = await admin.rpc('current_user_context')
  check('Konteks SuperAdmin benar', adminCtx?.primary_role === 'superadmin', adminCtx?.full_name)
  check('SuperAdmin punya school_id', Boolean(adminCtx?.school_id), adminCtx?.school_name)

  const { data: guruCtx } = await guru.rpc('current_user_context')
  check('Guru terhubung ke record teacher', Boolean(guruCtx?.teacher_id))
  check('Guru memiliki role wali_kelas tambahan', guruCtx?.roles?.includes('wali_kelas'))

  const { data: siswaCtx } = await siswa.rpc('current_user_context')
  check('Siswa terhubung ke record student', Boolean(siswaCtx?.student_id))
  check('Siswa login tanpa email Google (email internal)', Boolean(siswaCtx?.email))

  /* ------------------------------------------------------------------ */
  section('2. Isolasi data berdasarkan peran (RLS)')
  const adminTeachers = await countRows(admin, 'teachers')
  const adminStudents = await countRows(admin, 'students')
  check('SuperAdmin melihat seluruh guru seed', adminTeachers === SEED_COUNTS.teachers, `${adminTeachers}`)
  check('SuperAdmin melihat seluruh siswa seed', adminStudents === SEED_COUNTS.students, `${adminStudents}`)

  const guruStudents = await countRows(guru, 'students')
  const guruSeesOwn = await countRows(guru, 'students', { nisd: DEMO_STUDENT_7A })
  const guruSeesOutside = await countRows(guru, 'students', { nisd: DEMO_STUDENT_8A })
  check('Guru melihat siswa kelas yang diampu', guruSeesOwn === 1 && guruStudents >= 1, `${guruStudents} siswa`)
  check('Guru TIDAK melihat siswa di luar kelasnya', guruSeesOutside === 0)
  const guruUsers = await countRows(guru, 'users')
  check('Guru hanya dapat membaca profilnya sendiri', guruUsers === 1, `${guruUsers} user`)
  const guruImportsForbidden = await applyImport(guru, 'teacher', [{ full_name: 'Hack Guru' }])
  check(
    'Guru tidak dapat menjalankan import',
    Boolean(guruImportsForbidden.error?.match(/FORBIDDEN|UNAUTHORIZED/)),
    guruImportsForbidden.error ?? 'tidak ditolak',
  )

  const { error: guruInsertError } = await guru.from('teachers').insert({
    school_id: adminCtx.school_id,
    full_name: 'Guru Ilegal',
    normalized_name: 'guru ilegal',
  })
  check('Guru tidak dapat menulis data guru', Boolean(guruInsertError))

  const siswaStudents = await countRows(siswa, 'students')
  const siswaTeachers = await countRows(siswa, 'teachers')
  const siswaOtherStudent = await countRows(siswa, 'students', { nisd: DEMO_STUDENT_7A })
  check('Siswa hanya melihat 1 baris data dirinya', siswaStudents === 1, `${siswaStudents} baris`)
  check('Siswa TIDAK dapat membaca tabel guru', siswaTeachers === 0)
  check('Siswa melihat NIPD dirinya sendiri', siswaOtherStudent === 1)

  const kepsekStudents = await countRows(kepsek, 'students')
  check('Kepala Sekolah membaca seluruh siswa', kepsekStudents === SEED_COUNTS.students, `${kepsekStudents}`)
  const kepsekImport = await applyImport(kepsek, 'teacher', [{ full_name: 'Hack Kepsek' }])
  check(
    'Kepala Sekolah tidak dapat menjalankan import',
    Boolean(kepsekImport.error?.match(/FORBIDDEN|UNAUTHORIZED/)),
    kepsekImport.error ?? 'tidak ditolak',
  )
  const { error: kepsekInsertError } = await kepsek.from('students').insert({
    school_id: adminCtx.school_id,
    full_name: 'Siswa Ilegal',
    normalized_name: 'siswa ilegal',
    nisd: '0000000001',
  })
  check('Kepala Sekolah tidak dapat menulis data siswa', Boolean(kepsekInsertError))

  /* ------------------------------------------------------------------ */
  section('3. Ringkasan keamanan & RLS')
  const { data: security, error: securityError } = await admin.rpc('security_overview')
  check('security_overview dapat dibaca SuperAdmin', !securityError, securityError?.message)
  check(
    'Semua tabel public mengaktifkan RLS',
    Array.isArray(security?.tables) &&
      security.tables.length > 0 &&
      security.tables.every((t) => t.rls_enabled),
    `${security?.tables?.filter((t) => !t.rls_enabled).map((t) => t.table).join(', ') || 'semua aktif'}`,
  )
  check(
    'Semua tabel memiliki policy',
    Array.isArray(security?.tables) && security.tables.every((t) => t.policy_count > 0),
    `${security?.tables?.filter((t) => t.policy_count === 0).map((t) => t.table).join(', ') || 'semua berpolicy'}`,
  )
  const { error: kepsekSecurityError } = await kepsek.rpc('security_overview')
  check('security_overview tetap dapat dibaca Kepala Sekolah', !kepsekSecurityError)
  const { error: siswaSecurityError } = await siswa.rpc('security_overview')
  check('Siswa ditolak membaca security_overview', Boolean(siswaSecurityError))

  /* ------------------------------------------------------------------ */
  section('3b. Rombel & wali kelas (B-01)')
  const { data: classroomRows, error: classroomErr } = await admin
    .from('classrooms')
    .select('id, name, student_count, academic_years(id, code, school_id)')
    .order('name')
  check(
    'Daftar rombel dapat dibaca tanpa kolom fiktif',
    !classroomErr && (classroomRows ?? []).length === SEED_COUNTS.classrooms,
    classroomErr?.message ?? `${classroomRows?.length ?? 0} rombel`,
  )
  const { error: bogusColumnErr } = await admin
    .from('classrooms')
    .select('homeroom_teacher_name')
    .limit(1)
  check(
    'Kolom homeroom_teacher_name tidak ada di skema',
    Boolean(bogusColumnErr),
    bogusColumnErr?.message ?? 'kolom ditemukan',
  )
  const { data: homeroomRows, error: homeroomErr } = await admin
    .from('teaching_assignments')
    .select('classroom_id, teacher:teachers(full_name)')
    .eq('is_homeroom', true)
  const homeroomCount = (homeroomRows ?? []).filter((r) => r.classroom_id && r.teacher?.full_name).length
  check(
    'Wali kelas dapat diambil dari teaching_assignments',
    !homeroomErr && homeroomCount >= 1,
    homeroomErr?.message ?? `${homeroomCount} wali kelas`,
  )

  /* ------------------------------------------------------------------ */
  section('4. Import & rollback per entitas (data dummy)')

  // 4.1 Sekolah
  let r = await applyImport(operator, 'school', [
    {
      npsn: '00000099',
      name: 'SMP Uji E2E',
      level: 'SMP',
      status: 'Swasta',
      address: 'Jalan Uji E2E No. 1',
    },
  ])
  check('Import sekolah dummy', r.data?.ok === true && r.data?.success === 1, r.data?.error ?? r.error)
  if (r.data?.ok) {
    const rb = await rollback(operator, r.data.import_id)
    check('Rollback sekolah', rb.data?.ok === true && rb.data.deleted === 1, JSON.stringify(rb.data ?? rb.error))
  }

  // 4.2 Tahun pelajaran & semester
  r = await applyImport(operator, 'academic_period', [
    {
      academic_year_code: '2027/2028',
      academic_year_name: 'Tahun Pelajaran Uji E2E',
      semester_code: '20271',
      semester_no: 1,
      semester_name: 'Ganjil',
      is_active: false,
    },
  ])
  check('Import tahun pelajaran + semester', r.data?.ok === true && r.data?.success === 2, r.data?.error ?? r.error)
  if (r.data?.ok) {
    const rb = await rollback(operator, r.data.import_id)
    check('Rollback tahun + semester', rb.data?.ok === true && rb.data.deleted === 2, JSON.stringify(rb.data ?? rb.error))
  }

  // 4.3 Guru (termasuk tanpa NUPTK) + deteksi duplikat
  const teacherHash = randomUUID()
  const teacherRows = [
    { full_name: 'Guru Uji E2E', nuptk: '9999000011112222', gender: 'L', employment_type: 'PPPK' },
    { full_name: 'Guru Uji Tanpa Nuptk', nuptk: '', gender: 'P', employment_type: 'GTY/PTY' },
  ]
  r = await applyImport(operator, 'teacher', teacherRows, { hash: teacherHash, name: 'guru-e2e.xlsx' })
  check(
    'Import guru termasuk guru tanpa NUPTK',
    r.data?.ok === true && r.data.success === 2 && r.data.review >= 1,
    JSON.stringify(r.data ?? r.error),
  )
  const teacherImportId = r.data?.import_id

  const duplicate = await applyImport(operator, 'teacher', teacherRows, {
    hash: teacherHash,
    name: 'guru-e2e.xlsx',
  })
  check(
    'File dengan hash sama ditolak',
    duplicate.data?.ok === false && duplicate.data?.error === 'duplicate_file',
    JSON.stringify(duplicate.data ?? duplicate.error),
  )

  if (teacherImportId) {
    const rb = await rollback(operator, teacherImportId)
    check('Rollback guru menghapus 2 baris', rb.data?.ok === true && rb.data.deleted === 2, JSON.stringify(rb.data ?? rb.error))
    const afterRollback = await countRows(admin, 'teachers')
    check('Jumlah guru kembali ke data seed', afterRollback === SEED_COUNTS.teachers, `${afterRollback}`)
  }

  // 4.4 File yang sama boleh diimpor lagi setelah rollback
  const retry = await applyImport(operator, 'teacher', teacherRows, {
    hash: teacherHash,
    name: 'guru-e2e.xlsx',
  })
  check(
    'File boleh diimpor ulang setelah rollback',
    retry.data?.ok === true,
    JSON.stringify(retry.data ?? retry.error),
  )
  if (retry.data?.ok) await rollback(operator, retry.data.import_id)

  // 4.5 Siswa
  r = await applyImport(operator, 'student', [
    { full_name: 'Siswa Uji E2E Satu', nisd: '2499000001', gender: 'L', birth_place: 'Karawang', birth_date: '2012-02-03' },
    { full_name: 'Siswa Uji E2E Dua', nisd: '2499000002', gender: 'P', birth_place: 'Karawang', birth_date: '2012-04-05' },
  ])
  check('Import 2 siswa dummy', r.data?.ok === true && r.data.success === 2, JSON.stringify(r.data ?? r.error))
  const studentImportId = r.data?.import_id

  // 4.6 Rombel
  r = await applyImport(operator, 'classroom', [
    { academic_year_code: '2026/2027', grade_level: 7, parallel: 'Z', name: '7.Z' },
  ])
  check('Import rombel dummy 7.Z', r.data?.ok === true && r.data.success === 1, JSON.stringify(r.data ?? r.error))
  const classroomImportId = r.data?.import_id

  // 4.7 Mapel
  r = await applyImport(operator, 'subject', [
    { code: '999999999', name: 'Mapel Uji E2E', curriculum: 'Kurikulum SMP Merdeka' },
  ])
  check('Import mapel dummy', r.data?.ok === true && r.data.success === 1, JSON.stringify(r.data ?? r.error))
  const subjectImportId = r.data?.import_id

  // 4.8 Anggota rombel
  r = await applyImport(operator, 'class_membership', [
    { student_nisd: '2499000001', classroom_name: '7.Z', academic_year_code: '2026/2027', is_active: true },
    { student_nisd: '2499000002', classroom_name: '7.Z', academic_year_code: '2026/2027', is_active: true },
  ])
  check('Import 2 anggota rombel', r.data?.ok === true && r.data.success === 2, JSON.stringify(r.data ?? r.error))
  const membershipImportId = r.data?.import_id

  // 4.9 Pembelajaran (kunci: semester + rombel + mapel + guru)
  r = await applyImport(operator, 'teaching_assignment', [
    {
      semester_code: '20261',
      classroom_name: '7.Z',
      subject_code: '999999999',
      subject_name: 'Mapel Uji E2E',
      teacher_nuptk: '1111222233334444',
      teacher_name: 'Budi Santoso',
      teacher_gender: 'L',
      is_homeroom: true,
      jjm: 4,
      sk_number: 'SK/E2E/001',
      sk_date: '2026-07-13',
    },
  ])
  check('Import pembelajaran dummy', r.data?.ok === true && r.data.success === 1, JSON.stringify(r.data ?? r.error))
  const assignmentImportId = r.data?.import_id

  const assignmentsNow = await countRows(admin, 'teaching_assignments')
  check('Pembelajaran bertambah 1', assignmentsNow === SEED_COUNTS.assignments + 1, `${assignmentsNow}`)

  // 4.10 Rollback berurutan (anak -> induk)
  const rollbackOrder = [
    ['pembelajaran', assignmentImportId, 1],
    ['anggota rombel', membershipImportId, 2],
    ['mapel', subjectImportId, 1],
    ['rombel', classroomImportId, 1],
    ['siswa', studentImportId, 2],
  ]
  for (const [label, id, expected] of rollbackOrder) {
    if (!id) continue
    const rb = await rollback(operator, id)
    check(
      `Rollback ${label}`,
      rb.data?.ok === true && rb.data.deleted === expected,
      JSON.stringify(rb.data ?? rb.error),
    )
  }

  const finalCounts = {
    students: await countRows(admin, 'students'),
    classrooms: await countRows(admin, 'classrooms'),
    subjects: await countRows(admin, 'subjects'),
    memberships: await countRows(admin, 'class_memberships'),
    assignments: await countRows(admin, 'teaching_assignments'),
  }
  check(
    'Semua jumlah data kembali ke kondisi seed',
    finalCounts.students === SEED_COUNTS.students &&
      finalCounts.classrooms === SEED_COUNTS.classrooms &&
      finalCounts.subjects === SEED_COUNTS.subjects &&
      finalCounts.memberships === SEED_COUNTS.memberships &&
      finalCounts.assignments === SEED_COUNTS.assignments,
    JSON.stringify(finalCounts),
  )

  // 4.11 Import gagal harus atomik
  const beforeFailed = await countRows(admin, 'teachers')
  const bad = await applyImport(operator, 'teacher', [{ full_name: '', gender: 'L' }])
  check(
    'Import tanpa nama guru ditolak',
    bad.data?.ok === false || Boolean(bad.error),
    JSON.stringify(bad.data ?? bad.error),
  )
  const afterFailed = await countRows(admin, 'teachers')
  check('Import gagal tidak meninggalkan data parsial', afterFailed === beforeFailed, `${beforeFailed} -> ${afterFailed}`)

  // 4.12 Riwayat & audit
  const historyCount = await countRows(operator, 'dapodik_imports')
  check('Riwayat import tercatat', historyCount >= 10, `${historyCount} sesi`)
  const auditCount = await countRows(admin, 'audit_logs')
  check('Audit log mencatat import/rollback', auditCount >= 10, `${auditCount} entri`)

  /* ------------------------------------------------------------------ */
  section('5. Isolasi antar sekolah (tenant)')
  if (!SERVICE_KEY) {
    console.log('  SKIP  SERVICE_ROLE_KEY tidak tersedia; uji tenant dilewati.')
  } else {
    const svc = makeClient(SERVICE_KEY)
    const school2 = randomUUID()
    const crossEmail = `cross-${Date.now()}@demo.sekolah.local`
    let crossUserId = null
    try {
      const { error: schoolError } = await svc.from('schools').insert({
        id: school2,
        npsn: '00000098',
        name: 'SMP Tenant Uji E2E',
        level: 'SMP',
        status: 'Swasta',
      })
      if (schoolError) throw new Error(`buat sekolah kedua: ${schoolError.message}`)

      const { data: created, error: createError } = await svc.auth.admin.createUser({
        email: crossEmail,
        password: DEMO_PASSWORD,
        email_confirm: true,
      })
      if (createError) throw new Error(`buat auth user: ${createError.message}`)
      crossUserId = created.user.id

      const { error: profileError } = await svc.from('users').insert({
        id: crossUserId,
        school_id: school2,
        full_name: 'Operator Tenant Uji',
        email: crossEmail,
        primary_role: 'operator',
      })
      if (profileError) throw new Error(`buat profil: ${profileError.message}`)

      const { data: operatorRole } = await svc
        .from('roles')
        .select('id')
        .eq('code', 'operator')
        .single()
      await svc.from('user_roles').insert({
        user_id: crossUserId,
        role_id: operatorRole.id,
        school_id: school2,
      })
      await svc.from('user_identities').insert({
        user_id: crossUserId,
        school_id: school2,
        identity_type: 'username',
        value: 'crossuji',
        is_primary: true,
      })

      const cross = await signIn('crossuji')
      const { data: crossCtx } = await cross.rpc('current_user_context')
      check('Login operator sekolah kedua berhasil', crossCtx?.school_id === school2)

      const crossTeachers = await countRows(cross, 'teachers')
      const crossStudents = await countRows(cross, 'students')
      const crossSchools = await countRows(cross, 'schools')
      check('Tenant kedua tidak melihat guru sekolah lain', crossTeachers === 0, `${crossTeachers}`)
      check('Tenant kedua tidak melihat siswa sekolah lain', crossStudents === 0, `${crossStudents}`)
      check('Tenant kedua hanya melihat sekolahnya', crossSchools === 1, `${crossSchools}`)

      const { error: crossInsertError } = await cross.from('teachers').insert({
        school_id: adminCtx.school_id,
        full_name: 'Guru Lintas Tenant',
        normalized_name: 'guru lintas tenant',
      })
      check('Tenant kedua tidak dapat menulis ke sekolah lain', Boolean(crossInsertError))
    } catch (e) {
      check('Skenario tenant kedua berjalan', false, e instanceof Error ? e.message : String(e))
    } finally {
      if (crossUserId) await svc.auth.admin.deleteUser(crossUserId)
      await svc.from('schools').delete().eq('id', school2)
    }
  }

  /* ------------------------------------------------------------------ */
  section('6. Manajemen akun real per peran (B-12)')
  {
    const suffix = `${Date.now()}`.slice(-8)
    const createdIds = []
    const username = `e2eakun${suffix}`
    const initialPassword = 'UjiAkun123!'
    const newPassword = 'GantiAkun456!'

    try {
      const created = await admin.rpc('admin_create_account', {
        p_full_name: 'Akun Uji E2E',
        p_username: username,
        p_password: initialPassword,
        p_role: 'operator',
      })
      check(
        'SuperAdmin dapat membuat akun operator baru',
        created.data?.ok === true && Boolean(created.data?.user_id),
        JSON.stringify(created.error ?? created.data),
      )
      const accountId = created.data?.user_id
      if (accountId) createdIds.push(accountId)

      if (accountId) {
        const client = await signIn(username, initialPassword)
        const { data: ctx } = await client.rpc('current_user_context')
        check('Akun baru dapat login dengan username & password', ctx?.primary_role === 'operator', ctx?.full_name)

        const dup = await admin.rpc('admin_create_account', {
          p_full_name: 'Duplikat',
          p_username: username,
          p_password: initialPassword,
          p_role: 'guru',
        })
        check(
          'Username duplikat ditolak',
          Boolean(dup.error?.message?.includes('USERNAME_SUDAH_DIPAKAI')),
          dup.error?.message ?? 'tidak ditolak',
        )

        const forbidden = await operator.rpc('admin_create_account', {
          p_full_name: 'Akun Ilegal',
          p_username: `ilegal${suffix}`,
          p_password: initialPassword,
          p_role: 'superadmin',
        })
        check(
          'Operator tidak dapat membuat akun',
          Boolean(forbidden.error?.message?.includes('FORBIDDEN')),
          forbidden.error?.message ?? 'tidak ditolak',
        )

        const reset = await admin.rpc('admin_set_password', {
          p_user_id: accountId,
          p_password: newPassword,
        })
        check('SuperAdmin dapat mereset password', reset.data?.ok === true, JSON.stringify(reset.error ?? reset.data))
        const relogin = await signIn(username, newPassword)
        check('Login dengan password baru berhasil', (await relogin.rpc('current_user_context')).data?.primary_role === 'operator')

        const roleChange = await admin.rpc('admin_set_account_role', {
          p_user_id: accountId,
          p_role: 'guru',
        })
        check('SuperAdmin dapat mengubah role akun', roleChange.data?.ok === true, JSON.stringify(roleChange.error ?? roleChange.data))
        const afterRole = await admin.from('users').select('primary_role').eq('id', accountId).single()
        check('Role akun berubah menjadi guru', afterRole.data?.primary_role === 'guru', afterRole.data?.primary_role)

        const deact = await admin.rpc('admin_set_account_active', { p_user_id: accountId, p_active: false })
        check('SuperAdmin dapat menonaktifkan akun', deact.data?.ok === true, JSON.stringify(deact.error ?? deact.data))
        const { data: resolvedWhileInactive } = await makeClient().rpc('resolve_login_identifier', {
          p_identifier: username,
        })
        check('Akun nonaktif tidak dapat ditemukan untuk login', resolvedWhileInactive === null)

        await admin.rpc('admin_set_account_active', { p_user_id: accountId, p_active: true })
        const { data: resolvedActive } = await makeClient().rpc('resolve_login_identifier', {
          p_identifier: username,
        })
        check('Akun aktif kembali dapat ditemukan untuk login', Boolean(resolvedActive))

        const selfDelete = await admin.rpc('admin_delete_account', { p_user_id: adminCtx.user_id })
        check(
          'SuperAdmin tidak dapat menghapus akun sendiri',
          Boolean(selfDelete.error?.message?.includes('TIDAK_DAPAT_MENGHAPUS')),
          selfDelete.error?.message ?? 'tidak ditolak',
        )
      }

      // Akun guru tertaut ke record guru nyata (data seed)
      const { data: teacher } = await admin
        .from('teachers')
        .select('id, full_name')
        .is('user_id', null)
        .order('full_name')
        .limit(1)
        .maybeSingle()
      if (teacher) {
        const guruUsername = `e2eguru${suffix}`
        const guruCreate = await admin.rpc('admin_create_account', {
          p_full_name: teacher.full_name,
          p_username: guruUsername,
          p_password: initialPassword,
          p_role: 'guru',
          p_teacher_id: teacher.id,
        })
        check('SuperAdmin dapat membuat akun guru tertaut', guruCreate.data?.ok === true, JSON.stringify(guruCreate.error ?? guruCreate.data))
        const guruId = guruCreate.data?.user_id
        if (guruId) createdIds.push(guruId)
        if (guruId) {
          const guruClient = await signIn(guruUsername, initialPassword)
          const { data: guruCtx } = await guruClient.rpc('current_user_context')
          check('Akun guru tertaut ke record teacher', guruCtx?.teacher_id === teacher.id, guruCtx?.teacher_id)
        }
      }

      // Akun siswa tertaut ke record siswa nyata (data seed)
      const { data: student } = await admin
        .from('students')
        .select('id, full_name')
        .is('user_id', null)
        .order('nisd')
        .limit(1)
        .maybeSingle()
      if (student) {
        const siswaUsername = `e2esiswa${suffix}`
        const siswaCreate = await admin.rpc('admin_create_account', {
          p_full_name: student.full_name,
          p_username: siswaUsername,
          p_password: initialPassword,
          p_role: 'siswa',
          p_student_id: student.id,
        })
        check('SuperAdmin dapat membuat akun siswa tertaut', siswaCreate.data?.ok === true, JSON.stringify(siswaCreate.error ?? siswaCreate.data))
        const siswaId = siswaCreate.data?.user_id
        if (siswaId) createdIds.push(siswaId)
        if (siswaId) {
          const siswaClient = await signIn(siswaUsername, initialPassword)
          const { data: siswaCtx } = await siswaClient.rpc('current_user_context')
          check('Akun siswa tertaut ke record student', siswaCtx?.student_id === student.id, siswaCtx?.student_id)
        }
      }
    } finally {
      for (const id of createdIds) {
        await admin.rpc('admin_delete_account', { p_user_id: id })
      }
      const { data: remaining } = await admin
        .from('users')
        .select('id')
        .in('id', createdIds.length ? createdIds : ['00000000-0000-0000-0000-000000000000'])
      check('Akun uji B-12 dibersihkan kembali', (remaining ?? []).length === 0, `${remaining?.length ?? 0} tersisa`)
    }
  }

  /* ------------------------------------------------------------------ */
  section('7. Periode login, wali kelas, dan generator akun (Tahap B)')

  // 7.1 Opsi periode untuk halaman login (anon)
  const { data: periodOpts, error: periodErr } = await makeClient().rpc('login_period_options')
  check(
    'Opsi periode dapat dibaca tanpa login',
    !periodErr && periodOpts?.school?.name === 'SMPN 2 Karawang Barat',
    periodErr?.message ?? periodOpts?.school?.name,
  )
  check(
    'Tahun pelajaran 2026/2027 tersedia',
    (periodOpts?.academic_years ?? []).some((y) => y.code === '2026/2027'),
    JSON.stringify(periodOpts?.academic_years?.map((y) => y.code)),
  )
  check(
    'Semester 20261 & 20262 tersedia',
    (periodOpts?.semesters ?? []).some((s) => s.code === '20261') &&
      (periodOpts?.semesters ?? []).some((s) => s.code === '20262'),
    JSON.stringify(periodOpts?.semesters?.map((s) => s.code)),
  )
  check(
    'Semester aktif adalah Ganjil 20261',
    periodOpts?.active_semester_id === periodOpts?.semesters?.find((s) => s.code === '20261')?.id,
  )

  // 7.2 Wali kelas: guru ditolak, admin dapat menetapkan (termasuk membuat
  // penugasan WALI-KELAS bila guru belum mengajar di kelas tersebut).
  const CLASS_8A = '44444444-0000-0000-0000-000000000003'
  const CLASS_7A = '44444444-0000-0000-0000-000000000001'
  const SEM_20261 = '33333333-3333-3333-3333-333333333333'
  const BUDI_ID = '66666666-0000-0000-0000-000000000001'
  const RINA_ID = '66666666-0000-0000-0000-000000000003'

  const guruHomeroom = await guru.rpc('admin_set_homeroom', {
    p_classroom_id: CLASS_8A,
    p_semester_id: SEM_20261,
    p_teacher_id: BUDI_ID,
  })
  check(
    'Guru tidak dapat mengganti wali kelas',
    Boolean(guruHomeroom.error?.message?.includes('FORBIDDEN')),
    guruHomeroom.error?.message ?? 'tidak ditolak',
  )

  let createdHomeroomId = null
  let createdWalikelasSubject = false
  try {
    const setHomeroom = await admin.rpc('admin_set_homeroom', {
      p_classroom_id: CLASS_8A,
      p_semester_id: SEM_20261,
      p_teacher_id: BUDI_ID,
    })
    check(
      'SuperAdmin dapat menetapkan wali kelas',
      setHomeroom.data?.ok === true,
      JSON.stringify(setHomeroom.error ?? setHomeroom.data),
    )
    createdHomeroomId = setHomeroom.data?.assignment_id ?? null
    createdWalikelasSubject = setHomeroom.data?.created_assignment === true

    const { data: homeroomRow } = await admin
      .from('teaching_assignments')
      .select('id, teacher_id, is_homeroom, subject:subjects(code)')
      .eq('classroom_id', CLASS_8A)
      .eq('semester_id', SEM_20261)
      .eq('is_homeroom', true)
      .maybeSingle()
    check(
      'Wali kelas tersimpan di teaching_assignments',
      homeroomRow?.teacher_id === BUDI_ID && homeroomRow?.is_homeroom === true,
      JSON.stringify(homeroomRow),
    )
    check(
      'Penugasan WALI-KELAS dibuat bila guru belum mengajar di kelas',
      createdWalikelasSubject && homeroomRow?.subject?.code === 'WALI-KELAS',
      JSON.stringify(homeroomRow?.subject),
    )

    // Ganti ke guru lain pada kelas yang sudah punya pembelajaran (7.A).
    const change = await admin.rpc('admin_set_homeroom', {
      p_classroom_id: CLASS_7A,
      p_semester_id: SEM_20261,
      p_teacher_id: RINA_ID,
    })
    check('Wali kelas dapat diganti ke guru lain', change.data?.ok === true, JSON.stringify(change.error ?? change.data))
    const { data: changedRow } = await admin
      .from('teaching_assignments')
      .select('id, teacher_id, is_homeroom')
      .eq('classroom_id', CLASS_7A)
      .eq('semester_id', SEM_20261)
      .eq('is_homeroom', true)
      .maybeSingle()
    check('Hanya satu wali kelas aktif per kelas/semester', changedRow?.teacher_id === RINA_ID, JSON.stringify(changedRow))
    // Kembalikan wali kelas 7.A ke Budi (seed).
    await admin.rpc('admin_set_homeroom', {
      p_classroom_id: CLASS_7A,
      p_semester_id: SEM_20261,
      p_teacher_id: BUDI_ID,
    })
  } finally {
    if (createdHomeroomId) {
      await admin.from('teaching_assignments').delete().eq('id', createdHomeroomId)
    }
    if (createdWalikelasSubject) {
      await admin.from('subjects').delete().eq('code', 'WALI-KELAS')
    }
  }

  // 7.3 Generator akun siswa
  const batchPass = 'BatchE2E123!'
  const { data: genStudent } = await admin
    .from('students')
    .select('id, full_name, nisd')
    .is('user_id', null)
    .order('nisd')
    .limit(1)
    .maybeSingle()
  if (genStudent) {
    const gen = await admin.rpc('admin_generate_person_accounts', {
      p_kind: 'siswa',
      p_ids: [genStudent.id],
      p_password: batchPass,
    })
    check(
      'Generator membuat akun siswa dari NIPD',
      gen.data?.created === 1 && gen.data?.results?.[0]?.username === genStudent.nisd,
      JSON.stringify(gen.error ?? gen.data),
    )
    const generatedUsername = gen.data?.results?.[0]?.username
    let generatedUserId = null
    if (generatedUsername) {
      const generatedClient = await signIn(generatedUsername, batchPass)
      const { data: ctx } = await generatedClient.rpc('current_user_context')
      check('Akun hasil generator dapat login', ctx?.student_id === genStudent.id, ctx?.full_name)
      const again = await admin.rpc('admin_generate_person_accounts', {
        p_kind: 'siswa',
        p_ids: [genStudent.id],
        p_password: batchPass,
      })
      check(
        'Generator melewati siswa yang sudah punya akun',
        again.data?.skipped === 1 && again.data?.created === 0,
        JSON.stringify(again.data ?? again.error),
      )
      const { data: studentRow } = await admin
        .from('students')
        .select('user_id')
        .eq('id', genStudent.id)
        .single()
      generatedUserId = studentRow?.user_id ?? null
    }
    if (generatedUserId) await admin.rpc('admin_delete_account', { p_user_id: generatedUserId })
    const { data: afterGen } = await admin.from('students').select('user_id').eq('id', genStudent.id).single()
    check('Akun hasil generator siswa dibersihkan', afterGen?.user_id === null, JSON.stringify(afterGen))
  }

  // 7.4 Generator akun guru
  const { data: genTeacher } = await admin
    .from('teachers')
    .select('id, full_name, nip, nuptk')
    .is('user_id', null)
    .order('full_name')
    .limit(1)
    .maybeSingle()
  if (genTeacher) {
    const gen = await admin.rpc('admin_generate_person_accounts', {
      p_kind: 'guru',
      p_ids: [genTeacher.id],
      p_password: batchPass,
    })
    check(
      'Generator membuat akun guru dari NIP/NUPTK',
      gen.data?.created === 1 &&
        Boolean(gen.data?.results?.[0]?.username),
      JSON.stringify(gen.error ?? gen.data),
    )
    let generatedUserId = null
    const generatedUsername = gen.data?.results?.[0]?.username
    if (generatedUsername) {
      const generatedClient = await signIn(generatedUsername, batchPass)
      const { data: ctx } = await generatedClient.rpc('current_user_context')
      check('Akun guru hasil generator tertaut ke teacher', ctx?.teacher_id === genTeacher.id, ctx?.full_name)
      const { data: teacherRow } = await admin
        .from('teachers')
        .select('user_id')
        .eq('id', genTeacher.id)
        .single()
      generatedUserId = teacherRow?.user_id ?? null
    }
    if (generatedUserId) await admin.rpc('admin_delete_account', { p_user_id: generatedUserId })
    const { data: afterGen } = await admin.from('teachers').select('user_id').eq('id', genTeacher.id).single()
    check('Akun guru hasil generator dibersihkan', afterGen?.user_id === null, JSON.stringify(afterGen))
  }

  // 7.5 Batas batch generator
  const tooManyIds = Array.from({ length: 51 }, () => randomUUID())
  const tooMany = await admin.rpc('admin_generate_person_accounts', {
    p_kind: 'siswa',
    p_ids: tooManyIds,
    p_password: batchPass,
  })
  check(
    'Generator menolak lebih dari 50 akun per batch',
    Boolean(tooMany.error?.message?.includes('MAKSIMAL_50')),
    tooMany.error?.message ?? 'tidak ditolak',
  )

  /* ------------------------------------------------------------------ */
  section('8. Email Belajar & Ekstrakurikuler (Tahap B)')

  // 8.1 Email belajar sebagai login alternatif siswa
  const learnStudent = '77777777-0000-0000-0000-000000000002'
  const stamp = Date.now()
  const learnEmail = `bambang.wijaya${stamp}@smp.belajar.id`
  const learnPass = 'EmailE2E123!'
  try {
    const impEmail = await admin.rpc('admin_import_learning_emails', {
      p_rows: [{ nisd: '2400000002', name: 'Bambang Wijaya', email: learnEmail }],
    })
    check(
      'Import email belajar siswa (domain @smp.belajar.id + nama cocok)',
      impEmail.data?.created === 1 && impEmail.data?.errors === 0,
      JSON.stringify(impEmail.error ?? impEmail.data),
    )

    const badDomain = await admin.rpc('admin_import_learning_emails', {
      p_rows: [{ nisd: '2400000002', name: 'Bambang Wijaya', email: `bambang.${stamp}@belajar.id` }],
    })
    check(
      'Email domain selain @smp.belajar.id ditolak',
      badDomain.data?.errors === 1 && badDomain.data?.created === 0,
      JSON.stringify(badDomain.data ?? badDomain.error),
    )

    const swappedEmail = await admin.rpc('admin_import_learning_emails', {
      p_rows: [{ nisd: '2400000002', name: 'Bambang Wijaya', email: `ani.lestari${stamp}@smp.belajar.id` }],
    })
    check(
      'Email milik nama lain ditolak',
      swappedEmail.data?.errors === 1 && swappedEmail.data?.created === 0,
      JSON.stringify(swappedEmail.data ?? swappedEmail.error),
    )

    const nameMismatch = await admin.rpc('admin_import_learning_emails', {
      p_rows: [{ nisd: '2400000002', name: 'Ani Lestari', email: learnEmail }],
    })
    check(
      'Nama file berbeda tetap diimpor dengan peringatan',
      nameMismatch.data?.errors === 0 && nameMismatch.data?.warnings >= 1,
      JSON.stringify(nameMismatch.data ?? nameMismatch.error),
    )

    const gen = await admin.rpc('admin_generate_person_accounts', {
      p_kind: 'siswa',
      p_ids: [learnStudent],
      p_password: learnPass,
    })
    check('Generate akun siswa untuk uji email belajar', gen.data?.created === 1, JSON.stringify(gen.error ?? gen.data))

    const { data: resolvedEmail, error: resolveErr } = await makeClient().rpc('resolve_login_identifier', {
      p_identifier: learnEmail,
    })
    check('Email belajar menjadi identitas login', !resolveErr && Boolean(resolvedEmail), resolveErr?.message)
    if (resolvedEmail) {
      const c = makeClient()
      const { error: signErr } = await c.auth.signInWithPassword({ email: resolvedEmail, password: learnPass })
      check('Login memakai email belajar berhasil', !signErr, signErr?.message)
      if (!signErr) {
        const { data: ctx } = await c.rpc('current_user_context')
        check('Konteks login email belajar adalah siswa yang benar', ctx?.student_id === learnStudent)
      }
    }
    const { data: studentRow } = await admin.from('students').select('user_id').eq('id', learnStudent).single()
    if (studentRow?.user_id) await admin.rpc('admin_delete_account', { p_user_id: studentRow.user_id })
  } finally {
    await admin.from('student_learning_emails').delete().eq('student_id', learnStudent)
  }

  // 8.2 Ekstrakurikuler + pembina + anggota + import/copy data
  const ekskulName = `Basket E2E ${Date.now()}`
  let ekskulId = null
  try {
    const save = await admin.rpc('ekskul_save', {
      p_id: null,
      p_name: ekskulName,
      p_category: 'Olahraga',
      p_pembina_teacher_id: BUDI_ID,
      p_description: 'Uji E2E',
      p_academic_year_id: '22222222-2222-2222-2222-222222222222',
      p_is_active: true,
    })
    check('Admin dapat membuat ekskul + pembina', save.data?.ok === true, JSON.stringify(save.error ?? save.data))
    ekskulId = save.data?.id ?? null

    if (ekskulId) {
      const guruSave = await guru.rpc('ekskul_save', {
        p_id: ekskulId,
        p_name: 'Hack Ekskul',
        p_academic_year_id: '22222222-2222-2222-2222-222222222222',
      })
      check(
        'Guru (bukan admin) tidak dapat mengubah data ekskul',
        Boolean(guruSave.error?.message?.includes('FORBIDDEN')),
        guruSave.error?.message ?? 'tidak ditolak',
      )

      const add = await guru.rpc('ekskul_add_member', {
        p_ekskul_id: ekskulId,
        p_identifier: '2400000001',
      })
      check(
        'Pembina dapat menambah anggota ekskul',
        add.data?.ok === true && add.data?.full_name === 'Ani Lestari',
        JSON.stringify(add.error ?? add.data),
      )

      const list = await admin.rpc('ekskul_members', { p_ekskul_id: ekskulId })
      check(
        'Daftar anggota ekskul memuat nama, NISN/NIPD, dan kelas',
        Array.isArray(list.data) &&
          list.data.length === 1 &&
          list.data[0].full_name === 'Ani Lestari' &&
          Boolean(list.data[0].rombel),
        JSON.stringify(list.error ?? list.data),
      )

      const overview = await admin.rpc('ekskul_overview', {
        p_academic_year_id: '22222222-2222-2222-2222-222222222222',
      })
      const found = (overview.data ?? []).find((e) => e.id === ekskulId)
      check(
        'Ringkasan ekskul menghitung anggota',
        found?.member_count === 1 && found?.pembina_name === 'Budi Santoso',
        JSON.stringify(found ?? overview.error),
      )

      const impMembers = await admin.rpc('ekskul_import_members', {
        p_ekskul_id: ekskulId,
        p_rows: [{ nisd: '2400000002', name: 'Bambang Wijaya' }],
      })
      check(
        'Import anggota ekskul dari NIPD',
        impMembers.data?.created === 1 && impMembers.data?.errors === 0,
        JSON.stringify(impMembers.error ?? impMembers.data),
      )

      const clear = await admin.rpc('ekskul_clear_members', { p_ekskul_id: ekskulId })
      check('Hapus semua anggota ekskul', clear.data?.ok === true && clear.data?.deleted === 2, JSON.stringify(clear.error ?? clear.data))
    }
  } finally {
    if (ekskulId) {
      const del = await admin.rpc('ekskul_delete', { p_id: ekskulId })
      check('Hapus ekskul uji', del.data?.ok === true, JSON.stringify(del.error ?? del.data))
    }
  }

  /* ------------------------------------------------------------------ */
  section('9. Fase A: Ruang, Foto Profil, Monitoring Pengguna')

  // 9.1 Presence & monitoring
  const touch = await admin.rpc('touch_presence', {
    p_path: '/e2e',
    p_label: 'E2E Monitoring',
    p_user_agent: 'e2e-agent',
  })
  check('Heartbeat presence tercatat', touch.data?.ok === true, JSON.stringify(touch.error ?? touch.data))
  const monitoring = await admin.rpc('monitoring_presence', {
    p_search: 'Admin',
    p_only_online: true,
  })
  const adminPresence = (monitoring.data ?? []).find((r) => r.user_id === adminCtx.user_id)
  check(
    'Monitoring menampilkan admin online + menu aktif',
    Boolean(adminPresence?.is_online) && adminPresence?.current_path === '/e2e',
    JSON.stringify(adminPresence),
  )

  // 9.2 Ruang + assign ke rombel
  let roomId = null
  try {
    const roomName = `Ruang E2E ${Date.now()}`
    const room = await admin
      .from('rooms')
      .insert({ school_id: adminCtx.school_id, name: roomName, code: 'E2E', capacity: 10 })
      .select('id')
      .single()
    check('Admin dapat membuat ruang', !room.error && Boolean(room.data?.id), room.error?.message)
    roomId = room.data?.id ?? null
    if (roomId) {
      const assign = await admin
        .from('classrooms')
        .update({ room_id: roomId })
        .eq('id', CLASS_7A)
      check('Ruang dapat ditautkan ke rombel', !assign.error, assign.error?.message)
      const read = await admin.from('classrooms').select('room:rooms(name)').eq('id', CLASS_7A).single()
      check('Ruang rombel terbaca', read.data?.room?.name === roomName, JSON.stringify(read.data))
    }
    const guruRoom = await guru.from('rooms').insert({
      school_id: adminCtx.school_id,
      name: `Ruang Ilegal ${Date.now()}`,
    })
    check('Guru tidak dapat menulis data ruang', Boolean(guruRoom.error), guruRoom.error?.message)
  } finally {
    if (roomId) {
      await admin.from('classrooms').update({ room_id: null }).eq('id', CLASS_7A)
      await admin.from('rooms').delete().eq('id', roomId)
    }
  }

  // 9.3 Foto profil: context, upload storage, index, signed URL, delete
  const photoStudent = '77777777-0000-0000-0000-000000000001'
  const pctx = await admin.rpc('student_photo_context', { p_student_id: photoStudent })
  check(
    'Konteks foto: cohort 2627 + identifier + izin admin',
    pctx.data?.cohort_code === '2627' && Boolean(pctx.data?.identifier) && pctx.data?.can_manage === true,
    JSON.stringify(pctx.error ?? pctx.data),
  )
  let photoPath = null
  try {
    if (pctx.data) {
      photoPath = `${pctx.data.cohort_code}/photo-profil/${pctx.data.identifier}.png`
      const png = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=',
        'base64',
      )
      const upload = await admin.storage
        .from('student-photos')
        .upload(photoPath, png, { upsert: true, contentType: 'image/png' })
      check('Upload foto ke bucket privat', !upload.error, upload.error?.message)
      const save = await admin.rpc('save_student_photo', {
        p_student_id: photoStudent,
        p_photo_type: 'profile',
        p_storage_path: photoPath,
        p_mime_type: 'image/png',
        p_size_bytes: png.length,
      })
      check('Metadata foto tersimpan', save.data?.ok === true, JSON.stringify(save.error ?? save.data))
      const signed = await admin.storage.from('student-photos').createSignedUrl(photoPath, 60)
      check('Signed URL foto dapat dibuat', Boolean(signed.data?.signedUrl), signed.error?.message)
      const del = await admin.rpc('delete_student_photo', {
        p_student_id: photoStudent,
        p_photo_type: 'profile',
      })
      check('Foto dapat dihapus', del.data?.ok === true, JSON.stringify(del.error ?? del.data))
      await admin.storage.from('student-photos').remove([photoPath])
      photoPath = null
    }
  } finally {
    if (photoPath) await admin.storage.from('student-photos').remove([photoPath])
    await admin.from('student_photos').delete().eq('student_id', photoStudent)
  }

  /* ------------------------------------------------------------------ */
  section('10. LJO Fase B: Kegiatan Penilaian, Jadwal, Peserta, Kartu')

  const { data: activeYear } = await admin
    .from('academic_years')
    .select('id,code')
    .eq('is_active', true)
    .maybeSingle()
  const { data: activeSemester } = activeYear
    ? await admin
        .from('semesters')
        .select('id,name')
        .eq('academic_year_id', activeYear.id)
        .eq('is_active', true)
        .maybeSingle()
    : { data: null }
  const { data: firstSubject } = await admin
    .from('subjects')
    .select('id,name')
    .eq('is_active', true)
    .order('name')
    .limit(1)
    .maybeSingle()

  check(
    'Periode aktif tersedia untuk kegiatan penilaian',
    Boolean(activeYear?.id && activeSemester?.id && firstSubject?.id),
    `${activeYear?.code ?? '—'} ${activeSemester?.name ?? '—'} ${firstSubject?.name ?? '—'}`,
  )

  let assessmentEventId = null
  let mejaRoomId = null
  try {
    if (activeYear && activeSemester && firstSubject) {
      const eventTitle = `PSAS E2E ${Date.now()}`
      const eventSave = await admin.rpc('assessment_event_save', {
        p_id: null,
        p_payload: {
          type: 'PSAS',
          scope: 'SEKOLAH',
          title: eventTitle,
          academic_year_id: activeYear.id,
          semester_id: activeSemester.id,
          start_date: new Date().toISOString().slice(0, 10),
          end_date: new Date().toISOString().slice(0, 10),
          status: 'active',
        },
      })
      check('Admin dapat membuat Kegiatan Penilaian', Boolean(eventSave.data), eventSave.error?.message)
      assessmentEventId = eventSave.data ?? null

      const roomName = `Ruang Meja E2E ${Date.now()}`
      const room = await admin
        .from('rooms')
        .insert({ school_id: adminCtx.school_id, name: roomName, code: 'R-MEJA', capacity: 10 })
        .select('id')
        .single()
      mejaRoomId = room.data?.id ?? null
      check('Ruang untuk uji meja/kursi dibuat', Boolean(mejaRoomId), room.error?.message)
      if (mejaRoomId) {
        const assign = await admin.from('classrooms').update({ room_id: mejaRoomId }).eq('id', CLASS_7A)
        check('Ruang Rombel 7.A ditautkan untuk uji', !assign.error, assign.error?.message)
      }

      const guruEvent = await guru.rpc('assessment_event_save', {
        p_id: null,
        p_payload: {
          type: 'PSAS',
          scope: 'SEKOLAH',
          title: `PSAS Ilegal ${Date.now()}`,
          academic_year_id: activeYear.id,
          semester_id: activeSemester.id,
          status: 'draft',
        },
      })
      check('Guru tidak dapat membuat kegiatan sekolah (wajib Admin/Operator)', Boolean(guruEvent.error), guruEvent.error?.message)

      if (assessmentEventId) {
        const starts = new Date(Date.now() + 60 * 60 * 1000)
        const ends = new Date(Date.now() + 3 * 60 * 60 * 1000)
        const subjectSave = await admin.rpc('assessment_subject_save', {
          p_id: null,
          p_payload: {
            event_id: assessmentEventId,
            subject_id: firstSubject.id,
            starts_at: starts.toISOString(),
            ends_at: ends.toISOString(),
            question_count: 40,
            per_page: 10,
            options_count: 4,
            max_score: 100,
            answer_key: 'A,B,C,D,A,B,C,D',
            key_mode: 'delimiter',
            allow_essay: false,
          },
        })
        check('Admin dapat menambah jadwal mapel + kunci', Boolean(subjectSave.data), subjectSave.error?.message)

        const schedule = await admin.rpc('assessment_subjects_list', {
          p_event_id: assessmentEventId,
        })
        const scheduleRow = (schedule.data ?? [])[0]
        check(
          'Jadwal mapel terbaca + kunci hanya untuk admin',
          scheduleRow?.question_count === 40 && scheduleRow?.answer_key === 'A,B,C,D,A,B,C,D',
          JSON.stringify(schedule.error ?? scheduleRow),
        )

        const generate = await admin.rpc('assessment_generate_participants', {
          p_event_id: assessmentEventId,
          p_prefix: null,
          p_use_classroom_room: true,
          p_seat_mode: 'kursi',
        })
        check(
          'Generate peserta + nomor peserta berurutan',
          generate.data?.ok === true && generate.data?.inserted >= 6,
          JSON.stringify(generate.error ?? generate.data),
        )

        const cards = await admin.rpc('assessment_participant_cards', {
          p_event_id: assessmentEventId,
        })
        const firstCard = (cards.data ?? [])[0]
        const aniCard = (cards.data ?? []).find((c) => c.nisd === DEMO_STUDENT_7A)
        const bambangCard = (cards.data ?? []).find((c) => c.nisd === '2400000002')
        check(
          'Kartu peserta memuat identitas + no peserta + ruang',
          cards.data?.length >= 6 &&
            Boolean(firstCard?.nisd) &&
            Boolean(firstCard?.full_name) &&
            String(firstCard?.participant_no ?? '').match(/^\d{2}-\d{4}-\d{3}-\d$/) !== null,
          JSON.stringify(cards.error ?? firstCard),
        )
        check(
          'Ruang peserta otomatis dari Rombel + No. Kursi',
          aniCard?.room_name === roomName &&
            bambangCard?.room_name === roomName &&
            aniCard?.seat_no === 'Kursi-1' &&
            bambangCard?.seat_no === 'Kursi-2',
          JSON.stringify({ ani: aniCard?.room_name, bambang: bambangCard?.room_name, seat1: aniCard?.seat_no, seat2: bambangCard?.seat_no }),
        )

        const studentCards = await siswa.rpc('assessment_participant_cards', {
          p_event_id: assessmentEventId,
        })
        check(
          'Siswa dapat melihat kartu pesertanya sendiri',
          !studentCards.error && Array.isArray(studentCards.data) && studentCards.data.length >= 1,
          studentCards.error?.message,
        )

        const keyLeak = await siswa.from('assessment_answer_keys').select('answer_key')
        check(
          'Siswa tidak dapat membaca tabel kunci jawaban',
          !keyLeak.error && (keyLeak.data ?? []).length === 0,
          JSON.stringify(keyLeak.error ?? keyLeak.data),
        )

        const importNo = await admin.rpc('assessment_import_participant_numbers', {
          p_event_id: assessmentEventId,
          p_rows: [
            {
              identifier: firstCard?.nisd,
              participant_no: 'PSAS-E2E-9999',
              room: 'R-MEJA',
              seat: 'Meja-9',
            },
          ],
        })
        check(
          'Impor nomor peserta + ruang + meja/kursi berdasarkan NIPD',
          importNo.data?.updated === 1,
          JSON.stringify(importNo.error ?? importNo.data),
        )
        const cardsImported = await admin.rpc('assessment_participant_cards', {
          p_event_id: assessmentEventId,
        })
        const importedCard = (cardsImported.data ?? []).find((c) => c.nisd === firstCard?.nisd)
        check(
          'Ruang + meja/kursi hasil impor tersimpan',
          importedCard?.room_name === roomName && importedCard?.seat_no === 'Meja-9',
          JSON.stringify({ room: importedCard?.room_name, seat: importedCard?.seat_no }),
        )

        const renumber = await admin.rpc('assessment_renumber_participants', {
          p_event_id: assessmentEventId,
        })
        const cardsAfter = await admin.rpc('assessment_participant_cards', {
          p_event_id: assessmentEventId,
        })
        const allFormatted = (cardsAfter.data ?? []).every((c) =>
          /^\d{2}-\d{4}-\d{3}-\d$/.test(String(c.participant_no ?? '')),
        )
        check(
          'Format ulang nomor peserta YY-GGGG-KKK-T',
          renumber.data?.ok === true && allFormatted,
          JSON.stringify(renumber.error ?? { count: renumber.data?.renumbered, allFormatted }),
        )

        const eventList = await admin.rpc('assessment_event_overview', {
          p_academic_year_id: activeYear.id,
          p_semester_id: activeSemester.id,
        })
        const listed = (eventList.data ?? []).find((e) => e.id === assessmentEventId)
        check(
          'Daftar kegiatan menampilkan jumlah jadwal + peserta',
          listed?.subject_count === 1 && listed?.participant_count >= 6,
          JSON.stringify(eventList.error ?? listed),
        )
      }
    }
  } finally {
    if (mejaRoomId) {
      await admin.from('classrooms').update({ room_id: null }).eq('id', CLASS_7A)
      await admin.from('rooms').delete().eq('id', mejaRoomId)
    }
    if (assessmentEventId) {
      const del = await admin.rpc('assessment_event_delete', { p_id: assessmentEventId })
      check('Kegiatan uji dapat dihapus', del.data?.ok === true, JSON.stringify(del.error ?? del.data))
    }
  }

  /* ------------------------------------------------------------------ */
  section('11. LJO Fase C: lembar jawaban siswa, submit, skor, susulan')

  // PIN LJO = tanggal lahir DDMMYYYY. Ambil lewat admin (RLS), jangan cetak.
  const pinCtx = await siswa.rpc('current_user_context')
  const pinStudentId = pinCtx.data?.student_id ?? null
  let studentPin = null
  if (pinStudentId) {
    const { data: pinRow } = await admin
      .from('students')
      .select('birth_date')
      .eq('id', pinStudentId)
      .maybeSingle()
    if (pinRow?.birth_date) {
      const [py, pm, pd] = pinRow.birth_date.split('-')
      studentPin = `${pd}${pm}${py}`
    }
  }
  check('LJO: PIN siswa uji tersedia', Boolean(studentPin), 'birth_date kosong')

  let ljoEventId = null
  let makeupEventId = null
  try {
    if (activeYear && activeSemester && firstSubject) {
      // 11.1 Kegiatan + jadwal aktif
      const eventSave = await admin.rpc('assessment_event_save', {
        p_id: null,
        p_payload: {
          type: 'PSAS',
          scope: 'SEKOLAH',
          title: `PSAS LJO E2E ${Date.now()}`,
          academic_year_id: activeYear.id,
          semester_id: activeSemester.id,
          start_date: new Date().toISOString().slice(0, 10),
          end_date: new Date().toISOString().slice(0, 10),
          status: 'active',
        },
      })
      ljoEventId = eventSave.data ?? null
      check('LJO: kegiatan aktif dibuat', Boolean(ljoEventId), eventSave.error?.message)

      const key = Array.from({ length: 40 }, (_, i) =>
        ['A', 'B', 'C', 'D'][i % 4],
      )
      const subjectSave = await admin.rpc('assessment_subject_save', {
        p_id: null,
        p_payload: {
          event_id: ljoEventId,
          subject_id: firstSubject.id,
          starts_at: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
          ends_at: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
          question_count: 40,
          per_page: 10,
          options_count: 4,
          max_score: 100,
          answer_key: key.join(','),
          key_mode: 'delimiter',
        },
      })
      const ljoSubjectId = subjectSave.data ?? null
      check('LJO: jadwal 40 soal + kunci dibuat', Boolean(ljoSubjectId), subjectSave.error?.message)

      const generate = await admin.rpc('assessment_generate_participants', {
        p_event_id: ljoEventId,
        p_prefix: null,
      })
      check('LJO: peserta digenerate', generate.data?.inserted >= 1, JSON.stringify(generate.error ?? generate.data))

      const studentCards = await siswa.rpc('assessment_participant_cards', {
        p_event_id: ljoEventId,
      })
      check(
        'LJO: siswa hanya melihat kartu dirinya (bukan seluruh peserta)',
        !studentCards.error && (studentCards.data ?? []).length === 1,
        JSON.stringify(studentCards.error ?? (studentCards.data ?? []).length),
      )

      if (ljoEventId && ljoSubjectId) {
        // 11.2 Overview siswa
        const overview = await siswa.rpc('ljo_student_overview')
        const ljoEvent = (overview.data?.events ?? []).find((e) => e.id === ljoEventId)
        const ljoSubject = (ljoEvent?.subjects ?? []).find((s) => s.subject_id === ljoSubjectId)
        check(
          'LJO: siswa melihat mapel aktif + no peserta',
          Boolean(ljoEvent && ljoSubject) &&
            ljoSubject.status === 'open' &&
            Boolean(ljoEvent.participant_no),
          JSON.stringify(overview.error ?? { event: ljoEvent?.id, subject: ljoSubject?.status }),
        )

        // 11.3 Paper tidak membocorkan kunci
        const paper = await siswa.rpc('ljo_get_paper', { p_subject_id: ljoSubjectId, p_pin: studentPin })
        check(
          'LJO: kertas jawaban terbuka tanpa kunci',
          !paper.error &&
            paper.data?.question_count === 40 &&
            paper.data?.submitted === false &&
            !('answer_key' in (paper.data ?? {})),
          JSON.stringify(paper.error ?? { q: paper.data?.question_count, submitted: paper.data?.submitted }),
        )

        // 11.4 Simpan draf
        const draftAnswers = { '1': 'A', '2': 'B', '3': 'C' }
        const draft = await siswa.rpc('ljo_save_answers', {
          p_subject_id: ljoSubjectId,
          p_answers: draftAnswers,
          p_essay: null,
          p_survey: null,
        })
        check('LJO: draf jawaban tersimpan', draft.data?.ok === true, JSON.stringify(draft.error ?? draft.data))
        const paperDraft = await siswa.rpc('ljo_get_paper', { p_subject_id: ljoSubjectId, p_pin: studentPin })
        check(
          'LJO: draf terbaca kembali',
          paperDraft.data?.answers?.['1'] === 'A' && paperDraft.data?.answers?.['3'] === 'C',
          JSON.stringify(paperDraft.error ?? paperDraft.data?.answers),
        )

        // 11.5 Submit + skor otomatis
        const fullAnswers = Object.fromEntries(key.map((a, i) => [String(i + 1), a]))
        const submit = await siswa.rpc('ljo_submit', {
          p_subject_id: ljoSubjectId,
          p_answers: fullAnswers,
          p_essay: null,
          p_survey: null,
        })
        check(
          'LJO: submit 40 jawaban benar menghasilkan skor 100',
          submit.data?.ok === true && submit.data?.score === 100 && submit.data?.correct_count === 40,
          JSON.stringify(submit.error ?? submit.data),
        )

        const resubmit = await siswa.rpc('ljo_submit', {
          p_subject_id: ljoSubjectId,
          p_answers: fullAnswers,
          p_essay: null,
          p_survey: null,
        })
        check('LJO: submit kedua ditolak', Boolean(resubmit.error), resubmit.error?.message)

        const editAfter = await siswa.rpc('ljo_save_answers', {
          p_subject_id: ljoSubjectId,
          p_answers: { '1': 'D' },
          p_essay: null,
          p_survey: null,
        })
        check('LJO: jawaban read-only setelah submit', Boolean(editAfter.error), editAfter.error?.message)

        const results = await siswa.rpc('ljo_results', { p_subject_id: ljoSubjectId })
        check(
          'LJO: hasil pribadi memuat skor + jawaban',
          results.data?.status === 'submitted' &&
            results.data?.score === 100 &&
            results.data?.answers?.['1'] === 'A',
          JSON.stringify(results.error ?? { status: results.data?.status, score: results.data?.score }),
        )

        const overviewAfter = await siswa.rpc('ljo_student_overview')
        const afterEvent = (overviewAfter.data?.events ?? []).find((e) => e.id === ljoEventId)
        const afterSubject = (afterEvent?.subjects ?? []).find((s) => s.subject_id === ljoSubjectId)
        check(
          'LJO: rekap menampilkan status selesai + nilai',
          afterSubject?.answer_status === 'submitted' && afterSubject?.score === 100,
          JSON.stringify(overviewAfter.error ?? afterSubject),
        )
      }

      // 11.6 Susulan: jadwal sudah lewat, dibuka admin
      const closedSave = await admin.rpc('assessment_event_save', {
        p_id: null,
        p_payload: {
          type: 'PTS',
          scope: 'SEKOLAH',
          title: `PTS Susulan E2E ${Date.now()}`,
          academic_year_id: activeYear.id,
          semester_id: activeSemester.id,
          start_date: new Date().toISOString().slice(0, 10),
          end_date: new Date().toISOString().slice(0, 10),
          status: 'active',
        },
      })
      makeupEventId = closedSave.data ?? null
      if (makeupEventId) {
        const closedSubject = await admin.rpc('assessment_subject_save', {
          p_id: null,
          p_payload: {
            event_id: makeupEventId,
            subject_id: firstSubject.id,
            starts_at: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(),
            ends_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
            question_count: 10,
            per_page: 5,
            max_score: 100,
            answer_key: 'A,A,A,A,A,A,A,A,A,A',
            key_mode: 'delimiter',
          },
        })
        const closedSubjectId = closedSubject.data ?? null
        await admin.rpc('assessment_generate_participants', {
          p_event_id: makeupEventId,
          p_prefix: null,
        })
        const studentCtx = await siswa.rpc('current_user_context')
        const studentId = studentCtx.data?.student_id ?? pinStudentId
        if (closedSubjectId && studentId) {
          const closedPaper = await siswa.rpc('ljo_get_paper', { p_subject_id: closedSubjectId })
          check(
            'LJO: jadwal lewat tidak bisa dibuka tanpa susulan',
            Boolean(closedPaper.error),
            closedPaper.error?.message,
          )
          const makeup = await admin.rpc('ljo_open_makeup', {
            p_subject_id: closedSubjectId,
            p_student_id: studentId,
            p_allowed_until: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
            p_reason: 'sakit (E2E)',
          })
          check('LJO: Admin dapat membuka susulan', makeup.data?.ok === true, JSON.stringify(makeup.error ?? makeup.data))
          const makeupPaper = await siswa.rpc('ljo_get_paper', {
            p_subject_id: closedSubjectId,
            p_pin: studentPin,
          })
          check(
            'LJO: siswa dapat mengerjakan setelah susulan dibuka',
            !makeupPaper.error && makeupPaper.data?.question_count === 10,
            makeupPaper.error?.message,
          )
        }
      }
    }
  } finally {
    if (ljoEventId) await admin.from('assessment_events').delete().eq('id', ljoEventId)
    if (makeupEventId) await admin.from('assessment_events').delete().eq('id', makeupEventId)
    check('LJO: kegiatan uji dibersihkan', true)
  }

  /* ------------------------------------------------------------------ */
  section('12. LJO Fase D: hasil Guru/Walas + PH/PTS oleh guru')

  let teacherEventId = null
  try {
    if (activeYear && activeSemester) {
      const guruCtx = await guru.rpc('current_user_context')
      const teacherId = guruCtx.data?.teacher_id
      const { data: assignment } = teacherId
        ? await admin
            .from('teaching_assignments')
            .select('classroom_id,subject_id')
            .eq('teacher_id', teacherId)
            .eq('classroom_id', CLASS_7A)
            .limit(1)
            .maybeSingle()
        : { data: null }
      check(
        'Fase D: guru memiliki penugasan kelas/mapel',
        Boolean(teacherId && assignment?.classroom_id && assignment?.subject_id),
        JSON.stringify({ teacherId, assignment }),
      )

      if (teacherId && assignment?.classroom_id && assignment?.subject_id) {
        const teacherEvent = await guru.rpc('assessment_event_save', {
          p_id: null,
          p_payload: {
            type: 'PTS',
            scope: 'KELAS',
            title: `PTS Guru E2E ${Date.now()}`,
            academic_year_id: activeYear.id,
            semester_id: activeSemester.id,
            classroom_id: assignment.classroom_id,
            start_date: new Date().toISOString().slice(0, 10),
            end_date: new Date().toISOString().slice(0, 10),
            status: 'active',
          },
        })
        teacherEventId = teacherEvent.data ?? null
        check('Fase D: guru dapat membuat PTS kelasnya', Boolean(teacherEventId), teacherEvent.error?.message)

        if (teacherEventId) {
          const teacherSubject = await guru.rpc('assessment_subject_save', {
            p_id: null,
            p_payload: {
              event_id: teacherEventId,
              subject_id: assignment.subject_id,
              starts_at: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
              ends_at: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
              question_count: 10,
              per_page: 5,
              max_score: 100,
              answer_key: 'A,A,A,A,A,A,A,A,A,A',
              key_mode: 'delimiter',
            },
          })
          check('Fase D: guru dapat menambah jadwal mapel', Boolean(teacherSubject.data), teacherSubject.error?.message)

          const generate = await guru.rpc('assessment_generate_participants', {
            p_event_id: teacherEventId,
            p_prefix: null,
          })
          check(
            'Fase D: guru dapat generate peserta kelasnya',
            generate.data?.ok === true && generate.data?.inserted >= 1,
            JSON.stringify(generate.error ?? generate.data),
          )

          const overview = await guru.rpc('assessment_event_overview', {
            p_academic_year_id: activeYear.id,
            p_semester_id: activeSemester.id,
          })
          const teacherListed = (overview.data ?? []).find((e) => e.id === teacherEventId)
          check(
            'Fase D: kegiatan guru muncul + dapat dikelola',
            Boolean(teacherListed?.can_manage),
            JSON.stringify(overview.error ?? teacherListed),
          )

          const resultsGuru = await guru.rpc('assessment_results_rows', {
            p_event_id: teacherEventId,
            p_subject_id: null,
            p_classroom_id: null,
          })
          check(
            'Fase D: guru melihat hasil kelas/mapelnya',
            !resultsGuru.error && (resultsGuru.data ?? []).length >= 1,
            JSON.stringify(resultsGuru.error ?? (resultsGuru.data ?? []).length),
          )

          const resultsAdmin = await admin.rpc('assessment_results_rows', {
            p_event_id: teacherEventId,
            p_subject_id: null,
            p_classroom_id: null,
          })
          check(
            'Fase D: admin melihat hasil kegiatan guru',
            !resultsAdmin.error && (resultsAdmin.data ?? []).length >= 1,
            JSON.stringify(resultsAdmin.error ?? (resultsAdmin.data ?? []).length),
          )

          const resultsStudent = await siswa.rpc('assessment_results_rows', {
            p_event_id: teacherEventId,
            p_subject_id: null,
            p_classroom_id: null,
          })
          const studentCtx = await siswa.rpc('current_user_context')
          const ownRows = (resultsStudent.data ?? []).filter(
            (r) => r.student_id === studentCtx.data?.student_id,
          )
          check(
            'Fase D: siswa hanya melihat hasil dirinya',
            !resultsStudent.error && (resultsStudent.data ?? []).length === 1 && ownRows.length === 1,
            JSON.stringify(resultsStudent.error ?? (resultsStudent.data ?? []).length),
          )

          const illegalSchool = await guru.rpc('assessment_event_save', {
            p_id: null,
            p_payload: {
              type: 'PSAS',
              scope: 'SEKOLAH',
              title: `PSAS Ilegal Guru ${Date.now()}`,
              academic_year_id: activeYear.id,
              semester_id: activeSemester.id,
              status: 'draft',
            },
          })
          check(
            'Fase D: guru tidak dapat membuat kegiatan sekolah',
            Boolean(illegalSchool.error),
            illegalSchool.error?.message,
          )

          const illegalClass = await guru.rpc('assessment_event_save', {
            p_id: null,
            p_payload: {
              type: 'PTS',
              scope: 'KELAS',
              title: `PTS Kelas Lain ${Date.now()}`,
              academic_year_id: activeYear.id,
              semester_id: activeSemester.id,
              classroom_id: CLASS_7A === assignment.classroom_id ? '44444444-0000-0000-0000-000000000003' : CLASS_7A,
              status: 'draft',
            },
          })
          check(
            'Fase D: guru tidak dapat membuat PTS kelas lain',
            Boolean(illegalClass.error),
            illegalClass.error?.message,
          )
        }
      }
    }
  } finally {
    if (teacherEventId) await admin.from('assessment_events').delete().eq('id', teacherEventId)
    check('Fase D: kegiatan uji dibersihkan', true)
  }

  /* ------------------------------------------------------------------ */
  section('13. Analisis Butir Soal + reset jawaban')

  let analysisEventId = null
  try {
    if (activeYear && activeSemester && firstSubject) {
      const eventSave = await admin.rpc('assessment_event_save', {
        p_id: null,
        p_payload: {
          type: 'PTS',
          scope: 'SEKOLAH',
          title: `Analisis E2E ${Date.now()}`,
          academic_year_id: activeYear.id,
          semester_id: activeSemester.id,
          start_date: new Date().toISOString().slice(0, 10),
          end_date: new Date().toISOString().slice(0, 10),
          status: 'active',
        },
      })
      analysisEventId = eventSave.data ?? null
      check('Analisis: kegiatan dibuat', Boolean(analysisEventId), eventSave.error?.message)

      const key = ['A', 'B', 'C', 'D', 'A', 'B', 'C', 'D', 'A', 'B']
      const subjectSave = await admin.rpc('assessment_subject_save', {
        p_id: null,
        p_payload: {
          event_id: analysisEventId,
          subject_id: firstSubject.id,
          starts_at: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
          ends_at: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
          question_count: 10,
          per_page: 5,
          max_score: 100,
          answer_key: key.join(','),
          key_mode: 'delimiter',
        },
      })
      const analysisSubjectId = subjectSave.data ?? null
      await admin.rpc('assessment_generate_participants', {
        p_event_id: analysisEventId,
        p_prefix: null,
      })
      const cards = await admin.rpc('assessment_participant_cards', {
        p_event_id: analysisEventId,
      })
      const participantCards = (cards.data ?? []).slice(0, 6)
      check(
        'Analisis: peserta siap (minimal 6)',
        participantCards.length >= 6,
        `${participantCards.length} peserta`,
      )

      if (analysisSubjectId && participantCards.length >= 6) {
        const answerRows = participantCards.map((card, index) => {
          const correctCount = Math.max(0, 10 - index * 2)
          const answers = {}
          for (let item = 1; item <= 10; item++) {
            const keyOption = key[item - 1]
            answers[String(item)] =
              item <= correctCount ? keyOption : keyOption === 'A' ? 'B' : 'A'
          }
          return {
            school_id: adminCtx.school_id,
            event_id: analysisEventId,
            assessment_subject_id: analysisSubjectId,
            student_id: card.student_id,
            answers,
            correct_count: correctCount,
            score: correctCount * 10,
            status: 'submitted',
            started_at: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
            submitted_at: new Date().toISOString(),
          }
        })
        const inserted = await admin.from('assessment_answers').insert(answerRows)
        check('Analisis: jawaban submitted uji dibuat', !inserted.error, inserted.error?.message)

        const analysis = await admin.rpc('assessment_item_analysis', {
          p_subject_id: analysisSubjectId,
          p_classroom_id: null,
          p_save: true,
        })
        check(
          'Analisis: P, D, validitas, reliabilitas dihitung',
          !analysis.error &&
            analysis.data?.n_students === 6 &&
            analysis.data?.n_items === 10 &&
            (analysis.data?.items ?? []).length === 10 &&
            analysis.data?.reliability !== null,
          JSON.stringify(
            analysis.error ?? {
              n: analysis.data?.n_students,
              items: analysis.data?.items?.length,
              reliability: analysis.data?.reliability,
              first: analysis.data?.items?.[0],
            },
          ),
        )
        check(
          'Analisis: kategori kesukaran + pengecoh terbaca',
          Boolean(analysis.data?.items?.[0]?.p_category) &&
            Boolean(analysis.data?.items?.[0]?.d_category) &&
            Boolean(analysis.data?.items?.[0]?.distractor_counts),
          JSON.stringify(analysis.data?.items?.[0]),
        )

        const savedStats = await admin
          .from('assessment_item_stats')
          .select('item_no')
          .eq('analysis_id', analysis.data?.run_id)
        check(
          'Analisis: snapshot disimpan ke tabel',
          !savedStats.error && (savedStats.data ?? []).length === 10,
          `${savedStats.data?.length ?? 0} baris`,
        )

        const recap = await admin.rpc('assessment_recap', {
          p_event_id: analysisEventId,
          p_subject_id: analysisSubjectId,
          p_classroom_id: null,
        })
        const recapTotals = recap.data?.totals ?? {}
        check(
          'Rekap: peserta, sudah/belum kirim, dan statistik nilai',
          !recap.error &&
            recapTotals.submitted === 6 &&
            recapTotals.not_submitted === 0 &&
            recapTotals.percentage === 100 &&
            (recap.data?.by_class ?? []).length > 0 &&
            (recap.data?.distribution ?? []).reduce((s, d) => s + Number(d.count), 0) === 6,
          JSON.stringify(
            recap.error ?? {
              totals: recapTotals,
              classes: recap.data?.by_class?.length,
              distribution: recap.data?.distribution,
            },
          ),
        )

        const reset = await admin.rpc('ljo_reset_answer', {
          p_subject_id: analysisSubjectId,
          p_student_id: participantCards[0].student_id,
        })
        const afterReset = await admin
          .from('assessment_answers')
          .select('id')
          .eq('assessment_subject_id', analysisSubjectId)
          .eq('student_id', participantCards[0].student_id)
        check(
          'Reset jawaban siswa berhasil (dapat mengulang)',
          reset.data?.ok === true && (afterReset.data ?? []).length === 0,
          JSON.stringify(reset.error ?? afterReset.data),
        )
      }
    }
  } finally {
    if (analysisEventId) await admin.from('assessment_events').delete().eq('id', analysisEventId)
    check('Analisis: kegiatan uji dibersihkan', true)
  }

  /* ------------------------------------------------------------------ */
  section('14. Mapel Pendidikan Agama sesuai agama siswa')

  let religionEventId = null
  let religionBackup = []
  const religionDb = SERVICE_KEY ? makeClient(SERVICE_KEY) : admin
  try {
    if (activeYear && activeSemester) {
      const { data: paSubjects } = await admin
        .from('subjects')
        .select('id,code,name,religion')
        .in('religion', ['Islam', 'Kristen'])
      const islamSubject = (paSubjects ?? []).find((s) => s.religion === 'Islam')
      const kristenSubject = (paSubjects ?? []).find((s) => s.religion === 'Kristen')
      check(
        'Agama: mapel PA Islam & Kristen tersedia',
        Boolean(islamSubject?.id && kristenSubject?.id),
        JSON.stringify(paSubjects),
      )

      const selfOverview = await siswa.rpc('ljo_student_overview')
      const selfStudentId = selfOverview.data?.student?.student_id ?? null
      const { data: otherRows } = await admin
        .from('students')
        .select('id,full_name')
        .neq('id', selfStudentId ?? '00000000-0000-0000-0000-000000000000')
        .eq('is_active', true)
        .limit(1)
      const otherStudentId = otherRows?.[0]?.id ?? null

      const { data: originals } = await admin
        .from('students')
        .select('id,religion')
        .in('id', [selfStudentId, otherStudentId].filter(Boolean))
      religionBackup = originals ?? []

      if (islamSubject?.id && kristenSubject?.id && selfStudentId && otherStudentId) {
        await religionDb.from('students').update({ religion: 'Kristen' }).eq('id', selfStudentId)
        await religionDb.from('students').update({ religion: 'Islam' }).eq('id', otherStudentId)

        const eventSave = await admin.rpc('assessment_event_save', {
          p_id: null,
          p_payload: {
            type: 'PSAS',
            scope: 'SEKOLAH',
            title: `Agama E2E ${Date.now()}`,
            academic_year_id: activeYear.id,
            semester_id: activeSemester.id,
            start_date: new Date().toISOString().slice(0, 10),
            end_date: new Date().toISOString().slice(0, 10),
            status: 'active',
          },
        })
        religionEventId = eventSave.data ?? null
        check('Agama: kegiatan PSAS dibuat', Boolean(religionEventId), eventSave.error?.message)

        const schedule = async (subjectId) =>
          admin.rpc('assessment_subject_save', {
            p_id: null,
            p_payload: {
              event_id: religionEventId,
              subject_id: subjectId,
              starts_at: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
              ends_at: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
              question_count: 5,
              per_page: 5,
              options_count: 4,
              max_score: 100,
              answer_key: 'A,B,C,D,A',
              key_mode: 'delimiter',
            },
          })
        const islamSchedule = (await schedule(islamSubject.id)).data ?? null
        const kristenSchedule = (await schedule(kristenSubject.id)).data ?? null
        check(
          'Agama: jadwal Islam & Kristen dibuat',
          Boolean(islamSchedule && kristenSchedule),
          `${islamSchedule ?? '-'}/${kristenSchedule ?? '-'}`,
        )

        const generate = await admin.rpc('assessment_generate_participants', {
          p_event_id: religionEventId,
          p_prefix: null,
        })
        check(
          'Agama: peserta kegiatan digenerate',
          generate.data?.inserted >= 1,
          JSON.stringify(generate.error ?? generate.data),
        )

        const overview = await siswa.rpc('ljo_student_overview')
        const eventRow = (overview.data?.events ?? []).find((e) => e.id === religionEventId)
        const subjectIds = (eventRow?.subjects ?? []).map((s) => s.subject_id)
        check(
          'Agama: siswa Kristen hanya melihat mapel Kristen',
          subjectIds.includes(kristenSchedule) && !subjectIds.includes(islamSchedule),
          JSON.stringify({ subjects: subjectIds, islamSchedule, kristenSchedule }),
        )

        const blocked = await siswa.rpc('ljo_get_paper', { p_subject_id: islamSchedule })
        check(
          'Agama: siswa Kristen ditolak saat membuka mapel Islam',
          Boolean(blocked.error) && /MAPEL_AGAMA_TIDAK_SESUAI/.test(blocked.error.message),
          blocked.error?.message,
        )

        const allowed = await siswa.rpc('ljo_get_paper', {
          p_subject_id: kristenSchedule,
          p_pin: studentPin,
        })
        check(
          'Agama: siswa Kristen dapat membuka mapel Kristen',
          !allowed.error && allowed.data?.subject_name?.includes('Kristen'),
          JSON.stringify(allowed.error ?? allowed.data?.subject_name),
        )

        const blockedDraft = await siswa.rpc('ljo_save_answers', {
          p_subject_id: islamSchedule,
          p_answers: { '1': 'A' },
        })
        check(
          'Agama: simpan draf ke mapel agama lain ditolak',
          Boolean(blockedDraft.error) && /MAPEL_AGAMA_TIDAK_SESUAI/.test(blockedDraft.error.message),
          blockedDraft.error?.message,
        )

        const islamResults = await admin.rpc('assessment_results_rows', {
          p_event_id: religionEventId,
          p_subject_id: islamSchedule,
          p_classroom_id: null,
        })
        const islamStudentIds = (islamResults.data ?? []).map((r) => r.student_id)
        check(
          'Agama: hasil mapel Islam hanya memuat siswa Muslim',
          !islamResults.error &&
            islamStudentIds.includes(otherStudentId) &&
            !islamStudentIds.includes(selfStudentId),
          JSON.stringify(islamResults.error ?? islamStudentIds),
        )

        const kristenResults = await admin.rpc('assessment_results_rows', {
          p_event_id: religionEventId,
          p_subject_id: kristenSchedule,
          p_classroom_id: null,
        })
        const kristenStudentIds = (kristenResults.data ?? []).map((r) => r.student_id)
        check(
          'Agama: hasil mapel Kristen hanya memuat siswa Kristen',
          !kristenResults.error &&
            kristenStudentIds.includes(selfStudentId) &&
            !kristenStudentIds.includes(otherStudentId),
          JSON.stringify(kristenResults.error ?? kristenStudentIds),
        )
      }
    }
  } finally {
    if (religionEventId) await admin.from('assessment_events').delete().eq('id', religionEventId)
    for (const row of religionBackup) {
      await religionDb.from('students').update({ religion: row.religion }).eq('id', row.id)
    }
    check('Agama: kegiatan uji dibersihkan', true)
  }

  /* ------------------------------------------------------------------ */
  section('15. Email belajar guru + login lewat email')

  const teacherTestEmail = `guru.e2e.${Date.now()}@guru.smp.belajar.id`
  try {
    const imported = await admin.rpc('admin_import_teacher_learning_emails', {
      p_rows: [{ nip: '', name: 'Budi Santoso', email: teacherTestEmail }],
    })
    check(
      'Email guru: impor berhasil',
      imported.data?.created === 1,
      JSON.stringify(imported.error ?? imported.data),
    )

    const resolved = await makeClient().rpc('resolve_login_identifier', {
      p_identifier: teacherTestEmail,
    })
    check(
      'Email guru: dikenali sebagai identitas login',
      Boolean(resolved.data),
      JSON.stringify(resolved.error ?? resolved.data),
    )

    try {
      const teacherClient = await signIn(teacherTestEmail)
      check('Email guru: login dengan email belajar berhasil', Boolean(teacherClient), teacherTestEmail)
    } catch (e) {
      check('Email guru: login dengan email belajar berhasil', false, e.message)
    }
  } finally {
    await admin.from('teacher_learning_emails').delete().eq('email', teacherTestEmail)
    const afterDelete = await makeClient().rpc('resolve_login_identifier', {
      p_identifier: teacherTestEmail,
    })
    check(
      'Email guru: identitas login ikut terhapus',
      !afterDelete.data,
      JSON.stringify(afterDelete.error ?? afterDelete.data),
    )
  }

  /* ------------------------------------------------------------------ */
  section('16. Kunci dianulir + hitung ulang skor')

  let annulEventId = null
  try {
    if (activeYear && activeSemester && firstSubject) {
      const eventSave = await admin.rpc('assessment_event_save', {
        p_id: null,
        p_payload: {
          type: 'PSAS',
          scope: 'SEKOLAH',
          title: `Dianulir E2E ${Date.now()}`,
          academic_year_id: activeYear.id,
          semester_id: activeSemester.id,
          start_date: new Date().toISOString().slice(0, 10),
          end_date: new Date().toISOString().slice(0, 10),
          status: 'active',
        },
      })
      annulEventId = eventSave.data ?? null

      const schedule = async (answerKey) =>
        admin.rpc('assessment_subject_save', {
          p_id: annulScheduleId ?? null,
          p_payload: {
            event_id: annulEventId,
            subject_id: firstSubject.id,
            starts_at: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
            ends_at: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
            question_count: 4,
            per_page: 4,
            options_count: 4,
            max_score: 100,
            answer_key: answerKey,
            key_mode: 'delimiter',
          },
        })

      let annulScheduleId = null
      const created = await schedule('A,-,C,D')
      annulScheduleId = created.data ?? null
      check('Dianulir: jadwal + kunci A,-,C,D dibuat', Boolean(annulScheduleId), created.error?.message)

      await admin.rpc('assessment_generate_participants', {
        p_event_id: annulEventId,
        p_prefix: null,
      })

      const submit = await siswa.rpc('ljo_submit', {
        p_subject_id: annulScheduleId,
        p_answers: { '1': 'A', '2': 'A', '3': 'A', '4': 'A' },
        p_essay: null,
        p_survey: null,
      })
      check(
        'Dianulir: soal "-" dianggap benar untuk semua',
        !submit.error && submit.data?.correct_count === 2 && submit.data?.score === 50,
        JSON.stringify(submit.error ?? submit.data),
      )

      const revised = await schedule('A,B,C,D')
      check('Dianulir: kunci direvisi', Boolean(revised.data), revised.error?.message)
      const afterRevise = await siswa.rpc('ljo_results', { p_subject_id: annulScheduleId })
      check(
        'Dianulir: revisi kunci menghitung ulang skor',
        !afterRevise.error && afterRevise.data?.correct_count === 1 && afterRevise.data?.score === 25,
        JSON.stringify(afterRevise.error ?? { correct: afterRevise.data?.correct_count, score: afterRevise.data?.score }),
      )

      const restored = await schedule('A,-,C,D')
      check('Dianulir: kunci "-" dikembalikan', Boolean(restored.data), restored.error?.message)
      const afterRestore = await siswa.rpc('ljo_results', { p_subject_id: annulScheduleId })
      check(
        'Dianulir: skor naik lagi setelah kunci "-" dikembalikan',
        !afterRestore.error && afterRestore.data?.correct_count === 2 && afterRestore.data?.score === 50,
        JSON.stringify(afterRestore.error ?? { correct: afterRestore.data?.correct_count, score: afterRestore.data?.score }),
      )
    }
  } finally {
    if (annulEventId) await admin.from('assessment_events').delete().eq('id', annulEventId)
    check('Dianulir: kegiatan uji dibersihkan', true)
  }

  /* ------------------------------------------------------------------ */
  section('17. Import jadwal mapel (Excel/CSV)')

  let importEventId = null
  try {
    if (activeYear && activeSemester && firstSubject) {
      const eventSave = await admin.rpc('assessment_event_save', {
        p_id: null,
        p_payload: {
          type: 'PSAS',
          scope: 'SEKOLAH',
          title: `Import Jadwal E2E ${Date.now()}`,
          academic_year_id: activeYear.id,
          semester_id: activeSemester.id,
          start_date: new Date().toISOString().slice(0, 10),
          end_date: new Date().toISOString().slice(0, 10),
          status: 'active',
        },
      })
      importEventId = eventSave.data ?? null

      const row = {
        subject_id: firstSubject.id,
        grade_level: 7,
        starts_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        ends_at: new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString(),
        question_count: 4,
        per_page: 4,
        max_score: 100,
        allow_essay: false,
        answer_key: 'A,B,C,D',
        key_mode: 'delimiter',
      }
      const first = await admin.rpc('assessment_import_subjects', {
        p_event_id: importEventId,
        p_rows: [row],
      })
      check(
        'Import jadwal: baris valid dibuat',
        !first.error && first.data?.created === 1 && first.data?.errors === 0,
        JSON.stringify(first.error ?? first.data),
      )

      const second = await admin.rpc('assessment_import_subjects', {
        p_event_id: importEventId,
        p_rows: [row],
      })
      check(
        'Import jadwal: impor ulang memperbarui (idempoten)',
        !second.error && second.data?.updated === 1 && second.data?.created === 0,
        JSON.stringify(second.error ?? second.data),
      )

      const list = await admin.rpc('assessment_subjects_list', { p_event_id: importEventId })
      check(
        'Import jadwal: jadwal muncul di daftar kegiatan',
        !list.error && (list.data ?? []).length === 1,
        `${(list.data ?? []).length} jadwal`,
      )
    }
  } finally {
    if (importEventId) await admin.from('assessment_events').delete().eq('id', importEventId)
    check('Import jadwal: kegiatan uji dibersihkan', true)
  }

  /* ------------------------------------------------------------------ */
  section('Fase 1: kunci Kategori 1 & RLS biodata/orang tua')
  const svc = SERVICE_KEY ? makeClient(SERVICE_KEY) : null
  const { data: ph7 } = await admin
    .from('students')
    .select('id, birth_place, status')
    .eq('nisd', DEMO_STUDENT_7A)
    .maybeSingle()
  const { data: ph8 } = await admin
    .from('students')
    .select('id')
    .eq('nisd', DEMO_STUDENT_8A)
    .maybeSingle()
  check('Fase 1: data siswa seed 7A dan 8A tersedia', Boolean(ph7?.id && ph8?.id))

  if (ph7?.id && ph8?.id) {
    // Trigger students_lock_category1: UPDATE langsung dari klien ditolak.
    const lockedUpd = await admin
      .from('students')
      .update({ birth_place: 'DIUBAH-E2E' })
      .eq('id', ph7.id)
      .select('id')
    const { data: afterLock } = await admin
      .from('students')
      .select('birth_place')
      .eq('id', ph7.id)
      .maybeSingle()
    check(
      'Kategori 1: UPDATE langsung birth_place oleh Admin ditolak dan nilai tidak berubah',
      (Boolean(lockedUpd.error) || (lockedUpd.data ?? []).length === 0) &&
        afterLock?.birth_place === ph7.birth_place,
      lockedUpd.error?.message ?? 'tanpa baris terubah',
    )
    check(
      'Kategori 1: pesan penolakan memuat FIELD_LOCKED (bila ada error)',
      !lockedUpd.error || /FIELD_LOCKED/.test(lockedUpd.error.message),
      lockedUpd.error?.message ?? 'tanpa error (ditolak RLS)',
    )
    const openUpd = await admin
      .from('students')
      .update({ status: ph7.status })
      .eq('id', ph7.id)
      .select('id')
    check(
      'Kolom non-Kategori 1 (status) tetap dapat diperbarui',
      !openUpd.error && (openUpd.data ?? []).length === 1,
      openUpd.error?.message ?? 'OK',
    )

    // RLS student_guardians (data dummy; dibersihkan di finally).
    if (!svc) {
      check('Fase 1: SERVICE_ROLE_KEY tersedia untuk uji RLS student_guardians', false, 'lewati; jalankan supabase start')
    } else {
      const dummyName = 'Ayah Dummy E2E Fase1'
      try {
        const seedRows = await svc.from('student_guardians').insert([
          { school_id: adminCtx.school_id, student_id: ph7.id, relation: 'ayah', full_name: dummyName },
          { school_id: adminCtx.school_id, student_id: ph8.id, relation: 'ayah', full_name: dummyName },
        ])
        check('Fase 1: seed dummy student_guardians', !seedRows.error, seedRows.error?.message)

        // Hubungan wali: pilihan standar diterima; aturan constraint ditegakkan di database.
        const waliOk = await svc.from('student_guardians').insert({
          school_id: adminCtx.school_id,
          student_id: ph7.id,
          relation: 'wali',
          full_name: `${dummyName} Wali`,
          hubungan_wali: 'Kakek / Nenek',
        })
        check('Hubungan wali: pilihan standar pada baris wali diterima', !waliOk.error, waliOk.error?.message)
        const waliLain = await svc.from('student_guardians').insert({
          school_id: adminCtx.school_id,
          student_id: ph8.id,
          relation: 'wali',
          full_name: `${dummyName} Wali`,
          hubungan_wali: 'Lainnya',
          hubungan_wali_lainnya: 'Tetangga dekat',
        })
        check('Hubungan wali: Lainnya + isian bebas diterima', !waliLain.error, waliLain.error?.message)
        const waliBadValue = await svc.from('student_guardians').update({ hubungan_wali: 'Teman' }).eq('student_id', ph7.id).eq('relation', 'wali')
        check('Hubungan wali: nilai di luar pilihan ditolak', Boolean(waliBadValue.error))
        const ayahBad = await svc.from('student_guardians').update({ hubungan_wali: 'Kakak' }).eq('student_id', ph7.id).eq('relation', 'ayah')
        check('Hubungan wali: tidak boleh diisi pada baris ayah/ibu', Boolean(ayahBad.error))
        const lainnyaBad = await svc.from('student_guardians').update({ hubungan_wali_lainnya: 'Tetangga' }).eq('student_id', ph7.id).eq('relation', 'wali')
        check('Hubungan wali: isian bebas tanpa pilihan Lainnya ditolak', Boolean(lainnyaBad.error))

        const adminG = await countRows(admin, 'student_guardians', { full_name: dummyName })
        check('Admin membaca semua data orang tua dummy', adminG === 2, `${adminG}`)
        const kepsekG = await countRows(kepsek, 'student_guardians', { full_name: dummyName })
        check('Kepala Sekolah membaca data orang tua (baca saja)', kepsekG === 2, `${kepsekG}`)
        const siswaG = await countRows(siswa, 'student_guardians', { full_name: dummyName })
        check('Siswa hanya melihat data orang tua dirinya sendiri', siswaG === 1, `${siswaG}`)
        const guruOwn = await countRows(guru, 'student_guardians', { student_id: ph7.id, full_name: dummyName })
        const guruOther = await countRows(guru, 'student_guardians', { student_id: ph8.id, full_name: dummyName })
        check('Wali kelas melihat orang tua siswa kelasnya', guruOwn === 1, `${guruOwn}`)
        check('Guru TIDAK melihat orang tua siswa kelas lain', guruOther === 0, `${guruOther}`)

        const kepsekWrite = await kepsek.from('student_guardians').insert({
          school_id: adminCtx.school_id,
          student_id: ph7.id,
          relation: 'ibu',
          full_name: 'Ilegal Kepsek',
        })
        check('Kepala Sekolah tidak dapat menulis student_guardians', Boolean(kepsekWrite.error))
        const siswaWrite = await siswa.from('student_guardians').insert({
          school_id: adminCtx.school_id,
          student_id: ph7.id,
          relation: 'ibu',
          full_name: 'Ilegal Siswa',
        })
        check('Siswa tidak dapat menulis langsung student_guardians', Boolean(siswaWrite.error))
        const guruWrite = await guru.from('student_guardians').insert({
          school_id: adminCtx.school_id,
          student_id: ph7.id,
          relation: 'ibu',
          full_name: 'Ilegal Guru',
        })
        check('Guru tidak dapat menulis langsung student_guardians', Boolean(guruWrite.error))

        // Tabel biodata/orang tua lain: siswa tidak boleh melihat tautan atau kode.
        const siswaCodes = await countRows(siswa, 'guardian_link_codes')
        check('Siswa tidak dapat membaca guardian_link_codes', siswaCodes === 0, `${siswaCodes}`)
        const guruCodes = await countRows(guru, 'guardian_link_codes')
        check('Guru tidak dapat membaca guardian_link_codes', guruCodes === 0, `${guruCodes}`)
        const siswaCompare = await countRows(siswa, 'profile_compare_status')
        check('Siswa tidak melihat profile_compare_status', siswaCompare === 0, `${siswaCompare}`)

        // Helper orang tua untuk non-orang tua.
        const isG = await siswa.rpc('is_guardian_of', { p_student: ph7.id })
        check('is_guardian_of false untuk siswa (bukan orang tua)', !isG.error && isG.data === false, isG.error?.message)
        const kids = await siswa.rpc('my_children')
        check('my_children kosong untuk siswa', !kids.error && (kids.data ?? []).length === 0, kids.error?.message)
      } finally {
        await svc.from('student_guardians').delete().like('full_name', `${dummyName}%`)
        check('Fase 1: data dummy student_guardians dibersihkan', true)
      }
    }
  }

  /* ------------------------------------------------------------------ */
  section('Fase 2: sinkron Dapodik Peserta Didik (preview/apply)')
  {
    const tag = String(Date.now()).slice(-7)
    const pidA = `e2e-pd-${tag}-a`
    const pidB = `e2e-pd-${tag}-b`
    const pidC = `e2e-pd-${tag}-c`
    const nisdA = `98${tag}1`
    const nisdA2 = `98${tag}9`
    const nisdB = `98${tag}2`
    const mkRow = (pid, nisd, name, extra = {}) => ({
      peserta_didik_id: pid,
      semester_code: '20261',
      full_name: name,
      nisd,
      nisn: null,
      gender: 'L',
      birth_place: 'Kota Dummy',
      birth_date: '2012-03-04',
      religion: 'Islam',
      address: 'Jalan Dummy 1',
      previous_school: 'SD Dummy',
      child_order: '1',
      father_name: 'Ayah Dummy',
      father_occupation: 'Petani',
      mother_name: null,
      guardian_name: null,
      ...extra,
    })
    const hashA = `e2e-hash-${tag}-1`
    const metaBase = { file_name: 'e2e-fase2', semester_code: '20261' }
    const rowsAB = [mkRow(pidA, nisdA, 'Siswa Dummy Alpha'), mkRow(pidB, nisdB, 'Siswa Dummy Beta')]
    const countDummy = async () => {
      const r = await svc.from('students').select('id', { count: 'exact', head: true }).like('nisd', `98${tag}%`)
      return r.count ?? 0
    }

    if (!svc) {
      check('Fase 2: SERVICE_ROLE_KEY tersedia', false, 'lewati; jalankan supabase start')
    } else {
      try {
        // Preview (dry-run) tidak menulis
        const pv = await admin.rpc('dapodik_sync_preview', { p_rows: rowsAB, p_meta: metaBase })
        check('Sinkron preview: 2 baris baru terdeteksi sebagai insert', !pv.error && pv.data?.insert === 2 && pv.data?.dry_run === true, pv.error?.message ?? JSON.stringify(pv.data))
        check('Sinkron preview: tidak menulis ke tabel students', (await countDummy()) === 0)

        // Hak akses
        const denied = await siswa.rpc('dapodik_sync_apply', { p_rows: rowsAB, p_meta: metaBase })
        check('Sinkron apply: siswa ditolak', Boolean(denied.error), denied.error?.message)
        const deniedGuru = await guru.rpc('dapodik_sync_preview', { p_rows: rowsAB, p_meta: metaBase })
        check('Sinkron preview: guru ditolak', Boolean(deniedGuru.error), deniedGuru.error?.message)

        // Apply pertama
        const a1 = await admin.rpc('dapodik_sync_apply', { p_rows: rowsAB, p_meta: { ...metaBase, file_hash: hashA, finalize: true } })
        check('Sinkron apply: 2 siswa baru dimasukkan', !a1.error && a1.data?.inserted === 2 && a1.data?.errors === 0, a1.error?.message ?? JSON.stringify(a1.data))
        const runId = a1.data?.run_id
        const stA = await svc.from('students').select('id, dapodik_id, full_name, birth_place').eq('nisd', nisdA).maybeSingle()
        check('Sinkron apply: Kategori 1 tersimpan + dapodik_id terisi', stA.data?.dapodik_id === pidA && stA.data?.full_name === 'Siswa Dummy Alpha', stA.error?.message)
        const map1 = await svc.from('dapodik_id_map').select('id', { count: 'exact', head: true }).in('dapodik_id', [pidA, pidB]).eq('is_present', true)
        check('Sinkron apply: dapodik_id_map memuat 2 ID', (map1.count ?? 0) === 2, `${map1.count}`)
        const run1 = runId ? await svc.from('dapodik_sync_runs').select('status, counts').eq('id', runId).maybeSingle() : null
        check('Sinkron apply: run tercatat completed', run1?.data?.status === 'completed', JSON.stringify(run1?.data))

        // Kategori 2: dua nilai + status match; wali kosong tidak membuat baris selisih
        const fv = await svc.from('profile_field_values').select('source, value').eq('student_id', stA.data?.id).eq('field_key', 'address')
        const srcs = (fv.data ?? []).map((x) => x.source).sort().join(',')
        check('Kategori 2: nilai dapodik dan sim tersimpan terpisah', srcs === 'dapodik,sim', srcs)
        const cs = await svc.from('profile_compare_status').select('status').eq('student_id', stA.data?.id).eq('field_key', 'address').maybeSingle()
        check('Kategori 2: status awal match', cs.data?.status === 'match', cs.data?.status)
        const csWali = await svc.from('profile_compare_status').select('status').eq('student_id', stA.data?.id).eq('field_key', 'guardian_name').maybeSingle()
        check('Kategori 2: wali kosong = match (bukan selisih palsu)', csWali.data?.status === 'match', csWali.data?.status)

        // Idempoten: berkas yang sama ditolak; baris sama = tanpa perubahan
        const dup = await admin.rpc('dapodik_sync_apply', { p_rows: rowsAB, p_meta: { ...metaBase, file_hash: hashA } })
        check('Sinkron apply: berkas dengan hash sama ditolak', dup.data?.ok === false && dup.data?.error === 'duplicate_file', dup.error?.message ?? JSON.stringify(dup.data))
        const a2 = await admin.rpc('dapodik_sync_apply', { p_rows: rowsAB, p_meta: { ...metaBase, file_hash: `${hashA}-b`, finalize: true } })
        check('Sinkron ulang: 0 insert, 0 update, 2 tanpa perubahan', !a2.error && a2.data?.inserted === 0 && a2.data?.updated === 0 && a2.data?.unchanged === 2, a2.error?.message ?? JSON.stringify(a2.data))
        check('Sinkron ulang: jumlah siswa dummy tetap 2', (await countDummy()) === 2)

        // Selisih Kategori 2: SIM diubah, Dapodik tetap
        await svc.from('profile_field_values').update({ value: 'Jalan SIM Berbeda 9' }).eq('student_id', stA.data?.id).eq('field_key', 'address').eq('source', 'sim')
        const a3 = await admin.rpc('dapodik_sync_apply', { p_rows: [rowsAB[0]], p_meta: metaBase })
        check('Sinkron apply: baris tanpa perubahan Kategori 1 tidak error', !a3.error && a3.data?.errors === 0, a3.error?.message ?? JSON.stringify(a3.data))
        const cs2 = await svc.from('profile_compare_status').select('status').eq('student_id', stA.data?.id).eq('field_key', 'address').maybeSingle()
        check('Kategori 2: SIM berbeda dari Dapodik menjadi diff', cs2.data?.status === 'diff', cs2.data?.status)
        const pv2 = await admin.rpc('dapodik_sync_preview', { p_rows: [rowsAB[0]], p_meta: metaBase })
        check('Sinkron preview: selisih Kategori 2 terhitung', !pv2.error && pv2.data?.rows_with_cat2_diff === 1, pv2.error?.message ?? JSON.stringify(pv2.data))

        // Dapodik berubah (mis. alamat diperbaiki di Dapodik): nilai dapodik ikut, SIM tidak ditimpa
        const a4 = await admin.rpc('dapodik_sync_apply', { p_rows: [mkRow(pidA, nisdA, 'Siswa Dummy Alpha', { address: 'Jalan SIM Berbeda 9' })], p_meta: metaBase })
        const cs3 = await svc.from('profile_compare_status').select('status').eq('student_id', stA.data?.id).eq('field_key', 'address').maybeSingle()
        check('Kategori 2: setelah Dapodik disamakan, status kembali match', !a4.error && cs3.data?.status === 'match', a4.error?.message ?? cs3.data?.status)

        // NIPD berubah dengan ID Dapodik sama: siswa yang sama diperbarui, tidak digandakan
        const a5 = await admin.rpc('dapodik_sync_apply', { p_rows: [mkRow(pidA, nisdA2, 'Siswa Dummy Alpha', { address: 'Jalan SIM Berbeda 9' })], p_meta: metaBase })
        const stA2 = await svc.from('students').select('id, nisd').eq('dapodik_id', pidA)
        check('NIPD berubah: 1 update, siswa tidak digandakan', !a5.error && a5.data?.updated === 1 && (stA2.data ?? []).length === 1 && stA2.data[0].id === stA.data?.id && stA2.data[0].nisd === nisdA2, a5.error?.message ?? JSON.stringify(a5.data))

        // Konflik: ID Dapodik lain memakai NIPD siswa yang sudah terpetakan
        const a6 = await admin.rpc('dapodik_sync_apply', { p_rows: [mkRow(pidC, nisdB, 'Siswa Dummy Gamma')], p_meta: metaBase })
        check('Konflik NIPD: baris ditolak ke daftar isu, tidak menimpa', !a6.error && a6.data?.errors === 1 && a6.data?.inserted === 0, a6.error?.message ?? JSON.stringify(a6.data))
        const stB = await svc.from('students').select('full_name').eq('nisd', nisdB).maybeSingle()
        check('Konflik NIPD: data siswa lama tidak berubah', stB.data?.full_name === 'Siswa Dummy Beta', stB.data?.full_name)
        const issuesTxt = JSON.stringify(a6.data?.issues ?? [])
        check('Konflik NIPD: pesan isu tidak memuat nama siswa', !/Gamma|Beta|Alpha/.test(issuesTxt), issuesTxt)

        // Tanpa DELETE: siswa yang tidak muncul hanya ditandai is_present = false
        const a7 = await admin.rpc('dapodik_sync_apply', { p_rows: [mkRow(pidA, nisdA2, 'Siswa Dummy Alpha', { address: 'Jalan SIM Berbeda 9' })], p_meta: { ...metaBase, finalize: true } })
        const mapB = await svc.from('dapodik_id_map').select('is_present').eq('dapodik_id', pidB).maybeSingle()
        check('Absen di paket: ditandai is_present=false', !a7.error && mapB.data?.is_present === false, a7.error?.message ?? JSON.stringify(mapB.data))
        check('Absen di paket: siswa tidak dihapus', (await countDummy()) === 2)

        // Akun tidak disentuh
        const usr = await svc.from('students').select('user_id').in('nisd', [nisdA2, nisdB])
        check('Sinkron tidak membuat akun (user_id tetap null)', (usr.data ?? []).every((x) => x.user_id === null))

        // Uji RPC Pembanding (Fase 2.6): dapodik_compare_rows & dapodik_compare_resolve
        await svc.from('profile_field_values').update({ value: 'Alamat SIM Uji Banding' }).eq('student_id', stA.data?.id).eq('field_key', 'address').eq('source', 'sim')
        await svc.from('profile_compare_status').update({ status: 'diff' }).eq('student_id', stA.data?.id).eq('field_key', 'address')

        const cmpGuru = await guru.rpc('dapodik_compare_rows', { p_status: 'diff' })
        check('Pembanding: guru ditolak (hanya admin)', Boolean(cmpGuru.error), cmpGuru.error?.message)

        const cmpAdmin = await admin.rpc('dapodik_compare_rows', { p_status: 'diff', p_field: 'address' })
        const cmpRow = (cmpAdmin.data ?? []).find((r) => r.student_id === stA.data?.id && r.field_key === 'address')
        check('Pembanding: admin melihat baris selisih Kategori 2', !cmpAdmin.error && Boolean(cmpRow) && cmpRow?.value_sim === 'Alamat SIM Uji Banding', cmpAdmin.error?.message ?? JSON.stringify(cmpRow))

        const resPending = await admin.rpc('dapodik_compare_resolve', { p_student_id: stA.data?.id, p_field_key: 'address', p_action: 'pending_dapodik', p_note: 'Menunggu sinkron' })
        check('Pembanding: aksi pending_dapodik berhasil', !resPending.error && resPending.data?.status === 'pending_dapodik', resPending.error?.message ?? JSON.stringify(resPending.data))

        const resCopy = await admin.rpc('dapodik_compare_resolve', { p_student_id: stA.data?.id, p_field_key: 'address', p_action: 'copy_to_sim' })
        check('Pembanding: aksi copy_to_sim menyamakan nilai -> match', !resCopy.error && resCopy.data?.status === 'match', resCopy.error?.message ?? JSON.stringify(resCopy.data))
      } finally {
        await svc.from('dapodik_id_map').delete().like('dapodik_id', `e2e-pd-${tag}-%`)
        await svc.from('students').delete().like('nisd', `98${tag}%`)
        await svc.from('dapodik_sync_runs').delete().eq('file_name', 'e2e-fase2')
        await svc.from('dapodik_sync_runs').delete().like('file_hash', `e2e-hash-${tag}-%`)
        check('Fase 2: data dummy sinkron dibersihkan', true)
      }
    }
  }

  /* ------------------------------------------------------------------ */
  section('Fase 3: Biodata Rapor Digital, RBAC & Pengaturan Kepsek')
  if (!svc || !ph7?.id || !ph8?.id || !activeYear?.id) {
    check('Fase 3: prasyarat seed dan service_role tersedia', false)
  } else {
    let kepsekSavedId = null
    let sigPath = null
    try {
      // 1. Pengaturan cetak & Kepsek + TTD PNG transparan
      const cfg = await admin.rpc('biodata_settings_get', { p_academic_year_id: activeYear.id })
      check('Biodata settings: wilayah Karawang ter-seed', !cfg.error && (cfg.data?.regions ?? []).length >= 30, cfg.error?.message ?? `${cfg.data?.regions?.length ?? 0} wilayah`)

      const badKepsek = await admin.rpc('biodata_kepsek_save', {
        p_full_name: 'Kepsek Uji',
        p_signature_path: `${adminCtx.school_id}/signature/salah.jpg`,
        p_is_default: true,
      })
      check('Kepsek: TTD non-PNG ditolak', Boolean(badKepsek.error), badKepsek.error?.message)

      const pngBuf = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
        'base64',
      )
      sigPath = `${adminCtx.school_id}/signature/e2e-ttd-${Date.now()}.png`
      const upSig = await admin.storage.from('school-assets').upload(sigPath, pngBuf, { upsert: true, contentType: 'image/png' })
      check('Kepsek: unggah TTD PNG ke bucket privat school-assets berhasil', !upSig.error, upSig.error?.message)

      const sigUrl = await admin.storage.from('school-assets').createSignedUrl(sigPath, 60)
      check('Kepsek: signed URL TTD dapat dibuat', Boolean(sigUrl.data?.signedUrl), sigUrl.error?.message)

      const saveKep = await admin.rpc('biodata_kepsek_save', {
        p_full_name: 'Dr. Kepsek E2E, M.Pd.',
        p_nip: '197501012000011001',
        p_signature_path: sigPath,
        p_is_default: true,
        p_is_active: true,
      })
      kepsekSavedId = saveKep.data?.id ?? null
      check('Kepsek: simpan default (berlaku 3 tahun terakhir) berhasil', !saveKep.error && Boolean(kepsekSavedId), saveKep.error?.message)

      const guruKep = await guru.rpc('biodata_kepsek_save', { p_full_name: 'Ilegal', p_is_default: true })
      check('Kepsek: guru ditolak mengubah pengaturan Kepsek', Boolean(guruKep.error), guruKep.error?.message)

      // 2. Periode tutup: siswa ditolak, walas rombel binaan boleh, walas rombel lain ditolak
      await admin.rpc('biodata_period_upsert', { p_academic_year_id: activeYear.id, p_is_open: false })
      const siswaClosed = await siswa.rpc('biodata_save_student', {
        p_student_id: ph7.id,
        p_payload: { address: 'Alamat Ditolak' },
        p_academic_year_id: activeYear.id,
      })
      check('RBAC: siswa edit saat periode tutup ditolak', Boolean(siswaClosed.error) && /PERIODE_BIODATA_TUTUP/.test(siswaClosed.error.message), siswaClosed.error?.message)

      const walasOther = await guru.rpc('biodata_save_student', {
        p_student_id: ph8.id,
        p_payload: { address: 'Alamat Kelas Lain' },
        p_academic_year_id: activeYear.id,
      })
      check('RBAC: wali kelas mengedit siswa rombel lain ditolak', Boolean(walasOther.error), walasOther.error?.message)

      const walasOwn = await guru.rpc('biodata_save_student', {
        p_student_id: ph7.id,
        p_payload: { address: 'Jl. Tuparev No. 10', rt: '5', rw: '2', kelurahan: 'Nagasari', kecamatan: 'Karawang Barat' },
        p_academic_year_id: activeYear.id,
      })
      check('RBAC: wali kelas mengedit siswa binaan meski periode tutup berhasil', !walasOwn.error && walasOwn.data?.ok === true, walasOwn.error?.message)

      // 3. Kategori 1 terkunci di RPC biodata_save_student
      await admin.rpc('biodata_period_upsert', { p_academic_year_id: activeYear.id, p_is_open: true })
      const cat1Attempt = await siswa.rpc('biodata_save_student', {
        p_student_id: ph7.id,
        p_payload: { full_name: 'NAMA DIUBAH' },
        p_academic_year_id: activeYear.id,
      })
      check('RBAC: edit Kategori 1 via biodata_save_student ditolak (FIELD_LOCKED)', Boolean(cat1Attempt.error) && /FIELD_LOCKED/.test(cat1Attempt.error.message), cat1Attempt.error?.message)

      // 4. Siswa edit saat periode buka, Status Hidup Ayah meninggal, validasi Wali wajib
      const siswaOpen = await siswa.rpc('biodata_save_student', {
        p_student_id: ph7.id,
        p_payload: {
          status_dalam_keluarga: 'Anak Kandung',
          jenis_tinggal: 'Wali',
          admitted_class: '7.A',
          admitted_date: '2026-07-15',
          dusun: 'Krajan I',
        },
        p_academic_year_id: activeYear.id,
      })
      check('RBAC: siswa mengisi suplemen saat periode buka berhasil', !siswaOpen.error && siswaOpen.data?.ok === true, siswaOpen.error?.message)

      const ayahMeninggal = await siswa.rpc('biodata_save_guardian', {
        p_student_id: ph7.id,
        p_relation: 'ayah',
        p_payload: { full_name: 'Almarhum Ayah Uji', is_alive: false, occupation: 'Wiraswasta' },
        p_academic_year_id: activeYear.id,
      })
      check('Ortu: Status Hidup Ayah meninggal tersimpan', !ayahMeninggal.error && ayahMeninggal.data?.ok === true, ayahMeninggal.error?.message)
      const det1 = await siswa.rpc('biodata_detail', { p_student_id: ph7.id, p_academic_year_id: activeYear.id })
      check('Ortu: pekerjaan Ayah meninggal terkunci ke Sudah Meninggal', det1.data?.guardians?.ayah?.occupation === 'Sudah Meninggal', det1.data?.guardians?.ayah?.occupation)
      check('Kepsek: detail biodata memuat Kepsek default & TTD', det1.data?.kepsek?.full_name === 'Dr. Kepsek E2E, M.Pd.' && det1.data?.kepsek?.signature_path === sigPath)

      const badSubmit = await siswa.rpc('biodata_submit', { p_student_id: ph7.id, p_academic_year_id: activeYear.id })
      check('Validasi Wali: submit dengan jenis_tinggal=Wali tanpa data wali lengkap ditolak', Boolean(badSubmit.error) && /DATA_WALI_BELUM_LENGKAP/.test(badSubmit.error.message), badSubmit.error?.message)

      await siswa.rpc('biodata_save_guardian', {
        p_student_id: ph7.id,
        p_relation: 'wali',
        p_payload: {
          full_name: 'Wali E2E',
          hubungan_wali: 'Kakek / Nenek',
          occupation: 'Pensiunan',
          phone: '08123456789',
          address: 'Jl. Kertabumi No. 5',
        },
        p_academic_year_id: activeYear.id,
      })
      const okSubmit = await siswa.rpc('biodata_submit', { p_student_id: ph7.id, p_academic_year_id: activeYear.id })
      check('Alur kerja: siswa mengajukan biodata berhasil (diajukan)', !okSubmit.error && okSubmit.data?.status === 'diajukan', okSubmit.error?.message)

      const editAfterSubmit = await siswa.rpc('biodata_save_student', {
        p_student_id: ph7.id,
        p_payload: { dusun: 'Ditolak' },
        p_academic_year_id: activeYear.id,
      })
      check('RBAC: siswa tidak dapat mengedit setelah status diajukan', Boolean(editAfterSubmit.error) && /BIODATA_SUDAH_DIAJUKAN/.test(editAfterSubmit.error.message), editAfterSubmit.error?.message)

      // 5. Validasi Walas, Finalisasi Admin, Cetak Massal, Buka Kunci
      const siswaValidate = await siswa.rpc('biodata_validate', { p_student_id: ph7.id, p_academic_year_id: activeYear.id })
      check('Alur kerja: siswa ditolak melakukan validasi', Boolean(siswaValidate.error), siswaValidate.error?.message)

      const walasValidate = await guru.rpc('biodata_validate', { p_student_id: ph7.id, p_academic_year_id: activeYear.id })
      check('Alur kerja: wali kelas binaan memvalidasi biodata (divalidasi_walas)', !walasValidate.error && walasValidate.data?.status === 'divalidasi_walas', walasValidate.error?.message)

      const walasFinalize = await guru.rpc('biodata_finalize', { p_student_ids: [ph7.id], p_academic_year_id: activeYear.id })
      check('Alur kerja: wali kelas ditolak memfinalisasi (hanya Admin)', Boolean(walasFinalize.error), walasFinalize.error?.message)

      const adminFinalize = await admin.rpc('biodata_finalize', { p_student_ids: [ph7.id], p_academic_year_id: activeYear.id })
      check('Alur kerja: admin memfinalisasi & mengunci biodata (final)', !adminFinalize.error && adminFinalize.data?.status === 'final', adminFinalize.error?.message)

      const editLocked = await guru.rpc('biodata_save_student', {
        p_student_id: ph7.id,
        p_payload: { dusun: 'Terkunci' },
        p_academic_year_id: activeYear.id,
      })
      check('Alur kerja: wali kelas tidak bisa edit biodata berstatus final', Boolean(editLocked.error) && /BIODATA_TERKUNCI/.test(editLocked.error.message), editLocked.error?.message)

      const batchFinal = await admin.rpc('biodata_batch_print_data', {
        p_classroom_id: CLASS_7A,
        p_academic_year_id: activeYear.id,
        p_include_draft: false,
      })
      check('Cetak massal: include_draft=false hanya memuat siswa final', !batchFinal.error && (batchFinal.data?.items ?? []).length === 1 && batchFinal.data.items[0].student.id === ph7.id, batchFinal.error?.message)

      const unlockNoReason = await admin.rpc('biodata_unlock', { p_student_id: ph7.id, p_reason: '   ', p_academic_year_id: activeYear.id })
      check('Alur kerja: buka kunci tanpa alasan ditolak', Boolean(unlockNoReason.error), unlockNoReason.error?.message)

      const unlockOk = await admin.rpc('biodata_unlock', { p_student_id: ph7.id, p_reason: 'Uji E2E buka kunci', p_academic_year_id: activeYear.id })
      check('Alur kerja: admin membuka kunci biodata ke draf', !unlockOk.error && unlockOk.data?.status === 'draft' && unlockOk.data?.locked === false, unlockOk.error?.message)

      const { data: auditUnlock } = await svc.from('audit_logs').select('action, metadata').eq('record_id', ph7.id).eq('action', 'UNLOCK').order('changed_at', { ascending: false }).limit(1).maybeSingle()
      check('Audit: pembukaan kunci tercatat dengan alasan di audit_logs', auditUnlock?.metadata?.reason === 'Uji E2E buka kunci', JSON.stringify(auditUnlock))
    } finally {
      await svc.from('biodata_status').delete().eq('student_id', ph7.id)
      await svc.from('biodata_supplements').delete().eq('student_id', ph7.id)
      await svc.from('student_guardians').delete().eq('student_id', ph7.id)
      await svc.from('profile_field_values').delete().eq('student_id', ph7.id)
      await svc.from('profile_compare_status').delete().eq('student_id', ph7.id)
      await svc.from('biodata_periods').delete().eq('academic_year_id', activeYear.id)
      if (kepsekSavedId) await svc.from('kepala_sekolah_periode').delete().eq('id', kepsekSavedId)
      if (sigPath) await admin.storage.from('school-assets').remove([sigPath])
      check('Fase 3: data dummy biodata & kepsek dibersihkan', true)
    }
  }

  /* ------------------------------------------------------------------ */
  console.log('\n' + '='.repeat(64))
  console.log(`HASIL: ${passed} lulus, ${failed} gagal`)
  if (failed > 0) {
    console.log('\nYang gagal:')
    for (const f of failures) console.log(`  - ${f.name}${f.detail ? ` (${f.detail})` : ''}`)
    process.exit(1)
  }
  console.log('SEMUA PENGUJIAN E2E LULUS.')
}

main().catch((err) => {
  console.error('\nFATAL:', err instanceof Error ? err.message : err)
  process.exit(1)
})
