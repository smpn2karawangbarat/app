import { useEffect, useMemo, useState } from 'react'
import { BarChart3, Search } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { usePeriod } from '../context/PeriodContext'
import { fetchAllRows } from '../lib/fetch-all'
import { PageHeader, Spinner, Alert, EmptyState, Badge } from '../components/ui'
import { Pagination, usePagination } from '../components/Pagination'
import { TableExportToolbar } from '../components/TableExportToolbar'

interface EventRow {
  id: string
  type: string
  title: string
  status: string
  academic_year_id: string
  academic_year_code: string
  semester_name: string
  classroom_name: string | null
  subject_count: number
  participant_count: number
}

interface SubjectRow {
  id: string
  subject_name: string
  subject_code: string
}

interface ResultRow {
  subject_id: string
  subject_name: string
  subject_code: string
  question_count: number
  max_score: number
  student_id: string
  nisd: string
  nisn: string | null
  full_name: string
  classroom_name: string | null
  classroom_id: string | null
  participant_no: string | null
  attendance_status: string
  status: string
  score: number | null
  correct_count: number | null
  submitted_at: string | null
}

interface ClassroomOption {
  id: string
  name: string
  academic_year_id: string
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

export default function AssessmentResultsPage() {
  const { academicYears, semesters, selectedAcademicYearId, selectedSemesterId, school } =
    usePeriod()
  const [yearId, setYearId] = useState(selectedAcademicYearId ?? '')
  const [semesterId, setSemesterId] = useState(selectedSemesterId ?? '')
  const [events, setEvents] = useState<EventRow[]>([])
  const [eventId, setEventId] = useState('')
  const [subjects, setSubjects] = useState<SubjectRow[]>([])
  const [subjectId, setSubjectId] = useState('')
  const [classrooms, setClassrooms] = useState<ClassroomOption[]>([])
  const [classroomId, setClassroomId] = useState('')
  const [rows, setRows] = useState<ResultRow[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingRows, setLoadingRows] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')

  useEffect(() => {
    setYearId(selectedAcademicYearId ?? '')
    setSemesterId(selectedSemesterId ?? '')
  }, [selectedAcademicYearId, selectedSemesterId])

  useEffect(() => {
    void (async () => {
      setLoading(true)
      setError(null)
      const { data, error: err } = await supabase.rpc('assessment_event_overview', {
        p_academic_year_id: yearId || null,
        p_semester_id: semesterId || null,
      })
      if (err) {
        setError(err.message)
        setEvents([])
        setEventId('')
      } else {
        const list = (data ?? []) as EventRow[]
        setEvents(list)
        setEventId((current) => (list.some((e) => e.id === current) ? current : list[0]?.id ?? ''))
      }
      setLoading(false)
    })()
  }, [yearId, semesterId])

  const currentEvent = useMemo(
    () => events.find((e) => e.id === eventId) ?? null,
    [events, eventId],
  )

  useEffect(() => {
    if (!eventId) {
      setSubjects([])
      setClassrooms([])
      setSubjectId('')
      setClassroomId('')
      setRows([])
      return
    }
    void (async () => {
      const [subRes, classRows] = await Promise.all([
        supabase.rpc('assessment_subjects_list', { p_event_id: eventId }),
        fetchAllRows<ClassroomOption>('classrooms', 'id,name,academic_year_id', {
          orderBy: { column: 'name' },
          filter: (q) => q.eq('academic_year_id', currentEvent?.academic_year_id ?? ''),
        }),
      ])
      if (subRes.error) setError(subRes.error.message)
      else setSubjects((subRes.data ?? []) as SubjectRow[])
      setClassrooms(classRows)
      setSubjectId('')
      setClassroomId('')
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId])

  useEffect(() => {
    if (!eventId) return
    void (async () => {
      setLoadingRows(true)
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
      setLoadingRows(false)
    })()
  }, [eventId, subjectId, classroomId])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return rows
    return rows.filter((r) =>
      [r.full_name, r.nisd, r.nisn ?? '', r.classroom_name ?? '', r.subject_name, r.participant_no ?? '']
        .join(' ')
        .toLowerCase()
        .includes(q),
    )
  }, [rows, query])

  const pagination = usePagination(filtered.length, 25)
  useEffect(() => {
    pagination.setPage(1)
  }, [query, eventId, subjectId, classroomId, pagination.setPage])

  const submittedRows = rows.filter((r) => r.status === 'submitted')
  const scored = submittedRows.filter((r) => r.score !== null)
  const average =
    scored.length > 0
      ? scored.reduce((sum, r) => sum + Number(r.score ?? 0), 0) / scored.length
      : 0
  const uniqueStudents = new Set(rows.map((r) => r.student_id)).size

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
    formatDateTime(r.submitted_at),
  ])

  return (
    <div>
      <PageHeader
        title="Hasil Penilaian"
        description="Rekap hasil LJO. Admin/Operator/Kepala Sekolah melihat semua; Guru melihat mapel/kelas yang diampu; Walas melihat semua mapel kelasnya."
        actions={
          <TableExportToolbar
            title="Hasil Penilaian"
            subtitle={`${school?.name ?? ''} · ${currentEvent?.title ?? ''}`}
            columns={[
              'No', 'Nama', 'NIPD', 'NISN', 'Kelas', 'Mapel', 'No. Peserta',
              'Status', 'Benar', 'Nilai', 'Maks', 'Dikirim',
            ]}
            rows={exportRows}
            disabled={filtered.length === 0}
          />
        }
      />

      <div className="mb-4 space-y-2">
        {error && <Alert tone="error" title="Gagal">{error}</Alert>}
      </div>

      <div className="mb-4 flex flex-wrap items-end gap-2">
        <div>
          <label className="label" htmlFor="res-year">Tahun Pelajaran</label>
          <select id="res-year" className="input" value={yearId} onChange={(e) => setYearId(e.target.value)}>
            <option value="">Semua TP</option>
            {academicYears.map((y) => (
              <option key={y.id} value={y.id}>{y.code}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="res-semester">Semester</label>
          <select
            id="res-semester"
            className="input"
            value={semesterId}
            onChange={(e) => setSemesterId(e.target.value)}
          >
            <option value="">Semua</option>
            {semesters
              .filter((s) => !yearId || s.academic_year_id === yearId)
              .map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
          </select>
        </div>
        <div className="min-w-[220px]">
          <label className="label" htmlFor="res-event">Kegiatan</label>
          <select
            id="res-event"
            className="input"
            value={eventId}
            onChange={(e) => setEventId(e.target.value)}
          >
            <option value="">— Pilih kegiatan —</option>
            {events.map((e) => (
              <option key={e.id} value={e.id}>{e.title} ({e.type})</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="res-subject">Mapel</label>
          <select
            id="res-subject"
            className="input"
            value={subjectId}
            onChange={(e) => setSubjectId(e.target.value)}
          >
            <option value="">Semua mapel</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>{s.subject_name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="res-class">Kelas</label>
          <select
            id="res-class"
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
        <div className="relative min-w-[210px] flex-1">
          <label className="label" htmlFor="res-query">Cari</label>
          <Search className="pointer-events-none absolute left-3 top-[34px] h-4 w-4 text-slate-400" />
          <input
            id="res-query"
            className="input pl-9"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Nama / NIPD / kelas / mapel…"
          />
        </div>
      </div>

      {currentEvent && (
        <div className="mb-4 grid gap-3 sm:grid-cols-4">
          <div className="card card-pad">
            <div className="text-xs font-semibold uppercase text-slate-500">Kegiatan</div>
            <div className="mt-1 text-sm font-medium text-slate-800">{currentEvent.type}</div>
            <div className="text-xs text-slate-400">{currentEvent.status}</div>
          </div>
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
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Spinner /> Memuat kegiatan…
        </div>
      ) : !eventId ? (
        <EmptyState
          icon={<BarChart3 className="h-5 w-5" />}
          title="Pilih kegiatan"
          description="Hasil akan tampil setelah memilih kegiatan yang memiliki jadwal mapel."
        />
      ) : loadingRows ? (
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
                  <th className="th">Nama</th>
                  <th className="th">Kelas</th>
                  <th className="th">Mapel</th>
                  <th className="th">No. Peserta</th>
                  <th className="th">Status</th>
                  <th className="th">Benar</th>
                  <th className="th">Nilai</th>
                  <th className="th">Dikirim</th>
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
                    <td className="td">{r.subject_name}</td>
                    <td className="td font-mono text-xs">{r.participant_no ?? '—'}</td>
                    <td className="td">{statusLabel(r.status)}</td>
                    <td className="td">{r.correct_count ?? '—'}</td>
                    <td className="td font-semibold">
                      {r.score !== null ? Number(r.score) : '—'}
                      <span className="text-[11px] font-normal text-slate-400"> / {r.max_score}</span>
                    </td>
                    <td className="td text-xs">{formatDateTime(r.submitted_at)}</td>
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
    </div>
  )
}
