import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Users,
  GraduationCap,
  DoorOpen,
  BookOpen,
  ClipboardList,
  Upload,
  History,
  ShieldCheck,
  Sparkles,
  ArrowRight,
  CheckCircle2,
  Clock,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { PageHeader, StatCard, EmptyState, Spinner, Badge } from '../components/ui'
import { NAV_GROUPS, canAccess } from '../navigation'
import { ROLE_LABELS } from '../lib/types'
import { BIODATA_STATUS_META, type BiodataWorkflowStatus } from '../lib/biodata-types'

interface Counts {
  teachers: number | null
  students: number | null
  classrooms: number | null
  subjects: number | null
  assignments: number | null
  imports: number | null
}

async function countOf(table: string, filter?: (q: ReturnType<typeof supabase.from>) => unknown) {
  let q = supabase.from(table).select('*', { count: 'exact', head: true })
  if (filter) q = filter(q as never) as typeof q
  const { count, error } = await q
  if (error) return null
  return count ?? 0
}

export default function DashboardPage() {
  const { context } = useAuth()
  const [counts, setCounts] = useState<Counts>({
    teachers: null,
    students: null,
    classrooms: null,
    subjects: null,
    assignments: null,
    imports: null,
  })
  const [loading, setLoading] = useState(true)
  const [ownClasses, setOwnClasses] = useState<{ id: string; name: string; homeroom: boolean }[]>([])
  const [ortuChildren, setOrtuChildren] = useState<
    { student_id: string; full_name: string; classroom_name: string | null; biodata_status: string }[]
  >([])

  const roles = context?.roles?.length ? context.roles : context ? [context.primary_role] : []
  const isStaff = roles.some((r) => ['superadmin', 'operator', 'kepala_sekolah'].includes(r))
  const isAdmin = roles.some((r) => ['superadmin', 'operator'].includes(r))
  const isGuru = roles.some((r) => ['guru', 'wali_kelas'].includes(r))
  const isSiswa = roles.includes('siswa')
  const isOrtu = roles.includes('orang_tua')
  const skipSchoolCounts = isSiswa || isOrtu

  useEffect(() => {
    if (!context) return
    let cancelled = false
    async function load() {
      setLoading(true)
      const [teachers, students, classrooms, subjects, assignments, imports] = await Promise.all([
        skipSchoolCounts ? Promise.resolve(null) : countOf('teachers'),
        // Siswa/Ortu tidak perlu hitung data sekolah; RLS count sekolah mahal dan
        // membuat dashboard/login lambat saat banyak pengguna masuk bersamaan.
        skipSchoolCounts ? Promise.resolve(null) : countOf('students'),
        skipSchoolCounts ? Promise.resolve(null) : countOf('classrooms'),
        isStaff ? countOf('subjects') : Promise.resolve(null),
        skipSchoolCounts ? Promise.resolve(null) : countOf('teaching_assignments'),
        isAdmin ? countOf('dapodik_imports') : Promise.resolve(null),
      ])
      if (cancelled) return
      setCounts({ teachers, students, classrooms, subjects, assignments, imports })

      if (isOrtu) {
        const { data: childData } = await supabase.rpc('parent_children_overview')
        if (!cancelled && childData) {
          setOrtuChildren(
            ((childData as {
              children?: { student_id: string; full_name: string; classroom_name: string | null; biodata_status: string }[]
            }).children ?? []),
          )
        }
      }

      if (isGuru) {
        const { data } = await supabase
          .from('teaching_assignments')
          .select('classroom_id, classroom:classrooms(id,name), is_homeroom')
          .eq('teacher_id', context?.teacher_id ?? '00000000-0000-0000-0000-000000000000')
        const map = new Map<string, { id: string; name: string; homeroom: boolean }>()
        for (const row of (data ?? []) as unknown as {
          classroom_id: string
          classroom: { id: string; name: string } | null
          is_homeroom: boolean
        }[]) {
          if (!row.classroom) continue
          const prev = map.get(row.classroom_id)
          map.set(row.classroom_id, {
            id: row.classroom_id,
            name: row.classroom.name,
            homeroom: row.is_homeroom || Boolean(prev?.homeroom),
          })
        }
        if (!cancelled) setOwnClasses(Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name)))
      }
      if (!cancelled) setLoading(false)
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [context, isStaff, isAdmin, isGuru, skipSchoolCounts, isOrtu])

  const wipGroups = useMemo(
    () =>
      NAV_GROUPS.map((g) => ({
        ...g,
        items: g.items.filter((it) => it.status === 'wip' && canAccess(it.roles, roles)),
      })).filter((g) => g.items.length > 0),
    [roles],
  )

  return (
    <div>
      <PageHeader
        title={`Selamat datang, ${context?.full_name ?? 'Pengguna'}`}
        description={`${ROLE_LABELS[context?.primary_role ?? 'guru']} · ${context?.school_name ?? ''}. Ringkasan data sesuai kewenangan Anda.`}
        actions={
          isAdmin ? (
            <Link to="/import" className="btn-primary">
              <Upload className="h-4 w-4" /> Import Dapodik
            </Link>
          ) : undefined
        }
      />

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Spinner /> Memuat ringkasan…
        </div>
      ) : (
        <>
          {isSiswa && (
            <div className="card card-pad">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                <GraduationCap className="h-4 w-4 text-brand-600" /> Akun Siswa
              </div>
              <p className="mt-1 text-sm text-slate-500">
                Gunakan menu <b>LJO</b> untuk melihat jadwal ujian dan mengerjakan soal.
                Data yang tampil hanya milik Anda.
              </p>
            </div>
          )}
          {isOrtu && (
            <div className="card card-pad">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                  <Users className="h-4 w-4 text-brand-600" /> Portal Orang Tua
                </div>
                <div className="flex gap-2">
                  <Link to="/ortu/akun" className="btn-secondary !py-1.5 text-xs">
                    Kelola Akun &amp; Tautan
                  </Link>
                  <Link to="/ortu" className="btn-primary !py-1.5 text-xs">
                    Buka Portal Anak <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
              <p className="mt-1 text-sm text-slate-500">
                Pantau profil akademik, hasil penilaian, dan lengkapi biodata rapor anak tertaut.
              </p>
              {ortuChildren.length > 0 && (
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {ortuChildren.map((ch) => {
                    const statusMeta = BIODATA_STATUS_META[ch.biodata_status as BiodataWorkflowStatus] ?? BIODATA_STATUS_META.draft
                    return (
                      <Link
                        key={ch.student_id}
                        to={`/ortu/anak/${ch.student_id}`}
                        className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 transition hover:border-brand-300 hover:bg-brand-50/40"
                      >
                        <div>
                          <div className="text-sm font-semibold text-slate-800">{ch.full_name}</div>
                          <div className="text-xs text-slate-500">Kelas {ch.classroom_name ?? '—'}</div>
                        </div>
                        <Badge tone={statusMeta.tone} className="text-[10px]">
                          {statusMeta.label}
                        </Badge>
                      </Link>
                    )
                  })}
                </div>
              )}
            </div>
          )}
          {!skipSchoolCounts && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {!skipSchoolCounts && (
              <StatCard
                label="Guru / PTK"
                value={counts.teachers ?? '—'}
                hint={isStaff ? 'Data referensi sekolah' : 'Sesuai kewenangan'}
                icon={<Users className="h-5 w-5" />}
                tone="brand"
              />
            )}
            <StatCard
              label="Peserta Didik"
              value={counts.students ?? '—'}
              hint={isSiswa ? 'Data Anda' : 'Sesuai kewenangan'}
              icon={<GraduationCap className="h-5 w-5" />}
              tone="blue"
            />
            <StatCard
              label="Rombel"
              value={counts.classrooms ?? '—'}
              hint="Tahun pelajaran aktif"
              icon={<DoorOpen className="h-5 w-5" />}
              tone="violet"
            />
            {isStaff && (
              <StatCard
                label="Mata Pelajaran"
                value={counts.subjects ?? '—'}
                hint="Kode Dapodik"
                icon={<BookOpen className="h-5 w-5" />}
                tone="amber"
              />
            )}
            <StatCard
              label="Pembelajaran"
              value={counts.assignments ?? '—'}
              hint={isGuru ? 'Kelas yang Anda ampu' : 'Relasi rombel–mapel–guru'}
              icon={<ClipboardList className="h-5 w-5" />}
              tone="brand"
            />
            {isAdmin && (
              <StatCard
                label="Riwayat Import"
                value={counts.imports ?? '—'}
                hint="Total sesi import"
                icon={<History className="h-5 w-5" />}
                tone="blue"
              />
            )}
          </div>
          )}

          <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="card card-pad lg:col-span-2">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-800">Status Tahap 1</h2>
                <Badge tone="green">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Fondasi aktif
                </Badge>
              </div>
              <ul className="space-y-2 text-sm">
                {[
                  'Dashboard, sidebar, header, dan menu kategori',
                  'Database inti + RLS + audit + riwayat import',
                  'Login username untuk Admin, Guru, dan Siswa',
                  'Modul import Dapodik dengan pratinjau, validasi, rollback',
                ].map((t) => (
                  <li key={t} className="flex items-start gap-2 text-slate-600">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                    {t}
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex flex-wrap gap-2">
                {canAccess(NAV_GROUPS.find((g) => g.id === 'referensi')!.items.map((i) => i).flatMap((i) => (i.roles === 'all' ? [] : i.roles)), roles) && (
                  <Link to="/guru" className="btn-secondary">
                    Lihat Data Referensi <ArrowRight className="h-4 w-4" />
                  </Link>
                )}
                {isAdmin && (
                  <Link to="/import/riwayat" className="btn-secondary">
                    Riwayat Import <History className="h-4 w-4" />
                  </Link>
                )}
              </div>
            </div>

            <div className="card card-pad">
              <h2 className="mb-2 text-sm font-semibold text-slate-800">
                {isGuru ? 'Kelas Anda' : 'Keamanan Akses'}
              </h2>
              {isGuru ? (
                ownClasses.length ? (
                  <ul className="space-y-1.5">
                    {ownClasses.map((c) => (
                      <li key={c.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 text-sm">
                        <span className="font-medium text-slate-700">{c.name}</span>
                        {c.homeroom ? <Badge tone="green">Wali Kelas</Badge> : <Badge>Guru Mapel</Badge>}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-slate-500">Belum ada kelas yang ditugaskan.</p>
                )
              ) : (
                <div className="space-y-2 text-sm text-slate-600">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-emerald-500" /> RLS aktif di semua tabel
                  </div>
                  <div className="flex items-center gap-2">
                    <Clock className="h-4 w-4 text-sky-500" /> Rollback import 7 hari kalender
                  </div>
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-violet-500" /> Data sensitif tidak diimpor
                  </div>
                  {isSiswa && (
                    <p className="pt-2 text-xs text-slate-400">
                      Anda hanya dapat melihat data milik sendiri.
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          {wipGroups.length > 0 && (
            <div className="mt-5">
              <h2 className="mb-2 text-sm font-semibold text-slate-800">Modul Berikutnya</h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {wipGroups.flatMap((g) =>
                  g.items.slice(0, 3).map((it) => (
                    <Link
                      key={it.to}
                      to={it.to}
                      className="card card-pad flex items-center gap-3 transition hover:border-brand-200 hover:shadow"
                    >
                      <div className="rounded-lg bg-amber-50 p-2 text-amber-600">
                        <it.icon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-slate-800">{it.label}</div>
                        <div className="text-xs text-slate-400">Dalam Pengembangan</div>
                      </div>
                    </Link>
                  )),
                )}
              </div>
            </div>
          )}

          {!isStaff && !isGuru && !isSiswa && !isOrtu && (
            <div className="mt-5">
              <EmptyState
                title="Peran belum dikenali"
                description="Hubungi SuperAdmin untuk menetapkan role akun Anda."
              />
            </div>
          )}
        </>
      )}
    </div>
  )
}
