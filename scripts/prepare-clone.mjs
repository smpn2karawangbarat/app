#!/usr/bin/env node
/**
 * prepare-clone.mjs — membuat salinan instalasi yang aman untuk sekolah lain.
 *
 * Mode:
 *   node scripts/prepare-clone.mjs --out <dir>   Salin instalasi bersih
 *   node scripts/prepare-clone.mjs --check <dir> Periksa salinan dari data terlarang
 *
 * Default keluaran: ../sim-sekolah-clone
 *
 * Prinsip:
 *   - Hanya kode, skema, template, dan dokumentasi generik yang disalin.
 *   - Data pribadi, hasil riset internal, .env, dan artefak build TIDAK disalin.
 *   - Isi salinan dipindai untuk token identitas sekolah percontohan.
 */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DEFAULT_OUT = path.resolve(ROOT, '..', 'sim-sekolah-clone')

/** Direktori/berkas yang boleh disalin (relatif terhadap root). */
const COPY_DIRS = ['src', 'supabase', 'scripts']
const COPY_FILES = [
  'package.json',
  'package-lock.json',
  'index.html',
  'tsconfig.json',
  'vite.config.ts',
  'tailwind.config.js',
  'postcss.config.js',
  '.gitignore',
  '.gitattributes',
  '.env.example',
  'IMPORT_GUIDE.md',
  'CHANGELOG.md',
  'docs/INSTALL.md',
]

/** Nama yang selalu dilewati saat menyalin. */
const SKIP_DIR_NAMES = new Set(['node_modules', 'dist', '.git', '.temp', '.branches', 'riset'])
const SKIP_FILE_NAMES = new Set(['.env', '.env.local', 'tsconfig.tsbuildinfo', 'hasil_dapodik.md'])
const SKIP_FILE_EXT = new Set(['.log'])

/** Berkas yang memuat daftar token (bukan data), jadi tidak ikut dipindai. */
const SKIP_SCAN = new Set(['scripts/prepare-clone.mjs'])

/** Token identitas sekolah percontohan yang tidak boleh terbawa. */
const FORBIDDEN = [
  { label: 'NPSN sekolah percontohan', test: (t) => t.includes('20217931') },
  { label: 'nama sekolah percontohan', test: (t) => /smpn\s*2\b/i.test(t) },
  { label: 'nama guru pada data sumber', test: (t) => /hani\s+patunnisa/i.test(t) },
]

const TEXT_EXT = new Set([
  '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json', '.md', '.sql',
  '.html', '.css', '.txt', '.yml', '.yaml', '.example', '.gitignore', '.gitattributes',
])

function usage() {
  console.log(`Penggunaan:
  node scripts/prepare-clone.mjs --out <direktori>    Buat salinan bersih
  node scripts/prepare-clone.mjs --check <direktori>  Periksa salinan
  node scripts/prepare-clone.mjs --out <dir> --force  Timpa tujuan yang ada
`)
}

function parseArgs(argv) {
  const args = { mode: 'out', target: null, force: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--out') args.target = argv[++i] ?? null
    else if (a === '--check') {
      args.mode = 'check'
      args.target = argv[++i] ?? null
    } else if (a === '--force') args.force = true
    else if (a === '-h' || a === '--help') {
      usage()
      process.exit(0)
    } else {
      console.error(`Argumen tidak dikenal: ${a}`)
      usage()
      process.exit(2)
    }
  }
  return args
}

function isInside(child, parent) {
  const rel = path.relative(parent, child)
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

async function exists(p) {
  try {
    await fs.access(p)
    return true
  } catch {
    return false
  }
}

async function copyEntry(rel, targetRoot) {
  const src = path.join(ROOT, rel)
  const dest = path.join(targetRoot, rel)
  const st = await fs.lstat(src)

  if (st.isDirectory()) {
    const entries = await fs.readdir(src, { withFileTypes: true })
    for (const entry of entries) {
      if (entry.isDirectory() && SKIP_DIR_NAMES.has(entry.name)) continue
      if (entry.isFile() && (SKIP_FILE_NAMES.has(entry.name) || SKIP_FILE_EXT.has(path.extname(entry.name)))) {
        continue
      }
      await copyEntry(path.join(rel, entry.name), targetRoot)
    }
    await fs.mkdir(dest, { recursive: true })
    return
  }

  if (!st.isFile()) return
  await fs.mkdir(path.dirname(dest), { recursive: true })
  await fs.copyFile(src, dest)
}

async function listFiles(dir) {
  const out = []
  const entries = await fs.readdir(dir, { withFileTypes: true })
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name === '.git') continue
      out.push(...(await listFiles(full)))
    } else if (entry.isFile()) {
      out.push(full)
    }
  }
  return out
}

