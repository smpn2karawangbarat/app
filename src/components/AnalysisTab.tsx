import { useEffect, useMemo, useState } from 'react'
import { BarChart3 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { fetchAllRows } from '../lib/fetch-all'
import { Spinner, Alert, EmptyState, Badge } from '../components/ui'
import { TableExportToolbar } from '../components/TableExportToolbar'

interface SubjectRow {
  id: string
  subject_name: string
  subject_code: string
  religion: string | null
  grade_level: number | null
}

interface ClassroomOption {
  id: string
  name: string
  academic_year_id: string
  grade_level: number
}

interface AnalysisItem {
  item_no: number
  key_option: string
  correct_count: number
  p_value: number | null
  p_category: string | null
  d_value: number | null
  d_category: string | null
  r_value: number | null
  r_pvalue: number | null
  validity: string
  distractor_counts: Record<string, number>
  distractor_effective: Record<string, boolean>
  flag: string
  recommendation: string
}

interface AnalysisResult {
  run_id: string | null
  event_title: string
  subject_name: string
  classroom_name: string | null
  n_students: number
  n_items: number
  mean_total: number | null
  sd_total: number | null
  reliability: number | null
  method: string
  computed_at: string
  items: AnalysisItem[]
}

function numberText(value: number | null, digits = 3) {
  return value === null || value === undefined ? '—' : Number(value).toFixed(digits)
}
function pct(value: number | null) {
  return value === null || value === undefined ? '—' : `${(Number(value) * 100).toFixed(1)}%`
}
function categoryTone(category: string | null) {
  if (!category) return 'slate'
  if (category === 'Sukar' || category === 'Kurang') return 'red'
  if (category === 'Sedang' || category === 'Cukup') return 'amber'
  return 'green'
}
function validityTone(validity: string) {
  return validity === 'Valid' ? 'green' : 'red'
}

export default function AnalysisTab({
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
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [tingkatFilter, setTingkatFilter] = useState('all')
  const [sortKey, setSortKey] = useState<
    'item_no' | 'key' | 'p' | 'pcat' | 'd' | 'dcat' | 'r' | 'pval' | 'validity' | 'distractor' | 'recommendation'
  >('item_no')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')

  function toggleSort(key: typeof sortKey) {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    else {
      setSortKey(key)
      setSortDir('asc')
    }
  }

  function SortMark({ column }: { column: typeof sortKey }) {
    return (
      <span className="ml-1 text-[10px] text-slate-400">
        {sortKey === column ? (sortDir === 'asc' ? '▲' : '▼') : '↕'}
      </span>
    )
  }

  const itemsSorted = useMemo(() => {
    const list = [...(analysis?.items ?? [])]
    return list.sort((a, b) => {
      let av: string | number
      let bv: string | number
      switch (sortKey) {
        case 'key': av = a.key_option; bv = b.key_option; break
        case 'p': av = a.p_value ?? -1; bv = b.p_value ?? -1; break
        case 'pcat': av = a.p_category ?? ''; bv = b.p_category ?? ''; break
        case 'd': av = a.d_value ?? -1; bv = b.d_value ?? -1; break
        case 'dcat': av = a.d_category ?? ''; bv = b.d_category ?? ''; break
        case 'r': av = a.r_value ?? -1; bv = b.r_value ?? -1; break
        case 'pval': av = a.r_pvalue ?? -1; bv = b.r_pvalue ?? -1; break
        case 'validity': av = a.validity; bv = b.validity; break
        case 'distractor':
          av = Object.values(a.distractor_counts ?? {}).reduce((s, n) => s + Number(n), 0)
          bv = Object.values(b.distractor_counts ?? {}).reduce((s, n) => s + Number(n), 0)
          break
        case 'recommendation': av = a.recommendation; bv = b.recommendation; break
        default: av = a.item_no; bv = b.item_no
      }
      const cmp =
        typeof av === 'number' && typeof bv === 'number'
          ? av - bv
          : String(av).localeCompare(String(bv), 'id', { numeric: true, sensitivity: 'base' })
      return sortDir === 'asc' ? cmp : -cmp
    })
  }, [analysis, sortKey, sortDir])

  useEffect(() => {
    setSubjectId('')
    setClassroomId('')
    setAnalysis(null)
    if (!eventId) return
    void (async () => {
      const [subRes, classRows] = await Promise.all([
        supabase.rpc('assessment_subjects_list', { p_event_id: eventId }),
        fetchAllRows<ClassroomOption>('classrooms', 'id,name,academic_year_id,grade_level', {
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

  const effectiveGrade = useMemo(() => {
    if (classroomId) {
      const c = classrooms.find((x) => x.id === classroomId)
      if (c) return c.grade_level
    }
    return tingkatFilter === 'all' ? null : Number(tingkatFilter)
  }, [classroomId, classrooms, tingkatFilter])

  const availableSubjects = useMemo(
    () =>
      subjects.filter(
        (s) => effectiveGrade === null || s.grade_level === null || s.grade_level === effectiveGrade,
      ),
    [subjects, effectiveGrade],
  )

  useEffect(() => {
    if (subjectId && !availableSubjects.some((s) => s.id === subjectId)) {
      setSubjectId(availableSubjects[0]?.id ?? '')
    }
  }, [availableSubjects, subjectId])

  useEffect(() => {
    if (!subjectId) {
      setAnalysis(null)
      return
    }
    void (async () => {
      setLoading(true)
      setError(null)
      const { data, error: err } = await supabase.rpc('assessment_item_analysis', {
        p_subject_id: subjectId,
        p_classroom_id: classroomId || null,
        p_save: true,
      })
      if (err) {
        setError(err.message)
        setAnalysis(null)
      } else {
        setAnalysis(data as unknown as AnalysisResult)
      }
      setLoading(false)
    })()
  }, [subjectId, classroomId])

  const exportRows = useMemo(
    () =>
      (analysis?.items ?? []).map((it) => [
        it.item_no,
        it.key_option,
        numberText(it.p_value),
        it.p_category ?? '—',
        numberText(it.d_value),
        it.d_category ?? '—',
        numberText(it.r_value),
        numberText(it.r_pvalue, 4),
        it.validity,
        Object.entries(it.distractor_counts)
          .map(([opt, n]) => `${opt}:${n}`)
          .join(' '),
        it.recommendation,
      ]),
    [analysis],
  )

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <label className="label" htmlFor="analysis-tingkat">Tingkat</label>
            <select
              id="analysis-tingkat"
              className="input"
              value={tingkatFilter}
              onChange={(e) => { setTingkatFilter(e.target.value); setClassroomId('') }}
            >
              <option value="all">Semua tingkat</option>
              <option value="7">Tingkat 7</option>
              <option value="8">Tingkat 8</option>
              <option value="9">Tingkat 9</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="analysis-class">Kelas</label>
            <select
              id="analysis-class"
              className="input"
              value={classroomId}
              onChange={(e) => setClassroomId(e.target.value)}
            >
              <option value="">Semua kelas yang diizinkan</option>
              {classrooms
                .filter((c) => tingkatFilter === 'all' || c.grade_level === Number(tingkatFilter))
                .map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="analysis-subject">Mapel</label>
            <select
              id="analysis-subject"
              className="input min-w-[240px]"
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
            >
              <option value="">— Pilih mapel —</option>
              {availableSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.subject_name}
                  {s.grade_level ? ` · Kelas ${s.grade_level}` : ' · Semua tingkat'}
                  {s.religion ? ` · ${s.religion}` : ''}
                </option>
              ))}
            </select>
          </div>
        </div>
        <TableExportToolbar
          title={`Analisis Soal · ${analysis?.subject_name ?? ''}`}
          subtitle={`${analysis?.event_title ?? ''}${analysis?.classroom_name ? ` · ${analysis.classroom_name}` : ''}`}
          columns={[
            'No', 'Kunci', 'P', 'Kategori P', 'D', 'Kategori D', 'r', 'p-value',
            'Validitas', 'Pengecoh', 'Catatan',
          ]}
          rows={exportRows}
          disabled={exportRows.length === 0}
        />
      </div>

      {error && <Alert tone="error" title="Gagal">{error}</Alert>}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Spinner /> Menghitung analisis butir soal…
        </div>
      ) : !subjectId ? (
        <EmptyState
          icon={<BarChart3 className="h-5 w-5" />}
          title="Pilih mapel"
          description="Analisis membutuhkan jawaban siswa yang sudah dikirim."
        />
      ) : !analysis ? (
        <EmptyState
          icon={<BarChart3 className="h-5 w-5" />}
          title="Belum ada data analisis"
          description="Pastikan sudah ada jawaban siswa yang dikirim pada mapel ini."
        />
      ) : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="card card-pad">
              <div className="text-xs font-semibold uppercase text-slate-500">Peserta</div>
              <div className="mt-1 text-2xl font-bold text-slate-900">{analysis.n_students}</div>
              <div className="text-xs text-slate-400">jawaban terkirim</div>
            </div>
            <div className="card card-pad">
              <div className="text-xs font-semibold uppercase text-slate-500">Butir Soal</div>
              <div className="mt-1 text-2xl font-bold text-slate-900">{analysis.n_items}</div>
              <div className="text-xs text-slate-400">pilihan ganda</div>
            </div>
            <div className="card card-pad">
              <div className="text-xs font-semibold uppercase text-slate-500">Rata-rata</div>
              <div className="mt-1 text-2xl font-bold text-slate-900">{numberText(analysis.mean_total, 2)}</div>
              <div className="text-xs text-slate-400">skor total</div>
            </div>
            <div className="card card-pad">
              <div className="text-xs font-semibold uppercase text-slate-500">Simpangan Baku</div>
              <div className="mt-1 text-2xl font-bold text-slate-900">{numberText(analysis.sd_total, 2)}</div>
              <div className="text-xs text-slate-400">SD skor total</div>
            </div>
            <div className="card card-pad">
              <div className="text-xs font-semibold uppercase text-slate-500">Reliabilitas</div>
              <div className="mt-1 text-2xl font-bold text-slate-900">{numberText(analysis.reliability, 3)}</div>
              <div className="text-xs text-slate-400">{analysis.method}</div>
            </div>
          </div>

          <div className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
            P = tingkat kesukaran; D = daya pembeda (27% kelompok atas/bawah); r = korelasi
            butir–total terkoreksi; valid jika p &lt; 0,05 dan r positif; pengecoh efektif jika
            dipilih ≥5% peserta. Hanya jawaban pilihan ganda yang sudah dikirim.
          </div>

          <div className="card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-100">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="th">No</th>
                    <th className="th"><button type="button" className="hover:text-brand-700" onClick={() => toggleSort('key')}>Kunci <SortMark column="key" /></button></th>
                    <th className="th"><button type="button" className="hover:text-brand-700" onClick={() => toggleSort('p')}>P <SortMark column="p" /></button></th>
                    <th className="th"><button type="button" className="hover:text-brand-700" onClick={() => toggleSort('pcat')}>Kategori P <SortMark column="pcat" /></button></th>
                    <th className="th"><button type="button" className="hover:text-brand-700" onClick={() => toggleSort('d')}>D <SortMark column="d" /></button></th>
                    <th className="th"><button type="button" className="hover:text-brand-700" onClick={() => toggleSort('dcat')}>Kategori D <SortMark column="dcat" /></button></th>
                    <th className="th"><button type="button" className="hover:text-brand-700" onClick={() => toggleSort('r')}>r <SortMark column="r" /></button></th>
                    <th className="th"><button type="button" className="hover:text-brand-700" onClick={() => toggleSort('pval')}>p-value <SortMark column="pval" /></button></th>
                    <th className="th"><button type="button" className="hover:text-brand-700" onClick={() => toggleSort('validity')}>Validitas <SortMark column="validity" /></button></th>
                    <th className="th"><button type="button" className="hover:text-brand-700" onClick={() => toggleSort('distractor')}>Pengecoh <SortMark column="distractor" /></button></th>
                    <th className="th"><button type="button" className="hover:text-brand-700" onClick={() => toggleSort('recommendation')}>Catatan <SortMark column="recommendation" /></button></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {itemsSorted.map((it) => (
                    <tr key={it.item_no} className="hover:bg-slate-50/60">
                      <td className="td text-slate-500">{it.item_no}</td>
                      <td className="td font-mono font-semibold">{it.key_option}</td>
                      <td className="td">
                        <div>{numberText(it.p_value)}</div>
                        <div className="text-[10px] text-slate-400">{pct(it.p_value)}</div>
                      </td>
                      <td className="td"><Badge tone={categoryTone(it.p_category) as never}>{it.p_category ?? '—'}</Badge></td>
                      <td className="td">{numberText(it.d_value)}</td>
                      <td className="td"><Badge tone={categoryTone(it.d_category) as never}>{it.d_category ?? '—'}</Badge></td>
                      <td className="td">{numberText(it.r_value)}</td>
                      <td className="td">{numberText(it.r_pvalue, 4)}</td>
                      <td className="td"><Badge tone={validityTone(it.validity) as never}>{it.validity}</Badge></td>
                      <td className="td text-xs">
                        {Object.entries(it.distractor_counts)
                          .map(([opt, n]) => `${opt}:${n}`)
                          .join(' · ')}
                      </td>
                      <td className="td text-xs">
                        <span className={it.flag === 'Baik' ? 'text-emerald-700' : 'text-amber-700'}>
                          {it.recommendation}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
