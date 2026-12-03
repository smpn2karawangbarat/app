import { useEffect, useMemo, useState } from 'react'
import {
  BarChart3,
  CheckCircle2,
  Clock,
  Percent,
  Trophy,
  TrendingDown,
  Users,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { fetchAllRows } from '../lib/fetch-all'
import { Spinner, Alert, EmptyState, Badge } from '../components/ui'
import { TableExportToolbar } from '../components/TableExportToolbar'

interface SubjectRow {
  id: string
  subject_name: string
  subject_code: string
  religion: string | null
}

interface ClassroomOption {
  id: string
  name: string
  academic_year_id: string
}

interface RecapTotals {
  participants: number
  assignments: number
  submitted: number
  not_submitted: number
  percentage: number
  scored: number
  max_score: number | null
  min_score: number | null
  avg_score: number | null
}

interface RecapSubjectRow {
  subject_id: string
  subject_name: string
  subject_code: string
  religion: string | null
  participants: number
  submitted: number
  not_submitted: number
  percentage: number
  avg_score: number | null
  max_score: number | null
  min_score: number | null
}

interface RecapClassRow {
  classroom_id: string | null
  classroom_name: string | null
  participants: number
  submitted: number
  not_submitted: number
  percentage: number
  avg_score: number | null
  max_score: number | null
  min_score: number | null
}

interface RecapData {
  event_id: string
  event_title: string
  event_type: string
  academic_year_code: string
  semester_name: string
  totals: RecapTotals
  by_subject: RecapSubjectRow[]
  by_class: RecapClassRow[]
  distribution: { label: string; count: number }[]
}

function num(value: number | null | undefined, digits = 1) {
  return value === null || value === undefined ? '—' : Number(value).toFixed(digits)
}

function pct(value: number | null | undefined) {
  return value === null || value === undefined ? '—' : `${Number(value).toFixed(1)}%`
}

export default function RecapTab({
  eventId,
  academicYearId,
}: {
  eventId: string
  academicYearId: string
}) {
  const [subjects, setSubjects] = useState<SubjectRow[]>([])
  const [subjectId, setSubjectId] = useState('')
  const [classrooms, setClassrooms] = useState<ClassroomOption[]>([])
  const [classroomId, setClassroomId] = useState('')
  const [recap, setRecap] = useState<RecapData | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setSubjectId('')
    setClassroomId('')
    setRecap(null)
    if (!eventId) return
    void (async () => {
      const [subRes, classRows] = await Promise.all([
        supabase.rpc('assessment_subjects_list', { p_event_id: eventId }),
        fetchAllRows<ClassroomOption>('classrooms', 'id,name,academic_year_id', {
          orderBy: { column: 'name' },
          filter: (q) => q.eq('academic_year_id', academicYearId),
        }),
      ])
      if (subRes.error) setError(subRes.error.message)
      else {
        const list = (subRes.data ?? []) as SubjectRow[]
        setSubjects(list)
        setSubjectId(list[0]?.id ?? '')
      }
      setClassrooms(classRows)
    })()
  }, [eventId, academicYearId])

  useEffect(() => {
    if (!eventId) {
      setRecap(null)
      return
    }
    void (async () => {
      setLoading(true)
      setError(null)
      const { data, error: err } = await supabase.rpc('assessment_recap', {
        p_event_id: eventId,
        p_subject_id: subjectId || null,
        p_classroom_id: classroomId || null,
      })
      if (err) {
        setError(err.message)
        setRecap(null)
      } else {
        setRecap(data as unknown as RecapData)
      }
      setLoading(false)
    })()
  }, [eventId, subjectId, classroomId])

  const selectedSubject = subjects.find((s) => s.id === subjectId) ?? null

  const byClassRows = useMemo(
    () =>
      (recap?.by_class ?? []).map((c) => [
        c.classroom_name ?? 'Tanpa kelas',
        c.participants,
        c.submitted,
        c.not_submitted,
        pct(c.percentage),
        num(c.avg_score, 2),
        num(c.max_score, 2),
        num(c.min_score, 2),
      ]),
    [recap],
  )

  const bySubjectRows = useMemo(
    () =>
      (recap?.by_subject ?? []).map((s) => [
        s.subject_name,
        s.subject_code,
        s.religion ?? 'Umum',
        s.participants,
        s.submitted,
        s.not_submitted,
        pct(s.percentage),
        num(s.avg_score, 2),
        num(s.max_score, 2),
        num(s.min_score, 2),
      ]),
    [recap],
  )

  const distribution = recap?.distribution ?? []
  const maxBucket = Math.max(1, ...distribution.map((d) => d.count))
  const totals = recap?.totals

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <label className="label" htmlFor="recap-subject">Mapel</label>
            <select
              id="recap-subject"
              className="input min-w-[240px]"
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
            >
              <option value="">Semua mapel</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.subject_name}{s.religion ? ` · ${s.religion}` : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="recap-class">Kelas</label>
            <select
              id="recap-class"
              className="input"
              value={classroomId}
              onChange={(e) => setClassroomId(e.target.value)}
            >
              <option value="">Semua kelas</option>
              {classrooms.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
        </div>
        <TableExportToolbar
          title={`Rekap Penilaian · ${recap?.event_title ?? ''}`}
          subtitle={`${selectedSubject?.subject_name ?? 'Semua mapel'} · ${
            classrooms.find((c) => c.id === classroomId)?.name ?? 'Semua kelas'
          }`}
          columns={[
            'Kelas', 'Peserta', 'Sudah Kirim', 'Belum Kirim', '% Kirim',
            'Rata-rata', 'Tertinggi', 'Terendah',
          ]}
          rows={byClassRows}
          disabled={byClassRows.length === 0}
        />
      </div>

      {error && <Alert tone="error" title="Gagal memuat rekap">{error}</Alert>}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Spinner /> Menghitung rekap…
        </div>
      ) : !recap || !totals ? (
        <EmptyState
          icon={<BarChart3 className="h-5 w-5" />}
          title="Belum ada data rekap"
          description="Pastikan kegiatan memiliki peserta dan jadwal mapel."
        />
      ) : (
        <>
          {/* Ringkasan peserta */}
          <div className="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="card card-pad">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <Users className="h-4 w-4 text-brand-600" /> Peserta
              </div>
              <div className="mt-1 text-3xl font-bold text-slate-900">{totals.participants}</div>
              <div className="text-xs text-slate-400">
                {subjectId ? 'siswa pada mapel ini' : 'siswa unik pada kegiatan'}
              </div>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-4 shadow-sm">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-emerald-700">
                <CheckCircle2 className="h-4 w-4" /> Sudah Kirim
              </div>
              <div className="mt-1 text-3xl font-bold text-emerald-800">{totals.submitted}</div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-emerald-100">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all"
                  style={{ width: `${Math.min(100, totals.percentage)}%` }}
                />
              </div>
              <div className="mt-1 text-xs text-emerald-700">{pct(totals.percentage)} dari penugasan</div>
            </div>
            <div className="rounded-xl border border-amber-200 bg-gradient-to-br from-amber-50 to-white p-4 shadow-sm">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-amber-700">
                <Clock className="h-4 w-4" /> Belum Kirim
              </div>
              <div className="mt-1 text-3xl font-bold text-amber-800">{totals.not_submitted}</div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-amber-100">
                <div
                  className="h-full rounded-full bg-amber-500 transition-all"
                  style={{ width: `${Math.max(0, 100 - totals.percentage)}%` }}
                />
              </div>
              <div className="mt-1 text-xs text-amber-700">
                {subjectId ? 'siswa belum mengirim' : 'penugasan belum dikirim'}
              </div>
            </div>
            <div className="rounded-xl border border-violet-200 bg-gradient-to-br from-violet-50 to-white p-4 shadow-sm">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-violet-700">
                <Percent className="h-4 w-4" /> Persentase Kirim
              </div>
              <div className="mt-1 text-3xl font-bold text-violet-800">{pct(totals.percentage)}</div>
              <div className="text-xs text-violet-700">{totals.assignments} penugasan dinilai</div>
            </div>
          </div>

          {/* Statistik nilai */}
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <div className="card card-pad flex items-center gap-3">
              <div className="rounded-lg bg-emerald-50 p-2 text-emerald-600">
                <Trophy className="h-5 w-5" />
              </div>
              <div>
                <div className="text-xs font-semibold uppercase text-slate-500">Nilai Tertinggi</div>
                <div className="text-2xl font-bold text-slate-900">{num(totals.max_score, 2)}</div>
              </div>
            </div>
            <div className="card card-pad flex items-center gap-3">
              <div className="rounded-lg bg-red-50 p-2 text-red-600">
                <TrendingDown className="h-5 w-5" />
              </div>
              <div>
                <div className="text-xs font-semibold uppercase text-slate-500">Nilai Terendah</div>
                <div className="text-2xl font-bold text-slate-900">{num(totals.min_score, 2)}</div>
              </div>
            </div>
            <div className="card card-pad flex items-center gap-3">
              <div className="rounded-lg bg-brand-50 p-2 text-brand-600">
                <BarChart3 className="h-5 w-5" />
              </div>
              <div>
                <div className="text-xs font-semibold uppercase text-slate-500">Rata-rata</div>
                <div className="text-2xl font-bold text-slate-900">{num(totals.avg_score, 2)}</div>
              </div>
            </div>
          </div>

          {/* Grafik distribusi nilai */}
          <div className="mb-4 card card-pad">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-800">Distribusi Nilai</h3>
              <span className="text-xs text-slate-400">{totals.scored} nilai terkirim</span>
            </div>
            {distribution.length === 0 || totals.scored === 0 ? (
              <p className="text-sm text-slate-500">Belum ada nilai yang dikirim.</p>
            ) : (
              <div className="space-y-2">
                {distribution.map((d) => (
                  <div key={d.label} className="flex items-center gap-3">
                    <div className="w-16 shrink-0 text-xs font-medium text-slate-500">{d.label}</div>
                    <div className="h-6 flex-1 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="flex h-full items-center justify-end rounded-full bg-gradient-to-r from-brand-400 to-brand-600 px-2 text-[10px] font-semibold text-white transition-all"
                        style={{ width: `${Math.max(6, (d.count / maxBucket) * 100)}%` }}
                      >
                        {d.count > 0 ? d.count : ''}
                      </div>
                    </div>
                    <div className="w-10 shrink-0 text-right text-xs text-slate-500">{d.count}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Tabel per kelas */}
          <div className="mb-4 card overflow-hidden">
            <div className="border-b border-slate-100 px-4 py-3">
              <h3 className="text-sm font-semibold text-slate-800">Rekap per Kelas</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-100">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="th">Kelas</th>
                    <th className="th">Peserta</th>
                    <th className="th">Sudah</th>
                    <th className="th">Belum</th>
                    <th className="th">% Kirim</th>
                    <th className="th">Rata-rata</th>
                    <th className="th">Tertinggi</th>
                    <th className="th">Terendah</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recap.by_class.length === 0 ? (
                    <tr>
                      <td className="td text-slate-500" colSpan={8}>Tidak ada kelas pada filter ini.</td>
                    </tr>
                  ) : (
                    recap.by_class.map((c) => (
                      <tr key={c.classroom_id ?? 'none'} className="hover:bg-slate-50/60">
                        <td className="td font-medium text-slate-800">{c.classroom_name ?? 'Tanpa kelas'}</td>
                        <td className="td">{c.participants}</td>
                        <td className="td text-emerald-700">{c.submitted}</td>
                        <td className="td text-amber-700">{c.not_submitted}</td>
                        <td className="td">{pct(c.percentage)}</td>
                        <td className="td">{num(c.avg_score, 2)}</td>
                        <td className="td">{num(c.max_score, 2)}</td>
                        <td className="td">{num(c.min_score, 2)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Tabel per mapel */}
          <div className="card overflow-hidden">
            <div className="border-b border-slate-100 px-4 py-3">
              <h3 className="text-sm font-semibold text-slate-800">Rekap per Mapel</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-100">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="th">Mapel</th>
                    <th className="th">Agama</th>
                    <th className="th">Peserta</th>
                    <th className="th">Sudah</th>
                    <th className="th">Belum</th>
                    <th className="th">% Kirim</th>
                    <th className="th">Rata-rata</th>
                    <th className="th">Tertinggi</th>
                    <th className="th">Terendah</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recap.by_subject.length === 0 ? (
                    <tr>
                      <td className="td text-slate-500" colSpan={9}>Belum ada mapel pada kegiatan ini.</td>
                    </tr>
                  ) : (
                    recap.by_subject.map((s) => (
                      <tr key={s.subject_id} className="hover:bg-slate-50/60">
                        <td className="td">
                          <div className="font-medium text-slate-800">{s.subject_name}</div>
                          <div className="font-mono text-[11px] text-slate-400">{s.subject_code}</div>
                        </td>
                        <td className="td">
                          {s.religion ? <Badge tone="violet">{s.religion}</Badge> : <span className="text-slate-400">Umum</span>}
                        </td>
                        <td className="td">{s.participants}</td>
                        <td className="td text-emerald-700">{s.submitted}</td>
                        <td className="td text-amber-700">{s.not_submitted}</td>
                        <td className="td">{pct(s.percentage)}</td>
                        <td className="td">{num(s.avg_score, 2)}</td>
                        <td className="td">{num(s.max_score, 2)}</td>
                        <td className="td">{num(s.min_score, 2)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
