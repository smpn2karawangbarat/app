#!/usr/bin/env node
/**
 * Membuat akun uji Staging (SuperAdmin, Operator, Guru, Siswa) secara aman.
 *
 * - Hanya memakai Supabase Auth Admin API (service role) dari environment.
 * - Password TIDAK ditulis ke tabel publik; hanya disimpan di Supabase Auth
 *   dan di berkas kredensial lokal yang gitignored.
 * - Data yang dibuat adalah data dummy (sekolah/guru/siswa uji coba).
 *
 * Pemakaian (PowerShell):
 *   $env:SUPABASE_URL="https://<ref>.supabase.co"
 *   $env:SUPABASE_SERVICE_ROLE_KEY="<service-role-key>"
 *   node scripts/create-test-users.mjs --dry-run
 *   node scripts/create-test-users.mjs
 *
 * Jangan pernah commit service role key atau berkas kredensial.
 */
import { randomBytes } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const args = new Set(process.argv.slice(2))
const dryRun = args.has('--dry-run')

const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '')
const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
const schoolName = (process.env.TEST_SCHOOL_NAME || 'SMPN 2 Karawang Barat').trim()
const schoolNpsn = (process.env.TEST_SCHOOL_NPSN || '20217931').trim()
const outputFile = resolve(process.env.TEST_ACCOUNTS_FILE || '.test-accounts.local')
const passwordPrefix = (process.env.TEST_PASSWORD_PREFIX || 'Uji').trim()

if (!url) {
  console.error('FATAL: SUPABASE_URL belum diisi (contoh: https://<ref>.supabase.co).')
  process.exit(1)
}
if (!serviceKey) {
  console.error('FATAL: SUPABASE_SERVICE_ROLE_KEY belum diisi. Jangan pakai publishable/anon key.')
  console.error('       Ambil service role dari Supabase Dashboard > Project Settings > API')
  console.error('       dan simpan hanya di environment/secret lokal, bukan di repo.')
  process.exit(1)
}
if (serviceKey.toLowerCase().includes('publishable') || serviceKey.startsWith('sb_publishable_')) {
  console.error('FATAL: kunci yang diberikan adalah publishable key, bukan service role.')
  process.exit(1)
}
if (!/^[0-9a-f]{20}$/.test(new URL(url).hostname.split('.')[0] || '')) {
  console.warn('PERINGATAN: host Supabase tidak terlihat seperti project ref standar. Lanjutkan dengan hati-hati.')
}

const headers = {
  apikey: serviceKey,
  Authorization: `Bearer ${serviceKey}`,
  'Content-Type': 'application/json',
}

async function request(path, options = {}) {
  const res = await fetch(`${url}${path}`, {
    ...options,
    headers: { ...headers, ...(options.headers || {}) },
  })
  const text = await res.text()
  let body = null
  if (text) {
    try {
      body = JSON.parse(text)
    } catch {
      body = text
    }
  }
  if (!res.ok) {
    const message = typeof body === 'string' ? body : JSON.stringify(body)
    const error = new Error(`${options.method || 'GET'} ${path} -> HTTP ${res.status}: ${message}`)
    error.status = res.status
    throw error
  }
  return body
}

function randomPassword() {
  // Kompleks dan tidak dapat ditebak; hanya untuk akun uji staging.
  const secret = randomBytes(18).toString('base64url')
  return `${passwordPrefix}-${secret}-9!`
}

function normalizeName(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

async function listAuthUsers() {
  const result = await request('/auth/v1/admin/users?page=1&per_page=1000')
  return result?.users || []
}

async function ensureAuthUser({ email, fullName, password }) {
  try {
    const created = await request('/auth/v1/admin/users', {
      method: 'POST',
      body: JSON.stringify({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName },
      }),
    })
    return { id: created.id, created: true }
  } catch (error) {
    if (error.status !== 422 && error.status !== 400) throw error
    const users = await listAuthUsers()
    const existing = users.find((u) => (u.email || '').toLowerCase() === email.toLowerCase())
    if (!existing) throw error
    // Rotasi password agar kredensial di berkas selalu berlaku.
    await request(`/auth/v1/admin/users/${existing.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName },
      }),
    })
    return { id: existing.id, created: false }
  }
}

async function ensureSchool() {
  const rows = await request(`/rest/v1/schools?npsn=eq.${encodeURIComponent(schoolNpsn)}&select=id,name`)
  if (rows?.length) return rows[0]
  const created = await request('/rest/v1/schools', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({
      npsn: schoolNpsn,
      name: schoolName,
      level: 'SMP',
      status: 'negeri',
      is_active: true,
    }),
  })
  return created[0]
}

async function ensureRoleMap() {
  const rows = await request('/rest/v1/roles?select=id,code')
  const map = new Map((rows || []).map((r) => [r.code, r.id]))
  for (const code of ['superadmin', 'operator', 'guru', 'siswa']) {
    if (!map.has(code)) {
      throw new Error(`Role '${code}' tidak ditemukan. Terapkan migrasi database terlebih dahulu.`)
    }
  }
  return map
}

async function upsertUserRow({ id, schoolId, fullName, email, primaryRole }) {
  await request('/rest/v1/users?on_conflict=id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify([
      {
        id,
        school_id: schoolId,
        full_name: fullName,
        email,
        primary_role: primaryRole,
        is_active: true,
      },
    ]),
  })
}

async function upsertIdentity({ userId, schoolId, type, value, primary }) {
  await request('/rest/v1/user_identities?on_conflict=school_id,identity_type,value', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify([
      {
        user_id: userId,
        school_id: schoolId,
        identity_type: type,
        value,
        is_primary: primary,
      },
    ]),
  })
}

async function setRole({ userId, roleId, schoolId }) {
  await request(
    `/rest/v1/user_roles?user_id=eq.${userId}&school_id=eq.${schoolId}`,
    { method: 'DELETE', headers: { Prefer: 'return=minimal' } },
  )
  await request('/rest/v1/user_roles', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify([{ user_id: userId, role_id: roleId, school_id: schoolId }]),
  })
}

async function ensureDummyTeacher({ schoolId, userId }) {
  let rows = await request(
    `/rest/v1/teachers?school_id=eq.${schoolId}&full_name=eq.${encodeURIComponent('Guru Uji Coba')}&select=id`,
  )
  if (!rows?.length) {
    rows = await request('/rest/v1/teachers', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        school_id: schoolId,
        full_name: 'Guru Uji Coba',
        normalized_name: normalizeName('Guru Uji Coba'),
        gender: 'L',
        employment_type: 'GTY',
        needs_review: false,
      }),
    })
  }
  await request(`/rest/v1/teachers?id=eq.${rows[0].id}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ user_id: userId }),
  })
}

