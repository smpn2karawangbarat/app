import { useEffect, useMemo, useState } from 'react'
import * as XLSX from 'xlsx'
import Papa from 'papaparse'
import { ArrowDown, ArrowUp, ArrowUpDown, Download, Mail, Search, Trash2, Upload } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { usePeriod } from '../context/PeriodContext'
import { fetchAllRows } from '../lib/fetch-all'
import { PageHeader, Spinner, Alert, EmptyState, Badge } from '../components/ui'
import { Modal } from '../components/Modal'
import { Pagination, usePagination } from '../components/Pagination'
import { TableExportToolbar } from '../components/TableExportToolbar'
import TeacherEmailSection from '../components/TeacherEmailSection'

interface StudentRow {
  id: string
  full_name: string
  nisd: string
  nisn: string | null
  user_id: string | null
}

interface EmailRow {
  id: string
  student_id: string
  email: string
  is_active: boolean
}

interface MembershipRow {
  student_id: string
  academic_year_id: string
  is_active: boolean
  classroom: { id: string; name: string } | null
}

type SortKey = 'name' | 'kelas'

interface ImportRow {
  nisd: string
  nisn: string
  name: string
  classCode: string
  email: string
}

interface CheckResult {
  status: 'valid' | 'warning' | 'error'
  message: string
}

function norm(v: unknown) {
  return String(v ?? '').replace(/\s+/g, ' ').trim()
}

function nameTokens(name: string): string[] {
  return norm(name)
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
}

/** Validasi email belajar: domain wajib @smp.belajar.id + kecocokan nama. */
export function checkLearningEmail(emailRaw: string, studentName: string): CheckResult {
  const email = norm(emailRaw).toLowerCase()
  if (!email || email === '-' || email === '—') {
    return { status: 'error', message: 'Email kosong / strip — dilewati' }
  }
  if (!/^[a-z0-9._%+-]+@smp\.belajar\.id$/.test(email)) {
    return { status: 'error', message: 'Domain harus @smp.belajar.id' }
  }

  const local = email.split('@')[0]
  const flat = local.replace(/[^a-z]/g, '')
  const tokens = nameTokens(studentName)
  if (tokens.length === 0) {
    return { status: 'error', message: 'Nama siswa kosong' }
  }

  const significant = tokens.filter((t) => t.length >= 3)
  if (significant.length === 0) {
    const short = tokens.find((t) => t.length > 0)
    if (!short || !flat.includes(short)) {
      return { status: 'error', message: 'Email tidak cocok dengan nama siswa' }
    }
    return { status: 'valid', message: 'Sesuai nama & domain' }
  }

  const matched = significant.filter((t) => flat.includes(t.slice(0, 3))).length
  if (matched === 0) {
    return { status: 'error', message: 'Email tidak cocok dengan nama siswa' }
  }
  if (matched === 1 && significant.length > 1) {
    return {
      status: 'warning',
      message: 'Satu nama cocok (mungkin nama tengah/inisial); tetap diimpor',
    }
  }

  return { status: 'valid', message: 'Sesuai nama & domain' }
}

function parseMatrix(matrix: unknown[][]): ImportRow[] {
  if (matrix.length === 0) return []
  const headerIndex = matrix.findIndex((row) =>
    row.some((c) => norm(c).toLowerCase().includes('email')),
  )
  const header = (matrix[headerIndex >= 0 ? headerIndex : 0] ?? []).map((c) =>
    norm(c).toLowerCase(),
  )
  const find = (aliases: string[]) =>
    header.findIndex((h) => aliases.some((a) => h === a || h.includes(a)))
  const iNisd = find(['nipd', 'nisd', 'nomor induk'])
  const iNisn = find(['nisn'])
  const iName = find(['nama'])
  const iClass = find(['kls', 'kelas', 'rombel'])
  const iEmail = find(['email belajar', 'email_belajar', 'email', 'e-mail'])
  const start = (headerIndex >= 0 ? headerIndex : 0) + 1
  const rows: ImportRow[] = []
  for (let r = start; r < matrix.length; r++) {
    const row = matrix[r] ?? []
    const nisd = iNisd >= 0 ? norm(row[iNisd]) : ''
    const nisn = iNisn >= 0 ? norm(row[iNisn]) : ''
    const name = iName >= 0 ? norm(row[iName]) : ''
    const classCode = iClass >= 0 ? norm(row[iClass]) : ''
    const email = iEmail >= 0 ? norm(row[iEmail]).toLowerCase() : ''
    if (!email && !nisd && !nisn && !name) continue
    rows.push({ nisd, nisn, name, classCode, email })
  }
  return rows
}

