#!/usr/bin/env node
/**
 * Sinkronisasi foto dari folder repo (<cohort>/photo-profil/<nisn|nipd>.<ext>)
 * ke Supabase Storage bucket privat `student-photos`, lalu indeks ke tabel
 * `student_photos` supaya muncul di Peserta Didik, Kartu Peserta, dan LJO.
 *
 * Foto di GitHub TIDAK otomatis muncul di aplikasi; aplikasi membaca dari
 * Supabase Storage. Jalankan skrip ini setiap kali menambah foto baru.
 *
 * Pemakaian:
 *   node scripts/sync-photos.mjs                 # semua cohort 2627,2526,2425
 *   node scripts/sync-photos.mjs --cohorts=2627  # cohort tertentu
 *   node scripts/sync-photos.mjs --dry-run       # lihat rencana tanpa upload
 *   node scripts/sync-photos.mjs --limit=5       # uji beberapa file
 *   node scripts/sync-photos.mjs --only=0131531098
 *
 * Kredensial (dibaca dari environment atau .env / .test-accounts.local):
 *   VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY
 *   SUPABASE_ADMIN_EMAIL, SUPABASE_ADMIN_PASSWORD   (akun SuperAdmin/Operator)
 *   atau SUPABASE_SERVICE_ROLE_KEY                  (opsional, bypass RLS)
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, dirname, basename, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')
const BUCKET = 'student-photos'
const DEFAULT_COHORTS = ['2627', '2526', '2425']
const CONCURRENCY = 6

function parseArgs(argv) {
  const args = { cohorts: DEFAULT_COHORTS, dryRun: false, limit: 0, only: null, target: 'prod', clean: false, check: false }
  for (const raw of argv.slice(2)) {
    if (raw === '--dry-run') args.dryRun = true
    else if (raw === '--clean') args.clean = true
    else if (raw === '--check') args.check = true
    else if (raw === '--local') args.target = 'local'
    else if (raw === '--prod') args.target = 'prod'
    else if (raw.startsWith('--cohorts=')) args.cohorts = raw.split('=')[1].split(',').map((s) => s.trim()).filter(Boolean)
    else if (raw.startsWith('--limit=')) args.limit = Number(raw.split('=')[1]) || 0
    else if (raw.startsWith('--only=')) args.only = raw.split('=')[1].trim()
  }
  return args
}

function loadEnvFile(file) {
  const out = {}
  try {
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/)
      if (!m) continue
      let v = m[2].trim()
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1)
      }
      out[m[1]] = v
    }
  } catch {
    /* file tidak ada */
  }
  return out
}

function readAdminFromTestAccounts() {
  try {
    const data = JSON.parse(readFileSync(join(ROOT, '.test-accounts.local'), 'utf8'))
    const admin =
      (data.accounts ?? []).find((a) => a.username === 'admin') ??
      (data.accounts ?? []).find((a) => a.role === 'SuperAdmin')
    if (admin?.email && admin?.password) return { email: admin.email, password: admin.password }
  } catch {
    /* abaikan */
  }
  return null
}

function mimeFor(ext) {
  const e = ext.toLowerCase()
  if (e === '.png') return 'image/png'
  return 'image/jpeg'
}

function collectFiles(cohorts, only) {
  const files = []
  for (const cohort of cohorts) {
    // Struktur baru: files/<cohort>/photo-profil. Fallback ke root lama.
    const candidates = [
      join(ROOT, 'files', cohort, 'photo-profil'),
      join(ROOT, cohort, 'photo-profil'),
    ]
    const dir = candidates.find((p) => {
      try {
        return statSync(p).isDirectory()
      } catch {
        return false
      }
    })
    if (!dir) continue
    let entries = []
    try {
      entries = readdirSync(dir)
    } catch {
      continue
    }
    for (const name of entries) {
      const ext = extname(name)
      if (!['.jpg', '.jpeg', '.png'].includes(ext.toLowerCase())) continue
      let identifier = basename(name, ext)
      // Dukung nama file "NAMA-NIPD.JPG" → pakai NIPD saja.
      const named = identifier.match(/^(.+)-(\d{6,})$/)
      if (named) identifier = named[2]
      if (only && identifier !== only) continue
      const full = join(dir, name)
      if (!statSync(full).isFile()) continue
      files.push({ cohort, identifier, ext: ext.toLowerCase().replace(/^\./, ''), full, name })
    }
  }
  return files
}

