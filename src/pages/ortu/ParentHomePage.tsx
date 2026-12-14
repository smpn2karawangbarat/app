import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Users,
  ArrowRight,
  FileText,
  CheckCircle2,
  AlertTriangle,
  UserRound,
  GraduationCap,
  Camera,
} from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import { PageHeader, Spinner, Alert, Badge, EmptyState } from '../../components/ui'
import { getSignedUrl } from '../../lib/signed-urls'
import { BIODATA_STATUS_META, type BiodataWorkflowStatus } from '../../lib/biodata-types'

interface ChildOverview {
  student_id: string
  full_name: string
  nisd: string
  nisn: string | null
  gender: string
  birth_date: string
  birth_place: string
  classroom_id: string | null
  classroom_name: string | null
  grade_level: number | null
  homeroom_teacher_name: string | null
  photo_path: string | null
  biodata_status: string
  link_relation: string
  is_primary: boolean
}

export default function ParentHomePage() {
  const { context } = useAuth()
  const [children, setChildren] = useState<ChildOverview[]>([])
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadChildren = useCallback(async () => {
    setLoading(true)
    setError(null)
    const { data, error: err } = await supabase.rpc('parent_children_overview')
    if (err) {
      setError(err.message)
      setChildren([])
      setLoading(false)
      return
    }
    const list = ((data as { children?: ChildOverview[] })?.children ?? []) as ChildOverview[]
    setChildren(list)

    const urls: Record<string, string> = {}
    for (const child of list) {
      if (child.photo_path) {
        const url = await getSignedUrl('student-photos', child.photo_path)
        if (url) urls[child.student_id] = url
      }
    }
    setPhotoUrls(urls)
    setLoading(false)
  }, [])

  useEffect(() => {
    void loadChildren()
  }, [loadChildren])

  if (loading) {
    return (
      <div className="card card-pad flex items-center justify-center gap-2 py-12 text-slate-500">
        <Spinner /> Memuat data anak...
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        title={`Portal Orang Tua — Selamat Datang, ${context?.full_name ?? 'Orang Tua/Wali'}`}
        description="Dashboard akses data akademik, biodata, dan hasil penilaian anak Anda. Gunakan pemilih peran (Ayah/Ibu/Wali) di pojok kanan atas untuk mengisi biodata."
        actions={
          <Link to="/ortu/akun" className="btn-secondary">
            <UserRound className="h-4 w-4" /> Kelola Akun & Tautan
          </Link>
        }
      />

      {error && (
        <div className="mb-4">
          <Alert tone="error" title="Gagal Memuat Data">
            {error}
          </Alert>
        </div>
      )}

      {children.length === 0 ? (
        <div className="space-y-3">
          <EmptyState
            icon={<Users className="h-8 w-8" />}
            title="Belum Ada Anak Tertaut"
            description="Akun Anda belum tertaut ke data siswa. Gunakan kode tautan 8 karakter yang diberikan oleh Wali Kelas atau Operator untuk menambahkan anak."
          />
          <div className="flex justify-center">
            <Link to="/ortu/akun" className="btn-primary">
              <ArrowRight className="h-4 w-4" /> Tebus Kode Tautan
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {children.map((child) => {
            const statusMeta = BIODATA_STATUS_META[child.biodata_status as BiodataWorkflowStatus] ?? BIODATA_STATUS_META.draft
            const photoUrl = photoUrls[child.student_id]

            return (
              <div key={child.student_id} className="card card-pad">
                <div className="mb-3 flex items-start gap-3">
                  <div className="h-24 w-20 shrink-0 overflow-hidden rounded-lg border border-slate-300 bg-slate-100">
                    {photoUrl ? (
                      <img
                        src={photoUrl}
                        alt={`Foto ${child.full_name}`}
                        className="h-full w-full object-cover object-top"
                      />
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center text-xs text-slate-400">
                        <Camera className="mb-1 h-5 w-5" />
                        Tanpa Foto
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex items-start justify-between gap-2">
                      <h3 className="text-base font-semibold text-slate-900">{child.full_name}</h3>
                      {child.is_primary && (
                        <Badge tone="green" className="text-[10px]">
                          Primer
                        </Badge>
                      )}
                    </div>
                    <div className="space-y-0.5 text-xs text-slate-600">
                      <div>
                        <span className="text-slate-400">NIPD:</span> {child.nisd}
                      </div>
                      {child.nisn && (
                        <div>
                          <span className="text-slate-400">NISN:</span> {child.nisn}
                        </div>
                      )}
                      <div>
                        <span className="text-slate-400">Kelas:</span>{' '}
                        {child.classroom_name ?? '—'}
                      </div>
                      {child.homeroom_teacher_name && (
                        <div>
                          <span className="text-slate-400">Walas:</span> {child.homeroom_teacher_name}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="mb-3 flex items-center gap-2">
                  <Badge tone={statusMeta.tone} className="text-[10px]">
                    {statusMeta.label}
                  </Badge>
                  <Badge tone="blue" className="text-[10px]">
                    Hubungan: {child.link_relation === 'ayah' ? 'Ayah' : child.link_relation === 'ibu' ? 'Ibu' : 'Wali'}
                  </Badge>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <Link
                    to={`/ortu/anak/${child.student_id}`}
                    className="btn-primary !px-2.5 !py-1 text-xs"
                  >
                    <GraduationCap className="h-3.5 w-3.5" /> Lihat Detail
                  </Link>
                  <Link
                    to={`/ortu/anak/${child.student_id}?tab=biodata`}
                    className="btn-secondary !px-2.5 !py-1 text-xs"
                  >
                    <FileText className="h-3.5 w-3.5" /> Biodata
                  </Link>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {children.length > 0 && (
        <div className="mt-5 card card-pad">
          <div className="flex items-start gap-3">
            <div className="rounded-full bg-brand-100 p-2 text-brand-600">
              <CheckCircle2 className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-semibold text-slate-800">Akses Data Anak</h3>
              <p className="mt-1 text-xs text-slate-600">
                Anda dapat melihat profil akademik, hasil penilaian, dan melengkapi biodata anak tertaut.
                Semua akses dicatat di audit log sekolah. Gunakan pemilih peran (Ayah/Ibu/Wali) di
                header saat mengisi biodata agar tercatat dengan benar.
              </p>
              <div className="mt-2 flex items-center gap-2 text-xs text-amber-700">
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>
                  Data kategori 1 (Nama, NISN, Tanggal Lahir, Jenis Kelamin, Agama) terkunci
                  mengikuti Dapodik dan tidak dapat diubah.
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
