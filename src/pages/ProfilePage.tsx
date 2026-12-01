import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { UserRound, KeyRound, GraduationCap, Users, School, CalendarDays, Palette } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { usePeriod } from '../context/PeriodContext'
import { PageHeader, Badge, Spinner, Alert } from '../components/ui'
import { ROLE_LABELS } from '../lib/types'

interface Identity {
  identity_type: string
  value: string
  is_primary: boolean
}

interface TeacherInfo {
  full_name: string
  nuptk: string | null
  nip: string | null
  employment_type: string | null
}

interface StudentInfo {
  full_name: string
  nisd: string
  nisn: string | null
  status: string
}

export default function ProfilePage() {
  const { context } = useAuth()
  const { selectedAcademicYear, selectedSemester } = usePeriod()
  const [identities, setIdentities] = useState<Identity[]>([])
  const [teacher, setTeacher] = useState<TeacherInfo | null>(null)
  const [student, setStudent] = useState<StudentInfo | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!context) return
    let cancelled = false
    async function load() {
      setLoading(true)
      const [idRes, teacherRes, studentRes] = await Promise.all([
        supabase
          .from('user_identities')
          .select('identity_type,value,is_primary')
          .eq('user_id', context?.user_id ?? ''),
        context?.teacher_id
          ? supabase
              .from('teachers')
              .select('full_name,nuptk,nip,employment_type')
              .eq('id', context.teacher_id)
              .maybeSingle()
          : Promise.resolve({ data: null, error: null }),
        context?.student_id
          ? supabase
              .from('students')
              .select('full_name,nisd,nisn,status')
              .eq('id', context.student_id)
              .maybeSingle()
          : Promise.resolve({ data: null, error: null }),
      ])
      if (cancelled) return
      if (idRes.error) setError(idRes.error.message)
      else setIdentities((idRes.data ?? []) as Identity[])
      setTeacher((teacherRes.data ?? null) as TeacherInfo | null)
      setStudent((studentRes.data ?? null) as StudentInfo | null)
      setLoading(false)
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [context])

  if (!context) return null

  return (
    <div>
      <PageHeader
        title="Profil Saya"
        description="Identitas akun dan data yang tertaut. Perubahan foto, tema, dan tampilan direncanakan pada tahap Ubah Tampilan."
        actions={
          <Link to="/pengaturan/tampilan" className="btn-secondary">
            <Palette className="h-4 w-4" /> Ubah Tampilan
          </Link>
        }
      />

      {error && (
        <div className="mb-4">
          <Alert tone="error" title="Sebagian data gagal dimuat">
            {error}
          </Alert>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="card card-pad lg:col-span-1">
          <div className="flex items-center gap-3">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-100 text-xl font-bold text-brand-700">
              {context.full_name.slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="truncate text-base font-semibold text-slate-900">{context.full_name}</div>
              <div className="truncate text-xs text-slate-500">{context.email ?? '—'}</div>
              <div className="mt-1 flex flex-wrap gap-1">
                {(context.roles?.length ? context.roles : [context.primary_role]).map((r) => (
                  <Badge key={r} tone="violet">
                    {ROLE_LABELS[r]}
                  </Badge>
                ))}
              </div>
            </div>
          </div>
          <div className="mt-4 space-y-2 text-sm">
            <div className="flex items-center gap-2 text-slate-600">
              <School className="h-4 w-4 text-slate-400" /> {context.school_name}
            </div>
            <div className="flex items-center gap-2 text-slate-600">
              <CalendarDays className="h-4 w-4 text-slate-400" />
              {selectedAcademicYear
                ? `${selectedAcademicYear.code} · ${selectedSemester?.name ?? '—'}`
                : 'Periode belum dipilih'}
            </div>
          </div>
        </div>

        <div className="card card-pad lg:col-span-1">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-800">
            <KeyRound className="h-4 w-4 text-brand-600" /> Identitas Login
          </div>
          {loading ? (
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <Spinner /> Memuat…
            </div>
          ) : identities.length === 0 ? (
            <p className="text-sm text-slate-500">Belum ada identitas login.</p>
          ) : (
            <ul className="space-y-1.5">
              {identities.map((id) => (
                <li
                  key={`${id.identity_type}-${id.value}`}
                  className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-sm"
                >
                  <span className="text-slate-500">{id.identity_type}</span>
                  <span className="font-medium text-slate-800">{id.value}</span>
                  {id.is_primary && <Badge tone="green">Utama</Badge>}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3 text-xs text-slate-400">
            Lupa password? Hubungi Operator/SuperAdmin untuk reset dari menu Pengguna &amp; Role.
          </p>
        </div>

        <div className="card card-pad lg:col-span-1">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-800">
            <UserRound className="h-4 w-4 text-brand-600" /> Data Tertaut
          </div>
          {loading ? (
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <Spinner /> Memuat…
            </div>
          ) : teacher ? (
            <div className="space-y-1 text-sm text-slate-600">
              <div className="flex items-center gap-2 font-medium text-slate-800">
                <Users className="h-4 w-4 text-slate-400" /> {teacher.full_name}
              </div>
              <div>NUPTK: {teacher.nuptk || '—'}</div>
              <div>NIP: {teacher.nip || '—'}</div>
              <div>Kepegawaian: {teacher.employment_type || '—'}</div>
            </div>
          ) : student ? (
            <div className="space-y-1 text-sm text-slate-600">
              <div className="flex items-center gap-2 font-medium text-slate-800">
                <GraduationCap className="h-4 w-4 text-slate-400" /> {student.full_name}
              </div>
              <div>NIPD: {student.nisd}</div>
              <div>NISN: {student.nisn || '—'}</div>
              <div>Status: {student.status}</div>
            </div>
          ) : (
            <p className="text-sm text-slate-500">
              Akun ini belum tertaut ke data guru atau siswa. Operator dapat menautkan lewat menu
              Pengguna &amp; Role.
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
