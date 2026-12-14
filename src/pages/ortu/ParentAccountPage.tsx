import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft,
  CheckCircle2,
  Key,
  Users,
  UserPlus,
  AlertTriangle,
} from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import { Alert, Badge, PageHeader, Spinner } from '../../components/ui'
import { Modal } from '../../components/Modal'
import { BIODATA_STATUS_META, type BiodataWorkflowStatus } from '../../lib/biodata-types'

interface LinkCodeRedeemResult {
  ok: boolean
  link_id?: string
  student_id?: string
  student_name?: string
  relation?: string
  error?: string
  message?: string
  attempts?: number
  attempts_left?: number
  locked_until?: string
}

interface LinkedChildRow {
  student_id: string
  full_name: string
  nisd: string
  classroom_name: string | null
  link_relation: string
  is_primary: boolean
  biodata_status: string
}

export default function ParentAccountPage() {
  const { context } = useAuth()
  const [username, setUsername] = useState<string | null>(null)
  const [children, setChildren] = useState<LinkedChildRow[]>([])
  const [loadingChildren, setLoadingChildren] = useState(true)

  const [code, setCode] = useState('')
  const [birthDate, setBirthDate] = useState('')
  const [redeeming, setRedeeming] = useState(false)
  const [result, setResult] = useState<LinkCodeRedeemResult | null>(null)

  const [showChangePassword, setShowChangePassword] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [pwdMsg, setPwdMsg] = useState<string | null>(null)
  const [pwdError, setPwdError] = useState<string | null>(null)
  const [changingPassword, setChangingPassword] = useState(false)

  const loadAccountData = useCallback(async () => {
    setLoadingChildren(true)
    const [overviewRes, idRes] = await Promise.all([
      supabase.rpc('parent_children_overview'),
      context?.user_id
        ? supabase
            .from('user_identities')
            .select('value')
            .eq('user_id', context.user_id)
            .eq('identity_type', 'username')
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ])

    if (!overviewRes.error && overviewRes.data) {
      setChildren(((overviewRes.data as { children?: LinkedChildRow[] }).children ?? []))
    }
    if (idRes.data) {
      setUsername((idRes.data as { value: string }).value)
    }
    setLoadingChildren(false)
  }, [context?.user_id])

  useEffect(() => {
    void loadAccountData()
  }, [loadAccountData])

  async function handleRedeem() {
    if (!code.trim() || !birthDate.trim()) {
      setResult({
        ok: false,
        error: 'REQUIRED',
        message: 'Kode tautan dan tanggal lahir wajib diisi.',
      })
      return
    }
    setRedeeming(true)
    setResult(null)

    const { data, error } = await supabase.rpc('guardian_redeem_link_code', {
      p_code: code.trim(),
      p_birth_date: birthDate.trim(),
    })

    setRedeeming(false)
    if (error) {
      setResult({
        ok: false,
        error: 'RPC_ERROR',
        message: error.message,
      })
    } else {
      const res = data as LinkCodeRedeemResult
      setResult(res)
      if (res.ok) {
        setCode('')
        setBirthDate('')
        await loadAccountData()
      }
    }
  }

  async function handleChangePassword() {
    setPwdMsg(null)
    setPwdError(null)

    if (!currentPassword || !newPassword || !confirmPassword) {
      setPwdError('Semua kolom wajib diisi.')
      return
    }
    if (newPassword.length < 8) {
      setPwdError('Password baru minimal 8 karakter.')
      return
    }
    if (newPassword !== confirmPassword) {
      setPwdError('Konfirmasi password tidak cocok.')
      return
    }

    setChangingPassword(true)
    const { data: userData } = await supabase.auth.getUser()
    const { error: verifyError } = await supabase.auth.signInWithPassword({
      email: userData.user?.email ?? context?.email ?? '',
      password: currentPassword,
    })

    if (verifyError) {
      setPwdError('Password lama salah.')
      setChangingPassword(false)
      return
    }

    const { error: updateError } = await supabase.auth.updateUser({
      password: newPassword,
    })

    setChangingPassword(false)
    if (updateError) {
      setPwdError(updateError.message)
      return
    }

    setPwdMsg('Password berhasil diubah.')
    setCurrentPassword('')
    setNewPassword('')
    setConfirmPassword('')
    setTimeout(() => {
      setShowChangePassword(false)
      setPwdMsg(null)
    }, 1500)
  }

  return (
    <div>
      <PageHeader
        title="Kelola Akun & Tautan Anak"
        description="Tebus kode tautan untuk menambahkan anak tambahan, kelola tautan yang sudah ada, dan ubah password akun Anda."
        actions={
          <Link to="/ortu" className="btn-secondary">
            <ArrowLeft className="h-4 w-4" /> Anak Saya
          </Link>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Card: Tebus Kode Tautan */}
        <div className="card card-pad">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800">
            <UserPlus className="h-4 w-4 text-brand-600" />
            Tebus Kode Tautan Anak Tambahan
          </div>
          <p className="mb-4 text-xs text-slate-500">
            Hubungi Wali Kelas atau Operator untuk mendapatkan kode tautan 8 karakter. Verifikasi dengan tanggal lahir anak.
          </p>

          <div className="space-y-3">
            <div>
              <label className="label">Kode Tautan 8 Karakter</label>
              <input
                type="text"
                className="input font-mono uppercase tracking-wider"
                placeholder="Contoh: A3BC5XYZ"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                maxLength={12}
                disabled={redeeming}
              />
            </div>

            <div>
              <label className="label">Tanggal Lahir Anak (DDMMYYYY atau YYYY-MM-DD)</label>
              <input
                type="text"
                className="input"
                placeholder="Contoh: 15082012 atau 2012-08-15"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                disabled={redeeming}
              />
              <div className="mt-1 text-xs text-slate-400">
                Masukkan 8 digit tanggal lahir (DDMMYYYY) atau format YYYY-MM-DD.
              </div>
            </div>

            {result && (
              <div className="mt-3">
                {result.ok ? (
                  <Alert tone="success" title="Berhasil Menautkan Anak">
                    Anak <strong>{result.student_name}</strong> berhasil ditautkan sebagai{' '}
                    {result.relation === 'ayah' ? 'Ayah' : result.relation === 'ibu' ? 'Ibu' : 'Wali'}.
                  </Alert>
                ) : (
                  <Alert tone="error" title="Gagal Menebus Kode">
                    {result.message || 'Terjadi kesalahan saat menebus kode tautan.'}
                    {result.attempts_left !== undefined && result.attempts_left > 0 && (
                      <div className="mt-1 text-xs">
                        Sisa percobaan: <strong>{result.attempts_left}</strong>
                      </div>
                    )}
                    {result.locked_until && (
                      <div className="mt-1 flex items-center gap-1 text-xs">
                        <AlertTriangle className="h-3 w-3" />
                        Kode terkunci hingga {new Date(result.locked_until).toLocaleString('id-ID')}
                      </div>
                    )}
                  </Alert>
                )}
              </div>
            )}

            <button
              type="button"
              className="btn-primary w-full"
              onClick={() => void handleRedeem()}
              disabled={redeeming || !code.trim() || !birthDate.trim()}
            >
              {redeeming ? <Spinner /> : <CheckCircle2 className="h-4 w-4" />}
              Tebus Kode Tautan
            </button>
          </div>
        </div>

        {/* Card: Pengaturan Akun */}
        <div className="card card-pad">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800">
            <Key className="h-4 w-4 text-brand-600" />
            Pengaturan Akun
          </div>

          <div className="space-y-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Username Login</span>
                <span className="font-mono font-semibold text-slate-800">
                  {username ?? context?.email ?? '—'}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
                <span>Nama Akun</span>
                <span>{context?.full_name ?? '—'}</span>
              </div>
            </div>

            <button
              type="button"
              className="btn-secondary w-full"
              onClick={() => setShowChangePassword(true)}
            >
              <Key className="h-4 w-4" />
              Ubah Password
            </button>

            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
              <div className="mb-1 flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-3.5 w-3.5" />
                Keamanan Akun
              </div>
              <ul className="ml-5 list-disc space-y-0.5">
                <li>Jangan bagikan password Anda kepada siapa pun.</li>
                <li>Setelah 5 kali percobaan kode tautan salah, kode akan terkunci 15 menit.</li>
                <li>Semua akses data anak tercatat di audit log sekolah.</li>
              </ul>
            </div>
          </div>
        </div>

        {/* Card: Daftar Anak Tertaut */}
        <div className="card card-pad lg:col-span-2">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800">
            <Users className="h-4 w-4 text-brand-600" />
            Daftar Anak Tertaut ({children.length})
          </div>

          {loadingChildren ? (
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <Spinner /> Memuat daftar anak...
            </div>
          ) : children.length === 0 ? (
            <p className="text-sm text-slate-500">Belum ada anak tertaut pada akun Anda.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Nama Lengkap</th>
                    <th className="px-3 py-2">NIPD</th>
                    <th className="px-3 py-2">Kelas</th>
                    <th className="px-3 py-2">Hubungan</th>
                    <th className="px-3 py-2">Status Biodata</th>
                    <th className="px-3 py-2">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {children.map((c) => {
                    const meta = BIODATA_STATUS_META[c.biodata_status as BiodataWorkflowStatus] ?? BIODATA_STATUS_META.draft
                    return (
                      <tr key={c.student_id}>
                        <td className="px-3 py-2 font-medium text-slate-800">
                          {c.full_name}
                          {c.is_primary && (
                            <Badge tone="green" className="ml-2 text-[10px]">
                              Primer
                            </Badge>
                          )}
                        </td>
                        <td className="px-3 py-2 font-mono text-xs text-slate-600">{c.nisd}</td>
                        <td className="px-3 py-2 text-slate-600">{c.classroom_name ?? '—'}</td>
                        <td className="px-3 py-2 text-slate-600">
                          {c.link_relation === 'ayah' ? 'Ayah' : c.link_relation === 'ibu' ? 'Ibu' : 'Wali'}
                        </td>
                        <td className="px-3 py-2">
                          <Badge tone={meta.tone} className="text-[10px]">
                            {meta.label}
                          </Badge>
                        </td>
                        <td className="px-3 py-2">
                          <Link
                            to={`/ortu/anak/${c.student_id}`}
                            className="text-xs font-medium text-brand-600 hover:underline"
                          >
                            Lihat Detail
                          </Link>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Modal Ubah Password */}
      {showChangePassword && (
        <Modal
          title="Ubah Password Akun"
          onClose={() => {
            setShowChangePassword(false)
            setCurrentPassword('')
            setNewPassword('')
            setConfirmPassword('')
            setPwdMsg(null)
            setPwdError(null)
          }}
        >
          <div className="space-y-4">
            {pwdError && (
              <Alert tone="error" title="Gagal">
                {pwdError}
              </Alert>
            )}
            {pwdMsg && (
              <Alert tone="success" title="Berhasil">
                {pwdMsg}
              </Alert>
            )}

            <div>
              <label className="label">Password Lama</label>
              <input
                type="password"
                className="input"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                disabled={changingPassword}
              />
            </div>

            <div>
              <label className="label">Password Baru (Min. 8 Karakter)</label>
              <input
                type="password"
                className="input"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                disabled={changingPassword}
              />
            </div>

            <div>
              <label className="label">Konfirmasi Password Baru</label>
              <input
                type="password"
                className="input"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                disabled={changingPassword}
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setShowChangePassword(false)}
                disabled={changingPassword}
              >
                Batal
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={() => void handleChangePassword()}
                disabled={changingPassword}
              >
                {changingPassword ? <Spinner /> : <CheckCircle2 className="h-4 w-4" />}
                Ubah Password
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
