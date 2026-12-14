import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  Award,
  BookOpen,
  Calendar,
  Camera,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileText,
  GraduationCap,
  Sparkles,
  UserCheck,
  UserRound,
} from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import { Alert, Badge, EmptyState, PageHeader, Spinner } from '../../components/ui'
import BiodataFormPage from '../BiodataFormPage'
import { getSignedUrl } from '../../lib/signed-urls'
import { formatJenisKelamin, formatTanggalId, properCase } from '../../lib/biodata-format'
import { BIODATA_STATUS_META, type BiodataDetailData } from '../../lib/biodata-types'

type DetailTab = 'profil' | 'nilai' | 'biodata' | 'riwayat'

interface ChildProfileData {
  student_id: string
  full_name: string
  nisd: string
  nisn: string | null
  gender: string
  birth_place: string | null
  birth_date: string | null
  religion: string | null
  classroom_name: string | null
  grade_level: number | null
  academic_year: string | null
  semester: string | null
  photo_path: string | null
  homeroom_teacher_name: string | null
  subjects: {
    subject_name: string
    subject_code: string
    teacher_name: string
  }[]
  extracurriculars: {
    name: string
    category: string | null
    joined_at: string | null
  }[]
}

interface AssessmentResultRow {
  event_id: string
  event_title: string
  event_type: string
  subject_name: string
  subject_code: string
  score: number | null
  max_score: number | null
  submitted_at: string | null
  kkm: number | null
  is_remedial: boolean | null
}

interface SiblingOption {
  student_id: string
  full_name: string
  classroom_name: string | null
}

