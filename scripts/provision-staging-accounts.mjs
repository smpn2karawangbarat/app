/**
 * Menyiapkan akun nyata untuk SMPN 2 Karawang Barat di staging:
 *   - memastikan identitas sekolah benar,
 *   - membuat akun Admin (superadmin) bila belum ada,
 *   - merapikan nama tampilan akun Operator/Guru/Siswa,
 *   - memverifikasi login & konteks tiap peran,
 *   - menyimpan kredensial HANYA ke .test-accounts.local (gitignored).
 *
 * Tidak mencetak password ke terminal. Frontend hanya memakai publishable key.
 */
import { createClient } from '@supabase/supabase-js'
import { readFileSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'

function parseEnv(path) {
  const out = {}
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/)
    if (m) out[m[1]] = m[2].trim().replace(/^["']|["']$/g, '')
  }
  return out
}
function randomPassword() {
  return `Akun-${randomBytes(18).toString('base64url')}-9!`
}

const env = parseEnv('.env.production.local')
const creds = JSON.parse(readFileSync('.test-accounts.local', 'utf8'))
const byUsername = new Map(creds.accounts.map((a) => [a.username, a]))

const anon = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
})

async function findEmail(identifier) {
  const { data, error } = await anon.rpc('resolve_login_identifier', { p_identifier: identifier })
  if (error) throw new Error(`resolve_login_identifier(${identifier}): ${error.message}`)
  return data
}
async function signIn(identifier, password) {
  const client = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const email = await findEmail(identifier)
  if (!email) throw new Error(`Identifier "${identifier}" tidak ditemukan.`)
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw new Error(`Login ${identifier}: ${error.message}`)
  return client
}

const superEntry = byUsername.get('superadmin')
if (!superEntry) throw new Error('Kredensial superadmin tidak ada di .test-accounts.local')
const admin = await signIn('superadmin', superEntry.password)

const { data: school, error: schoolErr } = await admin.from('schools').select('id,npsn,name').single()
if (schoolErr) throw new Error('Baca sekolah: ' + schoolErr.message)
console.log(`Sekolah: ${school.name} (NPSN ${school.npsn || '-'})`)

if (school.npsn !== '20217931') {
  const { error } = await admin.from('schools').update({ npsn: '20217931' }).eq('id', school.id)
  if (error) console.log(`  ! NPSN belum bisa diubah otomatis: ${error.message}`)
  else console.log('  NPSN diperbarui menjadi 20217931.')
}

const accounts = []
async function upsertCredential(entry) {
  const existing = byUsername.get(entry.username)
  accounts.push({ ...existing, ...entry })
}

// Akun Inti: pastikan ada.
const wanted = [
  { username: 'admin', role: 'SuperAdmin', primaryRole: 'superadmin', fullName: 'Administrator Sekolah' },
  { username: 'operator', role: 'Operator', primaryRole: 'operator', fullName: 'Operator Sekolah' },
  { username: 'guru', role: 'Guru', primaryRole: 'guru', fullName: 'Guru Sekolah' },
  { username: 'siswa', role: 'Siswa', primaryRole: 'siswa', fullName: 'Siswa Sekolah' },
]

for (const target of wanted) {
  const exists = await findEmail(target.username)
  let entry = byUsername.get(target.username)
  let userId = entry?.auth_user_id ?? null

  if (!exists) {
    const password = randomPassword()
    const { data, error } = await admin.rpc('admin_create_account', {
      p_full_name: target.fullName,
      p_username: target.username,
      p_password: password,
      p_role: target.primaryRole,
    })
    if (error) throw new Error(`Buat akun ${target.username}: ${error.message}`)
    userId = data?.user_id ?? null
    console.log(`  + Akun ${target.role} "${target.username}" dibuat.`)
    entry = {
      role: target.role,
      username: target.username,
      email: data?.email,
      password,
      auth_user_id: userId,
      auth_user_created: true,
    }
  } else {
    if (!entry) throw new Error(`Akun "${target.username}" ada di Auth tetapi kredensialnya tidak tercatat.`)
    console.log(`  = Akun ${target.role} "${target.username}" sudah ada, kredensial dipertahankan.`)
  }

  // Rapikan nama tampilan (abaikan bila sudah sama).
  if (userId) {
    const { error } = await admin.rpc('admin_update_account', {
      p_user_id: userId,
      p_full_name: target.fullName,
    })
    if (error && !error.message.includes('NAMA_WAJIB')) {
      console.log(`    (nama tampilan ${target.username} tidak diubah: ${error.message})`)
    }
  }
  await upsertCredential({
    role: target.role,
    username: target.username,
    email: entry.email,
    password: entry.password,
    auth_user_id: userId,
    auth_user_created: entry.auth_user_created ?? false,
  })
}

// SuperAdmin teknis tetap dicatat.
const superAgain = byUsername.get('superadmin')
accounts.unshift({
  role: 'SuperAdmin',
  username: 'superadmin',
  email: superAgain.email,
  password: superAgain.password,
  auth_user_id: superAgain.auth_user_id,
  auth_user_created: superAgain.auth_user_created ?? false,
})

// Verifikasi login semua peran.
console.log('\nVerifikasi login per peran:')
const roleToUsername = { superadmin: 'superadmin', admin: 'admin', operator: 'operator', guru: 'guru', siswa: 'siswa' }
for (const [role, username] of Object.entries(roleToUsername)) {
  const entry = accounts.find((a) => a.username === username)
  try {
    const client = await signIn(username, entry.password)
    const { data: ctx, error } = await client.rpc('current_user_context')
    if (error) throw new Error(error.message)
    const link = ctx?.teacher_id ? ` guru=${ctx.teacher_id.slice(0, 8)}…` : ctx?.student_id ? ` siswa=${ctx.student_id.slice(0, 8)}…` : ''
    console.log(`  OK  ${role.padEnd(10)} username=${username.padEnd(10)} role=${ctx.primary_role}${link}`)
  } catch (e) {
    console.log(`  GAGAL ${role}: ${e instanceof Error ? e.message : String(e)}`)
  }
}

const payload = {
  project_url: env.VITE_SUPABASE_URL,
  school: {
    id: school.id,
    name: 'SMPN 2 Karawang Barat',
    npsn: '20217931',
  },
  updated_at: new Date().toISOString(),
  warning: 'RAHASIA. Jangan commit. Hapus setelah uji coba selesai.',
  accounts,
}
writeFileSync('.test-accounts.local', `${JSON.stringify(payload, null, 2)}\n`, { mode: 0o600 })
console.log('\nKredensial ditulis ke .test-accounts.local (gitignored). Password tidak dicetak.')