async function listAllObjects(client, prefix = '') {
  const out = []
  let offset = 0
  while (true) {
    const { data, error } = await client.storage.from(BUCKET).list(prefix, {
      limit: 100,
      offset,
      sortBy: { column: 'name', order: 'asc' },
    })
    if (error) throw new Error(`list ${prefix}: ${error.message}`)
    if (!data || data.length === 0) break
    for (const item of data) {
      const path = prefix ? `${prefix}/${item.name}` : item.name
      if (!item.id || !item.metadata) {
        out.push(...(await listAllObjects(client, path)))
      } else {
        out.push(path)
      }
    }
    if (data.length < 100) break
    offset += 100
  }
  return out
}

async function cleanBucket(client) {
  const objects = await listAllObjects(client)
  console.log(`Menghapus ${objects.length} objek lama di bucket…`)
  for (let i = 0; i < objects.length; i += 100) {
    const chunk = objects.slice(i, i + 100)
    const { error } = await client.storage.from(BUCKET).remove(chunk)
    if (error) throw new Error(`remove: ${error.message}`)
  }
  const { error: delError } = await client.from('student_photos').delete().not('id', 'is', null)
  if (delError) throw new Error(`delete student_photos: ${delError.message}`)
  console.log('Bucket & indeks dibersihkan.')
}

async function mapPool(items, limit, worker) {
  let index = 0
  const results = []
  async function run() {
    while (true) {
      const current = index++
      if (current >= items.length) return
      results[current] = await worker(items[current], current)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run))
  return results
}

