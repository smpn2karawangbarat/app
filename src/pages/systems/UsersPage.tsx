import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  Users,
  UserPlus,
  KeyRound,
  ShieldCheck,
  CheckCircle2,
  Power,
  RotateCcw,
  Trash2,
  Search,
  Pencil,
  Wand2,
  Copy,
  UserRound,
  GraduationCap,
} from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { fetchAllRows } from '../../lib/fetch-all'
import { PageHeader, Spinner, Alert, EmptyState, Badge } from '../../components/ui'
import { Modal } from '../../components/Modal'
import { Pagination, usePagination } from '../../components/Pagination'
import { ROLE_LABELS, type AppRole } from '../../lib/types'

interface UserRow {
  id: string
  full_name: string
  email: string | null
  primary_role: AppRole
  is_active: boolean
  created_at: string
  user_roles: { role: { code: AppRole; name: string } | null }[]
  user_identities: { identity_type: string; value: string; is_primary: boolean }[]
}

interface TeacherOption {
  id: string
  full_name: string
  nuptk: string | null
  nip: string | null
}

interface StudentOption {
  id: string
  full_name: string
  nisd: string
  nisn: string | null
}

interface StudentMatch {
  id: string
  full_name: string
  nisd: string
}

interface ProfileExtra {
  teacher: { full_name: string; nuptk: string | null; nip: string | null; employment_type: string | null } | null
  student: { full_name: string; nisd: string; nisn: string | null; status: string } | null
}

interface GenerateResult {
  ok: boolean
  kind: string
  total: number
  created: number
  skipped: number
  errors: number
  password: string
  results: {
    record_id: string
    full_name?: string
    username?: string
    status: 'created' | 'skipped' | 'error'
    message?: string
  }[]
}

type ActionKind = 'password' | 'role' | 'rename' | 'delete'
type AccountTab = 'admin' | 'guru' | 'siswa'
type GenKind = 'guru' | 'siswa'

const ROLE_OPTIONS = Object.keys(ROLE_LABELS) as AppRole[]
const ADMIN_ROLES: AppRole[] = ['superadmin', 'operator', 'kepala_sekolah']
const GURU_ROLES: AppRole[] = ['guru', 'wali_kelas']

function matchesTab(user: UserRow, tab: AccountTab): boolean {
  if (tab === 'admin') return ADMIN_ROLES.includes(user.primary_role)
  if (tab === 'guru') return GURU_ROLES.includes(user.primary_role)
  return user.primary_role === 'siswa'
}

function friendlyError(message: string): string {
  const m = message.toUpperCase()
  if (m.includes('FORBIDDEN')) return 'Hanya SuperAdmin yang dapat mengelola akun.'
  if (m.includes('UNAUTHORIZED')) return 'Sesi tidak valid. Silakan login ulang.'
  if (m.includes('NO_SCHOOL')) return 'Akun Anda belum terhubung ke sekolah.'
  if (m.includes('USERNAME_SUDAH_DIPAKAI')) return 'Username sudah dipakai akun lain.'
  if (m.includes('EMAIL_SUDAH_DIPAKAI') || m.includes('EMAIL INTERNAL SUDAH')) return 'Email internal sudah dipakai akun lain.'
  if (m.includes('USERNAME_MINIMAL')) return 'Username minimal 3 karakter.'
  if (m.includes('USERNAME_HANYA')) return 'Username hanya boleh huruf kecil, angka, titik, garis bawah, atau strip.'
  if (m.includes('PASSWORD_MINIMAL')) return 'Password minimal 8 karakter.'
  if (m.includes('NAMA_WAJIB')) return 'Nama lengkap wajib diisi minimal 2 karakter.'
  if (m.includes('EMAIL_TIDAK_VALID')) return 'Format email tidak valid.'
  if (m.includes('GURU_TIDAK_DITEMUKAN')) return 'Guru tidak ditemukan atau sudah tertaut ke akun lain.'
  if (m.includes('SISWA_TIDAK_DITEMUKAN')) return 'Siswa tidak ditemukan atau sudah tertaut ke akun lain.'
  if (m.includes('ROLE_TIDAK_COCOK')) return 'Role tidak cocok dengan data guru/siswa yang ditautkan.'
  if (m.includes('TIDAK_DAPAT_MENONAKTIFKAN')) return 'Anda tidak dapat menonaktifkan akun sendiri.'
  if (m.includes('TIDAK_DAPAT_MENURUNKAN')) return 'Anda tidak dapat menurunkan role akun sendiri.'
  if (m.includes('TIDAK_DAPAT_MENGHAPUS')) return 'Anda tidak dapat menghapus akun sendiri.'
  if (m.includes('MINIMAL_SATU_SUPERADMIN')) return 'Harus tersisa minimal satu SuperAdmin aktif.'
  if (m.includes('AKUN_TIDAK_DITEMUKAN')) return 'Akun tidak ditemukan.'
  if (m.includes('MAKSIMAL_50')) return 'Maksimal 50 akun per batch. Pilih lebih sedikit.'
  if (m.includes('JENIS_HARUS')) return 'Jenis akun harus guru atau siswa.'
  if (m.includes('PILIH_MINIMAL')) return 'Pilih minimal satu data.'
  return message
}

