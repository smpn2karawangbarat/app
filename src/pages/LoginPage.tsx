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
  Eye,
  EyeOff,
  ArrowRight,
  Upload,
  MonitorPlay,
  Users,
  Sparkles,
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

const FEATURES = [
  {
    icon: Upload,
    title: 'Data Sekolah Rapi',
    desc: 'Dapodik, rombel, dan peserta didik dalam satu tempat.',
  },
  {
    icon: MonitorPlay,
    title: 'Ujian Online',
    desc: 'Kerjakan dan nilai LJO langsung dari browser.',
  },
  {
    icon: Users,
    title: 'Akses Sesuai Peran',
    desc: 'Admin, guru, wali kelas, dan siswa punya ruang sendiri.',
  },
]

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
  const [showPassword, setShowPassword] = useState(false)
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
      {/* Panel kiri: banner sambutan */}
      <div className="relative flex flex-col justify-between overflow-hidden bg-gradient-to-br from-brand-600 via-brand-700 to-brand-900 px-6 py-9 text-white lg:w-[52%] lg:px-12 lg:py-12">
        {/* Ornamen dekoratif */}
        <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-white/10 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-32 -left-24 h-96 w-96 rounded-full bg-white/5 blur-2xl" />
        <div className="pointer-events-none absolute right-10 top-1/3 h-24 w-24 rounded-full border border-white/15" />
        <div className="pointer-events-none absolute right-24 top-1/2 h-3 w-3 rounded-full bg-amber-300/80" />
        <div className="pointer-events-none absolute left-1/2 top-24 h-2 w-2 rounded-full bg-white/40" />

        <div className="relative">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/20 backdrop-blur">
              <School className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xl font-extrabold tracking-wide">SPENDA</span>
                <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white/90">
                  Digital
                </span>
              </div>
              <div className="text-sm text-white/75">{schoolName}</div>
            </div>
          </div>

          {/* Judul & deskripsi */}
          <div className="mt-8 lg:mt-12">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-white/85 ring-1 ring-white/15">
              <Sparkles className="h-3.5 w-3.5" /> Aplikasi Digitalisasi Sekolah
            </span>
            <h1 className="mt-4 max-w-md text-3xl font-extrabold leading-tight sm:text-4xl">
              Sekolah Digital,
              <br />
              Masa Depan Cemerlang.
            </h1>
            <p className="mt-3 hidden max-w-md text-sm leading-relaxed text-white/80 sm:block">
              Satu ruang digital untuk belajar, berkarya, dan berprestasi. Kelola data
              sekolah, penilaian, dan layanan akademik dengan mudah — kapan saja, di mana
              saja.
            </p>
          </div>

          {/* Fitur (desktop) */}
          <div className="mt-8 hidden grid-cols-1 gap-2.5 lg:grid">
            {FEATURES.map((f) => (
              <div
                key={f.title}
                className="flex items-start gap-3 rounded-xl bg-white/10 px-3.5 py-3 ring-1 ring-white/10 backdrop-blur-sm"
              >
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/15">
                  <f.icon className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-sm font-semibold">{f.title}</div>
                  <div className="text-xs text-white/70">{f.desc}</div>
                </div>
              </div>
            ))}
          </div>

          {/* Fitur ringkas (mobile) */}
          <div className="mt-6 grid grid-cols-3 gap-2 lg:hidden">
            {FEATURES.map((f) => (
              <div
                key={f.title}
                className="rounded-lg bg-white/10 px-2 py-2 text-center ring-1 ring-white/10"
              >
                <f.icon className="mx-auto h-4 w-4" />
                <div className="mt-1 text-[10px] font-medium leading-tight text-white/85">
                  {f.title}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="relative mt-8 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-white/60">
          <span>Belajar</span>
          <span className="text-amber-300">•</span>
          <span>Berkarya</span>
          <span className="text-amber-300">•</span>
          <span>Berprestasi</span>
        </div>
      </div>

      {/* Panel kanan: form login */}
      <div className="flex flex-1 items-center justify-center bg-white px-4 py-10 sm:px-8">
        <div className="w-full max-w-md">
          <div className="mb-6">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-1 text-[11px] font-semibold text-brand-700">
              <ShieldCheck className="h-3.5 w-3.5" /> Portal Sekolah
            </span>
            <h2 className="mt-3 text-2xl font-bold text-slate-900">Selamat datang kembali</h2>
            <p className="mt-1 text-sm text-slate-500">
              Masuk untuk melanjutkan ke dashboard sekolah Anda.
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
              <label className="label" htmlFor="username">
                Username
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  id="username"
                  className="input pl-9"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="NIP / NIPD / NISN / email belajar"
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
                  type={showPassword ? 'text' : 'password'}
                  className="input pl-9 pr-10"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan password"
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2 top-1.5 rounded-md p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                  aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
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
              {!submitting && <ArrowRight className="h-4 w-4" />}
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
            Belum bisa masuk? Hubungi Operator sekolah untuk bantuan akun.
          </p>
        </div>
      </div>
    </div>
  )
}
