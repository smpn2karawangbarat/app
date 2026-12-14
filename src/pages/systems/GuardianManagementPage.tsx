import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  CheckCircle2,
  Copy,
  KeyRound,
  Link2,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import { Alert, Badge, EmptyState, PageHeader, Spinner, StatCard } from '../../components/ui'
import { Modal } from '../../components/Modal'
import { Pagination, usePagination } from '../../components/Pagination'
import { formatTanggalId } from '../../lib/biodata-format'

interface GuardianLinkRow {
  link_id: string
  guardian_user_id: string
  username: string | null
  account_name: string
  relation: string
  is_primary: boolean
  is_active: boolean
  deactivated_reason: string | null
  verified_at: string | null
}

interface GuardianStudentItem {
  student_id: string
  full_name: string
  nisd: string
  nisn: string | null
  birth_date: string | null
  classroom_id: string | null
  classroom_name: string | null
  grade_level: number | null
  own_account: {
    user_id: string
    username: string
    is_active: boolean
    last_login_at: string | null
  } | null
  links: GuardianLinkRow[]
  active_codes_count: number
}

interface GenerateBatchResult {
  ok: boolean
  total: number
  created: number
  skipped: number
  errors: number
  password: string | null
  results: {
    student_id: string
    full_name: string
    nisd: string
    username?: string
    user_id?: string
    status: 'created' | 'skipped' | 'error'
    message?: string
  }[]
}

interface AccessCardItem {
  student_name: string
  nisd: string
  classroom_name: string | null
  username: string
  password: string
}