function isProbablyText(buffer) {
  const sample = buffer.subarray(0, 4096)
  return !sample.includes(0)
}

async function scan(dir) {
  const findings = []
  if (!(await exists(dir))) {
    return { findings, scanned: 0, missing: true }
  }
  const files = await listFiles(dir)
  let scanned = 0
  for (const file of files) {
    const rel = path.relative(dir, file).split(path.sep).join('/')
    if (SKIP_SCAN.has(rel)) continue
    const ext = path.extname(file).toLowerCase()
    if (!TEXT_EXT.has(ext) && !['.gitignore', '.gitattributes'].includes(ext) && !path.basename(file).startsWith('.env')) {
      continue
    }
    let buffer
    try {
      const st = await fs.stat(file)
      if (st.size > 5 * 1024 * 1024) continue
      buffer = await fs.readFile(file)
    } catch {
      continue
    }
    if (!isProbablyText(buffer)) continue
    scanned++
    const text = buffer.toString('utf8')
    for (const token of FORBIDDEN) {
      if (token.test(text)) {
        const lines = text.split(/\r?\n/)
        const lineNo = lines.findIndex((l) => token.test(l)) + 1
        findings.push({ file: rel, line: lineNo, label: token.label })
      }
    }
  }
  return { findings, scanned, missing: false }
}

const FORBIDDEN_PATHS = [
  '.env',
  '.env.local',
  'node_modules',
  'dist',
  'docs/hasil_dapodik.md',
  'docs/riset',
  'supabase/.temp',
  'supabase/.branches',
]

async function checkTarget(dir) {
  const foundPaths = []
  for (const rel of FORBIDDEN_PATHS) {
    if (await exists(path.join(dir, rel))) foundPaths.push(rel)
  }
  const { findings, scanned, missing } = await scan(dir)
  return { foundPaths, findings, scanned, missing }
}

function printCheck(result) {
  if (result.missing) {
    console.error(`Folder tidak ditemukan: ${result.target}`)
    return false
  }
  let ok = true
  if (result.foundPaths.length) {
    ok = false
    console.error('Berkas/folder terlarang ditemukan:')
    for (const p of result.foundPaths) console.error(`  - ${p}`)
  } else {
    console.log('  OK  Tidak ada berkas/folder terlarang (.env, data sumber, riset, artefak build).')
  }

  if (result.findings.length) {
    ok = false
    console.error('Token identitas sekolah percontohan ditemukan:')
    for (const f of result.findings) {
      console.error(`  - ${f.file}:${f.line} — ${f.label}`)
    }
  } else {
    console.log(`  OK  ${result.scanned} berkas teks dipindai; tidak ada token terlarang.`)
  }
  return ok
}

