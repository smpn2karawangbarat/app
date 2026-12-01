import { useEffect, useMemo, useState } from 'react'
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
  X,
  Pencil,
} from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { PageHeader, Spinner, Alert, EmptyState, Badge } from '../../components/ui'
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
}

interface StudentMatch {
  id: string
  full_name: string
  nisd: string
}

type ActionKind = 'password' | 'role' | 'rename' | 'delete'

const ROLE_OPTIONS = Object.keys(ROLE_LABELS) as AppRole[]

/** Terjemahkan kode error RPC menjadi pesan yang ramah pengguna. */
function friendlyError(message: string): string {
  const m = message.toUpperCase()
  if (m.includes('FORBIDDEN')) return 'Hanya SuperAdmin yang dapat mengelola akun.'
  if (m.includes('UNAUTHORIZED')) return 'Sesi tidak valid. Silakan login ulang.'
  if (m.includes('NO_SCHOOL')) return 'Akun Anda belum terhubung ke sekolah.'
  if (m.includes('USERNAME_SUDAH_DIPAKAI')) return 'Username sudah dipakai akun lain.'
  if (m.includes('EMAIL_SUDAH_DIPAKAI')) return 'Email internal sudah dipakai akun lain.'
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
  return message
}

export function UsersPage() {
  const [rows, setRows] = useState<UserRow[]>([])
  const [teachers, setTeachers] = useState<TeacherOption[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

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

  async function loadUsers() {
    setLoading(true)
    const { data, error: err } = await supabase
      .from('users')
      .select(
        'id, full_name, email, primary_role, is_active, created_at, user_roles(role:roles(code,name)), user_identities(identity_type,value,is_primary)',
      )
      .order('full_name')
    if (err) setError(friendlyError(err.message))
    else setRows((data ?? []) as unknown as UserRow[])
    setLoading(false)
  }

  async function loadTeachers() {
    const { data } = await supabase
      .from('teachers')
      .select('id, full_name, nuptk')
      .is('user_id', null)
      .order('full_name')
      .limit(1000)
    setTeachers((data ?? []) as unknown as TeacherOption[])
  }

  useEffect(() => {
    void loadUsers()
    void loadTeachers()
  }, [])

  const filteredTeachers = useMemo(() => {
    const q = teacherQuery.trim().toLowerCase()
    if (!q) return teachers
    return teachers.filter(
      (t) => t.full_name.toLowerCase().includes(q) || (t.nuptk ?? '').includes(q),
    )
  }, [teachers, teacherQuery])

  const stats = useMemo(
    () => ({
      total: rows.length,
      active: rows.filter((r) => r.is_active).length,
      identities: rows.reduce((n, r) => n + (r.user_identities?.length ?? 0), 0),
      superadmin: rows.filter((r) => r.primary_role === 'superadmin' && r.is_active).length,
    }),
    [rows],
  )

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
    setActionValue(
      kind === 'role' ? user.primary_role : kind === 'rename' ? user.full_name : '',
    )
    setError(null)
    setNotice(null)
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

  async function submitCreate(e: React.FormEvent) {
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
        p_teacher_id: form.role === 'guru' || form.role === 'wali_kelas' ? form.teacher_id || null : null,
        p_student_id: form.role === 'siswa' ? studentMatch?.id ?? null : null,
      })
      if (err) throw new Error(err.message)
      const result = data as { username?: string }
      setShowCreate(false)
      setNotice(`Akun "${result?.username ?? form.username}" berhasil dibuat.`)
      await Promise.all([loadUsers(), loadTeachers()])
    } catch (e) {
      setError(friendlyError(e instanceof Error ? e.message : String(e)))
    } finally {
      setBusy(false)
    }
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

  async function submitAction(e: React.FormEvent) {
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
        if (!err) setNotice(`Role ${user.full_name} diubah menjadi ${ROLE_LABELS[actionValue as AppRole]}.`)
      } else if (kind === 'rename') {
        ;({ error: err } = await supabase.rpc('admin_update_account', {
          p_user_id: user.id,
          p_full_name: actionValue,
        }))
        if (!err) setNotice(`Nama tampilan diperbarui.`)
      } else if (kind === 'delete') {
        ;({ error: err } = await supabase.rpc('admin_delete_account', { p_user_id: user.id }))
        if (!err) setNotice(`Akun ${user.full_name} dihapus.`)
      }
      if (err) throw new Error(err.message)
      setAction(null)
      setActionValue('')
      await Promise.all([loadUsers(), loadTeachers()])
    } catch (e) {
      setError(friendlyError(e instanceof Error ? e.message : String(e)))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <PageHeader
        title="Pengguna & Role"
        description="Buat dan kelola akun login Admin, Operator, Guru, dan Siswa. Tidak ada service role di browser; semua aksi dijaga fungsi database dan RLS."
        actions={
          <button className="btn-primary" onClick={openCreate}>
            <UserPlus className="h-4 w-4" /> Tambah Akun
          </button>
        }
      />

      <div className="mb-4 space-y-2">
        {notice && <Alert tone="success" title="Berhasil">{notice}</Alert>}
        {error && <Alert tone="error" title="Gagal">{error}</Alert>}
      </div>

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="card card-pad">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Total akun</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{stats.total}</div>
        </div>
        <div className="card card-pad">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Akun aktif</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{stats.active}</div>
        </div>
        <div className="card card-pad">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Identitas login</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{stats.identities}</div>
          <div className="text-[11px] text-slate-400">username / NIP / NIPD / NISN / email</div>
        </div>
        <div className="card card-pad">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">SuperAdmin aktif</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{stats.superadmin}</div>
          <div className="text-[11px] text-slate-400">minimal 1 harus tersedia</div>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Spinner /> Memuat pengguna…
        </div>
      ) : rows.length === 0 ? (
        <EmptyState icon={<Users className="h-5 w-5" />} title="Belum ada pengguna" />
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
                {rows.map((u) => (
                  <tr key={u.id} className={u.is_active ? 'hover:bg-slate-50/60' : 'bg-slate-50/40'}>
                    <td className="td">
                      <div className="font-medium text-slate-800">{u.full_name}</div>
                      <div className="text-[11px] text-slate-400">{u.email ?? '—'}</div>
                      <div className="font-mono text-[10px] text-slate-400">{u.id.slice(0, 8)}…</div>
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
                        <button
                          className="btn-secondary !px-2 !py-1 text-xs"
                          onClick={() => openAction('rename', u)}
                          title="Ubah nama tampilan"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          className="btn-secondary !px-2 !py-1 text-xs"
                          onClick={() => openAction('password', u)}
                          title="Reset password"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                        </button>
                        <button
                          className="btn-secondary !px-2 !py-1 text-xs"
                          onClick={() => openAction('role', u)}
                          title="Ubah role"
                        >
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
        </div>
      )}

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
                    placeholder="cari nama / NUPTK guru belum bertaut"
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
                Ketik <strong>{action.user.full_name}</strong> atau lanjutkan untuk menghapus akun ini.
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

function Modal({
  title,
  description,
  onClose,
  children,
}: {
  title: string
  description?: string
  onClose: () => void
  children: React.ReactNode
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 sm:items-center">
      <div className="w-full max-w-lg rounded-2xl bg-white shadow-xl">
        <div className="flex items-start justify-between border-b border-slate-100 px-5 py-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-800">{title}</h2>
            {description && <p className="mt-0.5 text-xs text-slate-500">{description}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
            aria-label="Tutup"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="px-5 py-4">{children}</div>
      </div>
    </div>
  )
}