export default function GuardianManagementPage() {
  const { context } = useAuth()
  const roles = context?.roles?.length ? context.roles : context ? [context.primary_role] : []
  const isAdmin = roles.includes('superadmin') || roles.includes('operator')

  const [rows, setRows] = useState<GuardianStudentItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  const [gradeFilter, setGradeFilter] = useState<string>('all')
  const [classFilter, setClassFilter] = useState<string>('all')
  const [accountFilter, setAccountFilter] = useState<'all' | 'has_account' | 'no_account'>('all')
  const [search, setSearch] = useState('')
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())

  // Modal: Generate batch
  const [genOpen, setGenOpen] = useState(false)
  const [genPasswordMode, setGenPasswordMode] = useState<'auto' | 'custom'>('auto')
  const [genCustomPassword, setGenCustomPassword] = useState('')
  const [genBusy, setGenBusy] = useState(false)
  const [genResult, setGenResult] = useState<GenerateBatchResult | null>(null)

  // Print cards state
  const [printCards, setPrintCards] = useState<AccessCardItem[]>([])

  // Modal: Link code
  const [codeTarget, setCodeTarget] = useState<GuardianStudentItem | null>(null)
  const [codeRelation, setCodeRelation] = useState<'ayah' | 'ibu' | 'wali'>('ayah')
  const [codeBusy, setCodeBusy] = useState(false)
  const [generatedCode, setGeneratedCode] = useState<{
    code: string
    relation: string
    expires_at: string
    student_name: string
  } | null>(null)

  // Modal: Reset password
  const [resetTarget, setResetTarget] = useState<{
    user_id: string
    username: string
    student_name: string
    nisd: string
    classroom_name: string | null
  } | null>(null)
  const [resetPassword, setResetPassword] = useState('')
  const [resetBusy, setResetBusy] = useState(false)

  // Modal: Toggle link active
  const [linkTarget, setLinkTarget] = useState<{
    student_name: string
    link: GuardianLinkRow
  } | null>(null)
  const [linkReason, setLinkReason] = useState('')
  const [linkBusy, setLinkBusy] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    const { data, error: err } = await supabase.rpc('guardian_list_accounts', {
      p_classroom_id: null,
      p_search: null,
    })
    if (err) {
      setError(err.message)
      setRows([])
    } else {
      setRows(((data as { students?: GuardianStudentItem[] })?.students ?? []))
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const classroomOptions = useMemo(() => {
    const map = new Map<string, { id: string; name: string; grade_level: number | null }>()
    for (const r of rows) {
      if (r.classroom_id && r.classroom_name) {
        if (gradeFilter !== 'all' && String(r.grade_level) !== gradeFilter) continue
        map.set(r.classroom_id, { id: r.classroom_id, name: r.classroom_name, grade_level: r.grade_level })
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'id', { numeric: true }))
  }, [rows, gradeFilter])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rows.filter((r) => {
      if (gradeFilter !== 'all' && String(r.grade_level ?? '') !== gradeFilter) return false
      if (classFilter !== 'all' && r.classroom_id !== classFilter) return false
      if (accountFilter === 'has_account' && !r.own_account) return false
      if (accountFilter === 'no_account' && r.own_account) return false
      if (!q) return true
      return (
        r.full_name.toLowerCase().includes(q) ||
        r.nisd.toLowerCase().includes(q) ||
        (r.nisn ?? '').toLowerCase().includes(q) ||
        (r.own_account?.username ?? '').toLowerCase().includes(q)
      )
    })
  }, [rows, gradeFilter, classFilter, accountFilter, search])

  const summary = useMemo(() => {
    let withAccount = 0
    let activeLinks = 0
    let inactiveLinks = 0
    for (const r of rows) {
      if (r.own_account) withAccount++
      for (const l of r.links) {
        if (l.is_active) activeLinks++
        else inactiveLinks++
      }
    }
    return {
      total: rows.length,
      withAccount,
      withoutAccount: rows.length - withAccount,
      activeLinks,
      inactiveLinks,
    }
  }, [rows])

  const pagination = usePagination(filtered.length, 25)
  useEffect(() => {
    pagination.setPage(1)
  }, [gradeFilter, classFilter, accountFilter, search, pagination.setPage])

  const pageRows = filtered.slice(
    (pagination.page - 1) * pagination.pageSize,
    pagination.page * pagination.pageSize,
  )

  function toggleSelect(studentId: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(studentId)) {
        next.delete(studentId)
      } else {
        if (next.size >= 50) {
          setError('Maksimal 50 siswa dapat dipilih dalam 1 batch.')
          return prev
        }
        next.add(studentId)
      }
      return next
    })
  }

  function selectFirst50WithoutAccount() {
    const candidates = filtered.filter((r) => !r.own_account).slice(0, 50)
    setSelectedIds(new Set(candidates.map((c) => c.student_id)))
    setError(null)
  }

  async function handleBatchGenerate() {
    const ids = Array.from(selectedIds)
    if (ids.length === 0) return
    if (ids.length > 50) {
      setError('Maksimal 50 siswa per batch.')
      return
    }
    if (genPasswordMode === 'custom' && genCustomPassword.length < 8) {
      setError('Password custom minimal 8 karakter.')
      return
    }

    setGenBusy(true)
    setError(null)
    setMsg(null)
    const { data, error: err } = await supabase.rpc('guardian_generate_accounts', {
      p_student_ids: ids,
      p_password: genPasswordMode === 'custom' ? genCustomPassword : null,
    })
    setGenBusy(false)

    if (err) {
      setError(err.message)
      return
    }

    const res = data as GenerateBatchResult
    setGenResult(res)

    const cards: AccessCardItem[] = []
    for (const item of res.results) {
      if (item.status === 'created' && item.username && res.password) {
        const stu = rows.find((r) => r.student_id === item.student_id)
        cards.push({
          student_name: item.full_name,
          nisd: item.nisd,
          classroom_name: stu?.classroom_name ?? null,
          username: item.username,
          password: res.password,
        })
      }
    }
    if (cards.length > 0) {
      setPrintCards(cards)
    }

    setMsg(
      `Batch selesai: ${res.created} akun dibuat, ${res.skipped} dilewati, ${res.errors} galat.`,
    )
    setSelectedIds(new Set())
    await load()
  }

  async function handleCreateLinkCode() {
    if (!codeTarget) return
    setCodeBusy(true)
    setError(null)
    const { data, error: err } = await supabase.rpc('guardian_create_link_code', {
      p_student_id: codeTarget.student_id,
      p_relation: codeRelation,
    })
    setCodeBusy(false)
    if (err) {
      setError(err.message)
      return
    }
    setGeneratedCode(
      data as { code: string; relation: string; expires_at: string; student_name: string },
    )
    await load()
  }

  async function handleResetPassword() {
    if (!resetTarget || resetPassword.length < 8) return
    setResetBusy(true)
    setError(null)
    const { error: err } = await supabase.rpc('guardian_reset_password', {
      p_user_id: resetTarget.user_id,
      p_password: resetPassword,
    })
    setResetBusy(false)
    if (err) {
      setError(err.message)
      return
    }
    setPrintCards([
      {
        student_name: resetTarget.student_name,
        nisd: resetTarget.nisd,
        classroom_name: resetTarget.classroom_name,
        username: resetTarget.username,
        password: resetPassword,
      },
    ])
    setMsg(`Password akun ${resetTarget.username} berhasil direset. Kartu akses siap dicetak.`)
    setResetTarget(null)
    setResetPassword('')
  }

  async function handleToggleLinkActive() {
    if (!linkTarget) return
    const nextActive = !linkTarget.link.is_active
    if (!nextActive && !linkReason.trim()) {
      setError('Alasan penonaktifan tautan wajib diisi.')
      return
    }
    setLinkBusy(true)
    setError(null)
    const { error: err } = await supabase.rpc('guardian_set_active', {
      p_link_id: linkTarget.link.link_id,
      p_is_active: nextActive,
      p_reason: nextActive ? null : linkReason.trim(),
    })
    setLinkBusy(false)
    if (err) {
      setError(err.message)
      return
    }
    setMsg(
      nextActive
        ? `Tautan ${linkTarget.link.username ?? linkTarget.link.account_name} ke ${linkTarget.student_name} diaktifkan kembali.`
        : `Tautan ${linkTarget.link.username ?? linkTarget.link.account_name} ke ${linkTarget.student_name} dinonaktifkan.`,
    )
    setLinkTarget(null)
    setLinkReason('')
    await load()
  }

  function triggerPrintCards(cards: AccessCardItem[]) {
    setPrintCards(cards)
    setTimeout(() => window.print(), 150)
  }

  return (
    <div>
      {/* Halaman Normal (sembunyi saat print jika printCards ada) */}
      <div className={printCards.length > 0 ? 'no-print' : undefined}>
        <PageHeader
          title="Manajemen Akun & Tautan Orang Tua"
          description="Buat akun tunggal ortu-<NIPD> (maks 50 per batch), cetak Kartu Akses, terbitkan kode tautan 8 karakter untuk saudara sekandung, dan kelola tautan aktif."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => void load()}
                disabled={loading}
              >
                <RefreshCw className="h-4 w-4" /> Muat Ulang
              </button>
              {printCards.length > 0 && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => window.print()}
                >
                  <Printer className="h-4 w-4" /> Cetak {printCards.length} Kartu Akses
                </button>
              )}
              {isAdmin && (
                <button
                  type="button"
                  className="btn-primary"
                  disabled={selectedIds.size === 0}
                  onClick={() => {
                    setGenResult(null)
                    setGenOpen(true)
                  }}
                >
                  <UserPlus className="h-4 w-4" /> Buat Akun Ortu ({selectedIds.size})
                </button>
              )}
            </div>
          }
        />

        {error && (
          <div className="mb-4">
            <Alert tone="error" title="Terjadi Kesalahan">{error}</Alert>
          </div>
        )}
        {msg && (
          <div className="mb-4">
            <Alert tone="success" title="Berhasil">{msg}</Alert>
          </div>
        )}

        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Total Siswa" value={summary.total} icon={<Users className="h-5 w-5" />} tone="brand" />
          <StatCard label="Punya Akun Ortu" value={summary.withAccount} icon={<CheckCircle2 className="h-5 w-5" />} tone="blue" />
          <StatCard label="Belum Punya Akun" value={summary.withoutAccount} icon={<UserPlus className="h-5 w-5" />} tone="amber" />
          <StatCard
            label="Tautan Aktif"
            value={summary.activeLinks}
            hint={summary.inactiveLinks > 0 ? `${summary.inactiveLinks} dinonaktifkan` : 'Semua aktif'}
            icon={<Link2 className="h-5 w-5" />}
            tone="violet"
          />
        </div>

        {/* Filter Bar */}
        <div className="card card-pad mb-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label className="label">Tingkat</label>
              <select
                className="input"
                value={gradeFilter}
                onChange={(e) => {
                  setGradeFilter(e.target.value)
                  setClassFilter('all')
                }}
              >
                <option value="all">Semua Tingkat</option>
                <option value="7">Kelas 7</option>
                <option value="8">Kelas 8</option>
                <option value="9">Kelas 9</option>
              </select>
            </div>
            <div>
              <label className="label">Rombel</label>
              <select
                className="input"
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
              >
                <option value="all">Semua Rombel</option>
                {classroomOptions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Status Akun</label>
              <select
                className="input"
                value={accountFilter}
                onChange={(e) => setAccountFilter(e.target.value as 'all' | 'has_account' | 'no_account')}
              >
                <option value="all">Semua</option>
                <option value="no_account">Belum Punya Akun</option>
                <option value="has_account">Sudah Punya Akun</option>
              </select>
            </div>
            <div className="lg:col-span-2">
              <label className="label">Cari Siswa / NIPD / Username</label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  className="input pl-9"
                  placeholder="Nama siswa, NIPD, NISN, atau ortu-..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
          </div>

          {isAdmin && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
              <div className="text-slate-600">
                Terpilih: <strong>{selectedIds.size}</strong> / 50 siswa per batch
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn-secondary !py-1 text-xs"
                  onClick={selectFirst50WithoutAccount}
                >
                  Pilih 50 Siswa Belum Punya Akun
                </button>
                {selectedIds.size > 0 && (
                  <button
                    type="button"
                    className="btn-secondary !py-1 text-xs"
                    onClick={() => setSelectedIds(new Set())}
                  >
                    Kosongkan Pilihan
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Table */}
        <div className="card overflow-hidden">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-slate-500">
              <Spinner /> Memuat daftar siswa & akun orang tua...
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={<Users className="h-8 w-8" />}
              title="Tidak Ada Siswa Ditemukan"
              description="Ubah filter tingkat, rombel, atau kata kunci pencarian."
            />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-sm">
                  <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
                    <tr>
                      {isAdmin && <th className="w-10 px-3 py-2.5">Pilih</th>}
                      <th className="px-3 py-2.5">Siswa</th>
                      <th className="px-3 py-2.5">Rombel</th>
                      <th className="px-3 py-2.5">Akun Primer (ortu-&lt;NIPD&gt;)</th>
                      <th className="px-3 py-2.5">Tautan Orang Tua</th>
                      <th className="px-3 py-2.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pageRows.map((row) => {
                      const checked = selectedIds.has(row.student_id)
                      return (
                        <tr key={row.student_id} className="hover:bg-slate-50/60">
                          {isAdmin && (
                            <td className="px-3 py-2.5">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleSelect(row.student_id)}
                                aria-label={`Pilih ${row.full_name}`}
                              />
                            </td>
                          )}
                          <td className="px-3 py-2.5">
                            <div className="font-medium text-slate-900">{row.full_name}</div>
                            <div className="text-xs text-slate-500">
                              NIPD {row.nisd}
                              {row.birth_date ? ` · Lahir ${formatTanggalId(row.birth_date)}` : ''}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-slate-700">{row.classroom_name ?? '—'}</td>
                          <td className="px-3 py-2.5">
                            {row.own_account ? (
                              <div className="space-y-0.5">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-mono text-xs font-semibold text-slate-800">
                                    {row.own_account.username}
                                  </span>
                                  <Badge tone={row.own_account.is_active ? 'green' : 'red'} className="text-[10px]">
                                    {row.own_account.is_active ? 'Aktif' : 'Nonaktif'}
                                  </Badge>
                                </div>
                                {isAdmin && (
                                  <button
                                    type="button"
                                    className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-600 hover:underline"
                                    onClick={() => {
                                      setResetTarget({
                                        user_id: row.own_account!.user_id,
                                        username: row.own_account!.username,
                                        student_name: row.full_name,
                                        nisd: row.nisd,
                                        classroom_name: row.classroom_name,
                                      })
                                      setResetPassword('')
                                    }}
                                  >
                                    <KeyRound className="h-3 w-3" /> Reset Password
                                  </button>
                                )}
                              </div>
                            ) : (
                              <Badge tone="slate">Belum dibuat</Badge>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            {row.links.length === 0 ? (
                              <span className="text-xs text-slate-400">Belum ada tautan</span>
                            ) : (
                              <div className="space-y-1">
                                {row.links.map((lk) => (
                                  <div
                                    key={lk.link_id}
                                    className="flex flex-wrap items-center gap-1.5 text-xs"
                                  >
                                    <span className="font-mono text-slate-700">
                                      {lk.username ?? lk.account_name}
                                    </span>
                                    <Badge tone={lk.is_active ? 'blue' : 'red'} className="text-[10px]">
                                      {lk.relation} · {lk.is_active ? 'Aktif' : 'Nonaktif'}
                                    </Badge>
                                    {isAdmin && (
                                      <button
                                        type="button"
                                        className={`text-[11px] font-medium hover:underline ${
                                          lk.is_active ? 'text-red-600' : 'text-emerald-600'
                                        }`}
                                        onClick={() => {
                                          setLinkTarget({ student_name: row.full_name, link: lk })
                                          setLinkReason('')
                                        }}
                                      >
                                        {lk.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                                      </button>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <button
                              type="button"
                              className="btn-secondary !px-2.5 !py-1 text-xs"
                              onClick={() => {
                                setCodeTarget(row)
                                setCodeRelation('ayah')
                                setGeneratedCode(null)
                              }}
                            >
                              <Link2 className="h-3.5 w-3.5" /> Kode Tautan
                              {row.active_codes_count > 0 ? ` (${row.active_codes_count})` : ''}
                            </button>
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
            </>
          )}
        </div>
      </div>

      {/* Area Cetak Kartu Akses Orang Tua (A4 grid) */}
      {printCards.length > 0 && (
        <div className="mt-6 print:mt-0">
          <div className="no-print mb-3 flex items-center justify-between rounded-lg border border-brand-200 bg-brand-50 px-4 py-3">
            <div className="text-sm text-brand-900">
              <strong>{printCards.length} Kartu Akses Orang Tua</strong> siap dicetak (Ctrl+P / tombol Cetak).
            </div>
            <div className="flex gap-2">
              <button type="button" className="btn-secondary" onClick={() => setPrintCards([])}>
                Tutup Pratinjau Kartu
              </button>
              <button type="button" className="btn-primary" onClick={() => triggerPrintCards(printCards)}>
                <Printer className="h-4 w-4" /> Cetak Sekarang
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 print:grid-cols-2">
            {printCards.map((c) => (
              <div
                key={`${c.username}-${c.nisd}`}
                className="break-inside-avoid rounded-xl border-2 border-slate-800 bg-white p-4 text-xs shadow-sm print:shadow-none"
              >
                <div className="border-b border-slate-300 pb-2">
                  <div className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                    Kartu Akses Portal Orang Tua
                  </div>
                  <div className="text-sm font-bold text-slate-900">
                    {context?.school_name ?? 'SIM Sekolah'}
                  </div>
                </div>
                <div className="mt-2.5 space-y-1 text-slate-700">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Nama Siswa:</span>
                    <span className="font-semibold text-slate-900">{c.student_name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">NIPD / Kelas:</span>
                    <span className="font-medium">
                      {c.nisd} {c.classroom_name ? `· ${c.classroom_name}` : ''}
                    </span>
                  </div>
                  <div className="mt-2 rounded-lg bg-slate-100 p-2">
                    <div className="flex justify-between">
                      <span className="text-slate-600">Username:</span>
                      <span className="font-mono font-bold text-slate-900">{c.username}</span>
                    </div>
                    <div className="mt-1 flex justify-between">
                      <span className="text-slate-600">Password Awal:</span>
                      <span className="font-mono font-bold text-slate-900">{c.password}</span>
                    </div>
                  </div>
                </div>
                <div className="mt-2 text-[10px] text-slate-500">
                  Segera ubah password setelah login pertama di menu Akun &amp; Tautan.
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Modal: Generate Akun Batch */}
      {genOpen && (
        <Modal
          title="Buat Akun Orang Tua (ortu-<NIPD>)"
          description={`Akan membuat akun untuk ${selectedIds.size} siswa terpilih (maks 50/batch). Siswa yang sudah memiliki akun akan dilewati otomatis.`}
          onClose={() => setGenOpen(false)}
          size="lg"
        >
          <div className="space-y-4">
            <div className="space-y-2">
              <label className="label">Mode Password Awal</label>
              <div className="flex flex-wrap gap-4 text-sm">
                <label className="inline-flex cursor-pointer items-center gap-2">
                  <input
                    type="radio"
                    name="gen_pwd_mode"
                    checked={genPasswordMode === 'auto'}
                    onChange={() => setGenPasswordMode('auto')}
                  />
                  <span>Acak Otomatis (12 karakter per batch)</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2">
                  <input
                    type="radio"
                    name="gen_pwd_mode"
                    checked={genPasswordMode === 'custom'}
                    onChange={() => setGenPasswordMode('custom')}
                  />
                  <span>Tentukan Password Sendiri (min. 8 karakter)</span>
                </label>
              </div>
              {genPasswordMode === 'custom' && (
                <input
                  type="text"
                  className="input mt-2 font-mono"
                  placeholder="Minimal 8 karakter"
                  value={genCustomPassword}
                  onChange={(e) => setGenCustomPassword(e.target.value)}
                />
              )}
            </div>

            {genResult && (
              <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Hasil: <strong>{genResult.created}</strong> dibuat ·{' '}
                    <strong>{genResult.skipped}</strong> dilewati ·{' '}
                    <strong>{genResult.errors}</strong> galat
                  </span>
                  {genResult.password && (
                    <Badge tone="blue" className="font-mono">
                      Password Batch: {genResult.password}
                    </Badge>
                  )}
                </div>
                <div className="max-h-48 overflow-y-auto rounded border border-slate-200 bg-white">
                  <table className="min-w-full divide-y divide-slate-100 text-xs">
                    <tbody>
                      {genResult.results.map((r) => (
                        <tr key={r.student_id}>
                          <td className="px-2 py-1 font-medium">{r.full_name}</td>
                          <td className="px-2 py-1 font-mono text-slate-600">{r.username ?? r.nisd}</td>
                          <td className="px-2 py-1">
                            <Badge
                              tone={
                                r.status === 'created'
                                  ? 'green'
                                  : r.status === 'skipped'
                                    ? 'amber'
                                    : 'red'
                              }
                              className="text-[10px]"
                            >
                              {r.status}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setGenOpen(false)}>
                Tutup
              </button>
              {genResult && printCards.length > 0 && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    setGenOpen(false)
                    setTimeout(() => window.print(), 150)
                  }}
                >
                  <Printer className="h-4 w-4" /> Cetak Kartu Akses
                </button>
              )}
              {!genResult && (
                <button
                  type="button"
                  className="btn-primary"
                  disabled={genBusy}
                  onClick={() => void handleBatchGenerate()}
                >
                  {genBusy ? <Spinner /> : <UserPlus className="h-4 w-4" />} Generate Akun
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}

      {/* Modal: Buat Kode Tautan 8 Karakter */}
      {codeTarget && (
        <Modal
          title={`Kode Tautan Anak — ${codeTarget.full_name}`}
          description="Berikan kode ini kepada orang tua yang sudah memiliki akun Portal Orang Tua (mis. kakak/adik) untuk menautkan anak ini."
          onClose={() => setCodeTarget(null)}
        >
          <div className="space-y-4">
            {!generatedCode ? (
              <>
                <div>
                  <label className="label">Hubungan Orang Tua/Wali</label>
                  <select
                    className="input"
                    value={codeRelation}
                    onChange={(e) => setCodeRelation(e.target.value as 'ayah' | 'ibu' | 'wali')}
                  >
                    <option value="ayah">Ayah</option>
                    <option value="ibu">Ibu</option>
                    <option value="wali">Wali</option>
                  </select>
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" className="btn-secondary" onClick={() => setCodeTarget(null)}>
                    Batal
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={codeBusy}
                    onClick={() => void handleCreateLinkCode()}
                  >
                    {codeBusy ? <Spinner /> : <Link2 className="h-4 w-4" />} Terbitkan Kode (14 Hari)
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-center">
                  <div className="text-xs font-medium text-emerald-700">
                    Kode Tautan ({generatedCode.relation.toUpperCase()})
                  </div>
                  <div className="mt-1 font-mono text-3xl font-bold tracking-widest text-emerald-900">
                    {generatedCode.code}
                  </div>
                  <div className="mt-2 text-xs text-emerald-700">
                    Berlaku hingga {new Date(generatedCode.expires_at).toLocaleDateString('id-ID')} ·
                    Verifikasi dengan tanggal lahir siswa.
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      void navigator.clipboard?.writeText(generatedCode.code)
                      setMsg(`Kode ${generatedCode.code} disalin ke clipboard.`)
                    }}
                  >
                    <Copy className="h-4 w-4" /> Salin Kode
                  </button>
                  <button type="button" className="btn-primary" onClick={() => setCodeTarget(null)}>
                    Selesai
                  </button>
                </div>
              </>
            )}
          </div>
        </Modal>
      )}

      {/* Modal: Reset Password Akun Ortu */}
      {resetTarget && (
        <Modal
          title={`Reset Password — ${resetTarget.username}`}
          description={`Siswa: ${resetTarget.student_name} (NIPD ${resetTarget.nisd})`}
          onClose={() => setResetTarget(null)}
        >
          <div className="space-y-4">
            <div>
              <label className="label">Password Baru (Minimal 8 Karakter)</label>
              <input
                type="text"
                className="input font-mono"
                placeholder="Masukkan password baru..."
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setResetTarget(null)}>
                Batal
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={resetBusy || resetPassword.length < 8}
                onClick={() => void handleResetPassword()}
              >
                {resetBusy ? <Spinner /> : <KeyRound className="h-4 w-4" />} Simpan Password Baru
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal: Aktif/Nonaktifkan Tautan */}
      {linkTarget && (
        <Modal
          title={linkTarget.link.is_active ? 'Nonaktifkan Tautan Orang Tua' : 'Aktifkan Kembali Tautan'}
          description={`${linkTarget.link.username ?? linkTarget.link.account_name} ↔ ${linkTarget.student_name}`}
          onClose={() => setLinkTarget(null)}
        >
          <div className="space-y-4">
            {linkTarget.link.is_active ? (
              <div>
                <Alert tone="warning" title="Perhatian">
                  Orang tua ini tidak akan dapat melihat atau mengedit data siswa setelah tautan dinonaktifkan (misalnya sengketa hak asuh atau pindah sekolah).
                </Alert>
                <div className="mt-3">
                  <label className="label">Alasan Penonaktifan (Wajib)</label>
                  <textarea
                    className="input min-h-[80px]"
                    placeholder="Contoh: Sengketa hak asuh / permintaan wali resmi"
                    value={linkReason}
                    onChange={(e) => setLinkReason(e.target.value)}
                  />
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-600">
                Aktifkan kembali akses tautan ini? Alasan sebelumnya:{' '}
                <strong>{linkTarget.link.deactivated_reason || '—'}</strong>
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setLinkTarget(null)}>
                Batal
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={linkBusy || (linkTarget.link.is_active && !linkReason.trim())}
                onClick={() => void handleToggleLinkActive()}
              >
                {linkBusy ? (
                  <Spinner />
                ) : linkTarget.link.is_active ? (
                  <ShieldAlert className="h-4 w-4" />
                ) : (
                  <ShieldCheck className="h-4 w-4" />
                )}
                {linkTarget.link.is_active ? 'Konfirmasi Nonaktifkan' : 'Aktifkan Tautan'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