async function prepare(target, force) {
  const resolved = path.resolve(target)
  if (resolved === ROOT || isInside(resolved, ROOT)) {
    console.error('Tujuan tidak boleh berada di dalam folder sumber. Pilih folder lain.')
    process.exit(1)
  }
  if (resolved === path.parse(resolved).root) {
    console.error('Tujuan tidak boleh root filesystem.')
    process.exit(1)
  }

  if (await exists(resolved)) {
    const entries = await fs.readdir(resolved)
    if (entries.length > 0 && !force) {
      console.error(`Tujuan sudah ada dan tidak kosong: ${resolved}`)
      console.error('Gunakan folder baru, kosongkan manual, atau tambahkan --force.')
      process.exit(1)
    }
    if (force) {
      console.log(`Menghapus tujuan lama (--force): ${resolved}`)
      await fs.rm(resolved, { recursive: true, force: true })
    }
  }

  await fs.mkdir(resolved, { recursive: true })

  for (const dir of COPY_DIRS) {
    if (!(await exists(path.join(ROOT, dir)))) {
      console.warn(`  Lewati (tidak ada): ${dir}`)
      continue
    }
    console.log(`  Salin  ${dir}/`)
    await copyEntry(dir, resolved)
  }

  for (const file of COPY_FILES) {
    if (!(await exists(path.join(ROOT, file)))) {
      console.warn(`  Lewati (tidak ada): ${file}`)
      continue
    }
    console.log(`  Salin  ${file}`)
    await copyEntry(file, resolved)
  }

  // README khusus clone: hindari tautan ke dokumen internal yang tidak disalin.
  const readme = `# SIM Sekolah — Instalasi Sekolah Baru

Ini adalah **salinan bersih** dari aplikasi SIM Sekolah. Salinan ini tidak memuat
data pribadi, hasil riset internal, kunci rahasia, atau data sekolah percontohan.

## Langkah Pemasangan

1. Baca \`CLONE-INFO.md\` dan \`docs/INSTALL.md\`.
2. Salin \`.env.example\` menjadi \`.env\`, lalu isi kredensial Supabase **proyek baru**.
3. Terapkan migrasi:
   - Lokal: \`supabase start\` (data demo fiktif), atau
   - Produksi: \`supabase link --project-ref <ref-baru>\` lalu \`supabase db push\`.
4. \`npm install\` lalu \`npm run dev\` (lokal) atau \`npm run build\` (produksi).
5. Buat akun SuperAdmin/Operator pertama sebelum menyerahkan sistem.

> Jangan menjalankan \`supabase/seed.sql\` di produksi. Seed hanya untuk pengembangan.

Panduan import: \`IMPORT_GUIDE.md\`.
Riwayat versi: \`CHANGELOG.md\`.
`
  await fs.writeFile(path.join(resolved, 'README.md'), readme, 'utf8')

  const info = `# CLONE INFO

Folder ini dibuat oleh \`scripts/prepare-clone.mjs\`.

## Yang disertakan
- Kode frontend (\`src/\`), skema database (\`supabase/migrations/\`), dan seed demo fiktif.
- Skrip uji (\`scripts/test-e2e.mjs\`) dan sanitasi clone.
- Dokumentasi generik: \`README.md\`, \`docs/INSTALL.md\`, \`IMPORT_GUIDE.md\`, \`CHANGELOG.md\`.
- \`.env.example\` dengan sekolah demo \`00000000\`.

## Yang TIDAK disertakan
- \`.env\`, kunci Supabase, password, dan token.
- \`docs/hasil_dapodik.md\`, \`docs/riset/\`, dan dokumen audit internal.
- \`node_modules/\`, \`dist/\`, cache Supabase, dan riwayat Git.
- Data tabel apa pun dari instalasi lama.

## Checklist sekolah baru
- [ ] Buat proyek Supabase baru; jangan menyalin database lama.
- [ ] Isi \`.env\` dengan URL + anon key proyek baru.
- [ ] Ganti \`VITE_SCHOOL_NAME\` dan \`VITE_SCHOOL_NPSN\`.
- [ ] Terapkan migrasi; jangan jalankan seed di produksi.
- [ ] Buat akun SuperAdmin/Operator pertama.
- [ ] Verifikasi RLS di halaman Sistem > Keamanan & RLS.
- [ ] Import profil sekolah, tahun/semester, guru, siswa, rombel, anggota rombel, mapel, pembelajaran.
- [ ] Uji login tiap peran dan batas aksesnya.

Dibuat: ${new Date().toISOString()}
`
  await fs.writeFile(path.join(resolved, 'CLONE-INFO.md'), info, 'utf8')

  console.log('')
  console.log(`Salinan dibuat: ${resolved}`)
  const result = await checkTarget(resolved)
  result.target = resolved
  const ok = printCheck(result)
  if (!ok) {
    console.error('\nSalinan GAGAL diverifikasi. Perbaiki sumber lalu jalankan ulang.')
    process.exit(1)
  }
  console.log('\nSalinan bersih siap dipasang. Lihat CLONE-INFO.md dan docs/INSTALL.md.')
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const target = path.resolve(args.target ?? DEFAULT_OUT)

  if (args.mode === 'check') {
    console.log(`Memeriksa salinan: ${target}`)
    const result = await checkTarget(target)
    result.target = target
    if (result.missing) {
      console.error('Folder salinan tidak ditemukan. Jalankan `npm run clone:prepare` lebih dulu.')
      process.exit(1)
    }
    const ok = printCheck(result)
    if (!ok) process.exit(1)
    console.log('\nSalinan bersih: tidak ada data terlarang.')
    return
  }

  console.log(`Membuat salinan bersih dari ${ROOT}`)
  await prepare(target, args.force)
}

main().catch((err) => {
  console.error('FATAL:', err instanceof Error ? err.message : err)
  process.exit(1)
})