async function parseFile(file: File): Promise<ImportRow[]> {
  const name = file.name.toLowerCase()
  if (name.endsWith('.csv') || name.endsWith('.txt')) {
    const text = await file.text()
    const parsed = Papa.parse<string[]>(text, { header: false, skipEmptyLines: 'greedy' })
    return parseMatrix((parsed.data ?? []) as unknown[][])
  }
  const buffer = await file.arrayBuffer()
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true })
  const sheet = wb.Sheets[wb.SheetNames[0]]
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: false,
    defval: '',
    blankrows: false,
  }) as unknown[][]
  return parseMatrix(matrix)
}

export default function EmailBelajarPage() {
  const { school, selectedAcademicYearId, selectedAcademicYear, selectedSemester } = usePeriod()
  const [mode, setMode] = useState<'siswa' | 'guru'>('siswa')
  const [students, setStudents] = useState<StudentRow[]>([])
  const [emails, setEmails] = useState<EmailRow[]>([])
  const [memberships, setMemberships] = useState<MembershipRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<'all' | 'has' | 'empty'>('all')
  const [classFilter, setClassFilter] = useState('all')
  const [tingkatFilter, setTingkatFilter] = useState('all')
  const [sortKey, setSortKey] = useState<SortKey>('name')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [showImport, setShowImport] = useState(false)
  const [importRows, setImportRows] = useState<ImportRow[]>([])
  const [importFileName, setImportFileName] = useState('')
  const [importBusy, setImportBusy] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)
  const [importResult, setImportResult] = useState<{
    created: number
    updated: number
    warnings: number
    errors: number
    total: number
    rejected: number
  } | null>(null)

  const emailByStudent = useMemo(() => {
    const map = new Map<string, EmailRow>()
    for (const e of emails) map.set(e.student_id, e)
    return map
  }, [emails])

  const classByStudent = useMemo(() => {
    const map = new Map<string, string>()
    const preferred = new Map<string, string>()
    for (const m of memberships) {
      if (!m.classroom?.name) continue
      if (selectedAcademicYearId && m.academic_year_id === selectedAcademicYearId) {
        if (!preferred.has(m.student_id)) preferred.set(m.student_id, m.classroom.name)
      } else if (!map.has(m.student_id)) {
        map.set(m.student_id, m.classroom.name)
      }
    }
    for (const [id, name] of preferred) map.set(id, name)
    return map
  }, [memberships, selectedAcademicYearId])

  const classOptions = useMemo(() => {
    const names = new Set<string>()
    for (const m of memberships) {
      if (!m.classroom?.name) continue
      if (selectedAcademicYearId && m.academic_year_id !== selectedAcademicYearId) continue
      names.add(m.classroom.name)
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'id'))
  }, [memberships, selectedAcademicYearId])

  function toggleSort(key: SortKey) {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    else {
      setSortKey(key)
      setSortDir('asc')
    }
  }

  function SortIcon({ column }: { column: SortKey }) {
    if (sortKey !== column) return <ArrowUpDown className="ml-1 inline h-3.5 w-3.5 text-slate-400" />
    return sortDir === 'asc' ? (
      <ArrowUp className="ml-1 inline h-3.5 w-3.5 text-brand-600" />
    ) : (
      <ArrowDown className="ml-1 inline h-3.5 w-3.5 text-brand-600" />
    )
  }

  const byNisd = useMemo(() => {
    const map = new Map<string, StudentRow>()
    for (const s of students) map.set(s.nisd.trim(), s)
    return map
  }, [students])

  const byNisn = useMemo(() => {
    const map = new Map<string, StudentRow>()
    for (const s of students) {
      if (s.nisn) map.set(s.nisn.trim(), s)
    }
    return map
  }, [students])

  const emailOwners = useMemo(() => {
    const map = new Map<string, string>()
    for (const e of emails) map.set(e.email.toLowerCase(), e.student_id)
    return map
  }, [emails])

  const previewRows = useMemo(() => {
    const seen = new Set<string>()
    return importRows.map((row, idx) => {
      const student =
        (row.nisd && byNisd.get(row.nisd)) ||
        (row.nisn && byNisn.get(row.nisn)) ||
        null
      const base = { ...row, rowNo: idx + 1 }
      if (!student) {
        return { ...base, status: 'error' as const, message: 'NIPD/NISN tidak ditemukan' }
      }
      const nameWarning =
        Boolean(row.name) &&
        nameTokens(row.name).join(' ') !== nameTokens(student.full_name).join(' ')
      const check = checkLearningEmail(row.email, student.full_name)
      if (check.status === 'error') {
        return { ...base, status: 'error' as const, message: check.message }
      }
      const key = row.email.toLowerCase()
      if (seen.has(key)) {
        return { ...base, status: 'error' as const, message: 'Email duplikat di file' }
      }
      seen.add(key)
      const owner = emailOwners.get(key)
      if (owner && owner !== student.id) {
        return {
          ...base,
          status: 'error' as const,
          message: 'Email sudah dipakai siswa lain',
        }
      }
      if (nameWarning) {
        return {
          ...base,
          status: 'warning' as const,
          message: 'Nama file berbeda dengan data siswa (tetap diimpor)',
        }
      }
      return { ...base, status: check.status, message: check.message }
    })
  }, [importRows, byNisd, byNisn, emailOwners])

  const previewCounts = useMemo(
    () => ({
      valid: previewRows.filter((r) => r.status === 'valid').length,
      warning: previewRows.filter((r) => r.status === 'warning').length,
      error: previewRows.filter((r) => r.status === 'error').length,
    }),
    [previewRows],
  )

  const importableRows = useMemo(
    () => previewRows.filter((r) => r.status !== 'error'),
    [previewRows],
  )

  async function load() {
    setLoading(true)
    setError(null)
    try {
      const [studentRows, emailRows, membershipRows] = await Promise.all([
        fetchAllRows<StudentRow>(
          'students',
          'id,full_name,nisd,nisn,user_id',
          { orderBy: { column: 'full_name' } },
        ),
        fetchAllRows<EmailRow>(
          'student_learning_emails',
          'id,student_id,email,is_active',
          { orderBy: { column: 'email' } },
        ),
        fetchAllRows<MembershipRow>(
          'class_memberships',
          'student_id,academic_year_id,is_active,classroom:classrooms(id,name)',
          { filter: (q) => q.eq('is_active', true) },
        ),
      ])
      setStudents(studentRows)
      setEmails(emailRows)
      setMemberships(membershipRows)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const out = students.filter((s) => {
      const email = emailByStudent.get(s.id)
      const kelas = classByStudent.get(s.id) ?? ''
      if (filter === 'has' && !email) return false
      if (filter === 'empty' && email) return false
      if (tingkatFilter !== 'all' && !kelas.startsWith(`${tingkatFilter}.`)) return false
      if (classFilter === '__none__' && kelas) return false
      if (classFilter !== 'all' && classFilter !== '__none__' && kelas !== classFilter) return false
      if (!q) return true
      return (
        s.full_name.toLowerCase().includes(q) ||
        s.nisd.toLowerCase().includes(q) ||
        (s.nisn ?? '').toLowerCase().includes(q) ||
        kelas.toLowerCase().includes(q) ||
        (email?.email ?? '').toLowerCase().includes(q)
      )
    })
    out.sort((a, b) => {
      const av = sortKey === 'name' ? a.full_name : classByStudent.get(a.id) ?? ''
      const bv = sortKey === 'name' ? b.full_name : classByStudent.get(b.id) ?? ''
      const cmp = av.localeCompare(bv, 'id', { numeric: true, sensitivity: 'base' })
      return sortDir === 'asc' ? cmp : -cmp
    })
    return out
  }, [students, query, filter, classFilter, tingkatFilter, sortKey, sortDir, emailByStudent, classByStudent])

  const pagination = usePagination(filtered.length, 25)
  useEffect(() => {
    pagination.setPage(1)
  }, [query, filter, classFilter, tingkatFilter, sortKey, sortDir, pagination.setPage])

  const withEmail = students.filter((s) => emailByStudent.has(s.id)).length
  const linkedAccounts = students.filter((s) => s.user_id).length
  const exportRows = filtered.map((s, i) => [
    i + 1,
    s.full_name,
    s.nisd,
    s.nisn ?? '—',
    classByStudent.get(s.id) ?? '—',
    emailByStudent.get(s.id)?.email ?? '—',
    s.user_id ? 'Aktif' : 'Belum',
  ])

  function downloadTemplate() {
    const ws = XLSX.utils.aoa_to_sheet([
      ['No', 'NIPD', 'NAMA', 'KLS', 'EMAIL_BELAJAR'],
      ['1', '2400000001', 'Nama Siswa Contoh', '7.A', 'nama.siswa2173@smp.belajar.id'],
    ])
    ws['!cols'] = [{ wch: 5 }, { wch: 16 }, { wch: 32 }, { wch: 10 }, { wch: 36 }]
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Email Belajar')
    XLSX.writeFile(wb, 'template-import-email-belajar.xlsx')
  }

  async function onFile(file: File | null) {
    setImportError(null)
    setImportResult(null)
    setImportRows([])
    setImportFileName(file?.name ?? '')
    if (!file) return
    try {
      const rows = await parseFile(file)
      if (rows.length === 0) {
        setImportError('Tidak ada baris email yang dapat dibaca. Pastikan ada kolom Email.')
        return
      }
      setImportRows(rows)
    } catch (e) {
      setImportError(e instanceof Error ? e.message : String(e))
    }
  }

  async function submitImport() {
    if (importableRows.length === 0) {
      setImportError('Tidak ada baris valid untuk diimpor. Periksa pratinjau validasi.')
      return
    }
    setImportBusy(true)
    setImportError(null)
    setImportResult(null)
    let created = 0
    let updated = 0
    let warnings = 0
    let errors = 0
    try {
      const chunkSize = 200
      for (let i = 0; i < importableRows.length; i += chunkSize) {
        const chunk = importableRows.slice(i, i + chunkSize).map((r) => ({
          nisd: r.nisd,
          nisn: r.nisn,
          name: r.name,
          email: r.email,
        }))
        const { data, error: err } = await supabase.rpc('admin_import_learning_emails', {
          p_rows: chunk,
        })
        if (err) throw new Error(err.message)
        const res = data as {
          created: number
          updated: number
          warnings?: number
          errors: number
        }
        created += res.created
        updated += res.updated
        warnings += res.warnings ?? 0
        errors += res.errors
      }
      setImportResult({
        created,
        updated,
        warnings,
        errors,
        total: previewRows.length,
        rejected: previewCounts.error,
      })
      await load()
    } catch (e) {
      setImportError(e instanceof Error ? e.message : String(e))
    } finally {
      setImportBusy(false)
    }
  }

  async function removeEmail(row: EmailRow) {
    if (!window.confirm(`Hapus email belajar ${row.email}? Identitas login email ini juga dilepas.`)) return
    const { error: err } = await supabase.from('student_learning_emails').delete().eq('id', row.id)
    if (err) setError(err.message)
    else {
      setNotice(`Email ${row.email} dihapus.`)
      await load()
    }
  }

  return (
    <div>
      <PageHeader
        title={mode === 'siswa' ? 'Email Belajar Siswa' : 'Email Belajar Guru'}
        description={
          mode === 'siswa'
            ? 'Email belajar alternatif login siswa. Format import: No, NIPD, NAMA, KLS, EMAIL_BELAJAR. Wajib domain @smp.belajar.id; baris kosong/strip/format salah dilewati; email dicek terhadap NIPD & nama agar tidak tertukar.'
            : 'Email belajar guru untuk login selain username/NIP. Domain @guru.smp.belajar.id atau @admin.smp.belajar.id. Data guru diambil dari daftar Guru/PTK.'
        }
        actions={
          mode === 'siswa' ? (
          <div className="flex flex-wrap items-center gap-2">
            <TableExportToolbar
              title="Email Belajar"
              subtitle={`${school?.name ?? ''} · ${selectedAcademicYear?.code ?? ''} ${
                selectedSemester?.name ?? ''
              }`}
              columns={['No', 'Nama', 'NIPD', 'NISN', 'Kelas', 'Email Belajar', 'Akun']}
              rows={exportRows}
              disabled={filtered.length === 0}
            />
            <button className="btn-secondary" onClick={downloadTemplate}>
              <Download className="h-4 w-4" /> Template
            </button>
            <button className="btn-primary" onClick={() => setShowImport(true)}>
              <Upload className="h-4 w-4" /> Import Email
            </button>
          </div>
          ) : undefined
        }
      />

      <div className="mb-4 flex w-fit items-center gap-1 rounded-lg border border-slate-200 bg-white p-1">
        <button
          type="button"
          onClick={() => setMode('siswa')}
          className={
            mode === 'siswa'
              ? 'rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white'
              : 'rounded-md px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100'
          }
        >
          Siswa
        </button>
        <button
          type="button"
          onClick={() => setMode('guru')}
          className={
            mode === 'guru'
              ? 'rounded-md bg-brand-600 px-3 py-1.5 text-sm font-medium text-white'
              : 'rounded-md px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100'
          }
        >
          Guru
        </button>
      </div>

      {mode === 'guru' && <TeacherEmailSection />}

      {mode === 'siswa' && (
      <>
      <div className="mb-4 space-y-2">
        {notice && <Alert tone="success">{notice}</Alert>}
        {error && <Alert tone="error" title="Gagal">{error}</Alert>}
      </div>

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="card card-pad">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Total siswa</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{students.length}</div>
        </div>
        <div className="card card-pad">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Sudah punya email</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{withEmail}</div>
        </div>
        <div className="card card-pad">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Sudah punya akun</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{linkedAccounts}</div>
          <div className="text-[11px] text-slate-400">email aktif sebagai login setelah akun ada</div>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            className="input pl-9"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nama / NIPD / NISN / email…"
          />
        </div>
        <select
          className="input max-w-[200px]"
          value={filter}
          onChange={(e) => setFilter(e.target.value as typeof filter)}
          aria-label="Filter email"
        >
          <option value="all">Semua siswa</option>
          <option value="has">Sudah punya email</option>
          <option value="empty">Belum punya email</option>
        </select>
        <select
          className="input max-w-[160px]"
          value={tingkatFilter}
          onChange={(e) => { setTingkatFilter(e.target.value); setClassFilter('all') }}
          aria-label="Filter tingkat"
        >
          <option value="all">Semua tingkat</option>
          <option value="7">Tingkat 7</option>
          <option value="8">Tingkat 8</option>
          <option value="9">Tingkat 9</option>
        </select>
        <select
          className="input max-w-[180px]"
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
          aria-label="Filter kelas"
        >
          <option value="all">Semua kelas</option>
          {classOptions.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
          <option value="__none__">Tanpa kelas</option>
        </select>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Spinner /> Memuat email belajar…
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={<Mail className="h-5 w-5" />} title="Tidak ada data" description="Import email belajar atau ubah filter." />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100">
              <thead className="bg-slate-50">
                <tr>
                  <th className="th">No</th>
                  <th className="th">
                    <button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('name')}>
                      Nama <SortIcon column="name" />
                    </button>
                  </th>
                  <th className="th">NIPD</th>
                  <th className="th">NISN</th>
                  <th className="th">
                    <button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('kelas')}>
                      Kelas <SortIcon column="kelas" />
                    </button>
                  </th>
                  <th className="th">Email Belajar</th>
                  <th className="th">Akun</th>
                  <th className="th text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagination.slice(filtered).map((s, idx) => {
                  const email = emailByStudent.get(s.id)
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/60">
                      <td className="td text-slate-500">{(pagination.page - 1) * pagination.pageSize + idx + 1}</td>
                      <td className="td font-medium text-slate-800">{s.full_name}</td>
                      <td className="td font-mono text-xs">{s.nisd}</td>
                      <td className="td font-mono text-xs">{s.nisn || '—'}</td>
                      <td className="td">
                        {classByStudent.get(s.id) ? (
                          <Badge tone="blue">{classByStudent.get(s.id)}</Badge>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="td">
                        {email ? (
                          <span className="inline-flex items-center gap-1 font-mono text-xs text-brand-700">
                            <Mail className="h-3.5 w-3.5" /> {email.email}
                          </span>
                        ) : (
                          <Badge tone="amber">Belum ada</Badge>
                        )}
                      </td>
                      <td className="td">
                        {s.user_id ? <Badge tone="green">Aktif</Badge> : <Badge tone="slate">Belum</Badge>}
                      </td>
                      <td className="td text-right">
                        {email && (
                          <button
                            type="button"
                            className="text-xs text-red-600 hover:underline"
                            onClick={() => void removeEmail(email)}
                          >
                            <Trash2 className="inline h-3.5 w-3.5" /> Hapus
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <Pagination
            page={pagination.page}
            pageSize={pagination.pageSize}
            total={filtered.length}
            onPageChange={pagination.setPage}
            onPageSizeChange={pagination.setPageSize}
            itemLabel="siswa"
          />
        </div>
      )}

      {showImport && (
        <Modal
          title="Import Email Belajar"
          description="Format: No, NIPD, NAMA, KLS, EMAIL_BELAJAR. Wajib @smp.belajar.id. Baris kosong/strip/format salah dan email yang tidak cocok nama/NIPD dilewati."
          onClose={() => setShowImport(false)}
          size="xl"
        >
          <div className="space-y-3">
            {importError && <Alert tone="error">{importError}</Alert>}
            {importResult && (
              <Alert tone="success" title="Import selesai">
                {importResult.total} baris: {importResult.created} baru, {importResult.updated}{' '}
                diperbarui, {importResult.warnings} peringatan nama, {importResult.errors} gagal
                RPC, {importResult.rejected} dilewati validasi.
              </Alert>
            )}
            <div>
              <label className="label" htmlFor="email-file">File XLSX / CSV</label>
              <input
                id="email-file"
                type="file"
                accept=".xlsx,.xls,.csv,.txt"
                className="input"
                onChange={(e) => void onFile(e.target.files?.[0] ?? null)}
              />
              {importFileName && (
                <p className="mt-1 text-xs text-slate-500">
                  {importFileName} · {importRows.length} baris terbaca ·{' '}
                  <span className="text-emerald-700">{previewCounts.valid} valid</span> ·{' '}
                  <span className="text-amber-700">{previewCounts.warning} peringatan</span> ·{' '}
                  <span className="text-red-600">{previewCounts.error} dilewati</span>
                </p>
              )}
            </div>
            {importRows.length > 0 && (
              <>
                <div className="max-h-64 overflow-auto rounded-lg border border-slate-200">
                  <table className="min-w-full text-xs">
                    <thead className="sticky top-0 bg-slate-50">
                      <tr>
                        <th className="th">No</th>
                        <th className="th">NIPD</th>
                        <th className="th">Nama</th>
                        <th className="th">Email</th>
                        <th className="th">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {previewRows.slice(0, 100).map((r) => (
                        <tr key={r.rowNo} className="border-t border-slate-100">
                          <td className="td">{r.rowNo}</td>
                          <td className="td font-mono">{r.nisd || '—'}</td>
                          <td className="td">{r.name || '—'}</td>
                          <td className="td font-mono">{r.email || '—'}</td>
                          <td className="td">
                            {r.status === 'valid' ? (
                              <Badge tone="green">Valid</Badge>
                            ) : r.status === 'warning' ? (
                              <Badge tone="amber">{r.message}</Badge>
                            ) : (
                              <Badge tone="red">{r.message}</Badge>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-[11px] text-slate-400">
                  Pratinjau 100 baris pertama. Semua baris valid/peringatan akan diimpor; baris
                  merah dilewati.
                </p>
              </>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" className="btn-secondary" onClick={() => setShowImport(false)}>
                Tutup
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={() => void submitImport()}
                disabled={importBusy || importableRows.length === 0}
              >
                {importBusy ? <Spinner /> : <Upload className="h-4 w-4" />} Import{' '}
                {importableRows.length || ''} Email
              </button>
            </div>
          </div>
        </Modal>
      )}
      </>
      )}
    </div>
  )
}
