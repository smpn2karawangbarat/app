import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  School,
  User,
  Lock,
  LogIn,
  ShieldCheck,
  Info,
  CalendarDays,
  KeyRound,
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { usePeriod } from '../context/PeriodContext'
import { isSupabaseConfigured } from '../lib/supabase'
import { Alert, Spinner } from '../components/ui'

const DEMO_ACCOUNTS = [
  { username: 'admin', label: 'SuperAdmin' },
  { username: 'operator', label: 'Operator' },
  { username: 'kepsek', label: 'Kepala Sekolah' },
  { username: 'guru', label: 'Guru / Wali Kelas' },
  { username: 'siswa', label: 'Siswa' },
]

/**
 * Tombol akun demo hanya untuk pengembangan lokal atau bila dinyalakan eksplisit.
 * Di staging/produksi, akun nyata dikelola lewat menu Pengguna & Role.
 */
const SHOW_DEMO_ACCOUNTS =
  import.meta.env.DEV || import.meta.env.VITE_SHOW_DEMO_ACCOUNTS === 'true'

export default function LoginPage() {
  const { signInWithUsername, error } = useAuth()
  const {
    loading: periodLoading,
    error: periodError,
    school,
    academicYears,
    selectedAcademicYearId,
    selectedSemesterId,
    selectedAcademicYear,
    selectedSemester,
    semestersForYear,
    setAcademicYear,
    setSemester,
  } = usePeriod()
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)
  const [forgot, setForgot] = useState(false)

  const schoolName =
    school?.name ?? (import.meta.env.VITE_SCHOOL_NAME as string | undefined) ?? 'Sekolah Anda'
  const semesterOptions = selectedAcademicYearId
    ? semestersForYear(selectedAcademicYearId)
    : []

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSubmitting(true)
    setLocalError(null)
    try {
      const ok = await signInWithUsername(username, password)
      if (ok) navigate('/', { replace: true })
    } finally {
      setSubmitting(false)
    }
  }

  function fillDemo(u: string) {
    setUsername(u)
    setPassword('Demo123!')
  }

  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      {/* Panel kiri */}
      <div className="relative flex flex-col justify-between overflow-hidden bg-brand-700 px-6 py-10 text-white lg:w-1/2 lg:px-12">
        <div className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-white/10" />
        <div className="absolute -bottom-24 -left-16 h-72 w-72 rounded-full bg-white/10" />
        <div className="relative">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 backdrop-blur">
              <School className="h-6 w-6" />
            </div>
            <div>
              <div className="text-lg font-bold">SIM Sekolah</div>
              <div className="text-sm text-white/80">{schoolName}</div>
            </div>
          </div>
          <h1 className="mt-10 max-w-md text-3xl font-bold leading-tight lg:text-4xl">
            Satu pintu digitalisasi sekolah.
          </h1>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-white/80">
            Kelola data referensi Dapodik, pembelajaran, dan layanan akademik dalam satu
            sistem yang aman, dapat diaudit, dan siap direplikasi ke sekolah lain.
          </p>
        </div>
        <div className="relative mt-10 grid grid-cols-1 gap-2 text-sm text-white/80 sm:grid-cols-3">
          <div className="rounded-lg bg-white/10 px-3 py-2">
            <div className="font-semibold text-white">Import Dapodik</div>
            <div className="text-xs">XLSX/CSV + validasi</div>
          </div>
          <div className="rounded-lg bg-white/10 px-3 py-2">
            <div className="font-semibold text-white">Akses Berperan</div>
            <div className="text-xs">Admin, Guru, Siswa</div>
          </div>
          <div className="rounded-lg bg-white/10 px-3 py-2">
            <div className="font-semibold text-white">RLS Ketat</div>
            <div className="text-xs">Data sesuai kewenangan</div>
          </div>
        </div>
      </div>

      {/* Panel kanan: form */}
      <div className="flex flex-1 items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <div className="mb-6">
            <h2 className="text-2xl font-bold text-slate-900">Masuk</h2>
            <p className="mt-1 text-sm text-slate-500">
              Gunakan username sekolah. Siswa tidak wajib punya akun Google.
            </p>
          </div>

          {!isSupabaseConfigured && (
            <div className="mb-4">
              <Alert tone="warning" title="Supabase belum dikonfigurasi">
                Salin <code>.env.example</code> menjadi <code>.env</code> dan isi URL + anon key
                dari <code>supabase start</code>.
              </Alert>
            </div>
          )}

          {periodError && (
            <div className="mb-4">
              <Alert tone="warning" title="Periode belum dapat dimuat">
                {periodError}. Anda tetap dapat login; hubungi Operator untuk melengkapi tahun
                pelajaran/semester.
              </Alert>
            </div>
          )}

          {(localError || error) && (
            <div className="mb-4">
              <Alert tone="error">{localError || error}</Alert>
            </div>
          )}

          {forgot && (
            <div className="mb-4">
              <Alert tone="info" title="Lupa password?">
                Hubungi <b>Operator</b> atau <b>SuperAdmin</b> sekolah. Mereka dapat mereset
                password dari menu <b>Sistem → Pengguna &amp; Role</b>.
              </Alert>
            </div>
          )}

          <form onSubmit={onSubmit} className="space-y-4">
            <div>
              <label className="label" htmlFor="school">
                Sekolah
              </label>
              <div className="relative">
                <School className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <select id="school" className="input appearance-none bg-slate-50 pl-9" disabled>
                  <option>{schoolName}</option>
                </select>
              </div>
            </div>

            <div>
              <label className="label" htmlFor="username">
                Username / NIP / NIPD / NISN / Email Belajar
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  id="username"
                  className="input pl-9"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="contoh: admin"
                  autoComplete="username"
                  required
                />
              </div>
            </div>

            <div>
              <label className="label" htmlFor="password">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  id="password"
                  type="password"
                  className="input pl-9"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="academic-year">
                  Tahun Pelajaran
                </label>
                <div className="relative">
                  <CalendarDays className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <select
                    id="academic-year"
                    className="input pl-9"
                    value={selectedAcademicYearId ?? ''}
                    onChange={(e) => setAcademicYear(e.target.value)}
                    disabled={periodLoading || academicYears.length === 0}
                  >
                    {academicYears.length === 0 && <option value="">Belum ada data</option>}
                    {academicYears.map((y) => (
                      <option key={y.id} value={y.id}>
                        {y.code}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="label" htmlFor="semester">
                  Semester
                </label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <select
                    id="semester"
                    className="input pl-9"
                    value={selectedSemesterId ?? ''}
                    onChange={(e) => setSemester(e.target.value)}
                    disabled={periodLoading || semesterOptions.length === 0}
                  >
                    {semesterOptions.length === 0 && <option value="">Belum ada data</option>}
                    {semesterOptions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {selectedAcademicYear?.code ?? ''} {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">
                {periodLoading
                  ? 'Memuat periode…'
                  : selectedAcademicYear && selectedSemester
                    ? `${selectedAcademicYear.code} · ${selectedSemester.name}`
                    : 'Periode belum dipilih'}
              </span>
              <button
                type="button"
                className="font-medium text-brand-600 hover:underline"
                onClick={() => setForgot((v) => !v)}
              >
                Lupa Password?
              </button>
            </div>

            <button type="submit" className="btn-primary w-full" disabled={submitting}>
              {submitting ? <Spinner /> : <LogIn className="h-4 w-4" />}
              {submitting ? 'Memproses…' : 'Masuk'}
            </button>
          </form>

          {SHOW_DEMO_ACCOUNTS && (
            <div className="mt-6 rounded-xl border border-slate-200 bg-white p-3">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <Info className="h-3.5 w-3.5" /> Akun demo lokal (password: Demo123!)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {DEMO_ACCOUNTS.map((a) => (
                  <button
                    key={a.username}
                    type="button"
                    onClick={() => fillDemo(a.username)}
                    className="rounded-lg border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700"
                  >
                    {a.username} · {a.label}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-[11px] text-slate-400">
                Hanya tampil di pengembangan lokal. Akun nyata dikelola lewat menu Sistem →
                Pengguna &amp; Role.
              </p>
            </div>
          )}

          <p className="mt-6 flex items-center justify-center gap-1.5 text-center text-xs text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5" />
            Sesi diamankan Supabase Auth; hak akses dijaga RLS.
          </p>
        </div>
      </div>
    </div>
  )
}