function makeBatchPassword(length = 14): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#'
  const arr = new Uint32Array(length)
  crypto.getRandomValues(arr)
  return Array.from(arr, (n) => chars[n % chars.length]).join('')
}

export function UsersPage() {
  const [rows, setRows] = useState<UserRow[]>([])
  const [teachers, setTeachers] = useState<TeacherOption[]>([])
  const [students, setStudents] = useState<StudentOption[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [tab, setTab] = useState<AccountTab>('admin')
  const [query, setQuery] = useState('')

  const [showCreate, setShowCreate] = useState(false)
  const [teacherQuery, setTeacherQuery] = useState('')
  const [form, setForm] = useState({
    full_name: '',
    username: '',
    password: '',
    role: 'guru' as AppRole,
    email: '',
    teacher_id: '',
    student_nisd: '',
  })
  const [studentMatch, setStudentMatch] = useState<StudentMatch | null>(null)
  const [studentSearching, setStudentSearching] = useState(false)

  const [action, setAction] = useState<{ kind: ActionKind; user: UserRow } | null>(null)
  const [actionValue, setActionValue] = useState('')

  const [profileUser, setProfileUser] = useState<UserRow | null>(null)
  const [profileExtra, setProfileExtra] = useState<ProfileExtra | null>(null)
  const [profileLoading, setProfileLoading] = useState(false)

  const [showGenerator, setShowGenerator] = useState(false)
  const [genKind, setGenKind] = useState<GenKind>('guru')
  const [genQuery, setGenQuery] = useState('')
  const [genSelected, setGenSelected] = useState<Set<string>>(new Set())
  const [genPassword, setGenPassword] = useState(makeBatchPassword())
  const [genBusy, setGenBusy] = useState(false)
  const [genResult, setGenResult] = useState<GenerateResult | null>(null)
  const [genError, setGenError] = useState<string | null>(null)
  const [genProgress, setGenProgress] = useState<{
    done: number
    total: number
    created: number
    skipped: number
    errors: number
  } | null>(null)

  async function loadUsers() {
    setLoading(true)
    try {
      const data = await fetchAllRows<UserRow>(
        'users',
        'id, full_name, email, primary_role, is_active, created_at, user_roles(role:roles(code,name)), user_identities(identity_type,value,is_primary)',
        { orderBy: { column: 'full_name' } },
      )
      setRows(data)
    } catch (e) {
      setError(friendlyError(e instanceof Error ? e.message : String(e)))
    } finally {
      setLoading(false)
    }
  }

  async function loadTeachers() {
    try {
      const data = await fetchAllRows<TeacherOption>('teachers', 'id, full_name, nuptk, nip', {
        orderBy: { column: 'full_name' },
        filter: (q) => q.is('user_id', null),
      })
      setTeachers(data)
    } catch (e) {
      setError(friendlyError(e instanceof Error ? e.message : String(e)))
    }
  }

  async function loadStudents() {
    try {
      const data = await fetchAllRows<StudentOption>('students', 'id, full_name, nisd, nisn', {
        orderBy: { column: 'full_name' },
        filter: (q) => q.is('user_id', null),
      })
      setStudents(data)
    } catch (e) {
      setError(friendlyError(e instanceof Error ? e.message : String(e)))
    }
  }

  useEffect(() => {
    void loadUsers()
    void loadTeachers()
    void loadStudents()
  }, [])

  const filteredTeachers = useMemo(() => {
    const q = teacherQuery.trim().toLowerCase()
    if (!q) return teachers
    return teachers.filter(
      (t) => t.full_name.toLowerCase().includes(q) || (t.nuptk ?? '').includes(q) || (t.nip ?? '').includes(q),
    )
  }, [teachers, teacherQuery])

  const tabCounts = useMemo(
    () => ({
      admin: rows.filter((r) => matchesTab(r, 'admin')).length,
      guru: rows.filter((r) => matchesTab(r, 'guru')).length,
      siswa: rows.filter((r) => matchesTab(r, 'siswa')).length,
    }),
    [rows],
  )

  const filteredRows = useMemo(() => {
    const term = query.trim().toLowerCase()
    return rows.filter((r) => {
      if (!matchesTab(r, tab)) return false
      if (!term) return true
      const haystack = [
        r.full_name,
        r.email ?? '',
        r.primary_role,
        ...(r.user_identities ?? []).map((i) => i.value),
      ]
        .join(' ')
        .toLowerCase()
      return haystack.includes(term)
    })
  }, [rows, tab, query])

  const listPagination = usePagination(filteredRows.length, 10)
  useEffect(() => {
    listPagination.setPage(1)
  }, [query, tab, listPagination.setPage])

  const genFiltered = useMemo(() => {
    const source: { id: string; full_name: string; code: string }[] =
      genKind === 'guru'
        ? teachers.map((t) => ({ id: t.id, full_name: t.full_name, code: t.nip || t.nuptk || '' }))
        : students.map((s) => ({ id: s.id, full_name: s.full_name, code: s.nisd || s.nisn || '' }))
    const q = genQuery.trim().toLowerCase()
    if (!q) return source
    return source.filter(
      (r) => r.full_name.toLowerCase().includes(q) || r.code.toLowerCase().includes(q),
    )
  }, [genKind, teachers, students, genQuery])

  const genPagination = usePagination(genFiltered.length, 10)
  useEffect(() => {
    genPagination.setPage(1)
  }, [genQuery, genKind, showGenerator, genPagination.setPage])

  const genPageRows = genPagination.slice(genFiltered)
  const allPageSelected = genPageRows.length > 0 && genPageRows.every((r) => genSelected.has(r.id))
  const allFilteredSelected = genFiltered.length > 0 && genFiltered.every((r) => genSelected.has(r.id))

  function openCreate() {
    setForm({
      full_name: '',
      username: '',
      password: '',
      role: 'guru',
      email: '',
      teacher_id: '',
      student_nisd: '',
    })
    setStudentMatch(null)
    setTeacherQuery('')
    setError(null)
    setNotice(null)
    setShowCreate(true)
  }

  function openAction(kind: ActionKind, user: UserRow) {
    setAction({ kind, user })
    setActionValue(kind === 'role' ? user.primary_role : kind === 'rename' ? user.full_name : '')
    setError(null)
    setNotice(null)
  }

  async function openProfile(user: UserRow) {
    setProfileUser(user)
    setProfileExtra(null)
    setProfileLoading(true)
    const [tRes, sRes] = await Promise.all([
      supabase
        .from('teachers')
        .select('full_name,nuptk,nip,employment_type')
        .eq('user_id', user.id)
        .maybeSingle(),
      supabase
        .from('students')
        .select('full_name,nisd,nisn,status')
        .eq('user_id', user.id)
        .maybeSingle(),
    ])
    setProfileExtra({
      teacher: (tRes.data ?? null) as ProfileExtra['teacher'],
      student: (sRes.data ?? null) as ProfileExtra['student'],
    })
    setProfileLoading(false)
  }

  function openGenerator(kind: GenKind) {
    setShowGenerator(true)
    setGenKind(kind)
    setGenQuery('')
    setGenSelected(new Set())
    setGenPassword(makeBatchPassword())
    setGenResult(null)
    setGenError(null)
    setError(null)
    setNotice(null)
  }

  function toggleGen(id: string) {
    setGenSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleAllOnPage() {
    setGenSelected((prev) => {
      const next = new Set(prev)
      if (allPageSelected) {
        for (const r of genPageRows) next.delete(r.id)
      } else {
        for (const r of genPageRows) next.add(r.id)
      }
      return next
    })
  }

  function toggleAllFiltered() {
    setGenSelected((prev) => {
      const next = new Set(prev)
      if (allFilteredSelected) {
        for (const r of genFiltered) next.delete(r.id)
      } else {
        for (const r of genFiltered) next.add(r.id)
      }
      return next
    })
  }

  async function copyText(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      setNotice('Disalin ke clipboard.')
    } catch {
      setError('Gagal menyalin ke clipboard. Salin manual dari tabel.')
    }
  }

  async function findStudent() {
    const nisd = form.student_nisd.trim()
    setStudentMatch(null)
    if (!nisd) return
    setStudentSearching(true)
    const { data, error: err } = await supabase
      .from('students')
      .select('id, full_name, nisd')
      .eq('nisd', nisd)
      .is('user_id', null)
      .limit(1)
      .maybeSingle()
    setStudentSearching(false)
    if (err) {
      setError(friendlyError(err.message))
      return
    }
    if (!data) {
      setError(`Siswa dengan NIPD "${nisd}" tidak ditemukan atau sudah memiliki akun.`)
      return
    }
    setStudentMatch(data as StudentMatch)
  }

  async function submitCreate(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      if (form.role !== 'siswa' && form.student_nisd.trim()) {
        throw new Error('NIPD hanya digunakan untuk role siswa.')
      }
      if (form.role === 'siswa' && form.student_nisd.trim() && !studentMatch) {
        throw new Error('Klik "Cari" untuk memvalidasi NIPD siswa terlebih dahulu.')
      }
      const { data, error: err } = await supabase.rpc('admin_create_account', {
        p_full_name: form.full_name.trim(),
        p_username: form.username.trim().toLowerCase(),
        p_password: form.password,
        p_role: form.role,
        p_email: form.email.trim() || null,
        p_teacher_id:
          form.role === 'guru' || form.role === 'wali_kelas' ? form.teacher_id || null : null,
        p_student_id: form.role === 'siswa' ? studentMatch?.id ?? null : null,
      })
      if (err) throw new Error(err.message)
      const result = data as { username?: string }
      setShowCreate(false)
      setNotice(`Akun "${result?.username ?? form.username}" berhasil dibuat.`)
      await Promise.all([loadUsers(), loadTeachers(), loadStudents()])
    } catch (e) {
      setError(friendlyError(e instanceof Error ? e.message : String(e)))
    } finally {
      setBusy(false)
    }
  }

  async function submitGenerate() {
    setGenBusy(true)
    setGenError(null)
    setGenResult(null)
    setGenProgress(null)
    try {
      const ids = Array.from(genSelected)
      if (ids.length === 0) throw new Error('Pilih minimal satu data.')
      if (genPassword.length < 8) throw new Error('Password batch minimal 8 karakter.')

      // RPC membatasi 50 akun per panggilan demi keamanan/timeout. Frontend
      // memecah otomatis sehingga "pilih semua" tetap satu klik.
      const chunkSize = 50
      let created = 0
      let skipped = 0
      let errors = 0
      const allResults: GenerateResult['results'] = []
      let chunkError: string | null = null

      setGenProgress({ done: 0, total: ids.length, created: 0, skipped: 0, errors: 0 })

      for (let i = 0; i < ids.length; i += chunkSize) {
        const chunk = ids.slice(i, i + chunkSize)
        const { data, error: err } = await supabase.rpc('admin_generate_person_accounts', {
          p_kind: genKind,
          p_ids: chunk,
          p_password: genPassword,
        })
        if (err) {
          chunkError = err.message
          break
        }
        const res = data as GenerateResult
        created += res.created
        skipped += res.skipped
        errors += res.errors
        allResults.push(...res.results)
        setGenProgress({
          done: Math.min(i + chunk.length, ids.length),
          total: ids.length,
          created,
          skipped,
          errors,
        })
      }

      setGenResult({
        ok: true,
        kind: genKind,
        total: ids.length,
        created,
        skipped,
        errors,
        password: genPassword,
        results: allResults,
      })
      if (chunkError) setGenError(friendlyError(chunkError))
      setGenSelected(new Set())
      await Promise.all([loadUsers(), loadTeachers(), loadStudents()])
    } catch (e) {
      setGenError(friendlyError(e instanceof Error ? e.message : String(e)))
    } finally {
      setGenBusy(false)
      setGenProgress(null)
    }
  }

  function copyGenerateResult() {
    if (!genResult) return
    const rows = genResult.results.filter((r) => r.status === 'created')
    const lines = ['username,full_name,status,password']
    for (const r of rows) {
      const name = (r.full_name ?? '').replace(/,/g, ' ')
      lines.push(`${r.username ?? ''},${name},created,${genResult.password}`)
    }
    void copyText(lines.join('\n'))
  }

  async function toggleActive(user: UserRow) {
    setBusy(true)
    setError(null)
    setNotice(null)
    const { error: err } = await supabase.rpc('admin_set_account_active', {
      p_user_id: user.id,
      p_active: !user.is_active,
    })
    setBusy(false)
    if (err) setError(friendlyError(err.message))
    else {
      setNotice(`Akun ${user.full_name} ${user.is_active ? 'dinonaktifkan' : 'diaktifkan'}.`)
      await loadUsers()
    }
  }

  async function submitAction(e: FormEvent) {
    e.preventDefault()
    if (!action) return
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const { kind, user } = action
      let err: { message: string } | null = null
      if (kind === 'password') {
        ;({ error: err } = await supabase.rpc('admin_set_password', {
          p_user_id: user.id,
          p_password: actionValue,
        }))
        if (!err) setNotice(`Password ${user.full_name} berhasil direset.`)
      } else if (kind === 'role') {
        ;({ error: err } = await supabase.rpc('admin_set_account_role', {
          p_user_id: user.id,
          p_role: actionValue as AppRole,
        }))
        if (!err)
          setNotice(`Role ${user.full_name} diubah menjadi ${ROLE_LABELS[actionValue as AppRole]}.`)
      } else if (kind === 'rename') {
        ;({ error: err } = await supabase.rpc('admin_update_account', {
          p_user_id: user.id,
          p_full_name: actionValue,
        }))
        if (!err) setNotice('Nama tampilan diperbarui.')
      } else if (kind === 'delete') {
        ;({ error: err } = await supabase.rpc('admin_delete_account', { p_user_id: user.id }))
        if (!err) setNotice(`Akun ${user.full_name} dihapus.`)
      }
      if (err) throw new Error(err.message)
      setAction(null)
      setActionValue('')
      setProfileUser(null)
      await Promise.all([loadUsers(), loadTeachers(), loadStudents()])
    } catch (e) {
      setError(friendlyError(e instanceof Error ? e.message : String(e)))
    } finally {
      setBusy(false)
    }
  }

  const activeAccounts = rows.filter((r) => r.is_active).length
  const superadminCount = rows.filter((r) => r.primary_role === 'superadmin' && r.is_active).length

  return (
    <div>
      <PageHeader
        title="Pengguna & Role"
        description="Kelola akun Admin, Operator, Guru, dan Siswa. Klik nama untuk melihat profil. Generator membuat akun massal dari data guru/siswa."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                className="input w-52 pl-9"
                placeholder="Cari nama/username…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <button className="btn-secondary" onClick={() => openGenerator(tab === 'siswa' ? 'siswa' : 'guru')}>
              <Wand2 className="h-4 w-4" /> Generator
            </button>
            <button className="btn-primary" onClick={openCreate}>
              <UserPlus className="h-4 w-4" /> Tambah Akun
            </button>
          </div>
        }
      />

      <div className="mb-4 space-y-2">
        {notice && <Alert tone="success" title="Berhasil">{notice}</Alert>}
        {error && <Alert tone="error" title="Gagal">{error}</Alert>}
      </div>

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="card card-pad">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Total akun</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{rows.length}</div>
        </div>
        <div className="card card-pad">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Akun aktif</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{activeAccounts}</div>
        </div>
        <div className="card card-pad">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Guru / Siswa</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">
            {tabCounts.guru + tabCounts.siswa}
          </div>
          <div className="text-[11px] text-slate-400">akun per peran</div>
        </div>
        <div className="card card-pad">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">SuperAdmin aktif</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{superadminCount}</div>
          <div className="text-[11px] text-slate-400">minimal 1 harus tersedia</div>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap gap-1.5">
        {(
          [
            ['admin', 'Administrator', tabCounts.admin],
            ['guru', 'Guru', tabCounts.guru],
            ['siswa', 'Siswa', tabCounts.siswa],
          ] as [AccountTab, string, number][]
        ).map(([key, label, count]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={
              tab === key
                ? 'rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-medium text-white'
                : 'rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50'
            }
          >
            {label}
            <span
              className={
                tab === key
                  ? 'ml-1.5 rounded-full bg-white/20 px-1.5 text-xs'
                  : 'ml-1.5 rounded-full bg-slate-100 px-1.5 text-xs text-slate-500'
              }
            >
              {count}
            </span>
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Spinner /> Memuat pengguna…
        </div>
      ) : filteredRows.length === 0 ? (
        <EmptyState icon={<Users className="h-5 w-5" />} title="Tidak ada akun pada tab ini" />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100">
              <thead className="bg-slate-50">
                <tr>
                  <th className="th">Nama</th>
                  <th className="th">Role</th>
                  <th className="th">Identitas login</th>
                  <th className="th">Status</th>
                  <th className="th text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {listPagination.slice(filteredRows).map((u) => (
                  <tr key={u.id} className={u.is_active ? 'hover:bg-slate-50/60' : 'bg-slate-50/40'}>
                    <td className="td">
                      <button
                        type="button"
                        onClick={() => void openProfile(u)}
                        className="text-left font-medium text-brand-700 hover:underline"
                      >
                        {u.full_name}
                      </button>
                      <div className="text-[11px] text-slate-400">{u.email ?? '—'}</div>
                    </td>
                    <td className="td">
                      <Badge tone="violet">{ROLE_LABELS[u.primary_role] ?? u.primary_role}</Badge>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {(u.user_roles ?? [])
                          .map((x) => x.role?.code)
                          .filter((r): r is AppRole => Boolean(r) && r !== u.primary_role)
                          .map((r) => (
                            <Badge key={r} tone="slate">
                              {ROLE_LABELS[r]}
                            </Badge>
                          ))}
                      </div>
                    </td>
                    <td className="td">
                      <div className="flex flex-wrap gap-1">
                        {(u.user_identities ?? []).map((id) => (
                          <Badge
                            key={`${id.identity_type}-${id.value}`}
                            tone={id.is_primary ? 'green' : 'slate'}
                          >
                            <KeyRound className="h-3 w-3" /> {id.identity_type}: {id.value}
                          </Badge>
                        ))}
                      </div>
                    </td>
                    <td className="td">
                      {u.is_active ? <Badge tone="green">Aktif</Badge> : <Badge tone="red">Nonaktif</Badge>}
                    </td>
                    <td className="td">
                      <div className="flex flex-wrap justify-end gap-1">
                        <button className="btn-secondary !px-2 !py-1 text-xs" onClick={() => void openProfile(u)} title="Profil">
                          <UserRound className="h-3.5 w-3.5" />
                        </button>
                        <button className="btn-secondary !px-2 !py-1 text-xs" onClick={() => openAction('rename', u)} title="Ubah nama">
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button className="btn-secondary !px-2 !py-1 text-xs" onClick={() => openAction('password', u)} title="Reset password">
                          <RotateCcw className="h-3.5 w-3.5" />
                        </button>
                        <button className="btn-secondary !px-2 !py-1 text-xs" onClick={() => openAction('role', u)} title="Ubah role">
                          <ShieldCheck className="h-3.5 w-3.5" />
                        </button>
                        <button
                          className="btn-secondary !px-2 !py-1 text-xs"
                          onClick={() => void toggleActive(u)}
                          disabled={busy}
                          title={u.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                        >
                          <Power className="h-3.5 w-3.5" />
                        </button>
                        <button
                          className="btn-secondary !px-2 !py-1 text-xs text-red-600"
                          onClick={() => openAction('delete', u)}
                          title="Hapus akun"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            page={listPagination.page}
            pageSize={listPagination.pageSize}
            total={filteredRows.length}
            onPageChange={listPagination.setPage}
            onPageSizeChange={listPagination.setPageSize}
            itemLabel="akun"
          />
        </div>
      )}

      {/* Modal Tambah Akun */}
      {showCreate && (
        <Modal
          title="Tambah Akun"
          description="Buat akun login baru. Password minimal 8 karakter dan tidak ditampilkan lagi setelah disimpan."
          onClose={() => setShowCreate(false)}
        >
          <form onSubmit={submitCreate} className="space-y-3">
            <div>
              <label className="label" htmlFor="acc-name">Nama lengkap</label>
              <input
                id="acc-name"
                className="input"
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                placeholder="contoh: Budi Santoso"
                required
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="acc-username">Username</label>
                <input
                  id="acc-username"
                  className="input"
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                  placeholder="contoh: budi.santoso"
                  autoCapitalize="none"
                  required
                />
              </div>
              <div>
                <label className="label" htmlFor="acc-password">Password awal</label>
                <input
                  id="acc-password"
                  type="password"
                  className="input"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder="minimal 8 karakter"
                  autoComplete="new-password"
                  required
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="acc-role">Role</label>
                <select
                  id="acc-role"
                  className="input"
                  value={form.role}
                  onChange={(e) => {
                    const role = e.target.value as AppRole
                    setForm({ ...form, role, teacher_id: '', student_nisd: '' })
                    setStudentMatch(null)
                  }}
                >
                  {ROLE_OPTIONS.map((r) => (
                    <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="acc-email">Email internal (opsional)</label>
                <input
                  id="acc-email"
                  type="email"
                  className="input"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="otomatis bila kosong"
                />
              </div>
            </div>

            {(form.role === 'guru' || form.role === 'wali_kelas') && (
              <div>
                <label className="label" htmlFor="acc-teacher">Tautkan ke data guru (opsional)</label>
                <div className="relative mb-1">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    className="input pl-9"
                    value={teacherQuery}
                    onChange={(e) => setTeacherQuery(e.target.value)}
                    placeholder="cari nama / NUPTK / NIP guru belum bertaut"
                  />
                </div>
                <select
                  id="acc-teacher"
                  className="input"
                  value={form.teacher_id}
                  onChange={(e) => setForm({ ...form, teacher_id: e.target.value })}
                >
                  <option value="">— Tanpa tautan —</option>
                  {filteredTeachers.slice(0, 300).map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.full_name}{t.nuptk ? ` · ${t.nuptk}` : ''}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-slate-400">
                  {teachers.length} guru belum memiliki akun.
                </p>
              </div>
            )}

            {form.role === 'siswa' && (
              <div>
                <label className="label" htmlFor="acc-nisd">NIPD siswa (opsional)</label>
                <div className="flex gap-2">
                  <input
                    id="acc-nisd"
                    className="input"
                    value={form.student_nisd}
                    onChange={(e) => {
                      setForm({ ...form, student_nisd: e.target.value })
                      setStudentMatch(null)
                    }}
                    placeholder="contoh: 252671001"
                  />
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => void findStudent()}
                    disabled={studentSearching || !form.student_nisd.trim()}
                  >
                    {studentSearching ? <Spinner /> : <Search className="h-4 w-4" />} Cari
                  </button>
                </div>
                {studentMatch && (
                  <div className="mt-1 flex items-center gap-1.5 text-xs text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" /> {studentMatch.full_name} · {studentMatch.nisd}
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" className="btn-secondary" onClick={() => setShowCreate(false)}>
                Batal
              </button>
              <button type="submit" className="btn-primary" disabled={busy}>
                {busy ? <Spinner /> : <UserPlus className="h-4 w-4" />} Simpan
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal Profil */}
      {profileUser && (
        <Modal
          title={`Profil · ${profileUser.full_name}`}
          description={profileUser.email ?? 'Tanpa email internal'}
          onClose={() => setProfileUser(null)}
          size="lg"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2 text-sm">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Akun</div>
              <div className="flex flex-wrap gap-1">
                <Badge tone="violet">{ROLE_LABELS[profileUser.primary_role]}</Badge>
                {profileUser.is_active ? <Badge tone="green">Aktif</Badge> : <Badge tone="red">Nonaktif</Badge>}
              </div>
              <div className="text-slate-600">
                Dibuat: {new Date(profileUser.created_at).toLocaleDateString('id-ID')}
              </div>
              <div className="mt-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Identitas Login
              </div>
              <div className="flex flex-wrap gap-1">
                {(profileUser.user_identities ?? []).map((id) => (
                  <Badge key={`${id.identity_type}-${id.value}`} tone={id.is_primary ? 'green' : 'slate'}>
                    <KeyRound className="h-3 w-3" /> {id.identity_type}: {id.value}
                  </Badge>
                ))}
              </div>
            </div>
            <div className="space-y-2 text-sm">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Data Tertaut</div>
              {profileLoading ? (
                <div className="flex items-center gap-2 text-slate-500">
                  <Spinner /> Memuat…
                </div>
              ) : profileExtra?.teacher ? (
                <div className="rounded-lg bg-slate-50 p-2.5 text-slate-600">
                  <div className="flex items-center gap-1.5 font-medium text-slate-800">
                    <Users className="h-4 w-4 text-slate-400" /> {profileExtra.teacher.full_name}
                  </div>
                  <div>NUPTK: {profileExtra.teacher.nuptk || '—'}</div>
                  <div>NIP: {profileExtra.teacher.nip || '—'}</div>
                  <div>Kepegawaian: {profileExtra.teacher.employment_type || '—'}</div>
                </div>
              ) : profileExtra?.student ? (
                <div className="rounded-lg bg-slate-50 p-2.5 text-slate-600">
                  <div className="flex items-center gap-1.5 font-medium text-slate-800">
                    <GraduationCap className="h-4 w-4 text-slate-400" /> {profileExtra.student.full_name}
                  </div>
                  <div>NIPD: {profileExtra.student.nisd}</div>
                  <div>NISN: {profileExtra.student.nisn || '—'}</div>
                  <div>Status: {profileExtra.student.status}</div>
                </div>
              ) : (
                <p className="text-slate-500">Belum tertaut ke data guru/siswa.</p>
              )}
            </div>
          </div>
          <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
            <button
              className="btn-secondary"
              onClick={() => {
                setProfileUser(null)
                openAction('password', profileUser)
              }}
            >
              <RotateCcw className="h-4 w-4" /> Reset Password
            </button>
            <button
              className="btn-secondary"
              onClick={() => {
                setProfileUser(null)
                openAction('role', profileUser)
              }}
            >
              <ShieldCheck className="h-4 w-4" /> Ubah Role
            </button>
            <button className="btn-secondary" onClick={() => setProfileUser(null)}>
              Tutup
            </button>
          </div>
        </Modal>
      )}

      {/* Modal Generator */}
      {showGenerator && (
        <Modal
          title="Generator Akun Guru & Siswa"
          description="Buat akun massal dari data guru/siswa yang belum memiliki akun. Maksimal 50 akun per batch."
          onClose={() => setShowGenerator(false)}
          size="xl"
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <label className="label">Jenis akun</label>
                <div className="flex gap-1.5">
                  {(['guru', 'siswa'] as GenKind[]).map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => {
                        setGenKind(k)
                        setGenSelected(new Set())
                      }}
                      className={
                        genKind === k
                          ? 'rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-medium text-white'
                          : 'rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50'
                      }
                    >
                      {k === 'guru' ? 'Guru' : 'Siswa'}
                    </button>
                  ))}
                </div>
              </div>
              <div className="relative min-w-[180px] flex-1">
                <label className="label">Cari</label>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    className="input pl-9"
                    value={genQuery}
                    onChange={(e) => setGenQuery(e.target.value)}
                    placeholder={genKind === 'guru' ? 'nama / NIP / NUPTK' : 'nama / NIPD / NISN'}
                  />
                </div>
              </div>
              <div className="min-w-[220px]">
                <label className="label">Password batch</label>
                <div className="flex gap-1.5">
                  <input
                    className="input font-mono text-xs"
                    value={genPassword}
                    onChange={(e) => setGenPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn-secondary !px-2"
                    onClick={() => setGenPassword(makeBatchPassword())}
                    title="Acak password"
                  >
                    <Wand2 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    className="btn-secondary !px-2"
                    onClick={() => void copyText(genPassword)}
                    title="Salin password"
                  >
                    <Copy className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>

            {genError && <Alert tone="error">{genError}</Alert>}

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>
                <b className="text-slate-700">{genSelected.size}</b> dipilih ·{' '}
                {genFiltered.length} tersedia
              </span>
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  className="font-medium text-brand-600 hover:underline disabled:opacity-40"
                  onClick={toggleAllFiltered}
                  disabled={genFiltered.length === 0}
                >
                  {allFilteredSelected
                    ? 'Batal pilih semua'
                    : `Pilih semua hasil (${genFiltered.length})`}
                </button>
                {genSelected.size > 0 && (
                  <button
                    type="button"
                    className="text-slate-500 hover:underline"
                    onClick={() => setGenSelected(new Set())}
                  >
                    Kosongkan
                  </button>
                )}
              </div>
            </div>

            <div className="max-h-[320px] overflow-auto rounded-lg border border-slate-200">
              <table className="min-w-full divide-y divide-slate-100">
                <thead className="sticky top-0 bg-slate-50">
                  <tr>
                    <th className="th w-8">
                      <input type="checkbox" checked={allPageSelected} onChange={toggleAllOnPage} aria-label="Pilih semua" />
                    </th>
                    <th className="th">Nama</th>
                    <th className="th">NIP / NIPD</th>
                    <th className="th">Username calon</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {genPageRows.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/60">
                      <td className="td">
                        <input
                          type="checkbox"
                          checked={genSelected.has(r.id)}
                          onChange={() => toggleGen(r.id)}
                          aria-label={`Pilih ${r.full_name}`}
                        />
                      </td>
                      <td className="td">{r.full_name}</td>
                      <td className="td font-mono text-xs">{r.code || '—'}</td>
                      <td className="td font-mono text-xs text-brand-700">
                        {r.code ? r.code.replace(/[^a-z0-9._-]/gi, '') : r.full_name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}
                      </td>
                    </tr>
                  ))}
                  {genPageRows.length === 0 && (
                    <tr>
                      <td className="td text-slate-500" colSpan={4}>
                        Tidak ada data yang cocok / belum memiliki akun.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <Pagination
              page={genPagination.page}
              pageSize={genPagination.pageSize}
              total={genFiltered.length}
              onPageChange={genPagination.setPage}
              onPageSizeChange={genPagination.setPageSize}
              itemLabel="data"
            />

            {genProgress && (
              <div className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">
                    Memproses {genProgress.done} / {genProgress.total} akun…
                  </span>
                  <span className="text-xs">
                    dibuat {genProgress.created} · dilewati {genProgress.skipped} · gagal{' '}
                    {genProgress.errors}
                  </span>
                </div>
                <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white">
                  <div
                    className="h-2 rounded-full bg-brand-600 transition-all"
                    style={{
                      width: `${genProgress.total ? Math.round((genProgress.done / genProgress.total) * 100) : 0}%`,
                    }}
                  />
                </div>
                <p className="mt-1 text-[11px] text-sky-700">
                  Proses dijalankan bertahap 50 akun per permintaan agar stabil.
                </p>
              </div>
            )}

            {!genResult && genSelected.size > 50 && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Anda memilih {genSelected.size} akun. Generate akan berjalan otomatis dalam beberapa
                batch dan bisa memakan waktu beberapa menit. Jangan tutup modal sampai selesai.
              </p>
            )}

            {genResult && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-emerald-800">
                    Selesai: {genResult.created} dibuat, {genResult.skipped} dilewati, {genResult.errors} gagal.
                  </div>
                  <button type="button" className="btn-secondary !py-1 text-xs" onClick={copyGenerateResult}>
                    <Copy className="h-3.5 w-3.5" /> Salin CSV (username, nama, password)
                  </button>
                </div>
                <div className="mt-2 max-h-40 overflow-auto text-xs">
                  <table className="min-w-full">
                    <tbody>
                      {genResult.results.map((r) => (
                        <tr key={r.record_id} className="border-t border-emerald-100">
                          <td className="py-1 pr-2 font-mono">{r.username ?? '—'}</td>
                          <td className="py-1 pr-2">{r.full_name ?? '—'}</td>
                          <td className="py-1 pr-2">
                            {r.status === 'created' ? (
                              <Badge tone="green">Dibuat</Badge>
                            ) : r.status === 'skipped' ? (
                              <Badge tone="amber">Dilewati</Badge>
                            ) : (
                              <Badge tone="red">Gagal</Badge>
                            )}
                          </td>
                          <td className="py-1 text-slate-500">{r.message ?? ''}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button type="button" className="btn-secondary" onClick={() => setShowGenerator(false)}>
                Tutup
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={() => void submitGenerate()}
                disabled={genBusy || genSelected.size === 0}
              >
                {genBusy ? <Spinner /> : <Wand2 className="h-4 w-4" />} Generate {genSelected.size} Akun
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal Aksi */}
      {action && (
        <Modal
          title={
            action.kind === 'password'
              ? `Reset password · ${action.user.full_name}`
              : action.kind === 'role'
                ? `Ubah role · ${action.user.full_name}`
                : action.kind === 'rename'
                  ? `Ubah nama tampilan · ${action.user.full_name}`
                  : `Hapus akun · ${action.user.full_name}`
          }
          description={
            action.kind === 'delete'
              ? 'Akun login akan dihapus permanen. Tautan ke data guru/siswa dilepas, data akademik tetap aman.'
              : undefined
          }
          onClose={() => setAction(null)}
          size="sm"
        >
          <form onSubmit={submitAction} className="space-y-3">
            {action.kind === 'password' && (
              <div>
                <label className="label" htmlFor="action-value">Password baru</label>
                <input
                  id="action-value"
                  type="password"
                  className="input"
                  value={actionValue}
                  onChange={(e) => setActionValue(e.target.value)}
                  placeholder="minimal 8 karakter"
                  autoComplete="new-password"
                  required
                />
              </div>
            )}
            {action.kind === 'role' && (
              <div>
                <label className="label" htmlFor="action-value">Role utama</label>
                <select
                  id="action-value"
                  className="input"
                  value={actionValue}
                  onChange={(e) => setActionValue(e.target.value)}
                >
                  {ROLE_OPTIONS.map((r) => (
                    <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                  ))}
                </select>
              </div>
            )}
            {action.kind === 'rename' && (
              <div>
                <label className="label" htmlFor="action-value">Nama tampilan</label>
                <input
                  id="action-value"
                  className="input"
                  value={actionValue}
                  onChange={(e) => setActionValue(e.target.value)}
                  required
                />
              </div>
            )}
            {action.kind === 'delete' && (
              <p className="text-sm text-slate-600">
                Hapus akun <strong>{action.user.full_name}</strong>? Tindakan ini tidak dapat
                dibatalkan.
              </p>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" className="btn-secondary" onClick={() => setAction(null)}>
                Batal
              </button>
              <button
                type="submit"
                className={action.kind === 'delete' ? 'btn-primary !bg-red-600 hover:!bg-red-700' : 'btn-primary'}
                disabled={busy || (action.kind !== 'delete' && !actionValue.trim())}
              >
                {busy ? <Spinner /> : action.kind === 'delete' ? <Trash2 className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
                {action.kind === 'delete' ? 'Hapus' : 'Simpan'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