async function main() {
  const args = parseArgs(process.argv)
  const envFile = join(ROOT, args.target === 'local' ? '.env' : '.env.production.local')
  const env = {
    ...loadEnvFile(envFile),
    ...process.env,
  }
  const url = env.VITE_SUPABASE_URL || env.SUPABASE_URL
  const anonKey = env.VITE_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || (!anonKey && !serviceKey)) {
    console.error('VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY belum diisi (.env).')
    process.exit(1)
  }

  const client = createClient(url, serviceKey || anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const usingService = Boolean(serviceKey)

  if (!usingService) {
    const fromEnv =
      env.SUPABASE_ADMIN_EMAIL && env.SUPABASE_ADMIN_PASSWORD
        ? { email: env.SUPABASE_ADMIN_EMAIL, password: env.SUPABASE_ADMIN_PASSWORD }
        : null
    const creds = fromEnv ?? readAdminFromTestAccounts()
    if (!creds) {
      console.error(
        'Kredensial admin tidak ditemukan. Isi SUPABASE_ADMIN_EMAIL & SUPABASE_ADMIN_PASSWORD,\n' +
          'atau SUPABASE_SERVICE_ROLE_KEY, atau sediakan .test-accounts.local.',
      )
      process.exit(1)
    }
    const { error } = await client.auth.signInWithPassword(creds)
    if (error) {
      console.error('Gagal login admin:', error.message)
      process.exit(1)
    }
    console.log(`Login admin: ${creds.email}`)
  } else {
    console.log('Memakai service role key (bypass RLS).')
  }

  if (args.clean) {
    await cleanBucket(client)
  }

  let files = collectFiles(args.cohorts, args.only)
  if (args.limit > 0) files = files.slice(0, args.limit)
  console.log(`Sumber: ${files.length} foto di ${args.cohorts.join(', ')}`)
  if (files.length === 0) return

  if (args.dryRun) {
    for (const f of files.slice(0, 20)) console.log(`  ${f.cohort}/photo-profil/${f.identifier}.${f.ext}`)
    if (files.length > 20) console.log(`  … dan ${files.length - 20} lainnya`)
    console.log('Dry run — tidak ada yang diunggah.')
    return
  }

  // Cache siswa per identitas untuk mengurangi query.
  const studentCache = new Map()
  const stats = { uploaded: 0, indexed: 0, missing: 0, failed: 0, skipped: 0 }
  const failures = []
  const missing = []

  async function findStudent(identifier) {
    if (studentCache.has(identifier)) return studentCache.get(identifier)
    const { data, error } = await client
      .from('students')
      .select('id,school_id,nisn,nisd')
      .or(`nisn.eq.${identifier},nisd.eq.${identifier}`)
      .limit(1)
    const row = !error && data?.[0] ? data[0] : null
    studentCache.set(identifier, row)
    return row
  }

  await mapPool(files, CONCURRENCY, async (file, i) => {
    const label = `${file.cohort}/photo-profil/${file.identifier}.${file.ext}`
    try {
      const student = await findStudent(file.identifier)
      if (!student) {
        stats.missing++
        missing.push(`${file.cohort}/${file.identifier}`)
        return
      }
      if (args.check) {
        stats.indexed++
        return
      }
      const bytes = readFileSync(file.full)
      if (bytes.length > 2097152) {
        stats.skipped++
        failures.push(`${label}: > 2 MB`)
        return
      }
      const { error: uploadError } = await client.storage
        .from(BUCKET)
        .upload(label, bytes, { upsert: true, contentType: mimeFor(file.ext) })
      if (uploadError) throw new Error(`upload: ${uploadError.message}`)

      if (usingService) {
        // Service role tidak punya auth.uid(); tulis langsung (bypass RLS).
        const { error: saveError } = await client.from('student_photos').upsert(
          {
            school_id: student.school_id,
            student_id: student.id,
            photo_type: 'profile',
            storage_path: label,
            mime_type: mimeFor(file.ext),
            size_bytes: bytes.length,
          },
          { onConflict: 'student_id,photo_type' },
        )
        if (saveError) throw new Error(`index: ${saveError.message}`)
      } else {
        const { error: saveError } = await client.rpc('save_student_photo', {
          p_student_id: student.id,
          p_photo_type: 'profile',
          p_storage_path: label,
          p_mime_type: mimeFor(file.ext),
          p_size_bytes: bytes.length,
        })
        if (saveError) throw new Error(`index: ${saveError.message}`)
      }
      stats.uploaded++
      stats.indexed++
    } catch (e) {
      stats.failed++
      failures.push(`${label}: ${e instanceof Error ? e.message : String(e)}`)
    }
    if ((i + 1) % 50 === 0 || i + 1 === files.length) {
      console.log(`  … ${i + 1}/${files.length} (upload ${stats.uploaded}, gagal ${stats.failed})`)
    }
  })

  console.log('\n=== Ringkasan ===')
  console.log(`  Terunggah & terindeks : ${stats.uploaded}`)
  console.log(`  Siswa tidak ditemukan: ${stats.missing}`)
  console.log(`  Dilewati (>1 MB)      : ${stats.skipped}`)
  console.log(`  Gagal                 : ${stats.failed}`)
  if (failures.length) {
    console.log('\nContoh kegagalan (maks 15):')
    for (const f of failures.slice(0, 15)) console.log(`  - ${f}`)
  }
  if (missing.length) {
    console.log('\nSiswa tidak ditemukan (maks 30):')
    for (const m of missing.slice(0, 30)) console.log(`  - ${m}`)
  }
  if (stats.failed > 0) process.exitCode = 1
}

main().catch((e) => {
  console.error('Fatal:', e)
  process.exit(1)
})
