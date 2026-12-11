import { useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown, BarChart3, CalendarClock, Download, Search, Trash2, Upload } from 'lucide-react'
import * as XLSX from 'xlsx'
import { supabase } from '../lib/supabase'
import { fetchAllRows } from '../lib/fetch-all'
import { Spinner, Alert, EmptyState, Badge } from '../components/ui'
import { Modal } from '../components/Modal'
import { Pagination, usePagination } from '../components/Pagination'
import { TableExportToolbar } from '../components/TableExportToolbar'
import ImportLjoModal from './ImportLjoModal'

interface SubjectRow {
  id: string
  subject_name: string
  subject_code: string
  religion: string | null
  grade_level: number | null
}

interface ResultRow {
  subject_id: string
  subject_name: string
  subject_religion: string | null
  question_count: number
  max_score: number
  kkm: number | null
  remedial: boolean | null
  student_id: string
  nisd: string
  nisn: string | null
  full_name: string
  classroom_name: string | null
  classroom_id: string | null
  participant_no: string | null
  status: string
  score: number | null
  correct_count: number | null
  submitted_at: string | null
}

interface ClassroomOption {
  id: string
  name: string
  academic_year_id: string
  grade_level: number
}

function statusLabel(status: string) {
  if (status === 'submitted') return <Badge tone="green">Sudah kirim</Badge>
  if (status === 'draft') return <Badge tone="amber">Draf</Badge>
  if (status === 'graded') return <Badge tone="blue">Dinilai</Badge>
  return <Badge tone="slate">Belum</Badge>
}
function formatDateTime(value: string | null) {
  if (!value) return '—'
  return new Date(value).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

interface MakeupAllStatus {
  allowed: boolean
  enabled: boolean
  last_ends_at: string | null
  open_count: number
  can_manage: boolean
}

export default function ResultsTab({
  eventId,
  eventTitle,
  academicYearId,
  allowedClassIds,
  defaultClassroomId,
  canImport,
  canManage,
}: {
  eventId: string
  eventTitle: string
  academicYearId: string
  allowedClassIds?: string[]
  defaultClassroomId?: string
  canImport?: boolean
  canManage?: boolean
}) {
  const [subjects, setSubjects] = useState<SubjectRow[]>([])
  const [subjectId, setSubjectId] = useState('')
  const [classrooms, setClassrooms] = useState<ClassroomOption[]>([])
  const [classroomId, setClassroomId] = useState('')
  const [rows, setRows] = useState<ResultRow[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [tingkatFilter, setTingkatFilter] = useState('all')
  const [sortKey, setSortKey] = useState<
    | 'name' | 'class' | 'subject' | 'participant_no' | 'status'
    | 'correct' | 'score' | 'kkm' | 'remedial' | 'submitted'
  >('name')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [reloadTick, setReloadTick] = useState(0)
  const [resetTarget, setResetTarget] = useState<ResultRow | null>(null)
  const [resetBusy, setResetBusy] = useState(false)
  const [resetError, setResetError] = useState<string | null>(null)
  const [downloadOpen, setDownloadOpen] = useState(false)
  const [downloadMode, setDownloadMode] = useState<'raw' | 'standard'>('raw')
  const [downloadParams, setDownloadParams] = useState<Record<string, { min: string; max: string }>>({})
  const [importOpen, setImportOpen] = useState(false)
  const [makeupAll, setMakeupAll] = useState<MakeupAllStatus | null>(null)
  const [makeupBusy, setMakeupBusy] = useState(false)
  const [makeupConfirm, setMakeupConfirm] = useState(false)
  const [makeupNotice, setMakeupNotice] = useState<string | null>(null)
  const [makeupError, setMakeupError] = useState<string | null>(null)

  useEffect(() => {
    setSubjectId('')
    setClassroomId(defaultClassroomId ?? '')
    setRows([])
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
      setClassrooms(
        allowedClassIds && allowedClassIds.length > 0
          ? classRows.filter((c) => allowedClassIds.includes(c.id))
          : classRows,
      )
    })()
  }, [eventId, academicYearId, allowedClassIds, defaultClassroomId])

  useEffect(() => {
    if (!eventId) return
    void (async () => {
      setLoading(true)
      setError(null)
      const { data, error: err } = await supabase.rpc('assessment_results_rows', {
        p_event_id: eventId,
        p_subject_id: subjectId || null,
        p_classroom_id: classroomId || null,
      })
      if (err) {
        setError(err.message)
        setRows([])
      } else {
        setRows((data ?? []) as ResultRow[])
      }
      setLoading(false)
    })()
  }, [eventId, subjectId, classroomId, reloadTick])

  async function resetAnswer() {
    if (!resetTarget) return
    setResetBusy(true)
    setResetError(null)
    const { error: err } = await supabase.rpc('ljo_reset_answer', {
      p_subject_id: resetTarget.subject_id,
      p_student_id: resetTarget.student_id,
    })
    setResetBusy(false)
    if (err) {
      setResetError(err.message)
      return
    }
    setResetTarget(null)
    setReloadTick((v) => v + 1)
  }

  useEffect(() => {
    if (!eventId || !canManage) {
      setMakeupAll(null)
      return
    }
    void (async () => {
      const { data, error: err } = await supabase.rpc('assessment_makeup_all_status', {
        p_event_id: eventId,
      })
      if (err) {
        setMakeupError(err.message)
        setMakeupAll(null)
        return
      }
      setMakeupAll(data as unknown as MakeupAllStatus)
    })()
  }, [eventId, canManage, reloadTick])

  async function applyMakeupToggle() {
    if (!makeupAll) return
    const next = !makeupAll.enabled
    setMakeupBusy(true)
    setMakeupError(null)
    setMakeupNotice(null)
    const { data, error: err } = await supabase.rpc('assessment_set_makeup_all', {
      p_event_id: eventId,
      p_enabled: next,
    })
    setMakeupBusy(false)
    setMakeupConfirm(false)
    if (err) {
      setMakeupError(err.message)
      return
    }
    const result = data as unknown as { affected?: number } | null
    const affected = Number(result?.affected ?? 0)
    setMakeupNotice(
      next
        ? `Susulan semua mapel diaktifkan untuk ${affected} peserta/mapel yang belum mengirim.`
        : `Susulan semua mapel dimatikan (${affected} akses otomatis dihapus).`,
    )
    setReloadTick((v) => v + 1)
  }

  function toggleSort(key: typeof sortKey) {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    else {
      setSortKey(key)
      setSortDir('asc')
    }
  }

  function SortIcon({ column }: { column: typeof sortKey }) {
    if (sortKey !== column) return <ArrowUpDown className="ml-1 inline h-3.5 w-3.5 text-slate-400" />
    return sortDir === 'asc' ? (
      <ArrowUp className="ml-1 inline h-3.5 w-3.5 text-brand-600" />
    ) : (
      <ArrowDown className="ml-1 inline h-3.5 w-3.5 text-brand-600" />
    )
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = rows.filter((r) => {
      if (tingkatFilter !== 'all' && !(r.classroom_name ?? '').startsWith(`${tingkatFilter}.`)) return false
      if (!q) return true
      return [r.full_name, r.nisd, r.nisn ?? '', r.classroom_name ?? '', r.subject_name, r.participant_no ?? '']
        .join(' ')
        .toLowerCase()
        .includes(q)
    })
    return [...list].sort((a, b) => {
      let av: string | number
      let bv: string | number
      switch (sortKey) {
        case 'class':
          av = a.classroom_name ?? ''
          bv = b.classroom_name ?? ''
          break
        case 'subject':
          av = a.subject_name
          bv = b.subject_name
          break
        case 'participant_no':
          av = a.participant_no ?? ''
          bv = b.participant_no ?? ''
          break
        case 'status':
          av = a.status
          bv = b.status
          break
        case 'correct':
          av = a.correct_count ?? -1
          bv = b.correct_count ?? -1
          break
        case 'score':
          av = a.score === null ? -1 : Number(a.score)
          bv = b.score === null ? -1 : Number(b.score)
          break
        case 'kkm':
          av = a.kkm ?? -1
          bv = b.kkm ?? -1
          break
        case 'remedial':
          av = a.remedial === null ? -1 : a.remedial ? 1 : 0
          bv = b.remedial === null ? -1 : b.remedial ? 1 : 0
          break
        case 'submitted':
          av = a.submitted_at ? new Date(a.submitted_at).getTime() : 0
          bv = b.submitted_at ? new Date(b.submitted_at).getTime() : 0
          break
        default:
          av = a.full_name
          bv = b.full_name
      }
      const cmp =
        typeof av === 'number' && typeof bv === 'number'
          ? av - bv
          : String(av).localeCompare(String(bv), 'id', { numeric: true, sensitivity: 'base' })
      return sortDir === 'asc' ? cmp : -cmp
    })
  }, [rows, query, tingkatFilter, sortKey, sortDir])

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
      setSubjectId('')
    }
  }, [availableSubjects, subjectId])

  const pagination = usePagination(filtered.length, 25)
  useEffect(() => {
    pagination.setPage(1)
  }, [query, tingkatFilter, sortKey, sortDir, eventId, subjectId, classroomId, pagination.setPage])

  const submittedRows = filtered.filter((r) => r.status === 'submitted')
  const scored = submittedRows.filter((r) => r.score !== null)
  const average =
    scored.length > 0
      ? scored.reduce((sum, r) => sum + Number(r.score ?? 0), 0) / scored.length
      : 0
  const uniqueStudents = new Set(filtered.map((r) => r.student_id)).size

  const exportRows = filtered.map((r, i) => [
    i + 1,
    r.full_name,
    r.nisd,
    r.nisn ?? '—',
    r.classroom_name ?? '—',
    r.subject_name,
    r.participant_no ?? '—',
    r.status === 'submitted' ? 'Sudah kirim' : r.status === 'draft' ? 'Draf' : 'Belum',
    r.correct_count ?? '—',
    r.score ?? '—',
    r.max_score,
    r.kkm ?? '—',
    r.remedial === null ? '—' : r.remedial ? 'Ya' : 'Tidak',
    formatDateTime(r.submitted_at),
  ])

  const scoredRows = filtered.filter((r) => r.status === 'submitted' && r.score !== null)
  const collectedPct = filtered.length > 0 ? (scoredRows.length / filtered.length) * 100 : 0
  const canStandardize = collectedPct >= 90
  const classNames = Array.from(new Set(filtered.map((r) => r.classroom_name ?? 'Tanpa kelas')))
  const rawRange = new Map<string, { min: number; max: number }>()
  for (const r of scoredRows) {
    const cls = r.classroom_name ?? 'Tanpa kelas'
    const score = Number(r.score)
    const cur = rawRange.get(cls)
    if (!cur) rawRange.set(cls, { min: score, max: score })
    else rawRange.set(cls, { min: Math.min(cur.min, score), max: Math.max(cur.max, score) })
  }

  function openDownload() {
    setDownloadMode(canStandardize ? 'standard' : 'raw')
    setDownloadParams((prev) => {
      const next = { ...prev }
      for (const cls of classNames) {
        if (!next[cls]) next[cls] = { min: '0', max: '100' }
      }
      return next
    })
    setDownloadOpen(true)
  }

  function downloadExcel() {
    const remedialText = (r: ResultRow) =>
      r.kkm === null || r.remedial === null ? '' : r.remedial ? 'Ya' : 'Tidak'
    const rows = filtered.map((r, i) => {
      const cls = r.classroom_name ?? 'Tanpa kelas'
      let shown: number | string = r.score ?? ''
      if (downloadMode === 'standard' && r.status === 'submitted' && r.score !== null) {
        const p = downloadParams[cls] ?? { min: '0', max: '100' }
        const targetMin = Number(p.min)
        const targetMax = Number(p.max)
        const range = rawRange.get(cls)
        if (range && Number.isFinite(targetMin) && Number.isFinite(targetMax) && targetMax >= targetMin) {
          const span = range.max - range.min
          const adjusted =
            span > 0
              ? targetMin + ((Number(r.score) - range.min) / span) * (targetMax - targetMin)
              : targetMax
          shown = Math.round(Math.max(targetMin, Math.min(targetMax, adjusted)) * 100) / 100
        }
      }
      return [
        i + 1,
        r.full_name,
        r.nisd,
        r.nisn ?? '',
        cls,
        r.subject_name,
        r.participant_no ?? '',
        r.status === 'submitted' ? 'Sudah kirim' : r.status === 'draft' ? 'Draf' : 'Belum',
        r.correct_count ?? '',
        r.score ?? '',
        r.max_score,
        r.kkm ?? '',
        remedialText(r),
        shown,
        formatDateTime(r.submitted_at),
      ]
    })
    const ws = XLSX.utils.aoa_to_sheet([
      [
        'No', 'Nama', 'NIPD', 'NISN', 'Kelas', 'Mapel', 'No. Peserta', 'Status',
        'Benar', 'Nilai Asli', 'Maks', 'KKM', 'Remedial', 'Nilai Tampil', 'Dikirim',
      ],
      ...rows,
    ])
    ws['!cols'] = [
      { wch: 5 }, { wch: 30 }, { wch: 14 }, { wch: 14 }, { wch: 8 }, { wch: 38 },
      { wch: 16 }, { wch: 12 }, { wch: 7 }, { wch: 10 }, { wch: 7 }, { wch: 7 },
      { wch: 9 }, { wch: 12 }, { wch: 20 },
    ]
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Hasil Penilaian')
    XLSX.writeFile(
      wb,
      `hasil-penilaian-${downloadMode === 'standard' ? 'standarisasi' : 'apa-adanya'}.xlsx`,
    )
    setDownloadOpen(false)
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end gap-2">
        <div>
          <label className="label" htmlFor="hasil-tingkat">Tingkat</label>
          <select
            id="hasil-tingkat"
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
          <label className="label" htmlFor="hasil-class">Kelas</label>
          <select
            id="hasil-class"
            className="input"
            value={classroomId}
            onChange={(e) => setClassroomId(e.target.value)}
          >
            <option value="">Semua kelas</option>
            {classrooms
              .filter((c) => tingkatFilter === 'all' || c.grade_level === Number(tingkatFilter))
              .map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="hasil-subject">Mapel</label>
          <select
            id="hasil-subject"
            className="input"
            value={subjectId}
            onChange={(e) => setSubjectId(e.target.value)}
          >
            <option value="">Semua mapel</option>
            {availableSubjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.subject_name}
                {s.grade_level ? ` · Kelas ${s.grade_level}` : ' · Semua tingkat'}
                {s.religion ? ` · ${s.religion}` : ''}
              </option>
            ))}
          </select>
        </div>
        <div className="relative min-w-[210px] flex-1">
          <label className="label" htmlFor="hasil-query">Cari</label>
          <Search className="pointer-events-none absolute left-3 top-[34px] h-4 w-4 text-slate-400" />
          <input
            id="hasil-query"
            className="input pl-9"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Nama / NIPD / kelas / mapel…"
          />
        </div>
        <TableExportToolbar
          title={`Hasil Penilaian · ${eventTitle}`}
          subtitle="Admin/Operator/Kepsek semua; Guru mapel/kelas diampu; Walas kelasnya."
          columns={[
            'No', 'Nama', 'NIPD', 'NISN', 'Kelas', 'Mapel', 'No. Peserta',
            'Status', 'Benar', 'Nilai', 'Maks', 'KKM', 'Remedial', 'Dikirim',
          ]}
          rows={exportRows}
          disabled={filtered.length === 0}
        />
        <button className="btn-secondary" onClick={openDownload} disabled={filtered.length === 0}>
          <Download className="h-4 w-4" /> Download Nilai
        </button>
        {canImport && (
          <button className="btn-secondary" onClick={() => setImportOpen(true)}>
            <Upload className="h-4 w-4" /> Impor LJO
          </button>
        )}
      </div>

      {error && <Alert tone="error" title="Gagal">{error}</Alert>}

      {canManage && (
        <div className="card card-pad mb-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <label
              className={`flex items-start gap-3 ${
                makeupAll && (makeupAll.allowed || makeupAll.enabled) ? 'cursor-pointer' : 'cursor-not-allowed'
              }`}
            >
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                checked={Boolean(makeupAll?.enabled)}
                disabled={
                  makeupBusy ||
                  !makeupAll ||
                  (!makeupAll.allowed && !makeupAll.enabled)
                }
                onChange={() => setMakeupConfirm(true)}
              />
              <span>
                <span className="block text-sm font-semibold text-slate-800">
                  Aktifkan Susulan Semua Mapel (bagi yang belum)
                </span>
                <span className="block text-xs text-slate-500">
                  Membuka kembali semua mapel untuk peserta yang belum mengirim jawaban,
                  meski jadwal sudah berakhir. Hanya dapat diaktifkan setelah jadwal mapel terakhir lewat.
                </span>
                {makeupAll?.last_ends_at && (
                  <span className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                    <CalendarClock className="h-3.5 w-3.5" />
                    Jadwal terakhir: {formatDateTime(makeupAll.last_ends_at)}
                  </span>
                )}
                {makeupAll && !makeupAll.allowed && !makeupAll.enabled && (
                  <span className="mt-1 block text-xs font-medium text-amber-700">
                    Belum bisa diaktifkan. Tunggu sampai jadwal mapel terakhir berakhir.
                  </span>
                )}
                {makeupAll?.enabled && (
                  <span className="mt-1 block text-xs font-medium text-emerald-700">
                    Aktif · {makeupAll.open_count} akses susulan otomatis masih terbuka.
                  </span>
                )}
              </span>
            </label>
            <Badge tone={makeupAll?.enabled ? 'green' : 'slate'}>
              {makeupAll?.enabled ? 'Susulan aktif' : 'Susulan nonaktif'}
            </Badge>
          </div>
          {makeupError && (
            <div className="mt-3">
              <Alert tone="error">{makeupError}</Alert>
            </div>
          )}
          {makeupNotice && (
            <div className="mt-3">
              <Alert tone="success">{makeupNotice}</Alert>
            </div>
          )}
        </div>
      )}

      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <div className="card card-pad">
          <div className="text-xs font-semibold uppercase text-slate-500">Siswa</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{uniqueStudents}</div>
          <div className="text-xs text-slate-400">dalam filter ini</div>
        </div>
        <div className="card card-pad">
          <div className="text-xs font-semibold uppercase text-slate-500">Sudah Kirim</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{submittedRows.length}</div>
          <div className="text-xs text-slate-400">dari {rows.length} baris</div>
        </div>
        <div className="card card-pad">
          <div className="text-xs font-semibold uppercase text-slate-500">Rata-rata</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">
            {average ? average.toFixed(2) : '—'}
          </div>
          <div className="text-xs text-slate-400">nilai terkirim</div>
        </div>
        <div className="card card-pad">
          <div className="text-xs font-semibold uppercase text-slate-500">Mapel</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">{subjects.length}</div>
          <div className="text-xs text-slate-400">dalam kegiatan</div>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Spinner /> Memuat hasil…
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<BarChart3 className="h-5 w-5" />}
          title="Belum ada hasil"
          description="Belum ada peserta yang mengirim jawaban pada filter ini."
        />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100">
              <thead className="bg-slate-50">
                <tr>
                  <th className="th">No</th>
                  <th className="th"><button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('name')}>Nama <SortIcon column="name" /></button></th>
                  <th className="th"><button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('class')}>Kelas <SortIcon column="class" /></button></th>
                  <th className="th"><button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('subject')}>Mapel <SortIcon column="subject" /></button></th>
                  <th className="th"><button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('participant_no')}>No. Peserta <SortIcon column="participant_no" /></button></th>
                  <th className="th"><button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('status')}>Status <SortIcon column="status" /></button></th>
                  <th className="th"><button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('correct')}>Benar <SortIcon column="correct" /></button></th>
                  <th className="th"><button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('score')}>Nilai <SortIcon column="score" /></button></th>
                  <th className="th"><button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('kkm')}>KKM <SortIcon column="kkm" /></button></th>
                  <th className="th"><button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('remedial')}>Remedial <SortIcon column="remedial" /></button></th>
                  <th className="th"><button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('submitted')}>Dikirim <SortIcon column="submitted" /></button></th>
                  <th className="th text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagination.slice(filtered).map((r, i) => (
                  <tr key={`${r.subject_id}-${r.student_id}`} className="hover:bg-slate-50/60">
                    <td className="td text-slate-500">
                      {(pagination.page - 1) * pagination.pageSize + i + 1}
                    </td>
                    <td className="td">
                      <div className="font-medium text-slate-800">{r.full_name}</div>
                      <div className="font-mono text-[11px] text-slate-400">
                        {r.nisd}{r.nisn ? ` · ${r.nisn}` : ''}
                      </div>
                    </td>
                    <td className="td">{r.classroom_name ?? '—'}</td>
                    <td className="td">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span>{r.subject_name}</span>
                        {r.subject_religion && <Badge tone="violet">{r.subject_religion}</Badge>}
                      </div>
                    </td>
                    <td className="td font-mono text-xs">{r.participant_no ?? '—'}</td>
                    <td className="td">{statusLabel(r.status)}</td>
                    <td className="td">{r.correct_count ?? '—'}</td>
                    <td className="td font-semibold">
                      {r.score !== null ? Number(r.score) : '—'}
                      <span className="text-[11px] font-normal text-slate-400"> / {r.max_score}</span>
                    </td>
                    <td className="td">{r.kkm ?? '—'}</td>
                    <td className="td">
                      {r.kkm === null || r.remedial === null ? (
                        <span className="text-slate-300">—</span>
                      ) : r.remedial ? (
                        <Badge tone="red">Ya</Badge>
                      ) : (
                        <Badge tone="green">Tidak</Badge>
                      )}
                    </td>
                    <td className="td text-xs">{formatDateTime(r.submitted_at)}</td>
                    <td className="td text-right">
                      <button
                        type="button"
                        className="btn-secondary !px-2 !py-1 text-xs text-red-600"
                        onClick={() => {
                          setResetError(null)
                          setResetTarget(r)
                        }}
                        disabled={r.status === 'not_started'}
                        title="Hapus jawaban siswa agar dapat mengulang"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            page={pagination.page}
            pageSize={pagination.pageSize}
            total={filtered.length}
            onPageChange={pagination.setPage}
            onPageSizeChange={pagination.setPageSize}
            itemLabel="hasil"
          />
        </div>
      )}
      {downloadOpen && (
        <Modal
          title="Download Nilai"
          description="Pilih nilai apa adanya atau standarisasi. Nilai asli di database tidak diubah."
          onClose={() => setDownloadOpen(false)}
          size="lg"
        >
          <div className="space-y-3">
            <Alert
              tone={canStandardize ? 'info' : 'warning'}
              title={canStandardize ? 'Nilai siap diunduh' : 'Standarisasi belum tersedia'}
            >
              Nilai terkumpul <b>{collectedPct.toFixed(1)}%</b> dari {filtered.length} baris pada
              filter ini. {canStandardize
                ? 'Standarisasi nilai dapat digunakan.'
                : 'Standarisasi hanya aktif jika nilai sudah terkumpul minimal 90%.'}
            </Alert>

            <div className="flex flex-wrap items-center gap-4 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="download-mode"
                  checked={downloadMode === 'raw'}
                  onChange={() => setDownloadMode('raw')}
                />
                Nilai apa adanya
              </label>
              <label className={`flex items-center gap-2 ${canStandardize ? '' : 'opacity-50'}`}>
                <input
                  type="radio"
                  name="download-mode"
                  disabled={!canStandardize}
                  checked={downloadMode === 'standard'}
                  onChange={() => setDownloadMode('standard')}
                />
                Standarisasi Nilai
              </label>
            </div>

            {downloadMode === 'standard' && (
              <div>
                <p className="mb-1 text-xs text-slate-500">
                  Atur nilai minimum & maksimum per kelas. Nilai diseimbangkan dari rentang nilai
                  asli kelas tersebut; database tidak berubah.
                </p>
                <div className="max-h-64 overflow-auto rounded-lg border border-slate-200">
                  <table className="min-w-full text-xs">
                    <thead className="sticky top-0 bg-slate-50">
                      <tr>
                        <th className="th">Kelas</th>
                        <th className="th">Min</th>
                        <th className="th">Max</th>
                        <th className="th">Rentang Asli</th>
                      </tr>
                    </thead>
                    <tbody>
                      {classNames.map((cls) => {
                        const range = rawRange.get(cls)
                        const param = downloadParams[cls] ?? { min: '0', max: '100' }
                        return (
                          <tr key={cls} className="border-t border-slate-100">
                            <td className="td font-medium text-slate-800">{cls}</td>
                            <td className="td">
                              <input
                                type="number"
                                className="input !py-1"
                                value={param.min}
                                onChange={(e) =>
                                  setDownloadParams((prev) => ({
                                    ...prev,
                                    [cls]: { ...param, min: e.target.value },
                                  }))
                                }
                              />
                            </td>
                            <td className="td">
                              <input
                                type="number"
                                className="input !py-1"
                                value={param.max}
                                onChange={(e) =>
                                  setDownloadParams((prev) => ({
                                    ...prev,
                                    [cls]: { ...param, max: e.target.value },
                                  }))
                                }
                              />
                            </td>
                            <td className="td text-slate-500">
                              {range ? `${range.min} – ${range.max}` : '—'}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button className="btn-secondary" onClick={() => setDownloadOpen(false)}>
                Batal
              </button>
              <button className="btn-primary" onClick={downloadExcel}>
                <Download className="h-4 w-4" /> Download Excel
              </button>
            </div>
          </div>
        </Modal>
      )}

      {resetTarget && (
        <Modal
          title={`Hapus Jawaban · ${resetTarget.full_name}`}
          description="Tindakan ini menghapus jawaban dan nilai siswa untuk mapel ini."
          onClose={() => setResetTarget(null)}
          size="md"
        >
          <div className="space-y-3">
            {resetError && <Alert tone="error">{resetError}</Alert>}
            <Alert tone="warning" title="Perhatian">
              Jawaban, nilai, dan status kirim akan dihapus. Siswa dapat mengisi ulang
              <strong> hanya jika jadwal mapel masih buka atau susulan sudah dibuka</strong>.
              Jika jadwal sudah tutup, buka susulan terlebih dahulu.
            </Alert>
            <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
              {resetTarget.full_name} · NIPD {resetTarget.nisd} · {resetTarget.subject_name}
            </div>
            <div className="flex justify-end gap-2">
              <button className="btn-secondary" onClick={() => setResetTarget(null)}>Batal</button>
              <button
                className="btn-primary !bg-red-600 hover:!bg-red-700"
                onClick={() => void resetAnswer()}
                disabled={resetBusy}
              >
                {resetBusy ? <Spinner /> : <Trash2 className="h-4 w-4" />} Hapus Jawaban
              </button>
            </div>
          </div>
        </Modal>
      )}
      {importOpen && (
        <ImportLjoModal
          eventId={eventId}
          eventTitle={eventTitle}
          onClose={() => setImportOpen(false)}
          onDone={async () => {
            setReloadTick((t) => t + 1)
          }}
        />
      )}

      {makeupConfirm && makeupAll && (
        <Modal
          title={makeupAll.enabled ? 'Matikan Susulan Semua Mapel' : 'Aktifkan Susulan Semua Mapel'}
          description={
            makeupAll.enabled
              ? 'Akses susulan otomatis untuk semua mapel akan dihapus. Susulan manual tetap dipertahankan.'
              : 'Semua peserta yang belum mengirim jawaban akan mendapat akses susulan untuk mapelnya.'
          }
          onClose={() => (makeupBusy ? undefined : setMakeupConfirm(false))}
          size="md"
        >
          <div className="space-y-3">
            {makeupError && <Alert tone="error">{makeupError}</Alert>}
            {!makeupAll.enabled && (
              <Alert tone="warning" title="Perhatian">
                Pastikan jadwal mapel terakhir sudah berakhir. Akses susulan otomatis akan
                terbuka hingga 365 hari dan dapat dimatikan kembali kapan saja.
              </Alert>
            )}
            <div className="text-sm text-slate-600">
              {makeupAll.last_ends_at && (
                <>Jadwal terakhir: <strong>{formatDateTime(makeupAll.last_ends_at)}</strong></>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <button
                className="btn-secondary"
                onClick={() => setMakeupConfirm(false)}
                disabled={makeupBusy}
              >
                Batal
              </button>
              <button
                className={makeupAll.enabled ? 'btn-primary !bg-red-600 hover:!bg-red-700' : 'btn-primary'}
                onClick={() => void applyMakeupToggle()}
                disabled={makeupBusy}
              >
                {makeupBusy ? <Spinner /> : <CalendarClock className="h-4 w-4" />}
                {makeupAll.enabled ? ' Matikan' : ' Aktifkan'}
              </button>
            </div>
          </div>
        </Modal>
      )}

    </div>
  )
}