export default function ParentChildDetailPage() {
  const { studentId } = useParams<{ studentId: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const { actingAs, setActingAs } = useAuth()

  const initialTab = (searchParams.get('tab') as DetailTab) || 'profil'
  const [tab, setTab] = useState<DetailTab>(
    ['profil', 'nilai', 'biodata', 'riwayat'].includes(initialTab) ? initialTab : 'profil',
  )

  const [siblings, setSiblings] = useState<SiblingOption[]>([])
  const [profile, setProfile] = useState<ChildProfileData | null>(null)
  const [results, setResults] = useState<AssessmentResultRow[]>([])
  const [biodataMeta, setBiodataMeta] = useState<BiodataDetailData['status'] | null>(null)
  const [photoUrl, setPhotoUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const activeRole = actingAs ?? 'ayah'

  useEffect(() => {
    const paramTab = searchParams.get('tab') as DetailTab | null
    if (paramTab && ['profil', 'nilai', 'biodata', 'riwayat'].includes(paramTab)) {
      setTab(paramTab)
    }
  }, [searchParams])

  const selectTab = (next: DetailTab) => {
    setTab(next)
    setSearchParams(next === 'profil' ? {} : { tab: next }, { replace: true })
  }

  const loadData = useCallback(async () => {
    if (!studentId) {
      setError('ID anak tidak ditemukan.')
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)

    const [overviewRes, profRes, resRes, bioRes] = await Promise.all([
      supabase.rpc('parent_children_overview'),
      supabase.rpc('parent_child_profile', { p_student_id: studentId }),
      supabase.rpc('parent_child_assessment_results', { p_student_id: studentId }),
      supabase.rpc('parent_child_biodata', { p_student_id: studentId, p_academic_year_id: null }),
    ])

    if (!overviewRes.error && overviewRes.data) {
      const list = ((overviewRes.data as { children?: SiblingOption[] }).children ?? [])
      setSiblings(list)
    }

    if (profRes.error) {
      setError(
        profRes.error.message.includes('BUKAN_ANAK_TERTAUT')
          ? 'Siswa ini tidak tertaut pada akun Anda atau tautan telah dinonaktifkan.'
          : profRes.error.message,
      )
      setProfile(null)
      setLoading(false)
      return
    }

    const profData = profRes.data as ChildProfileData
    setProfile(profData)
    setResults(
      !resRes.error && resRes.data
        ? (((resRes.data as { results?: AssessmentResultRow[] }).results ?? []))
        : [],
    )
    if (!bioRes.error && bioRes.data) {
      setBiodataMeta((bioRes.data as BiodataDetailData).status ?? null)
    }

    if (profData.photo_path) {
      const url = await getSignedUrl('student-photos', profData.photo_path)
      setPhotoUrl(url)
    } else {
      setPhotoUrl(null)
    }

    setLoading(false)
  }, [studentId])

  useEffect(() => {
    void loadData()
  }, [loadData])

  if (loading) {
    return (
      <div className="card card-pad flex items-center justify-center gap-2 py-12 text-slate-500">
        <Spinner /> Memuat data anak...
      </div>
    )
  }

  if (error || !profile) {
    return (
      <div className="space-y-4">
        <Link to="/ortu" className="btn-secondary inline-flex">
          <ArrowLeft className="h-4 w-4" /> Kembali ke Anak Saya
        </Link>
        <Alert tone="error" title="Tidak Dapat Membuka Data Anak">
          {error ?? 'Data anak tidak ditemukan.'}
        </Alert>
      </div>
    )
  }

  const bioStatusMeta = BIODATA_STATUS_META[biodataMeta?.status ?? 'draft'] ?? BIODATA_STATUS_META.draft

  return (
    <div>
      <PageHeader
        title={profile.full_name}
        description={`NIPD ${profile.nisd}${profile.nisn ? ` · NISN ${profile.nisn}` : ''} · Kelas ${profile.classroom_name ?? '—'}${profile.academic_year ? ` · ${profile.academic_year}` : ''}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {siblings.length > 1 && (
              <select
                className="input !w-auto !py-1.5 text-xs"
                value={studentId}
                onChange={(e) => navigate(`/ortu/anak/${e.target.value}${tab !== 'profil' ? `?tab=${tab}` : ''}`)}
                aria-label="Pilih Anak"
              >
                {siblings.map((s) => (
                  <option key={s.student_id} value={s.student_id}>
                    {s.full_name} ({s.classroom_name ?? '—'})
                  </option>
                ))}
              </select>
            )}
            <Link to="/ortu" className="btn-secondary">
              <ArrowLeft className="h-4 w-4" /> Anak Saya
            </Link>
          </div>
        }
      />

      {/* Tabs */}
      <div className="no-print mb-4 flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
        {(
          [
            { id: 'profil', label: 'Profil Akademik', icon: GraduationCap },
            { id: 'nilai', label: 'Hasil Penilaian', icon: Award },
            { id: 'biodata', label: 'Biodata', icon: FileText },
            { id: 'riwayat', label: 'Riwayat', icon: Clock },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => selectTab(t.id)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              tab === t.id
                ? 'bg-brand-600 text-white shadow-sm'
                : 'bg-white text-slate-600 hover:bg-slate-100'
            }`}
          >
            <t.icon className="h-3.5 w-3.5" /> {t.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Profil Akademik */}
      {tab === 'profil' && (
        <div className="space-y-4">
          <div className="card card-pad">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
              <div className="h-32 w-24 shrink-0 overflow-hidden rounded-lg border border-slate-300 bg-slate-100">
                {photoUrl ? (
                  <img
                    src={photoUrl}
                    alt={`Pas Foto ${profile.full_name}`}
                    className="h-full w-full object-cover object-top"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center text-xs text-slate-400">
                    <Camera className="mb-1 h-5 w-5" />
                    Tanpa Foto
                  </div>
                )}
              </div>

              <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <div className="text-[11px] font-semibold uppercase text-slate-400">Nama Lengkap</div>
                  <div className="text-sm font-semibold text-slate-900">{profile.full_name}</div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase text-slate-400">NIPD / NISN</div>
                  <div className="text-sm text-slate-800">
                    {profile.nisd} / {profile.nisn ?? '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase text-slate-400">Jenis Kelamin</div>
                  <div className="text-sm text-slate-800">{formatJenisKelamin(profile.gender)}</div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase text-slate-400">Tempat, Tgl Lahir</div>
                  <div className="text-sm text-slate-800">
                    {properCase(profile.birth_place) || '—'}, {formatTanggalId(profile.birth_date)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase text-slate-400">Agama</div>
                  <div className="text-sm text-slate-800">{profile.religion ?? '—'}</div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase text-slate-400">Kelas & Wali Kelas</div>
                  <div className="text-sm text-slate-800">
                    {profile.classroom_name ?? '—'}
                    {profile.homeroom_teacher_name ? ` · ${profile.homeroom_teacher_name}` : ''}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="card card-pad lg:col-span-2">
              <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800">
                <BookOpen className="h-4 w-4 text-brand-600" />
                Mata Pelajaran Semester Aktif ({profile.subjects.length})
              </div>
              {profile.subjects.length === 0 ? (
                <p className="text-sm text-slate-500">Belum ada data pembelajaran untuk rombel aktif.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200 text-sm">
                    <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Kode</th>
                        <th className="px-3 py-2">Mata Pelajaran</th>
                        <th className="px-3 py-2">Guru Pengampu</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {profile.subjects.map((s) => (
                        <tr key={`${s.subject_code}-${s.teacher_name}`}>
                          <td className="px-3 py-2 font-mono text-xs text-slate-500">{s.subject_code}</td>
                          <td className="px-3 py-2 font-medium text-slate-800">{s.subject_name}</td>
                          <td className="px-3 py-2 text-slate-600">{s.teacher_name}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="card card-pad">
              <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800">
                <Sparkles className="h-4 w-4 text-violet-600" />
                Ekstrakurikuler ({profile.extracurriculars.length})
              </div>
              {profile.extracurriculars.length === 0 ? (
                <p className="text-sm text-slate-500">Belum mengikuti ekstrakurikuler aktif.</p>
              ) : (
                <ul className="space-y-2">
                  {profile.extracurriculars.map((e) => (
                    <li key={e.name} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                      <div className="text-sm font-medium text-slate-800">{e.name}</div>
                      <div className="text-xs text-slate-500">
                        {e.category ?? 'Ekstrakurikuler'}
                        {e.joined_at ? ` · Bergabung ${formatTanggalId(e.joined_at)}` : ''}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Hasil Penilaian */}
      {tab === 'nilai' && (
        <div className="card card-pad">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
              <Award className="h-4 w-4 text-brand-600" />
              Hasil Penilaian Publik / Selesai
            </div>
            <Badge tone="blue">{results.length} hasil</Badge>
          </div>
          {results.length === 0 ? (
            <EmptyState
              icon={<ClipboardList className="h-8 w-8" />}
              title="Belum Ada Hasil Penilaian"
              description="Nilai kegiatan penilaian (PTS/PAS/PSAS) akan tampil di sini setelah kegiatan ditutup atau dipublikasikan oleh sekolah."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Kegiatan</th>
                    <th className="px-3 py-2">Mata Pelajaran</th>
                    <th className="px-3 py-2">Nilai</th>
                    <th className="px-3 py-2">KKM</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Waktu Kumpul</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {results.map((r) => (
                    <tr key={`${r.event_id}-${r.subject_code}`}>
                      <td className="px-3 py-2">
                        <div className="font-medium text-slate-800">{r.event_title}</div>
                        <div className="text-xs text-slate-400">{r.event_type}</div>
                      </td>
                      <td className="px-3 py-2 text-slate-700">{r.subject_name}</td>
                      <td className="px-3 py-2 font-semibold text-slate-900">
                        {r.score ?? '—'}
                        {r.max_score ? <span className="text-xs font-normal text-slate-400"> / {r.max_score}</span> : null}
                      </td>
                      <td className="px-3 py-2 text-slate-600">{r.kkm ?? '—'}</td>
                      <td className="px-3 py-2">
                        {r.kkm == null ? (
                          <Badge tone="slate">Tercatat</Badge>
                        ) : r.is_remedial ? (
                          <Badge tone="amber">Remedial</Badge>
                        ) : (
                          <Badge tone="green">Tuntas</Badge>
                        )}
                      </td>
                      <td className="px-3 py-2 text-xs text-slate-500">
                        {r.submitted_at ? formatTanggalId(r.submitted_at.slice(0, 10)) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Biodata */}
      {tab === 'biodata' && (
        <div className="space-y-4">
          <div className="no-print card card-pad flex flex-col gap-3 border-brand-200 bg-brand-50/40 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 text-sm text-slate-800">
              <UserCheck className="h-4 w-4 text-brand-600" />
              <span>
                <strong>Anda bertindak sebagai:</strong>
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(['ayah', 'ibu', 'wali'] as const).map((roleKey) => (
                <button
                  key={roleKey}
                  type="button"
                  onClick={() => setActingAs(roleKey)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    activeRole === roleKey
                      ? 'bg-brand-600 text-white shadow-sm'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {roleKey === 'ayah' ? 'Ayah' : roleKey === 'ibu' ? 'Ibu' : 'Wali'}
                </button>
              ))}
            </div>
          </div>

          <BiodataFormPage
            studentIdOverride={studentId}
            actingAs={activeRole}
            embedded
          />
        </div>
      )}

      {/* Tab 4: Riwayat */}
      {tab === 'riwayat' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="card card-pad">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800">
              <FileText className="h-4 w-4 text-brand-600" />
              Riwayat Status Biodata Rapor
            </div>
            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                <span className="text-slate-600">Status Saat Ini</span>
                <Badge tone={bioStatusMeta.tone}>{bioStatusMeta.label}</Badge>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                <span className="text-slate-600">Tanggal Diajukan</span>
                <span className="font-medium text-slate-800">
                  {biodataMeta?.submitted_at ? formatTanggalId(biodataMeta.submitted_at.slice(0, 10)) : 'Belum diajukan'}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                <span className="text-slate-600">Tanggal Divalidasi Walas</span>
                <span className="font-medium text-slate-800">
                  {biodataMeta?.validated_at ? formatTanggalId(biodataMeta.validated_at.slice(0, 10)) : 'Belum divalidasi'}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                <span className="text-slate-600">Tanggal Finalisasi</span>
                <span className="font-medium text-slate-800">
                  {biodataMeta?.locked ? 'Final (dikunci)' : 'Belum difinalisasi'}
                </span>
              </div>
              {biodataMeta?.needs_review && (
                <Alert tone="warning" title="Menunggu Tinjauan Wali Kelas">
                  Perubahan terbaru yang Anda simpan ditandai untuk ditinjau oleh Wali Kelas.
                </Alert>
              )}
            </div>
          </div>

          <div className="card card-pad">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800">
              <Calendar className="h-4 w-4 text-emerald-600" />
              Jejak Aktivitas Akademik
            </div>
            <div className="space-y-2.5 text-sm">
              <div className="flex items-start gap-2.5 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2">
                <UserRound className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
                <div>
                  <div className="font-medium text-slate-800">
                    Terdaftar di Rombel {profile.classroom_name ?? '—'}
                  </div>
                  <div className="text-xs text-slate-500">
                    Tahun Pelajaran {profile.academic_year ?? '—'} · {profile.semester ?? '—'}
                  </div>
                </div>
              </div>
              {profile.extracurriculars.map((ex) => (
                <div
                  key={ex.name}
                  className="flex items-start gap-2.5 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <div>
                    <div className="font-medium text-slate-800">Mengikuti Ekskul {ex.name}</div>
                    <div className="text-xs text-slate-500">
                      {ex.joined_at ? `Bergabung ${formatTanggalId(ex.joined_at)}` : 'Status aktif'}
                    </div>
                  </div>
                </div>
              ))}
              {results.slice(0, 5).map((r) => (
                <div
                  key={`${r.event_id}-${r.subject_code}`}
                  className="flex items-start gap-2.5 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2"
                >
                  <Award className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
                  <div>
                    <div className="font-medium text-slate-800">
                      {r.event_title} — {r.subject_name}
                    </div>
                    <div className="text-xs text-slate-500">
                      Nilai: {r.score ?? '—'}
                      {r.submitted_at ? ` · ${formatTanggalId(r.submitted_at.slice(0, 10))}` : ''}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