async function ensureDummyStudent({ schoolId, userId }) {
  let rows = await request(
    `/rest/v1/students?school_id=eq.${schoolId}&nisd=eq.TEST-0001&select=id`,
  )
  if (!rows?.length) {
    rows = await request('/rest/v1/students', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({
        school_id: schoolId,
        nisd: 'TEST-0001',
        full_name: 'Siswa Uji Coba',
        normalized_name: normalizeName('Siswa Uji Coba'),
        gender: 'P',
        status: 'aktif',
      }),
    })
  }
  await request(`/rest/v1/students?id=eq.${rows[0].id}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ user_id: userId }),
  })
}

const accounts = [
  { role: 'SuperAdmin', username: 'superadmin', primaryRole: 'superadmin', fullName: 'SuperAdmin Uji Coba', local: 'superadmin' },
  { role: 'Operator', username: 'operator', primaryRole: 'operator', fullName: 'Operator Uji Coba', local: 'operator' },
  { role: 'Guru', username: 'guru', primaryRole: 'guru', fullName: 'Guru Uji Coba', local: 'guru' },
  { role: 'Siswa', username: 'siswa', primaryRole: 'siswa', fullName: 'Siswa Uji Coba', local: 'siswa' },
]

async function main() {
  console.log(`Target : ${url}`)
  console.log(`Sekolah: ${schoolName} (NPSN ${schoolNpsn})`)
  console.log(`Mode   : ${dryRun ? 'DRY-RUN (tidak menulis)' : 'TERAPKAN'}`)

  if (dryRun) {
    for (const a of accounts) {
      console.log(`  - ${a.role}: username '${a.username}' -> ${a.local}@staging.sekolah.local`)
    }
    console.log('DRY-RUN selesai. Tidak ada perubahan.')
    return
  }

  const school = await ensureSchool()
  const roles = await ensureRoleMap()
  const results = []

  for (const account of accounts) {
    const email = `${account.local}@staging.sekolah.local`
    const password = randomPassword()
    const authUser = await ensureAuthUser({ email, fullName: account.fullName, password })

    await upsertUserRow({
      id: authUser.id,
      schoolId: school.id,
      fullName: account.fullName,
      email,
      primaryRole: account.primaryRole,
    })
    await upsertIdentity({
      userId: authUser.id,
      schoolId: school.id,
      type: 'username',
      value: account.username,
      primary: true,
    })
    await setRole({ userId: authUser.id, roleId: roles.get(account.primaryRole), schoolId: school.id })

    if (account.primaryRole === 'guru') {
      await ensureDummyTeacher({ schoolId: school.id, userId: authUser.id })
    }
    if (account.primaryRole === 'siswa') {
      await ensureDummyStudent({ schoolId: school.id, userId: authUser.id })
    }

    results.push({
      role: account.role,
      username: account.username,
      email,
      password,
      auth_user_id: authUser.id,
      auth_user_created: authUser.created,
    })
    console.log(`  OK  ${account.role.padEnd(10)} username '${account.username}' (${authUser.created ? 'baru' : 'diperbarui'})`)
  }

  const payload = {
    project_url: url,
    school: { id: school.id, name: school.name, npsn: schoolNpsn },
    created_at: new Date().toISOString(),
    warning: 'RAHASIA. Jangan commit. Hapus setelah uji coba selesai.',
    accounts: results,
  }
  writeFileSync(outputFile, `${JSON.stringify(payload, null, 2)}\n`, { mode: 0o600 })
  console.log(`\nKredensial ditulis ke: ${outputFile}`)
  console.log('Berkas ini gitignored. Jangan kirim lewat repo/chat publik.')
  console.log(`Total akun: ${results.length}. Password tidak dicetak ke terminal.`)
}

main().catch((error) => {
  console.error(`FATAL: ${error.message}`)
  process.exit(1)
})
