import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import * as XLSX from 'xlsx'
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpDown,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Globe,
  Info,
  Link2,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  Smartphone,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { usePeriod } from '../context/PeriodContext'
import { fetchAllRows } from '../lib/fetch-all'
import { PageHeader, Spinner, Alert, EmptyState, Badge } from '../components/ui'
import { Modal } from '../components/Modal'
import { Pagination, usePagination } from '../components/Pagination'
import { TableExportToolbar } from '../components/TableExportToolbar'
import ResultsTab from '../components/ResultsTab'
import RecapTab from '../components/RecapTab'
import AnalysisTab from '../components/AnalysisTab'

type EventType = 'PSAS' | 'PSAT' | 'PTS' | 'PH' | 'LAINNYA'
type EventStatus = 'draft' | 'active' | 'closed'

interface EventRow {
  id: string
  type: EventType
  scope: 'SEKOLAH' | 'KELAS'
  title: string
  description: string | null
  status: EventStatus
  start_date: string | null
  end_date: string | null
  academic_year_id: string
  semester_id: string
  classroom_id: string | null
  academic_year_code: string
  semester_name: string
  classroom_name: string | null
  subject_count: number
  participant_count: number
  present_count: number
  created_by: string | null
  created_by_name: string | null
  is_public: boolean
  can_manage: boolean
  created_at: string
}

interface SubjectRow {
  id: string
  event_id: string
  subject_id: string
  subject_code: string
  subject_name: string
  religion: string | null
  grade_level: number | null
  starts_at: string
  ends_at: string
  question_count: number
  per_page: number
  options_count: number
  max_score: number
  kkm: number | null
  allow_essay: boolean
  essay_prompt: string | null
  survey_schema: unknown
  is_active: boolean
  key_mode: string | null
  answer_key: string | null
  key_set: boolean
}

interface CardRow {
  participant_id: string
  student_id: string
  participant_no: string | null
  seat_no: string | null
  attendance_status: string
  room_id: string | null
  nisd: string
  nisn: string | null
  full_name: string
  gender: string | null
  birth_place: string | null
  birth_date: string | null
  religion: string | null
  room_name: string | null
  classroom_name: string | null
  learning_email: string | null
  photo_path: string | null
}

interface SubjectOption {
  id: string
  code: string
  name: string
  religion: string | null
}

interface ClassroomOption {
  id: string
  name: string
  grade_level: number
  academic_year_id: string
}

interface RoomOption {
  id: string
  name: string
}

const TYPE_LABELS: Record<EventType, string> = {
  PSAS: 'PSAS (Sumatif Akhir Semester Ganjil)',
  PSAT: 'PSAT (Sumatif Akhir Semester Genap)',
  PTS: 'PTS (Penilaian Tengah Semester)',
  PH: 'PH (Penilaian Harian)',
  LAINNYA: 'Lainnya',
}

const STATUS_LABELS: Record<EventStatus, string> = {
  draft: 'Draf',
  active: 'Aktif',
  closed: 'Ditutup',
}

function dateInput(value: string | null) {
  return value ? value.slice(0, 10) : ''
}
function timeInput(value: string | null) {
  if (!value) return ''
  const d = new Date(value)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
function localIso(date: string, time: string) {
  return new Date(`${date}T${time}:00`).toISOString()
}
function toLocalDate(value: string) {
  return value.slice(0, 10)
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
function formatDate(value: string | null) {
  if (!value) return '—'
  return new Date(`${value}T00:00:00`).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}
function statusTone(status: EventStatus) {
  return status === 'active' ? 'green' : status === 'closed' ? 'slate' : 'amber'
}

/** Pisahkan kunci jawaban menjadi array token. */
function splitKey(key: string, mode: string): string[] {
  if (!key) return []
  if (mode === 'string') return key.replace(/\s/g, '').split('')
  return key.split(/[\s,;|/\n]+/).filter(Boolean)
}

/** Gabungkan array token menjadi kunci sesuai mode. */
function joinKey(tokens: string[], mode: string): string {
  return mode === 'string' ? tokens.join('') : tokens.join(',')
}

/** Token "-" (atau "X") berarti soal dianulir. */
function normalizeKeyToken(token: string): string {
  const t = token.trim().toUpperCase()
  return t === '-' || t === 'X' || t === '–' || t === '—' ? '-' : t
}

export default function AssessmentPage() {
  const { context } = useAuth()
  const {
    selectedAcademicYearId,
    selectedSemesterId,
    selectedAcademicYear,
    selectedSemester,
    school,
  } = usePeriod()
  const roles = context?.roles?.length ? context.roles : context ? [context.primary_role] : []
  const isAdmin = roles.some((r) => ['superadmin', 'operator'].includes(r))
  const isTeacher = roles.some((r) => ['guru', 'wali_kelas'].includes(r))
  const canCreate = isAdmin || isTeacher
  const canMakeup = roles.some((r) =>
    ['superadmin', 'operator', 'guru', 'wali_kelas'].includes(r),
  )

  const [params, setParams] = useSearchParams()
  const eventId = params.get('event')

  const [events, setEvents] = useState<EventRow[]>([])
  const [subjects, setSubjects] = useState<SubjectOption[]>([])
  const [classrooms, setClassrooms] = useState<ClassroomOption[]>([])
  const [rooms, setRooms] = useState<RoomOption[]>([])
  const [taughtClassIds, setTaughtClassIds] = useState<string[]>([])
  const [taughtSubjectIds, setTaughtSubjectIds] = useState<string[]>([])
  const [subjectRows, setSubjectRows] = useState<SubjectRow[]>([])
  const [cards, setCards] = useState<CardRow[]>([])
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({})

  const [loading, setLoading] = useState(true)
  const [detailLoading, setDetailLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const [filterType, setFilterType] = useState('')
  const [filterStatus, setFilterStatus] = useState('')
  const [query, setQuery] = useState('')

  const [tab, setTab] = useState<'jadwal' | 'peserta' | 'kartu' | 'hasil' | 'rekap' | 'analisis'>('jadwal')
  const [eventFormOpen, setEventFormOpen] = useState(false)
  const [editingEvent, setEditingEvent] = useState<EventRow | null>(null)
  const [subjectFormOpen, setSubjectFormOpen] = useState(false)
  const [scheduleImportOpen, setScheduleImportOpen] = useState(false)
  const [editingSubject, setEditingSubject] = useState<SubjectRow | null>(null)
  const [generateOpen, setGenerateOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [makeupFor, setMakeupFor] = useState<CardRow | null>(null)
  const [busy, setBusy] = useState(false)
  const [publishBusy, setPublishBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [cardClassFilter, setCardClassFilter] = useState('')
  const [cardPhotoFilter, setCardPhotoFilter] = useState<'all' | 'has' | 'none'>('all')
  const [cardSortKey, setCardSortKey] = useState<'name' | 'class' | 'room' | 'religion' | 'participant_no'>('name')
  const [cardSortDir, setCardSortDir] = useState<'asc' | 'desc'>('asc')
  const [cardGradeFilter, setCardGradeFilter] = useState('all')
  const [scheduleSortKey, setScheduleSortKey] = useState<'subject' | 'grade' | 'date'>('date')
  const [scheduleSortDir, setScheduleSortDir] = useState<'asc' | 'desc'>('asc')
  const [scheduleGradeFilter, setScheduleGradeFilter] = useState('all')

  async function loadLookups() {
    const [s, c, r] = await Promise.all([
      fetchAllRows<SubjectOption>('subjects', 'id,code,name,religion', {
        orderBy: { column: 'name' },
        filter: (q) => q.eq('is_active', true),
      }),
      fetchAllRows<ClassroomOption>('classrooms', 'id,name,grade_level,academic_year_id', {
        orderBy: { column: 'name' },
      }),
      fetchAllRows<RoomOption>('rooms', 'id,name', {
        orderBy: { column: 'name' },
        filter: (q) => q.eq('is_active', true),
      }),
    ])
    setSubjects(s)
    setClassrooms(c)
    setRooms(r)
  }

  async function loadEvents() {
    setLoading(true)
    setError(null)
    const { data, error: err } = await supabase.rpc('assessment_event_overview', {
      p_academic_year_id: selectedAcademicYearId || null,
      p_semester_id: selectedSemesterId || null,
    })
    if (err) setError(err.message)
    else setEvents((data ?? []) as EventRow[])
    setLoading(false)
  }

  useEffect(() => {
    void loadLookups()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!context?.teacher_id || isAdmin) {
      setTaughtClassIds([])
      setTaughtSubjectIds([])
      return
    }
    void (async () => {
      try {
        const rows = await fetchAllRows<{ classroom_id: string; subject_id: string }>(
          'teaching_assignments',
          'classroom_id,subject_id',
          { filter: (q) => q.eq('teacher_id', context.teacher_id) },
        )
        setTaughtClassIds(
          Array.from(new Set(rows.map((r) => r.classroom_id))).filter(Boolean),
        )
        setTaughtSubjectIds(
          Array.from(new Set(rows.map((r) => r.subject_id))).filter(Boolean),
        )
      } catch {
        setTaughtClassIds([])
        setTaughtSubjectIds([])
      }
    })()
  }, [context?.teacher_id, isAdmin])

  useEffect(() => {
    void loadEvents()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedAcademicYearId, selectedSemesterId])

  async function loadDetail(id: string) {
    setDetailLoading(true)
    setError(null)
    const [subRes, cardRes] = await Promise.all([
      supabase.rpc('assessment_subjects_list', { p_event_id: id }),
      supabase.rpc('assessment_participant_cards', { p_event_id: id }),
    ])
    if (subRes.error) setError(subRes.error.message)
    else setSubjectRows((subRes.data ?? []) as SubjectRow[])
    if (cardRes.error) setError(cardRes.error.message)
    else setCards((cardRes.data ?? []) as CardRow[])
    setDetailLoading(false)
  }

  useEffect(() => {
    if (eventId) {
      setTab('jadwal')
      setCardClassFilter('')
      setCardPhotoFilter('all')
      setCardSortKey('name')
      setCardSortDir('asc')
      void loadDetail(eventId)
    } else {
      setSubjectRows([])
      setCards([])
      setPhotoUrls({})
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId])

  const currentEvent = useMemo(
    () => events.find((e) => e.id === eventId) ?? null,
    [events, eventId],
  )
  const canManageCurrent = isAdmin || Boolean(currentEvent?.can_manage)
  const allowedClassIds = useMemo(
    () => Array.from(new Set([...taughtClassIds, ...(context?.homeroom_classroom_ids ?? [])])),
    [taughtClassIds, context?.homeroom_classroom_ids],
  )
  const isStaffViewer = roles.some((r) =>
    ['superadmin', 'operator', 'kepala_sekolah'].includes(r),
  )
  const defaultResultsClassId = !isStaffViewer
    ? context?.homeroom_classroom_ids?.[0] ?? allowedClassIds[0]
    : undefined

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return events.filter((e) => {
      if (filterType && e.type !== filterType) return false
      if (filterStatus && e.status !== filterStatus) return false
      if (!q) return true
      return [e.title, e.type, e.classroom_name ?? '', e.academic_year_code, e.semester_name]
        .join(' ')
        .toLowerCase()
        .includes(q)
    })
  }, [events, filterType, filterStatus, query])

  const listPagination = usePagination(filtered.length, 25)
  useEffect(() => {
    listPagination.setPage(1)
  }, [query, filterType, filterStatus, listPagination.setPage])

  const cardClasses = useMemo(
    () =>
      Array.from(new Set(cards.map((c) => c.classroom_name).filter((v): v is string => Boolean(v))))
        .filter((name) => cardGradeFilter === 'all' || name.startsWith(`${cardGradeFilter}.`))
        .sort((a, b) => a.localeCompare(b, 'id')),
    [cards, cardGradeFilter],
  )

  const cardFiltered = useMemo(() => {
    const list = cards.filter((c) => {
      if (cardGradeFilter !== 'all' && !(c.classroom_name ?? '').startsWith(`${cardGradeFilter}.`)) return false
      if (cardClassFilter && c.classroom_name !== cardClassFilter) return false
      if (cardPhotoFilter === 'has' && !c.photo_path) return false
      if (cardPhotoFilter === 'none' && c.photo_path) return false
      return true
    })
    const dir = cardSortDir === 'asc' ? 1 : -1
    list.sort((a, b) => {
      if (cardSortKey === 'class') {
        return dir * (a.classroom_name ?? '').localeCompare(b.classroom_name ?? '', 'id')
      }
      if (cardSortKey === 'room') {
        return dir * (a.room_name ?? '').localeCompare(b.room_name ?? '', 'id')
      }
      if (cardSortKey === 'religion') {
        return dir * (a.religion ?? '').localeCompare(b.religion ?? '', 'id')
      }
      if (cardSortKey === 'participant_no') {
        return dir * (a.participant_no ?? '').localeCompare(b.participant_no ?? '', 'id', { numeric: true })
      }
      return dir * a.full_name.localeCompare(b.full_name, 'id')
    })
    return list
  }, [cards, cardClassFilter, cardGradeFilter, cardPhotoFilter, cardSortKey, cardSortDir])

  const cardPagination = usePagination(cardFiltered.length, 25)
  useEffect(() => {
    cardPagination.setPage(1)
  }, [cardFiltered.length, cardClassFilter, cardGradeFilter, cardPhotoFilter, cardSortKey, cardSortDir, cardPagination.setPage])

  // Hanya buat signed URL untuk foto pada halaman kartu yang sedang tampil.
  useEffect(() => {
    const start = (cardPagination.page - 1) * cardPagination.pageSize
    const visible = cardFiltered.slice(start, start + cardPagination.pageSize)
    const paths = Array.from(
      new Set(visible.map((c) => c.photo_path).filter((p): p is string => Boolean(p))),
    )
    if (paths.length === 0) {
      setPhotoUrls({})
      return
    }
    let cancelled = false
    void (async () => {
      const { data } = await supabase.storage.from('student-photos').createSignedUrls(paths, 3600)
      if (cancelled) return
      const map: Record<string, string> = {}
      for (const item of data ?? []) {
        if (item.path && item.signedUrl) map[item.path] = item.signedUrl
      }
      setPhotoUrls(map)
    })()
    return () => {
      cancelled = true
    }
  }, [cardFiltered, cardPagination.page, cardPagination.pageSize])

  function openCreateEvent() {
    setEditingEvent(null)
    setFormError(null)
    setEventFormOpen(true)
  }
  function openEditEvent(row: EventRow) {
    setEditingEvent(row)
    setFormError(null)
    setEventFormOpen(true)
  }

  async function saveEvent(payload: Record<string, unknown>) {
    setBusy(true)
    setFormError(null)
    const { data, error: err } = await supabase.rpc('assessment_event_save', {
      p_id: editingEvent?.id ?? null,
      p_payload: payload,
    })
    setBusy(false)
    if (err) {
      setFormError(err.message)
      return
    }
    setEventFormOpen(false)
    setNotice(editingEvent ? 'Kegiatan diperbarui.' : 'Kegiatan dibuat.')
    await loadEvents()
    if (!editingEvent && data) setParams({ event: String(data) })
  }

  async function deleteEvent(row: EventRow) {
    if (!window.confirm(`Hapus kegiatan "${row.title}" beserta jadwal dan pesertanya?`)) return
    const { error: err } = await supabase.rpc('assessment_event_delete', { p_id: row.id })
    if (err) setError(err.message)
    else {
      setNotice('Kegiatan dihapus.')
      if (eventId === row.id) setParams({})
      await loadEvents()
    }
  }

  async function saveSubject(payload: Record<string, unknown>) {
    setBusy(true)
    setFormError(null)
    const { error: err } = await supabase.rpc('assessment_subject_save', {
      p_id: editingSubject?.id ?? null,
      p_payload: payload,
    })
    setBusy(false)
    if (err) {
      setFormError(err.message)
      return
    }
    setSubjectFormOpen(false)
    setNotice(editingSubject ? 'Jadwal mapel diperbarui.' : 'Jadwal mapel ditambahkan.')
    if (eventId) await loadDetail(eventId)
    await loadEvents()
  }

  async function deleteSubject(row: SubjectRow) {
    if (!window.confirm(`Hapus jadwal ${row.subject_name}?`)) return
    const { error: err } = await supabase.rpc('assessment_subject_delete', { p_id: row.id })
    if (err) setError(err.message)
    else {
      setNotice('Jadwal mapel dihapus.')
      if (eventId) await loadDetail(eventId)
      await loadEvents()
    }
  }

  async function generateParticipants(options: {
    useClassroomRoom: boolean
    seatMode: 'none' | 'meja' | 'kursi'
  }) {
    if (!eventId) return
    setBusy(true)
    setFormError(null)
    const { data, error: err } = await supabase.rpc('assessment_generate_participants', {
      p_event_id: eventId,
      p_prefix: null,
      p_use_classroom_room: options.useClassroomRoom,
      p_seat_mode: options.seatMode,
    })
    setBusy(false)
    if (err) {
      setFormError(err.message)
      return
    }
    setGenerateOpen(false)
    setNotice(
      `Peserta: ${(data as { inserted?: number })?.inserted ?? 0} baru; ruang/meja-kursi diterapkan.`,
    )
    await Promise.all([loadDetail(eventId), loadEvents()])
  }

  async function renumberParticipants() {
    if (!eventId) return
    if (
      !window.confirm(
        'Format ulang SEMUA nomor peserta kegiatan ini? Nomor lama akan diganti dengan format YY-GGGG-KKK-T.',
      )
    ) {
      return
    }
    setBusy(true)
    setFormError(null)
    const { data, error: err } = await supabase.rpc('assessment_renumber_participants', {
      p_event_id: eventId,
    })
    setBusy(false)
    if (err) {
      setError(err.message)
      return
    }
    setNotice(`Nomor peserta diformat ulang: ${(data as { renumbered?: number })?.renumbered ?? 0} peserta.`)
    await Promise.all([loadDetail(eventId), loadEvents()])
  }

  async function importNumbers(rows: {
    identifier: string
    participant_no: string
    room: string
    seat: string
  }[]) {
    if (!eventId) return
    setBusy(true)
    setFormError(null)
    const { data, error: err } = await supabase.rpc('assessment_import_participant_numbers', {
      p_event_id: eventId,
      p_rows: rows,
    })
    setBusy(false)
    if (err) {
      setFormError(err.message)
      return
    }
    const result = data as { updated?: number; errors?: number }
    setImportOpen(false)
    setNotice(`Impor nomor peserta: ${result.updated ?? 0} diperbarui, ${result.errors ?? 0} gagal.`)
    if (eventId) await loadDetail(eventId)
  }

  async function updateParticipant(id: string, patch: Record<string, unknown>) {
    const { error: err } = await supabase
      .from('assessment_participants')
      .update(patch)
      .eq('id', id)
    if (err) {
      setError(err.message)
      return
    }
    setCards((prev) =>
      prev.map((c) =>
        c.participant_id === id
          ? {
              ...c,
              room_id: 'room_id' in patch ? (patch.room_id as string | null) : c.room_id,
              room_name: 'room_id' in patch
                ? rooms.find((r) => r.id === patch.room_id)?.name ?? null
                : c.room_name,
              attendance_status: 'attendance_status' in patch
                ? String(patch.attendance_status)
                : c.attendance_status,
            }
          : c,
      ),
    )
  }

  async function openMakeup(payload: {
    subject_id: string
    student_id: string
    allowed_until: string
    reason: string
  }) {
    setBusy(true)
    setFormError(null)
    const { error: err } = await supabase.rpc('ljo_open_makeup', {
      p_subject_id: payload.subject_id,
      p_student_id: payload.student_id,
      p_allowed_until: payload.allowed_until,
      p_reason: payload.reason || null,
    })
    setBusy(false)
    if (err) {
      setFormError(err.message)
      return
    }
    setMakeupFor(null)
    setNotice('Akses susulan dibuka.')
    if (eventId) await loadDetail(eventId)
  }

  const scheduleRows = useMemo(() => {
    const list = subjectRows.filter(
      (s) => scheduleGradeFilter === 'all' || s.grade_level === null || String(s.grade_level) === scheduleGradeFilter,
    )
    return [...list].sort((a, b) => {
      const av =
        scheduleSortKey === 'subject'
          ? a.subject_name
          : scheduleSortKey === 'grade'
            ? String(a.grade_level ?? 0).padStart(2, '0')
            : a.starts_at
      const bv =
        scheduleSortKey === 'subject'
          ? b.subject_name
          : scheduleSortKey === 'grade'
            ? String(b.grade_level ?? 0).padStart(2, '0')
            : b.starts_at
      const cmp = av.localeCompare(bv, 'id', { numeric: true, sensitivity: 'base' })
      return scheduleSortDir === 'asc' ? cmp : -cmp
    })
  }, [subjectRows, scheduleGradeFilter, scheduleSortKey, scheduleSortDir])

  function toggleScheduleSort(key: 'subject' | 'grade' | 'date') {
    if (scheduleSortKey === key) setScheduleSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    else {
      setScheduleSortKey(key)
      setScheduleSortDir('asc')
    }
  }

  const scheduleExportRows = scheduleRows.map((s, i) => [
    i + 1,
    s.subject_name,
    s.subject_code,
    s.religion ?? 'Umum',
    s.grade_level ? `Kelas ${s.grade_level}` : 'Semua tingkat',
    formatDateTime(s.starts_at),
    formatDateTime(s.ends_at),
    s.question_count,
    s.per_page,
    s.max_score,
    s.kkm ?? '—',
    s.allow_essay ? 'Ya' : 'Tidak',
    s.key_set ? 'Terisi' : 'Belum',
  ])

  const cardExportRows = cardFiltered.map((c, i) => [
    i + 1,
    c.nisd,
    c.full_name,
    c.classroom_name ?? '—',
    c.learning_email ?? '—',
    c.nisn ?? '—',
    c.gender === 'L' ? 'L' : c.gender === 'P' ? 'P' : '—',
    [c.birth_place, c.birth_date ? formatDate(c.birth_date) : ''].filter(Boolean).join(', ') || '—',
    c.room_name ?? '—',
    c.participant_no ?? '—',
    c.religion ?? '—',
    c.photo_path ? 'Ada' : 'Belum',
  ])

  async function printCardsA4() {
    if (!currentEvent) return
    if (cardFiltered.length === 0) {
      window.alert('Tidak ada kartu pada filter ini.')
      return
    }
    const paths = Array.from(
      new Set(cardFiltered.map((c) => c.photo_path).filter((p): p is string => Boolean(p))),
    )
    const urls: Record<string, string> = {}
    for (let i = 0; i < paths.length; i += 100) {
      const chunk = paths.slice(i, i + 100)
      const { data } = await supabase.storage
        .from('student-photos')
        .createSignedUrls(chunk, 3600)
      for (const item of data ?? []) {
        if (item.path && item.signedUrl) urls[item.path] = item.signedUrl
      }
    }
    renderCardsA4(currentEvent, cardFiltered, urls, school?.name ?? 'SMPN 2 Karawang Barat')
  }

  async function togglePublic() {
    if (!currentEvent) return
    setPublishBusy(true)
    setError(null)
    const next = !currentEvent.is_public
    const { error: err } = await supabase.rpc('assessment_event_set_public', {
      p_event_id: currentEvent.id,
      p_public: next,
    })
    setPublishBusy(false)
    if (err) {
      setError(err.message)
      return
    }
    setEvents((prev) =>
      prev.map((e) => (e.id === currentEvent.id ? { ...e, is_public: next } : e)),
    )
    setNotice(next ? 'Hasil dipublikasikan. Bagikan link publik kepada wali murid.' : 'Publikasi hasil dimatikan.')
  }

  async function copyPublicLink() {
    if (!currentEvent) return
    const url = `${window.location.origin}${import.meta.env.BASE_URL}#/publik/hasil?event=${currentEvent.id}`
    try {
      await navigator.clipboard.writeText(url)
      setNotice('Link publik disalin.')
    } catch {
      window.prompt('Salin link publik ini:', url)
    }
  }

  function sljoUrl() {
    if (!currentEvent) return ''
    return `${window.location.origin}${import.meta.env.BASE_URL}sljo/?event=${currentEvent.id}`
  }

  function openSljo() {
    const url = sljoUrl()
    if (url) window.open(url, '_blank', 'noopener,noreferrer')
  }

  async function copySljoLink() {
    const url = sljoUrl()
    if (!url) return
    try {
      await navigator.clipboard.writeText(url)
      setNotice('Link sLJO disalin. Bagikan ke siswa/pengawas.')
    } catch {
      window.prompt('Salin link sLJO ini:', url)
    }
  }

  if (eventId && currentEvent) {
    return (
      <div>
        <PageHeader
          title={currentEvent.title}
          description={`${TYPE_LABELS[currentEvent.type]} · ${currentEvent.academic_year_code} ${
            currentEvent.semester_name
          }${currentEvent.classroom_name ? ` · ${currentEvent.classroom_name}` : ' · Semua kelas'}`}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <button className="btn-secondary" onClick={() => setParams({})}>
                <ArrowLeft className="h-4 w-4" /> Daftar Kegiatan
              </button>
              {canManageCurrent && (
                <button
                  className="btn-secondary"
                  onClick={() => void togglePublic()}
                  disabled={publishBusy}
                >
                  <Globe className="h-4 w-4" />
                  {currentEvent.is_public ? 'Batalkan Publikasi' : 'Publikasikan Hasil'}
                </button>
              )}
              {currentEvent.is_public && (
                <button className="btn-secondary" onClick={() => void copyPublicLink()}>
                  <Link2 className="h-4 w-4" /> Salin Link Publik
                </button>
              )}
              {canManageCurrent && (
                <>
                  <button className="btn-secondary" onClick={openSljo}>
                    <Smartphone className="h-4 w-4" /> Buka sLJO
                  </button>
                  <button className="btn-secondary" onClick={() => void copySljoLink()}>
                    <Link2 className="h-4 w-4" /> Salin Link sLJO
                  </button>
                </>
              )}
              {canManageCurrent && (
                <button className="btn-secondary" onClick={() => openEditEvent(currentEvent)}>
                  <Pencil className="h-4 w-4" /> Edit Kegiatan
                </button>
              )}
            </div>
          }
        />

        <div className="mb-4 space-y-2">
          {notice && <Alert tone="success">{notice}</Alert>}
          {error && <Alert tone="error" title="Gagal">{error}</Alert>}
        </div>

        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          <div className="card card-pad">
            <div className="text-xs font-semibold uppercase text-slate-500">Status</div>
            <div className="mt-1 flex flex-wrap items-center gap-1">
              <Badge tone={statusTone(currentEvent.status)}>{STATUS_LABELS[currentEvent.status]}</Badge>
              {currentEvent.is_public && <Badge tone="blue">Hasil Publik</Badge>}
            </div>
            <div className="mt-1 text-xs text-slate-400">
              {formatDate(currentEvent.start_date)} – {formatDate(currentEvent.end_date)}
            </div>
          </div>
          <div className="card card-pad">
            <div className="text-xs font-semibold uppercase text-slate-500">Jadwal Mapel</div>
            <div className="mt-1 text-2xl font-bold text-slate-900">{currentEvent.subject_count}</div>
            <div className="text-xs text-slate-400">mapel dijadwalkan</div>
          </div>
          <div className="card card-pad">
            <div className="text-xs font-semibold uppercase text-slate-500">Peserta</div>
            <div className="mt-1 text-2xl font-bold text-slate-900">{currentEvent.participant_count}</div>
            <div className="text-xs text-slate-400">{currentEvent.present_count} hadir</div>
          </div>
        </div>

        <div className="mb-4 flex flex-wrap gap-1 border-b border-slate-200">
          {[
            { id: 'jadwal', label: 'Jadwal Mapel', icon: CalendarDays },
            { id: 'peserta', label: 'Peserta', icon: Users },
            { id: 'kartu', label: 'Kartu Peserta', icon: ClipboardList },
            { id: 'hasil', label: 'Hasil Penilaian', icon: BarChart3 },
            { id: 'rekap', label: 'Rekap dan Laporan', icon: BarChart3 },
            { id: 'analisis', label: 'Analisis Soal', icon: BarChart3 },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium ${
                tab === t.id
                  ? 'border-brand-600 text-brand-700'
                  : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              <t.icon className="h-4 w-4" /> {t.label}
            </button>
          ))}
        </div>

        {detailLoading ? (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Spinner /> Memuat detail kegiatan…
          </div>
        ) : tab === 'jadwal' ? (
          <div>
            <div className="mb-3 flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-800">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                Mapel <b>Pendidikan Agama</b> hanya tampil untuk siswa yang agamanya sesuai.
                Siswa non-Muslim otomatis tidak melihat <b>PAIDBP</b>; tambahkan mapel agama
                yang sesuai (Kristen, Katolik, Hindu, Buddha, atau Khonghucu) pada kegiatan ini
                agar mereka mendapat soal.
              </p>
            </div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-slate-500">
                Kunci jawaban disimpan terpisah dan tidak pernah dikirim ke siswa.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  className="input max-w-[160px]"
                  value={scheduleGradeFilter}
                  onChange={(e) => setScheduleGradeFilter(e.target.value)}
                  aria-label="Filter tingkat jadwal"
                >
                  <option value="all">Semua tingkat</option>
                  <option value="7">Tingkat 7</option>
                  <option value="8">Tingkat 8</option>
                  <option value="9">Tingkat 9</option>
                </select>
                <TableExportToolbar
                  title={`Jadwal Mapel · ${currentEvent.title}`}
                  subtitle={`${currentEvent.academic_year_code} ${currentEvent.semester_name}`}
                  columns={['No', 'Mapel', 'Kode', 'Agama', 'Tingkat', 'Mulai', 'Selesai', 'Soal', 'Per Halaman', 'Skor Maks', 'KKM', 'Esai', 'Kunci']}
                  rows={scheduleExportRows}
                  disabled={scheduleRows.length === 0}
                />
                {canManageCurrent && (
                  <button className="btn-secondary" onClick={() => setScheduleImportOpen(true)}>
                    <Upload className="h-4 w-4" /> Import Jadwal
                  </button>
                )}
                {canManageCurrent && (
                  <button
                    className="btn-primary"
                    onClick={() => {
                      setEditingSubject(null)
                      setFormError(null)
                      setSubjectFormOpen(true)
                    }}
                  >
                    <Plus className="h-4 w-4" /> Tambah Jadwal Mapel
                  </button>
                )}
              </div>
            </div>
            {scheduleRows.length === 0 ? (
              <EmptyState
                icon={<CalendarDays className="h-5 w-5" />}
                title="Belum ada jadwal mapel"
                description="Tambahkan mapel, tanggal, jam, jumlah soal, dan kunci jawaban."
              />
            ) : (
              <div className="card overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-100">
                    <thead className="bg-slate-50">
                      <tr>
                        <th className="th">No</th>
                        <th className="th">
                          <button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleScheduleSort('subject')}>
                            Mapel {scheduleSortKey === 'subject' ? (scheduleSortDir === 'asc' ? <ArrowUp className="ml-1 h-3.5 w-3.5" /> : <ArrowDown className="ml-1 h-3.5 w-3.5" />) : <ArrowUpDown className="ml-1 h-3.5 w-3.5" />}
                          </button>
                        </th>
                        <th className="th">
                          <button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleScheduleSort('grade')}>
                            Tingkat {scheduleSortKey === 'grade' ? (scheduleSortDir === 'asc' ? <ArrowUp className="ml-1 h-3.5 w-3.5" /> : <ArrowDown className="ml-1 h-3.5 w-3.5" />) : <ArrowUpDown className="ml-1 h-3.5 w-3.5" />}
                          </button>
                        </th>
                        <th className="th">
                          <button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleScheduleSort('date')}>
                            Jadwal {scheduleSortKey === 'date' ? (scheduleSortDir === 'asc' ? <ArrowUp className="ml-1 h-3.5 w-3.5" /> : <ArrowDown className="ml-1 h-3.5 w-3.5" />) : <ArrowUpDown className="ml-1 h-3.5 w-3.5" />}
                          </button>
                        </th>
                        <th className="th">Soal</th>
                        <th className="th">Halaman</th>
                        <th className="th">Skor</th>
                        <th className="th">KKM</th>
                        <th className="th">Esai</th>
                        <th className="th">Kunci</th>
                        {canManageCurrent && <th className="th text-right">Aksi</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {scheduleRows.map((s, i) => (
                        <tr key={s.id} className="hover:bg-slate-50/60">
                          <td className="td text-slate-500">{i + 1}</td>
                          <td className="td">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-medium text-slate-800">{s.subject_name}</span>
                              {s.religion && <Badge tone="violet">{s.religion}</Badge>}
                            </div>
                            <div className="font-mono text-[11px] text-slate-400">{s.subject_code}</div>
                          </td>
                          <td className="td">{s.grade_level ? `Kelas ${s.grade_level}` : 'Semua'}</td>
                          <td className="td text-xs">
                            <div>{formatDateTime(s.starts_at)}</div>
                            <div className="text-slate-400">s/d {formatDateTime(s.ends_at)}</div>
                          </td>
                          <td className="td">{s.question_count}</td>
                          <td className="td">{s.per_page}</td>
                          <td className="td">{s.max_score}</td>
                          <td className="td">{s.kkm ?? '—'}</td>
                          <td className="td">{s.allow_essay ? <Badge tone="blue">Ya</Badge> : '—'}</td>
                          <td className="td">
                            <div className="flex flex-wrap items-center gap-1">
                              {s.key_set ? <Badge tone="green">Terisi</Badge> : <Badge tone="amber">Belum</Badge>}
                              {s.answer_key?.includes('-') && <Badge tone="amber">Dianulir</Badge>}
                            </div>
                          </td>
                          {canManageCurrent && (
                            <td className="td text-right">
                              <button
                                className="btn-secondary !px-2 !py-1 text-xs"
                                onClick={() => {
                                  setEditingSubject(s)
                                  setFormError(null)
                                  setSubjectFormOpen(true)
                                }}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                className="btn-secondary ml-1 !px-2 !py-1 text-xs text-red-600"
                                onClick={() => void deleteSubject(s)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        ) : tab === 'peserta' ? (
          <ParticipantsTab
            cards={cards}
            rooms={rooms}
            subjects={subjectRows}
            isAdmin={isAdmin}
            canGenerate={canManageCurrent}
            canMakeup={canMakeup && Boolean(currentEvent)}
            title={currentEvent.title}
            subtitle={`${currentEvent.academic_year_code} ${currentEvent.semester_name}`}
            onGenerate={() => {
              setFormError(null)
              setGenerateOpen(true)
            }}
            onImport={() => {
              setFormError(null)
              setImportOpen(true)
            }}
            onMakeup={(card) => {
              setFormError(null)
              setMakeupFor(card)
            }}
            onRenumber={() => void renumberParticipants()}
            onUpdate={updateParticipant}
          />
        ) : tab === 'kartu' ? (
          <CardsTab
            cards={cardFiltered}
            photoUrls={photoUrls}
            pagination={cardPagination}
            classes={cardClasses}
            classFilter={cardClassFilter}
            onClassFilter={setCardClassFilter}
            tingkatFilter={cardGradeFilter}
            onTingkatFilter={(value) => { setCardGradeFilter(value); setCardClassFilter('') }}
            photoFilter={cardPhotoFilter}
            onPhotoFilter={setCardPhotoFilter}
            sortKey={cardSortKey}
            sortDir={cardSortDir}
            onSort={(key) => {
              if (key === cardSortKey) setCardSortDir(cardSortDir === 'asc' ? 'desc' : 'asc')
              else {
                setCardSortKey(key)
                setCardSortDir('asc')
              }
            }}
            exportRows={cardExportRows}
            onPrint={() => void printCardsA4()}
          />
        ) : tab === 'hasil' ? (
          <ResultsTab
            eventId={currentEvent.id}
            eventTitle={currentEvent.title}
            academicYearId={currentEvent.academic_year_id}
            allowedClassIds={!isStaffViewer ? allowedClassIds : undefined}
            defaultClassroomId={defaultResultsClassId}
            canImport={canManageCurrent}
            canManage={canManageCurrent}
          />
        ) : tab === 'rekap' ? (
          <RecapTab
            eventId={currentEvent.id}
            academicYearId={currentEvent.academic_year_id}
          />
        ) : (
          <AnalysisTab
            eventId={currentEvent.id}
            academicYearId={currentEvent.academic_year_id}
          />
        )}

        {eventFormOpen && (
          <EventFormModal
            editing={editingEvent}
            academicYearId={selectedAcademicYearId ?? ''}
            semesterId={selectedSemesterId ?? ''}
            periodLabel={`${selectedAcademicYear?.code ?? '—'} · ${selectedSemester?.name ?? '—'}`}
            classrooms={classrooms}
            isAdmin={isAdmin}
            allowedClassIds={allowedClassIds}
            busy={busy}
            error={formError}
            onClose={() => setEventFormOpen(false)}
            onSave={saveEvent}
          />
        )}
        {subjectFormOpen && eventId && (
          <SubjectFormModal
            eventId={eventId}
            editing={editingSubject}
            subjects={subjects}
            isAdmin={isAdmin}
            allowedSubjectIds={taughtSubjectIds}
            busy={busy}
            error={formError}
            onClose={() => setSubjectFormOpen(false)}
            onSave={saveSubject}
          />
        )}
        {scheduleImportOpen && eventId && (
          <ScheduleImportModal
            eventId={eventId}
            subjects={subjects}
            onClose={() => setScheduleImportOpen(false)}
            onDone={async () => {
              setScheduleImportOpen(false)
              await loadDetail(eventId)
            }}
          />
        )}
        {generateOpen && (
          <GenerateModal
            busy={busy}
            error={formError}
            onClose={() => setGenerateOpen(false)}
            onSave={generateParticipants}
          />
        )}
        {importOpen && (
          <ImportNumbersModal
            busy={busy}
            error={formError}
            onClose={() => setImportOpen(false)}
            onSave={importNumbers}
          />
        )}
        {makeupFor && (
          <MakeupModal
            card={makeupFor}
            subjects={subjectRows}
            busy={busy}
            error={formError}
            onClose={() => setMakeupFor(null)}
            onSave={openMakeup}
          />
        )}
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        title="Kegiatan Penilaian"
        description="Kelola PSAS, PSAT, PTS, PH, dan penilaian lain: jadwal mapel, jumlah soal, kunci jawaban, peserta, nomor peserta, ruang, dan kartu peserta."
        actions={
          canCreate ? (
            <button className="btn-primary" onClick={openCreateEvent}>
              <Plus className="h-4 w-4" /> Buat Kegiatan
            </button>
          ) : undefined
        }
      />

      <div className="mb-4 space-y-2">
        {notice && <Alert tone="success">{notice}</Alert>}
        {error && <Alert tone="error" title="Gagal">{error}</Alert>}
      </div>

      <div className="mb-4 flex flex-wrap items-end gap-2">
        <div className="rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-600">
          Periode kerja: <strong>{selectedAcademicYear?.code ?? '—'}</strong>{' '}
          {selectedSemester?.name ?? ''} · ubah periode dengan logout lalu login
        </div>
        <div>
          <label className="label" htmlFor="filter-type">Jenis</label>
          <select
            id="filter-type"
            className="input"
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
          >
            <option value="">Semua</option>
            {Object.entries(TYPE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>{v.split(' (')[0]}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="filter-status">Status</label>
          <select
            id="filter-status"
            className="input"
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
          >
            <option value="">Semua</option>
            {Object.entries(STATUS_LABELS).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </div>
        <div className="relative min-w-[220px] flex-1">
          <label className="label" htmlFor="filter-query">Cari</label>
          <Search className="pointer-events-none absolute left-3 top-[34px] h-4 w-4 text-slate-400" />
          <input
            id="filter-query"
            className="input pl-9"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Judul kegiatan / kelas…"
          />
        </div>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Spinner /> Memuat kegiatan…
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="h-5 w-5" />}
          title="Belum ada kegiatan penilaian"
          description="Admin/Operator dapat membuat PSAS/PSAT/PTS/PH; Guru dapat membuat PH/PTS untuk kelasnya."
        />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100">
              <thead className="bg-slate-50">
                <tr>
                  <th className="th">No</th>
                  <th className="th">Kegiatan</th>
                  <th className="th">Jenis</th>
                  <th className="th">Periode</th>
                  <th className="th">Cakupan</th>
                  <th className="th">Pembuat</th>
                  <th className="th">Jadwal</th>
                  <th className="th">Peserta</th>
                  <th className="th">Status</th>
                  <th className="th text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {listPagination.slice(filtered).map((e, i) => (
                  <tr key={e.id} className="hover:bg-slate-50/60">
                    <td className="td text-slate-500">
                      {(listPagination.page - 1) * listPagination.pageSize + i + 1}
                    </td>
                    <td className="td">
                      <button
                        type="button"
                        className="text-left font-medium text-brand-700 hover:underline"
                        onClick={() => setParams({ event: e.id })}
                      >
                        {e.title}
                      </button>
                      <div className="text-[11px] text-slate-400">
                        {formatDate(e.start_date)} – {formatDate(e.end_date)}
                      </div>
                    </td>
                    <td className="td">{e.type}</td>
                    <td className="td text-xs">{e.academic_year_code} · {e.semester_name}</td>
                    <td className="td text-xs">{e.classroom_name ?? 'Semua kelas'}</td>
                    <td className="td text-xs">{e.created_by_name ?? '—'}</td>
                    <td className="td">{e.subject_count}</td>
                    <td className="td">{e.participant_count}</td>
                    <td className="td">
                      <Badge tone={statusTone(e.status)}>{STATUS_LABELS[e.status]}</Badge>
                    </td>
                    <td className="td text-right">
                      <button
                        className="btn-secondary !px-2 !py-1 text-xs"
                        onClick={() => setParams({ event: e.id })}
                      >
                        Kelola
                      </button>
                      {(isAdmin || e.can_manage) && (
                        <>
                          <button
                            className="btn-secondary ml-1 !px-2 !py-1 text-xs"
                            onClick={() => openEditEvent(e)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            className="btn-secondary ml-1 !px-2 !py-1 text-xs text-red-600"
                            onClick={() => void deleteEvent(e)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            page={listPagination.page}
            pageSize={listPagination.pageSize}
            total={filtered.length}
            onPageChange={listPagination.setPage}
            onPageSizeChange={listPagination.setPageSize}
            itemLabel="kegiatan"
          />
        </div>
      )}

      {eventFormOpen && (
        <EventFormModal
          editing={editingEvent}
          academicYearId={selectedAcademicYearId ?? ''}
          semesterId={selectedSemesterId ?? ''}
          periodLabel={`${selectedAcademicYear?.code ?? '—'} · ${selectedSemester?.name ?? '—'}`}
          classrooms={classrooms}
          isAdmin={isAdmin}
          allowedClassIds={allowedClassIds}
          busy={busy}
          error={formError}
          onClose={() => setEventFormOpen(false)}
          onSave={saveEvent}
        />
      )}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Import jadwal mapel (Excel/CSV)                                            */
/* -------------------------------------------------------------------------- */
const MONTH_MAP: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, mei: 4, may: 4, jun: 5, jul: 6,
  agu: 7, agt: 7, aug: 7, sep: 8, okt: 9, oct: 9, nov: 10, des: 11, dec: 11,
}

function parseScheduleDate(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString()
  if (typeof value === 'number') {
    const d = XLSX.SSF.parse_date_code(value)
    if (d) return new Date(d.y, d.m - 1, d.d, d.H || 0, d.M || 0).toISOString()
  }
  const raw = String(value ?? '').trim()
  if (!raw) return null
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
    const iso = new Date(raw)
    if (!Number.isNaN(iso.getTime())) return iso.toISOString()
  }
  const m = raw.match(/(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})[,\s]+(\d{1,2})[.:](\d{2})/)
  if (m) {
    const mon = MONTH_MAP[m[2].slice(0, 3).toLowerCase()]
    if (mon !== undefined) {
      return new Date(Number(m[3]), mon, Number(m[1]), Number(m[4]), Number(m[5])).toISOString()
    }
  }
  const m2 = raw.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})[,\s]+(\d{1,2})[.:](\d{2})/)
  if (m2) {
    return new Date(Number(m2[3]), Number(m2[2]) - 1, Number(m2[1]), Number(m2[4]), Number(m2[5])).toISOString()
  }
  return null
}

function parseScheduleGrade(value: unknown): number | null {
  const s = String(value ?? '').toLowerCase()
  const m = s.match(/(7|8|9)/)
  return m ? Number(m[1]) : null
}

function parseNumberOr(value: unknown, fallback: number): number {
  const s = String(value ?? '').trim()
  if (!s) return fallback
  const n = Number(s.replace(',', '.'))
  return Number.isFinite(n) ? n : fallback
}

function normalizeScheduleKey(raw: unknown): string {
  const s = String(raw ?? '').trim()
  if (!s) return ''
  return s
    .split(/[\s,;|/\n]+/)
    .filter(Boolean)
    .map((t) => {
      const v = t.toUpperCase()
      return v === '-' || v === 'X' || v === '–' || v === '—' ? '-' : v
    })
    .join(',')
}

interface SchedulePreviewRow {
  rowNo: number
  subjectName: string
  subjectCode: string
  subjectId: string | null
  gradeLevel: number | null
  startsAt: string | null
  endsAt: string | null
  questionCount: number
  perPage: number
  maxScore: number
  allowEssay: boolean
  answerKey: string
  status: 'valid' | 'warning' | 'error'
  message: string
}

function ScheduleImportModal({
  eventId,
  subjects,
  onClose,
  onDone,
}: {
  eventId: string
  subjects: SubjectOption[]
  onClose: () => void
  onDone: () => Promise<void> | void
}) {
  const [fileName, setFileName] = useState('')
  const [rows, setRows] = useState<SchedulePreviewRow[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{
    total: number
    created: number
    updated: number
    errors: number
    details: { row: number; status: string; message?: string }[]
  } | null>(null)

  const byCode = useMemo(() => {
    const map = new Map<string, SubjectOption>()
    for (const s of subjects) map.set(s.code.trim().toLowerCase(), s)
    return map
  }, [subjects])
  const byName = useMemo(() => {
    const map = new Map<string, SubjectOption>()
    for (const s of subjects) map.set(s.name.trim().toLowerCase(), s)
    return map
  }, [subjects])

  const counts = useMemo(
    () => ({
      valid: rows.filter((r) => r.status === 'valid').length,
      warning: rows.filter((r) => r.status === 'warning').length,
      error: rows.filter((r) => r.status === 'error').length,
    }),
    [rows],
  )
  const importable = rows.filter((r) => r.status !== 'error')

  async function parseFile(file: File | null) {
    setError(null)
    setResult(null)
    setRows([])
    setFileName(file?.name ?? '')
    if (!file) return
    try {
      const buffer = await file.arrayBuffer()
      // Jangan pakai cellDates agar nilai tampilan Excel (tanggal/jam lokal)
      // tidak bergeser karena konversi timezone.
      const wb = XLSX.read(buffer, { type: 'array' })
      const ws = wb.Sheets[wb.SheetNames[0]]
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
        header: 1,
        raw: false,
        defval: '',
        blankrows: false,
      }) as unknown[][]
      const norm = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim().toLowerCase()
      const headerIndex = matrix.findIndex(
        (row) =>
          row.some((c) => norm(c).includes('mapel')) &&
          row.some((c) => norm(c).includes('mulai') || norm(c).includes('selesai')),
      )
      if (headerIndex < 0) {
        setError('Header tidak ditemukan. Pastikan ada kolom Mapel, Mulai, dan Selesai.')
        return
      }
      const header = matrix[headerIndex].map(norm)
      const find = (aliases: string[]) =>
        header.findIndex((h) => aliases.some((a) => h === a || h.includes(a)))
      const iMapel = find(['mapel', 'mata pelajaran'])
      const iKode = find(['kode'])
      const iAgama = find(['agama'])
      const iTingkat = find(['tingkat', 'kelas'])
      const iMulai = find(['mulai', 'start', 'awal'])
      const iSelesai = find(['selesai', 'end', 'akhir'])
      const iSoal = find(['soal', 'jumlah soal'])
      const iPerPage = find(['per halaman', 'perpage', 'per halaman'])
      const iSkor = find(['skor', 'nilai maks'])
      const iEsai = find(['esai'])
      const iKunci = find(['kunci'])

      const seen = new Set<string>()
      const parsed: SchedulePreviewRow[] = []
      for (let r = headerIndex + 1; r < matrix.length; r++) {
        const raw = matrix[r] ?? []
        const subjectName = iMapel >= 0 ? String(raw[iMapel] ?? '').trim() : ''
        const subjectCode = iKode >= 0 ? String(raw[iKode] ?? '').trim() : ''
        const subject =
          (subjectCode && byCode.get(subjectCode.toLowerCase())) ||
          (subjectName && byName.get(subjectName.toLowerCase())) ||
          null
        const gradeLevel = iTingkat >= 0 ? parseScheduleGrade(raw[iTingkat]) : null
        const startsAt = iMulai >= 0 ? parseScheduleDate(raw[iMulai]) : null
        const endsAt = iSelesai >= 0 ? parseScheduleDate(raw[iSelesai]) : null
        const questionCount = iSoal >= 0 ? parseNumberOr(raw[iSoal], 40) : 40
        const perPage = iPerPage >= 0 ? parseNumberOr(raw[iPerPage], 10) : 10
        const maxScore = iSkor >= 0 ? parseNumberOr(raw[iSkor], 100) : 100
        const allowEssay = iEsai >= 0 && ['ya', 'yes', 'true', '1'].includes(String(raw[iEsai] ?? '').trim().toLowerCase())
        const answerKey = iKunci >= 0 ? normalizeScheduleKey(raw[iKunci]) : ''
        const agama = iAgama >= 0 ? String(raw[iAgama] ?? '').trim() : ''

        if (!subjectName && !subjectCode && !startsAt && !endsAt) continue

        const base = {
          rowNo: r - headerIndex,
          subjectName: subject?.name ?? subjectName,
          subjectCode: subject?.code ?? subjectCode,
          subjectId: subject?.id ?? null,
          gradeLevel,
          startsAt,
          endsAt,
          questionCount,
          perPage,
          maxScore,
          allowEssay,
          answerKey,
        }
        if (!subject) {
          parsed.push({ ...base, status: 'error', message: 'Mapel tidak ditemukan (nama/kode)' })
          continue
        }
        if (!startsAt || !endsAt) {
          parsed.push({ ...base, status: 'error', message: 'Tanggal/jam mulai/selesai tidak valid' })
          continue
        }
        if (new Date(endsAt) <= new Date(startsAt)) {
          parsed.push({ ...base, status: 'error', message: 'Selesai harus setelah mulai' })
          continue
        }
        if (questionCount < 1 || questionCount > 200) {
          parsed.push({ ...base, status: 'error', message: 'Jumlah soal harus 1–200' })
          continue
        }
        if (perPage < 1 || perPage > 100) {
          parsed.push({ ...base, status: 'error', message: 'Soal per halaman harus 1–100' })
          continue
        }
        if (maxScore <= 0) {
          parsed.push({ ...base, status: 'error', message: 'Skor maks harus > 0' })
          continue
        }
        const keyCount = answerKey ? answerKey.split(',').filter(Boolean).length : 0
        const dupKey = `${subject.id}|${gradeLevel ?? 'all'}`
        if (seen.has(dupKey)) {
          parsed.push({ ...base, status: 'error', message: 'Duplikat mapel + tingkat di file' })
          continue
        }
        seen.add(dupKey)

        const warnings: string[] = []
        if (!answerKey) warnings.push('Kunci belum diisi')
        else if (keyCount < questionCount) warnings.push(`Kunci ${keyCount}/${questionCount}`)
        if (agama && agama.toLowerCase() !== 'umum' && subject.religion && agama.toLowerCase() !== subject.religion.toLowerCase()) {
          warnings.push(`Agama file ${agama} ≠ mapel ${subject.religion}`)
        }
        parsed.push({
          ...base,
          status: warnings.length ? 'warning' : 'valid',
          message: warnings.length ? warnings.join('; ') : 'Siap diimpor',
        })
      }
      if (parsed.length === 0) {
        setError('Tidak ada baris jadwal yang terbaca.')
        return
      }
      setRows(parsed)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  async function submitImport() {
    if (importable.length === 0) {
      setError('Tidak ada baris valid untuk diimpor.')
      return
    }
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      const payload = importable.map((r) => ({
        subject_id: r.subjectId,
        grade_level: r.gradeLevel,
        starts_at: r.startsAt,
        ends_at: r.endsAt,
        question_count: r.questionCount,
        per_page: r.perPage,
        max_score: r.maxScore,
        allow_essay: r.allowEssay,
        answer_key: r.answerKey,
        key_mode: 'delimiter',
      }))
      const { data, error: err } = await supabase.rpc('assessment_import_subjects', {
        p_event_id: eventId,
        p_rows: payload,
      })
      if (err) throw new Error(err.message)
      const res = data as {
        total: number
        created: number
        updated: number
        errors: number
        results: { row: number; status: string; message?: string }[]
      }
      setResult({
        total: res.total,
        created: res.created,
        updated: res.updated,
        errors: res.errors,
        details: res.results ?? [],
      })
      await onDone()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  function downloadTemplate() {
    const ws = XLSX.utils.aoa_to_sheet([
      ['No', 'Mapel', 'Kode', 'Agama', 'Tingkat', 'Mulai', 'Selesai', 'Soal', 'Per Halaman', 'Skor Maks', 'Esai', 'Kunci'],
      ['1', 'Pendidikan Pancasila', '', 'Umum', 'Kelas 7', '8 Des 2026, 10.30', '8 Des 2026, 12.30', '40', '10', '100', 'Tidak', 'C,C,B,C,C,B,B,B,C,C'],
    ])
    ws['!cols'] = [
      { wch: 5 }, { wch: 32 }, { wch: 12 }, { wch: 10 }, { wch: 10 },
      { wch: 20 }, { wch: 20 }, { wch: 7 }, { wch: 12 }, { wch: 10 },
      { wch: 7 }, { wch: 60 },
    ]
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Jadwal Mapel')
    XLSX.writeFile(wb, 'template-import-jadwal-mapel.xlsx')
  }

  return (
    <Modal
      title="Import Jadwal Mapel"
      description="Format: No, Mapel, Kode, Agama, Tingkat, Mulai, Selesai, Soal, Per Halaman, Skor Maks, Esai, Kunci. Nama/kode mapel harus cocok dengan data Mata Pelajaran. Kunci boleh dipisah koma atau |."
      onClose={onClose}
      size="xl"
    >
      <div className="space-y-3">
        {error && <Alert tone="error">{error}</Alert>}
        {result && (
          <Alert tone={result.errors > 0 ? 'warning' : 'success'} title="Import selesai">
            {result.total} baris: {result.created} baru, {result.updated} diperbarui,{' '}
            {result.errors} gagal.
            {result.details.filter((d) => d.status === 'error').length > 0 && (
              <ul className="mt-1 list-inside list-disc text-xs">
                {result.details
                  .filter((d) => d.status === 'error')
                  .slice(0, 10)
                  .map((d) => (
                    <li key={d.row}>Baris {d.row}: {d.message ?? 'gagal'}</li>
                  ))}
              </ul>
            )}
          </Alert>
        )}

        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-[240px] flex-1">
            <label className="label" htmlFor="schedule-file">File XLSX / CSV</label>
            <input
              id="schedule-file"
              type="file"
              accept=".xlsx,.xls,.csv,.txt"
              className="input"
              onChange={(e) => void parseFile(e.target.files?.[0] ?? null)}
            />
          </div>
          <button type="button" className="btn-secondary" onClick={downloadTemplate}>
            <Upload className="h-4 w-4" /> Template
          </button>
        </div>

        {fileName && (
          <p className="text-xs text-slate-500">
            {fileName} · {rows.length} baris ·{' '}
            <span className="text-emerald-700">{counts.valid} valid</span> ·{' '}
            <span className="text-amber-700">{counts.warning} peringatan</span> ·{' '}
            <span className="text-red-600">{counts.error} dilewati</span>
          </p>
        )}

        {rows.length > 0 && (
          <div className="max-h-72 overflow-auto rounded-lg border border-slate-200">
            <table className="min-w-full text-xs">
              <thead className="sticky top-0 bg-slate-50">
                <tr>
                  <th className="th">No</th>
                  <th className="th">Mapel</th>
                  <th className="th">Tingkat</th>
                  <th className="th">Mulai</th>
                  <th className="th">Selesai</th>
                  <th className="th">Soal</th>
                  <th className="th">Kunci</th>
                  <th className="th">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.rowNo} className="border-t border-slate-100">
                    <td className="td">{r.rowNo}</td>
                    <td className="td">
                      <div className="font-medium">{r.subjectName || '—'}</div>
                      <div className="font-mono text-[10px] text-slate-400">{r.subjectCode}</div>
                    </td>
                    <td className="td">{r.gradeLevel ? `Kelas ${r.gradeLevel}` : 'Semua'}</td>
                    <td className="td text-xs">{r.startsAt ? formatDateTime(r.startsAt) : '—'}</td>
                    <td className="td text-xs">{r.endsAt ? formatDateTime(r.endsAt) : '—'}</td>
                    <td className="td">{r.questionCount}</td>
                    <td className="td font-mono text-[10px]">
                      {r.answerKey ? `${r.answerKey.split(',').length} kunci` : '—'}
                    </td>
                    <td className="td">
                      {r.status === 'valid' ? (
                        <Badge tone="green">Valid</Badge>
                      ) : r.status === 'warning' ? (
                        <Badge tone="amber">{r.message}</Badge>
                      ) : (
                        <Badge tone="red">{r.message}</Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="btn-secondary" onClick={onClose}>Tutup</button>
          <button
            type="button"
            className="btn-primary"
            onClick={() => void submitImport()}
            disabled={busy || importable.length === 0}
          >
            {busy ? <Spinner /> : <Upload className="h-4 w-4" />} Import {importable.length || ''} Jadwal
          </button>
        </div>
      </div>
    </Modal>
  )
}

/* -------------------------------------------------------------------------- */
/* Jadwal mapel modal                                                         */
/* -------------------------------------------------------------------------- */
function SubjectFormModal({
  eventId,
  editing,
  subjects,
  isAdmin,
  allowedSubjectIds,
  busy,
  error,
  onClose,
  onSave,
}: {
  eventId: string
  editing: SubjectRow | null
  subjects: SubjectOption[]
  isAdmin: boolean
  allowedSubjectIds: string[]
  busy: boolean
  error: string | null
  onClose: () => void
  onSave: (payload: Record<string, unknown>) => Promise<void>
}) {
  const [form, setForm] = useState({
    subject_id: editing?.subject_id ?? '',
    grade_level: editing?.grade_level ? String(editing.grade_level) : '',
    date: editing ? toLocalDate(editing.starts_at) : new Date().toISOString().slice(0, 10),
    start_time: timeInput(editing?.starts_at ?? null) || '07:30',
    end_time: timeInput(editing?.ends_at ?? null) || '09:30',
    question_count: editing?.question_count ?? 40,
    per_page: editing?.per_page ?? 10,
    options_count: editing?.options_count ?? 4,
    max_score: editing?.max_score ?? 100,
    kkm: editing?.kkm != null ? String(editing.kkm) : '',
    answer_key: editing?.answer_key ?? '',
    key_mode: editing?.key_mode ?? 'delimiter',
    allow_essay: editing?.allow_essay ?? false,
    essay_prompt: editing?.essay_prompt ?? '',
    survey_schema: editing?.survey_schema ? JSON.stringify(editing.survey_schema, null, 2) : '',
    is_active: editing?.is_active ?? true,
  })
  const [localError, setLocalError] = useState<string | null>(null)
  const [keyView, setKeyView] = useState<'text' | 'list'>('text')
  const visibleSubjects = isAdmin
    ? subjects
    : subjects.filter(
        (s) => allowedSubjectIds.includes(s.id) || s.id === editing?.subject_id,
      )
  const selectedSubject = subjects.find((s) => s.id === form.subject_id) ?? null

  const keyCount = Math.max(1, Number(form.question_count) || 0)
  const keyTokens = Array.from({ length: keyCount }, (_, i) => {
    const parsed = splitKey(form.answer_key, form.key_mode)
    return normalizeKeyToken(parsed[i] ?? '')
  })
  const keyFilled = keyTokens.filter(Boolean).length
  const keyAnnulled = keyTokens.filter((t) => t === '-').length

  function setKeyAt(index: number, value: string) {
    const parsed = splitKey(form.answer_key, form.key_mode)
    const next = Array.from({ length: keyCount }, (_, i) => normalizeKeyToken(parsed[i] ?? ''))
    next[index] = value
    setForm({ ...form, answer_key: joinKey(next, form.key_mode) })
  }

  function changeKeyMode(mode: string) {
    const parsed = splitKey(form.answer_key, form.key_mode)
    setForm({ ...form, key_mode: mode, answer_key: joinKey(parsed, mode) })
  }

  async function submit() {
    setLocalError(null)
    if (!form.subject_id) {
      setLocalError('Mata pelajaran wajib dipilih.')
      return
    }
    if (!form.date || !form.start_time || !form.end_time) {
      setLocalError('Tanggal dan jam wajib diisi.')
      return
    }
    if (form.end_time <= form.start_time) {
      setLocalError('Jam selesai harus setelah jam mulai.')
      return
    }
    let survey: unknown = null
    if (form.survey_schema.trim()) {
      try {
        survey = JSON.parse(form.survey_schema)
      } catch {
        setLocalError('Skema survey harus JSON yang valid.')
        return
      }
    }
    await onSave({
      event_id: eventId,
      subject_id: form.subject_id,
      grade_level: form.grade_level || null,
      starts_at: localIso(form.date, form.start_time),
      ends_at: localIso(form.date, form.end_time),
      question_count: form.question_count,
      per_page: form.per_page,
      options_count: form.options_count,
      max_score: form.max_score,
      kkm: form.kkm.trim() === '' ? null : Number(form.kkm),
      answer_key: form.answer_key,
      key_mode: form.key_mode,
      allow_essay: form.allow_essay,
      essay_prompt: form.essay_prompt,
      survey_schema: survey,
      is_active: form.is_active,
    })
  }

  return (
    <Modal
      title={editing ? `Edit Jadwal · ${editing.subject_name}` : 'Tambah Jadwal Mapel'}
      description="Atur mapel, waktu, jumlah soal, dan kunci jawaban. Kunci disimpan terpisah dari data yang dibaca siswa."
      onClose={onClose}
      size="lg"
    >
      <div className="space-y-3">
        {(localError || error) && <Alert tone="error">{localError ?? error}</Alert>}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="subject-id">Mata Pelajaran</label>
            <select
              id="subject-id"
              className="input"
              value={form.subject_id}
              onChange={(e) => setForm({ ...form, subject_id: e.target.value })}
            >
              <option value="">— Pilih mapel —</option>
              {visibleSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code}){s.religion ? ` · ${s.religion}` : ''}
                </option>
              ))}
            </select>
            {selectedSubject?.religion && (
              <p className="mt-1.5 flex items-start gap-1.5 rounded-md bg-violet-50 px-2 py-1.5 text-[11px] text-violet-800">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                Mapel agama <b>{selectedSubject.religion}</b>: hanya siswa beragama{' '}
                {selectedSubject.religion} yang akan melihat soal ini. Siswa agama lain tidak
                akan melihatnya.
              </p>
            )}
          </div>
          <div>
            <label className="label" htmlFor="subject-grade">Tingkat</label>
            <select
              id="subject-grade"
              className="input"
              value={form.grade_level}
              onChange={(e) => setForm({ ...form, grade_level: e.target.value })}
            >
              <option value="">Semua tingkat</option>
              <option value="7">Kelas 7</option>
              <option value="8">Kelas 8</option>
              <option value="9">Kelas 9</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="subject-date">Tanggal</label>
            <input
              id="subject-date"
              type="date"
              className="input"
              value={form.date}
              onChange={(e) => setForm({ ...form, date: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="subject-start">Mulai</label>
              <input
                id="subject-start"
                type="time"
                className="input"
                value={form.start_time}
                onChange={(e) => setForm({ ...form, start_time: e.target.value })}
              />
            </div>
            <div>
              <label className="label" htmlFor="subject-end">Selesai</label>
              <input
                id="subject-end"
                type="time"
                className="input"
                value={form.end_time}
                onChange={(e) => setForm({ ...form, end_time: e.target.value })}
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div>
            <label className="label" htmlFor="subject-questions">Jumlah Soal</label>
            <input
              id="subject-questions"
              type="number"
              className="input"
              value={form.question_count}
              min={1}
              max={200}
              onChange={(e) => setForm({ ...form, question_count: Number(e.target.value) })}
            />
          </div>
          <div>
            <label className="label" htmlFor="subject-per-page">Per Halaman</label>
            <input
              id="subject-per-page"
              type="number"
              className="input"
              value={form.per_page}
              min={1}
              max={100}
              onChange={(e) => setForm({ ...form, per_page: Number(e.target.value) })}
            />
          </div>
          <div>
            <label className="label" htmlFor="subject-options">Pilihan</label>
            <input
              id="subject-options"
              type="number"
              className="input"
              value={form.options_count}
              min={2}
              max={10}
              onChange={(e) => setForm({ ...form, options_count: Number(e.target.value) })}
            />
          </div>
          <div>
            <label className="label" htmlFor="subject-max">Skor Maks</label>
            <input
              id="subject-max"
              type="number"
              className="input"
              value={form.max_score}
              min={1}
              onChange={(e) => setForm({ ...form, max_score: Number(e.target.value) })}
            />
          </div>
          <div>
            <label className="label" htmlFor="subject-kkm">KKM</label>
            <input
              id="subject-kkm"
              type="number"
              className="input"
              value={form.kkm}
              min={0}
              max={100}
              placeholder="Kosong = tanpa remedial"
              onChange={(e) => setForm({ ...form, kkm: e.target.value })}
            />
            <p className="mt-1 text-[11px] text-slate-400">
              Kosong / “-” = kolom remedial tidak ditampilkan.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <label className="label !mb-0" htmlFor="subject-key">Kunci Jawaban</label>
              <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => setKeyView('text')}
                  className={
                    keyView === 'text'
                      ? 'rounded-md bg-brand-600 px-2.5 py-1 text-xs font-medium text-white'
                      : 'rounded-md px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-100'
                  }
                >
                  Teks
                </button>
                <button
                  type="button"
                  onClick={() => setKeyView('list')}
                  className={
                    keyView === 'list'
                      ? 'rounded-md bg-brand-600 px-2.5 py-1 text-xs font-medium text-white'
                      : 'rounded-md px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-100'
                  }
                >
                  Daftar
                </button>
              </div>
            </div>

            {keyView === 'text' ? (
              <>
                <textarea
                  id="subject-key"
                  className="input min-h-[90px] font-mono text-xs"
                  value={form.answer_key}
                  onChange={(e) => setForm({ ...form, answer_key: e.target.value })}
                  placeholder="Contoh delimiter: A,B,C,D,-,B,... atau A|B|C|D|-|B|...&#10;Contoh string: ABC DAB CD..."
                />
                <p className="mt-1 text-[11px] text-slate-400">
                  Delimiter: pisahkan dengan koma, spasi, garis baru, atau <b>|</b>.
                  String: rangkaian huruf tanpa pemisah. Gunakan <b>-</b> untuk soal dianulir.
                </p>
              </>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {keyTokens.map((token, i) => (
                    <label
                      key={i}
                      className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2 py-1"
                    >
                      <span className="w-6 shrink-0 text-right font-mono text-[11px] text-slate-400">
                        {i + 1}.
                      </span>
                      <select
                        className="input !py-1 font-mono text-xs"
                        value={token}
                        onChange={(e) => setKeyAt(i, e.target.value)}
                        aria-label={`Kunci soal ${i + 1}`}
                      >
                        <option value="">—</option>
                        {Array.from({ length: Math.max(2, Number(form.options_count) || 4) }, (_, k) =>
                          String.fromCharCode(65 + k),
                        ).map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                        <option value="-">– (dianulir)</option>
                      </select>
                    </label>
                  ))}
                </div>
                <p className="mt-1.5 text-[11px] text-slate-500">
                  Terisi <b>{keyFilled}</b> / {keyCount} soal
                  {keyAnnulled > 0 && (
                    <span className="ml-1 text-amber-700">· {keyAnnulled} dianulir</span>
                  )}
                </p>
              </>
            )}
            <p className="mt-1 text-[11px] text-teal-700">
              Token <b>-</b> = soal dianulir. Semua jawaban siswa dianggap benar untuk soal itu,
              dan skor dihitung ulang otomatis saat kunci disimpan.
            </p>
          </div>
          <div>
            <label className="label" htmlFor="subject-key-mode">Mode Kunci</label>
            <select
              id="subject-key-mode"
              className="input"
              value={form.key_mode}
              onChange={(e) => changeKeyMode(e.target.value)}
            >
              <option value="delimiter">Delimiter</option>
              <option value="string">String</option>
            </select>
            <label className="mt-3 flex items-center gap-2 text-sm text-slate-600">
              <input
                type="checkbox"
                checked={form.allow_essay}
                onChange={(e) => setForm({ ...form, allow_essay: e.target.checked })}
              />
              Wajib isi esai
            </label>
            <label className="mt-2 flex items-center gap-2 text-sm text-slate-600">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
              />
              Jadwal aktif
            </label>
          </div>
        </div>

        {form.allow_essay && (
          <div>
            <label className="label" htmlFor="subject-essay">Pertanyaan / Instruksi Esai</label>
            <textarea
              id="subject-essay"
              className="input min-h-[70px]"
              value={form.essay_prompt}
              onChange={(e) => setForm({ ...form, essay_prompt: e.target.value })}
              placeholder="Tuliskan instruksi esai untuk siswa…"
            />
          </div>
        )}

        <div>
          <label className="label" htmlFor="subject-survey">Skema Survey (JSON, opsional)</label>
          <textarea
            id="subject-survey"
            className="input min-h-[70px] font-mono text-xs"
            value={form.survey_schema}
            onChange={(e) => setForm({ ...form, survey_schema: e.target.value })}
            placeholder='{"questions":[{"id":"q1","label":"Kepuasan","type":"scale","min":1,"max":5}]}'
          />
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button className="btn-secondary" onClick={onClose}>Batal</button>
          <button className="btn-primary" onClick={() => void submit()} disabled={busy}>
            {busy ? <Spinner /> : <Plus className="h-4 w-4" />} Simpan
          </button>
        </div>
      </div>
    </Modal>
  )
}

/* -------------------------------------------------------------------------- */
/* Event form                                                                 */
/* -------------------------------------------------------------------------- */
function EventFormModal({
  editing,
  academicYearId,
  semesterId,
  periodLabel,
  classrooms,
  isAdmin,
  allowedClassIds,
  busy,
  error,
  onClose,
  onSave,
}: {
  editing: EventRow | null
  academicYearId: string
  semesterId: string
  periodLabel: string
  classrooms: ClassroomOption[]
  isAdmin: boolean
  allowedClassIds: string[]
  busy: boolean
  error: string | null
  onClose: () => void
  onSave: (payload: Record<string, unknown>) => Promise<void>
}) {
  const [form, setForm] = useState({
    type: editing?.type ?? (isAdmin ? 'PSAS' : 'PTS'),
    scope: editing?.scope ?? (isAdmin ? 'SEKOLAH' : 'KELAS'),
    title: editing?.title ?? '',
    description: editing?.description ?? '',
    academic_year_id: editing?.academic_year_id ?? academicYearId,
    semester_id: editing?.semester_id ?? semesterId,
    classroom_id: editing?.classroom_id ?? '',
    start_date: dateInput(editing?.start_date ?? null),
    end_date: dateInput(editing?.end_date ?? null),
    status: editing?.status ?? 'draft',
  })
  const [localError, setLocalError] = useState<string | null>(null)

  const yearClassrooms = classrooms.filter(
    (c) =>
      c.academic_year_id === (academicYearId || form.academic_year_id) &&
      (isAdmin || allowedClassIds.includes(c.id)),
  )
  const typeOptions = isAdmin
    ? (Object.keys(TYPE_LABELS) as EventType[])
    : (['PTS', 'PH'] as EventType[])

  async function submit() {
    setLocalError(null)
    if (!form.title.trim()) {
      setLocalError('Judul kegiatan wajib diisi.')
      return
    }
    if (!form.academic_year_id || !form.semester_id) {
      setLocalError('Tahun pelajaran dan semester wajib dipilih.')
      return
    }
    if (form.scope === 'KELAS' && !form.classroom_id) {
      setLocalError('Pilih kelas untuk kegiatan lingkup kelas.')
      return
    }
    await onSave({
      type: form.type,
      scope: form.scope,
      title: form.title.trim(),
      description: form.description,
      academic_year_id: academicYearId || form.academic_year_id,
      semester_id: semesterId || form.semester_id,
      classroom_id: form.scope === 'KELAS' ? form.classroom_id : null,
      start_date: form.start_date || null,
      end_date: form.end_date || null,
      status: form.status,
    })
  }

  return (
    <Modal
      title={editing ? `Edit Kegiatan · ${editing.title}` : 'Buat Kegiatan Penilaian'}
      description="PSAS/PSAT mencakup semua siswa; PTS/PH dapat dibatasi ke satu kelas."
      onClose={onClose}
      size="lg"
    >
      <div className="space-y-3">
        {(localError || error) && <Alert tone="error">{localError ?? error}</Alert>}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="event-type">Jenis Kegiatan</label>
            <select
              id="event-type"
              className="input"
              value={form.type}
              onChange={(e) => setForm({ ...form, type: e.target.value as EventType })}
            >
              {typeOptions.map((k) => (
                <option key={k} value={k}>{TYPE_LABELS[k]}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="event-scope">Cakupan</label>
            <select
              id="event-scope"
              className="input"
              value={form.scope}
              onChange={(e) => setForm({ ...form, scope: e.target.value as 'SEKOLAH' | 'KELAS' })}
              disabled={!isAdmin}
            >
              <option value="SEKOLAH">Semua siswa (PSAS/PSAT)</option>
              <option value="KELAS">Satu kelas (PH/PTS)</option>
            </select>
            {!isAdmin && (
              <p className="mt-1 text-[11px] text-slate-400">
                Guru hanya dapat membuat PH/PTS untuk kelas yang diampu.
              </p>
            )}
          </div>
        </div>
        <div>
          <label className="label" htmlFor="event-title">Judul</label>
          <input
            id="event-title"
            className="input"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="contoh: PSAS Ganjil 2026/2027"
          />
        </div>
        <div>
          <label className="label" htmlFor="event-description">Deskripsi (opsional)</label>
          <textarea
            id="event-description"
            className="input min-h-[60px]"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
        </div>
        <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
          Periode: <strong>{periodLabel}</strong>
          <div className="text-[11px] text-slate-400">
            Tahun pelajaran mengikuti login. Untuk mengganti periode, logout lalu login ke periode tujuan.
          </div>
        </div>
        {form.scope === 'KELAS' && (
          <div>
            <label className="label" htmlFor="event-classroom">Kelas</label>
            <select
              id="event-classroom"
              className="input"
              value={form.classroom_id}
              onChange={(e) => setForm({ ...form, classroom_id: e.target.value })}
            >
              <option value="">— Pilih kelas —</option>
              {yearClassrooms.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label className="label" htmlFor="event-start">Tanggal Mulai</label>
            <input
              id="event-start"
              type="date"
              className="input"
              value={form.start_date}
              onChange={(e) => setForm({ ...form, start_date: e.target.value })}
            />
          </div>
          <div>
            <label className="label" htmlFor="event-end">Tanggal Selesai</label>
            <input
              id="event-end"
              type="date"
              className="input"
              value={form.end_date}
              onChange={(e) => setForm({ ...form, end_date: e.target.value })}
            />
          </div>
          <div>
            <label className="label" htmlFor="event-status">Status</label>
            <select
              id="event-status"
              className="input"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as EventStatus })}
            >
              <option value="draft">Draf</option>
              <option value="active">Aktif</option>
              <option value="closed">Ditutup</option>
            </select>
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <button className="btn-secondary" onClick={onClose}>Batal</button>
          <button className="btn-primary" onClick={() => void submit()} disabled={busy}>
            {busy ? <Spinner /> : <Plus className="h-4 w-4" />} Simpan
          </button>
        </div>
      </div>
    </Modal>
  )
}

/* -------------------------------------------------------------------------- */
/* Peserta                                                                    */
/* -------------------------------------------------------------------------- */
function ParticipantsTab({
  cards,
  rooms,
  subjects,
  isAdmin,
  canGenerate,
  canMakeup,
  title,
  subtitle,
  onGenerate,
  onImport,
  onMakeup,
  onRenumber,
  onUpdate,
}: {
  cards: CardRow[]
  rooms: RoomOption[]
  subjects: SubjectRow[]
  isAdmin: boolean
  canGenerate: boolean
  canMakeup: boolean
  title: string
  subtitle: string
  onGenerate: () => void
  onImport: () => void
  onMakeup: (card: CardRow) => void
  onRenumber: () => void
  onUpdate: (id: string, patch: Record<string, unknown>) => Promise<void>
}) {
  const [query, setQuery] = useState('')
  const [classFilter, setClassFilter] = useState('')
  const [tingkatFilter, setTingkatFilter] = useState('all')
  const [sortKey, setSortKey] = useState<'name' | 'class' | 'room' | 'participant_no'>('name')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')

  const classes = useMemo(
    () =>
      Array.from(new Set(cards.map((c) => c.classroom_name).filter((v): v is string => Boolean(v))))
        .filter((name) => tingkatFilter === 'all' || name.startsWith(`${tingkatFilter}.`))
        .sort((a, b) => a.localeCompare(b, 'id')),
    [cards, tingkatFilter],
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = cards.filter((c) => {
      if (tingkatFilter !== 'all' && !(c.classroom_name ?? '').startsWith(`${tingkatFilter}.`)) return false
      if (classFilter && c.classroom_name !== classFilter) return false
      if (!q) return true
      return [c.full_name, c.nisd, c.nisn ?? '', c.participant_no ?? '', c.classroom_name ?? '']
        .join(' ')
        .toLowerCase()
        .includes(q)
    })
    const dir = sortDir === 'asc' ? 1 : -1
    list.sort((a, b) => {
      if (sortKey === 'class') return dir * (a.classroom_name ?? '').localeCompare(b.classroom_name ?? '', 'id')
      if (sortKey === 'room') return dir * (a.room_name ?? '').localeCompare(b.room_name ?? '', 'id')
      if (sortKey === 'participant_no')
        return dir * (a.participant_no ?? '').localeCompare(b.participant_no ?? '', 'id', { numeric: true })
      return dir * a.full_name.localeCompare(b.full_name, 'id')
    })
    return list
  }, [cards, query, classFilter, tingkatFilter, sortKey, sortDir])

  const pagination = usePagination(filtered.length, 25)
  useEffect(() => {
    pagination.setPage(1)
  }, [query, classFilter, tingkatFilter, sortKey, sortDir, pagination.setPage])

  function toggleSort(key: 'name' | 'class' | 'room' | 'participant_no') {
    if (key === sortKey) setSortDir(sortDir === 'asc' ? 'desc' : 'asc')
    else {
      setSortKey(key)
      setSortDir('asc')
    }
  }

  const exportRows = filtered.map((c, i) => [
    i + 1,
    c.full_name,
    c.nisd,
    c.nisn ?? '—',
    c.classroom_name ?? '—',
    c.participant_no ?? '—',
    c.room_name ?? '—',
    c.seat_no ?? '—',
  ])

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div className="flex flex-wrap items-end gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              className="input pl-9"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari nama / NIPD / no peserta…"
            />
          </div>
          <div>
            <label className="label" htmlFor="peserta-tingkat">Tingkat</label>
            <select
              id="peserta-tingkat"
              className="input"
              value={tingkatFilter}
              onChange={(e) => { setTingkatFilter(e.target.value); setClassFilter('') }}
            >
              <option value="all">Semua tingkat</option>
              <option value="7">Tingkat 7</option>
              <option value="8">Tingkat 8</option>
              <option value="9">Tingkat 9</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="peserta-class">Kelas</label>
            <select
              id="peserta-class"
              className="input"
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
            >
              <option value="">Semua kelas</option>
              {classes.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <TableExportToolbar
            title={`Peserta · ${title}`}
            subtitle={subtitle}
            columns={['No', 'Nama', 'NIPD', 'NISN', 'Kelas', 'No. Peserta', 'Ruang', 'No. Meja/Kursi']}
            rows={exportRows}
            disabled={filtered.length === 0}
          />
          {canGenerate && (
            <>
              <button className="btn-secondary" onClick={onGenerate}>
                <UserPlus className="h-4 w-4" /> Generate Peserta
              </button>
              {isAdmin && (
                <button className="btn-secondary" onClick={onImport}>
                  <Upload className="h-4 w-4" /> Impor No. Peserta
                </button>
              )}
              <button className="btn-secondary" onClick={onRenumber}>
                <RefreshCw className="h-4 w-4" /> Format Ulang Nomor
              </button>
            </>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Users className="h-5 w-5" />}
          title="Belum ada peserta"
          description="Gunakan Generate Peserta untuk mengisi semua siswa (PSAS/PSAT) atau siswa kelas terkait."
        />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100">
              <thead className="bg-slate-50">
                <tr>
                  <th className="th">No</th>
                  <th className="th">
                    <button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('name')}>
                      Nama {sortKey === 'name' ? (sortDir === 'asc' ? <ArrowUp className="ml-1 h-3.5 w-3.5" /> : <ArrowDown className="ml-1 h-3.5 w-3.5" />) : <ArrowUpDown className="ml-1 h-3.5 w-3.5" />}
                    </button>
                  </th>
                  <th className="th">
                    <button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('class')}>
                      Kelas {sortKey === 'class' ? (sortDir === 'asc' ? <ArrowUp className="ml-1 h-3.5 w-3.5" /> : <ArrowDown className="ml-1 h-3.5 w-3.5" />) : <ArrowUpDown className="ml-1 h-3.5 w-3.5" />}
                    </button>
                  </th>
                  <th className="th">
                    <button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('participant_no')}>
                      No. Peserta {sortKey === 'participant_no' ? (sortDir === 'asc' ? <ArrowUp className="ml-1 h-3.5 w-3.5" /> : <ArrowDown className="ml-1 h-3.5 w-3.5" />) : <ArrowUpDown className="ml-1 h-3.5 w-3.5" />}
                    </button>
                  </th>
                  <th className="th">
                    <button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('room')}>
                      Ruang {sortKey === 'room' ? (sortDir === 'asc' ? <ArrowUp className="ml-1 h-3.5 w-3.5" /> : <ArrowDown className="ml-1 h-3.5 w-3.5" />) : <ArrowUpDown className="ml-1 h-3.5 w-3.5" />}
                    </button>
                  </th>
                  <th className="th">No. Meja/Kursi</th>
                  {canMakeup && <th className="th text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagination.slice(filtered).map((c, i) => (
                  <tr key={c.participant_id} className="hover:bg-slate-50/60">
                    <td className="td text-slate-500">
                      {(pagination.page - 1) * pagination.pageSize + i + 1}
                    </td>
                    <td className="td">
                      <div className="font-medium text-slate-800">{c.full_name}</div>
                      <div className="font-mono text-[11px] text-slate-400">
                        {c.nisd}{c.nisn ? ` · ${c.nisn}` : ''}
                      </div>
                    </td>
                    <td className="td">{c.classroom_name ?? '—'}</td>
                    <td className="td font-mono text-xs">{c.participant_no ?? '—'}</td>
                    <td className="td">
                      <select
                        className="input !py-1 text-xs"
                        value={c.room_id ?? ''}
                        onChange={(e) => void onUpdate(c.participant_id, { room_id: e.target.value || null })}
                        disabled={!isAdmin}
                      >
                        <option value="">— Tanpa ruang —</option>
                        {rooms.map((r) => (
                          <option key={r.id} value={r.id}>{r.name}</option>
                        ))}
                      </select>
                    </td>
                    <td className="td">
                      <input
                        className="input !py-1 text-xs"
                        defaultValue={c.seat_no ?? ''}
                        disabled={!isAdmin}
                        onBlur={(e) => {
                          if ((e.target.value || '') !== (c.seat_no ?? '')) {
                            void onUpdate(c.participant_id, { seat_no: e.target.value || null })
                          }
                        }}
                        placeholder="—"
                      />
                    </td>
                    {canMakeup && (
                      <td className="td text-right">
                        <button
                          type="button"
                          className="btn-secondary !px-2 !py-1 text-xs"
                          onClick={() => onMakeup(c)}
                          disabled={subjects.length === 0}
                          title={
                            subjects.length === 0
                              ? 'Tambahkan jadwal mapel terlebih dahulu'
                              : 'Buka akses susulan'
                          }
                        >
                          Susulan
                        </button>
                      </td>
                    )}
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
            itemLabel="peserta"
          />
        </div>
      )}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Kartu peserta                                                              */
/* -------------------------------------------------------------------------- */
function CardsTab({
  cards,
  photoUrls,
  pagination,
  classes,
  classFilter,
  onClassFilter,
  tingkatFilter,
  onTingkatFilter,
  photoFilter,
  onPhotoFilter,
  sortKey,
  sortDir,
  onSort,
  exportRows,
  onPrint,
}: {
  cards: CardRow[]
  photoUrls: Record<string, string>
  pagination: ReturnType<typeof usePagination>
  classes: string[]
  classFilter: string
  onClassFilter: (value: string) => void
  tingkatFilter: string
  onTingkatFilter: (value: string) => void
  photoFilter: 'all' | 'has' | 'none'
  onPhotoFilter: (value: 'all' | 'has' | 'none') => void
  sortKey: 'name' | 'class' | 'room' | 'religion' | 'participant_no'
  sortDir: 'asc' | 'desc'
  onSort: (key: 'name' | 'class' | 'room' | 'religion' | 'participant_no') => void
  exportRows: (string | number)[][]
  onPrint: () => void
}) {
  if (cards.length === 0) {
    return (
      <EmptyState
        icon={<ClipboardList className="h-5 w-5" />}
        title="Kartu peserta belum tersedia"
        description="Generate peserta atau ubah filter kelas/foto."
      />
    )
  }

  function sortIcon(key: 'name' | 'class' | 'room' | 'religion' | 'participant_no') {
    if (sortKey !== key) return <ArrowUpDown className="ml-1 h-3.5 w-3.5" />
    return sortDir === 'asc'
      ? <ArrowUp className="ml-1 h-3.5 w-3.5" />
      : <ArrowDown className="ml-1 h-3.5 w-3.5" />
  }

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <label className="label" htmlFor="kartu-tingkat">Tingkat</label>
            <select
              id="kartu-tingkat"
              className="input"
              value={tingkatFilter}
              onChange={(e) => onTingkatFilter(e.target.value)}
            >
              <option value="all">Semua tingkat</option>
              <option value="7">Tingkat 7</option>
              <option value="8">Tingkat 8</option>
              <option value="9">Tingkat 9</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="kartu-class">Kelas</label>
            <select
              id="kartu-class"
              className="input"
              value={classFilter}
              onChange={(e) => onClassFilter(e.target.value)}
            >
              <option value="">Semua kelas</option>
              {classes.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="kartu-photo">Photo</label>
            <select
              id="kartu-photo"
              className="input"
              value={photoFilter}
              onChange={(e) => onPhotoFilter(e.target.value as 'all' | 'has' | 'none')}
            >
              <option value="all">Semua photo</option>
              <option value="has">Sudah ada photo</option>
              <option value="none">Belum ada photo</option>
            </select>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <TableExportToolbar
            title="Kartu Peserta"
            subtitle="Data kartu peserta"
            columns={[
              'No', 'NIPD', 'NAMA', 'Rombel', 'Email Belajar', 'NISN', 'L/P', 'TTL',
              'Ruang', 'No-Peserta', 'Agama', 'Photo',
            ]}
            rows={exportRows}
            disabled={cards.length === 0}
          />
          <button className="btn-primary" onClick={onPrint}>
            <Printer className="h-4 w-4" /> Cetak 12 Kartu/A4
          </button>
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-100">
            <thead className="bg-slate-50">
              <tr>
                <th className="th">No</th>
                <th className="th">Foto</th>
                <th className="th">NIPD</th>
                <th className="th">
                  <button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => onSort('name')}>
                    Nama {sortIcon('name')}
                  </button>
                </th>
                <th className="th">
                  <button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => onSort('class')}>
                    Rombel {sortIcon('class')}
                  </button>
                </th>
                <th className="th">Email Belajar</th>
                <th className="th">NISN</th>
                <th className="th">L/P</th>
                <th className="th">TTL</th>
                <th className="th">
                  <button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => onSort('room')}>
                    Ruang {sortIcon('room')}
                  </button>
                </th>
                <th className="th">
                  <button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => onSort('participant_no')}>
                    No. Peserta {sortIcon('participant_no')}
                  </button>
                </th>
                <th className="th">
                  <button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => onSort('religion')}>
                    Agama {sortIcon('religion')}
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagination.slice(cards).map((c, i) => (
                <tr key={c.participant_id} className="hover:bg-slate-50/60">
                  <td className="td text-slate-500">
                    {(pagination.page - 1) * pagination.pageSize + i + 1}
                  </td>
                  <td className="td">
                    {c.photo_path && photoUrls[c.photo_path] ? (
                      <img
                        src={photoUrls[c.photo_path]}
                        alt={`Foto ${c.full_name}`}
                        className="h-12 w-9 rounded object-cover"
                      />
                    ) : (
                      <span className="inline-flex h-12 w-9 items-center justify-center rounded bg-slate-100 text-[9px] text-slate-400">
                        FOTO
                      </span>
                    )}
                  </td>
                  <td className="td font-mono text-xs">{c.nisd}</td>
                  <td className="td font-medium text-slate-800">{c.full_name}</td>
                  <td className="td">{c.classroom_name ?? '—'}</td>
                  <td className="td text-xs">{c.learning_email ?? '—'}</td>
                  <td className="td font-mono text-xs">{c.nisn ?? '—'}</td>
                  <td className="td">{c.gender === 'L' ? 'L' : c.gender === 'P' ? 'P' : '—'}</td>
                  <td className="td text-xs">
                    {[c.birth_place, c.birth_date ? formatDate(c.birth_date) : '']
                      .filter(Boolean)
                      .join(', ') || '—'}
                  </td>
                  <td className="td">{c.room_name ?? '—'}</td>
                  <td className="td font-mono text-xs">{c.participant_no ?? '—'}</td>
                  <td className="td">{c.religion ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination
          page={pagination.page}
          pageSize={pagination.pageSize}
          total={cards.length}
          onPageChange={pagination.setPage}
          onPageSizeChange={pagination.setPageSize}
          itemLabel="peserta"
        />
      </div>
    </div>
  )
}

function GenerateModal({
  busy,
  error,
  onClose,
  onSave,
}: {
  busy: boolean
  error: string | null
  onClose: () => void
  onSave: (options: {
    useClassroomRoom: boolean
    seatMode: 'none' | 'meja' | 'kursi'
  }) => Promise<void>
}) {
  const [useClassroomRoom, setUseClassroomRoom] = useState(true)
  const [seatEnabled, setSeatEnabled] = useState(true)
  const [seatMode, setSeatMode] = useState<'meja' | 'kursi'>('meja')

  return (
    <Modal
      title="Generate Peserta"
      description="Sistem menambahkan siswa yang belum terdaftar. Nomor peserta otomatis memakai format baku."
      onClose={onClose}
      size="md"
    >
      <div className="space-y-3">
        {error && <Alert tone="error">{error}</Alert>}
        <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
          Format nomor peserta: <strong className="font-mono">26-0001-001-7</strong>
          <div className="mt-1 text-[11px] text-slate-400">
            Tahun 2 digit · urutan semua peserta 4 digit · urutan di kelas 3 digit · tingkat 1 digit.
          </div>
        </div>

        <label className="flex items-start gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={useClassroomRoom}
            onChange={(e) => setUseClassroomRoom(e.target.checked)}
          />
          <span>
            <strong>Ruang samakan dengan Rombel siswa masing-masing</strong>
            <span className="block text-[11px] text-slate-400">
              Ruang peserta diisi otomatis dari ruang Rombel siswa. Jika Rombel belum punya ruang,
              ruang kegiatan dipakai sebagai cadangan.
            </span>
          </span>
        </label>

        <div className="rounded-lg border border-slate-200 px-3 py-2">
          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={seatEnabled}
              onChange={(e) => setSeatEnabled(e.target.checked)}
            />
            <span>
              <strong>Isi No. Meja/Kursi otomatis</strong>
              <span className="block text-[11px] text-slate-400">
                Meja: 2 siswa per meja berurutan per kelas. Kursi: 1 siswa per kursi.
              </span>
            </span>
          </label>
          {seatEnabled && (
            <div className="mt-2 flex flex-wrap gap-3 pl-6 text-sm text-slate-600">
              <label className="flex items-center gap-1.5">
                <input
                  type="radio"
                  name="seat-mode"
                  checked={seatMode === 'meja'}
                  onChange={() => setSeatMode('meja')}
                />
                Pakai No. Meja
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="radio"
                  name="seat-mode"
                  checked={seatMode === 'kursi'}
                  onChange={() => setSeatMode('kursi')}
                />
                Pakai No. Kursi
              </label>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2">
          <button className="btn-secondary" onClick={onClose}>Batal</button>
          <button
            className="btn-primary"
            onClick={() =>
              void onSave({
                useClassroomRoom,
                seatMode: seatEnabled ? seatMode : 'none',
              })
            }
            disabled={busy}
          >
            {busy ? <Spinner /> : <UserPlus className="h-4 w-4" />} Generate
          </button>
        </div>
      </div>
    </Modal>
  )
}

function MakeupModal({
  card,
  subjects,
  busy,
  error,
  onClose,
  onSave,
}: {
  card: CardRow
  subjects: SubjectRow[]
  busy: boolean
  error: string | null
  onClose: () => void
  onSave: (payload: {
    subject_id: string
    student_id: string
    allowed_until: string
    reason: string
  }) => Promise<void>
}) {
  const [subjectId, setSubjectId] = useState(subjects[0]?.id ?? '')
  const [until, setUntil] = useState(() => {
    const d = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
  })
  const [reason, setReason] = useState('')
  const [localError, setLocalError] = useState<string | null>(null)

  async function submit() {
    setLocalError(null)
    if (!subjectId) {
      setLocalError('Pilih mapel yang akan dibuka.')
      return
    }
    if (!until) {
      setLocalError('Batas waktu susulan wajib diisi.')
      return
    }
    await onSave({
      subject_id: subjectId,
      student_id: card.student_id,
      allowed_until: new Date(until).toISOString(),
      reason,
    })
  }

  return (
    <Modal
      title={`Buka Susulan · ${card.full_name}`}
      description="Akses susulan membuka kembali satu mapel untuk siswa ini sampai batas waktu yang ditentukan."
      onClose={onClose}
      size="md"
    >
      <div className="space-y-3">
        {(localError || error) && <Alert tone="error">{localError ?? error}</Alert>}
        <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
          {card.full_name} · NIPD {card.nisd} · {card.classroom_name ?? 'tanpa kelas'} ·{' '}
          {card.participant_no ?? 'tanpa no peserta'}
        </div>
        <div>
          <label className="label" htmlFor="makeup-subject">Mapel</label>
          <select
            id="makeup-subject"
            className="input"
            value={subjectId}
            onChange={(e) => setSubjectId(e.target.value)}
          >
            <option value="">— Pilih mapel —</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.subject_name} · {formatDateTime(s.starts_at)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="makeup-until">Buka Sampai</label>
          <input
            id="makeup-until"
            type="datetime-local"
            className="input"
            value={until}
            onChange={(e) => setUntil(e.target.value)}
          />
        </div>
        <div>
          <label className="label" htmlFor="makeup-reason">Alasan</label>
          <input
            id="makeup-reason"
            className="input"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="contoh: sakit / izin / alfa"
          />
        </div>
        <div className="flex justify-end gap-2">
          <button className="btn-secondary" onClick={onClose}>Batal</button>
          <button className="btn-primary" onClick={() => void submit()} disabled={busy}>
            {busy ? <Spinner /> : <CheckCircle2 className="h-4 w-4" />} Buka Susulan
          </button>
        </div>
      </div>
    </Modal>
  )
}

function ImportNumbersModal({
  busy,
  error,
  onClose,
  onSave,
}: {
  busy: boolean
  error: string | null
  onClose: () => void
  onSave: (rows: {
    identifier: string
    participant_no: string
    room: string
    seat: string
  }[]) => Promise<void>
}) {
  const [text, setText] = useState('')
  const [localError, setLocalError] = useState<string | null>(null)

  function parseRows() {
    return text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const parts = line.split(/[;,\t]/).map((p) => p.trim())
        return {
          identifier: parts[0] ?? '',
          participant_no: parts[1] ?? '',
          room: parts[2] ?? '',
          seat: parts[3] ?? '',
        }
      })
      .filter((r) => r.identifier)
  }

  async function submit() {
    const rows = parseRows()
    if (rows.length === 0) {
      setLocalError('Isi minimal satu baris: NIPD/NISN,NO_PESERTA,RUANG,NO_MEJA/KURSI')
      return
    }
    setLocalError(null)
    await onSave(rows)
  }

  return (
    <Modal
      title="Impor No. Peserta"
      description="Satu baris per siswa: NIPD/NISN, nomor peserta, ruang, no. meja/kursi. Kolom ruang dan meja/kursi opsional."
      onClose={onClose}
      size="md"
    >
      <div className="space-y-3">
        {(localError || error) && <Alert tone="error">{localError ?? error}</Alert>}
        <div className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
          Contoh:
          <pre className="mt-1 whitespace-pre-wrap font-mono text-slate-700">{`2400000001,26-0001-001-7,R.01,Meja-1
2400000002,26-0002-002-7,R.01,Meja-1
2400000003,26-0003-003-7,R.01,Kursi-2`}</pre>
          Ruang dapat berupa kode (R.01) atau nama ruang.
        </div>
        <textarea
          className="input min-h-[180px] font-mono text-xs"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={'2400000001,26-0001-001-7,R.01,Meja-1\n2400000002,26-0002-002-7,R.01,Meja-1'}
        />
        <div className="flex justify-end gap-2">
          <button className="btn-secondary" onClick={onClose}>Batal</button>
          <button className="btn-primary" onClick={() => void submit()} disabled={busy}>
            {busy ? <Spinner /> : <Upload className="h-4 w-4" />} Impor
          </button>
        </div>
      </div>
    </Modal>
  )
}

/* -------------------------------------------------------------------------- */
/* Cetak kartu 12 per A4                                                      */
/* -------------------------------------------------------------------------- */
function escapeCardHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function renderCardsA4(
  event: EventRow,
  cards: CardRow[],
  photoUrls: Record<string, string>,
  schoolName: string,
) {
  const win = window.open('', '_blank', 'width=1200,height=900')
  if (!win) {
    window.alert('Popup diblokir. Izinkan popup untuk mencetak/menyimpan PDF.')
    return
  }

  const chunks: CardRow[][] = []
  for (let i = 0; i < cards.length; i += 12) chunks.push(cards.slice(i, i + 12))

  const sheets = chunks
    .map((chunk) => {
      const cardsHtml = chunk
        .map((c) => {
          const photoUrl = c.photo_path ? photoUrls[c.photo_path] : null
          const ttl =
            [c.birth_place, c.birth_date ? formatDate(c.birth_date) : '']
              .filter(Boolean)
              .join(', ') || '—'
          return `<div class="card">
            <div class="card-head">
              <div class="card-title">KARTU TANDA PESERTA</div>
              <div class="card-sub">${escapeCardHtml(event.title)}</div>
              <div class="card-school">${escapeCardHtml(schoolName)}</div>
            </div>
            <div class="card-body">
              <div class="photo">${
                photoUrl
                  ? `<img src="${escapeCardHtml(photoUrl)}" alt="Foto" />`
                  : 'FOTO'
              }</div>
              <div class="fields">
                <div>Nomor Peserta</div><div class="strong mono">${escapeCardHtml(c.participant_no ?? '—')}</div>
                <div>Nama Lengkap</div><div class="strong">${escapeCardHtml(c.full_name)}</div>
                <div>Email Belajar</div><div>${escapeCardHtml(c.learning_email ?? '—')}</div>
                <div>NISN/NIPD</div><div class="mono">${escapeCardHtml(c.nisn ?? '—')} / ${escapeCardHtml(c.nisd)}</div>
                <div>Tempat/Tgl Lahir</div><div>${escapeCardHtml(ttl)}</div>
                <div>L/P</div><div>${escapeCardHtml(c.gender === 'L' ? 'L' : c.gender === 'P' ? 'P' : '—')}</div>
              </div>
              <div class="classbox">
                <div class="box-label">KELAS</div>
                <div class="box-value">${escapeCardHtml(c.classroom_name ?? '—')}</div>
                <div class="box-label">RUANG</div>
                <div class="box-value room">${escapeCardHtml(c.room_name ?? '—')}</div>
              </div>
            </div>
            <div class="card-foot">
              <span>${escapeCardHtml(c.seat_no ? `Meja/Kursi: ${c.seat_no}` : '')}</span>
              <span class="sign">Ttd Kepala Sekolah / Walas</span>
            </div>
          </div>`
        })
        .join('')
      return `<section class="sheet">${cardsHtml}</section>`
    })
    .join('')

  win.document.write(`<!doctype html><html lang="id"><head><meta charset="utf-8">
    <title>Kartu Peserta ${escapeCardHtml(event.title)}</title>
    <style>
      @page { size: A4 portrait; margin: 6mm; }
      * { box-sizing: border-box; }
      body { margin: 0; font-family: "Segoe UI", Arial, sans-serif; color: #0f172a; }
      .sheet {
        display: grid;
        grid-template-columns: 1fr 1fr;
        grid-auto-rows: 43mm;
        gap: 3mm;
        page-break-after: always;
      }
      .sheet:last-child { page-break-after: auto; }
      .card {
        border: 1.2px solid #334155;
        height: 43mm;
        padding: 1.4mm;
        display: flex;
        flex-direction: column;
        overflow: hidden;
        break-inside: avoid;
      }
      .card-head { text-align: center; border-bottom: 1px solid #334155; padding-bottom: 0.5mm; }
      .card-title { font-size: 9pt; font-weight: 800; letter-spacing: 0.2px; }
      .card-sub { font-size: 5.9pt; margin-top: 0.2mm; }
      .card-school { font-size: 6.4pt; font-weight: 700; }
      .card-body { display: flex; gap: 1.3mm; flex: 1; padding-top: 1mm; min-height: 0; }
      .photo {
        width: 15mm; height: 20mm; border: 1px solid #94a3b8;
        display: flex; align-items: center; justify-content: center;
        font-size: 6pt; color: #94a3b8; overflow: hidden; flex-shrink: 0;
      }
      .photo img { width: 100%; height: 100%; object-fit: cover; }
      .fields {
        flex: 1; display: grid; grid-template-columns: auto 1fr;
        column-gap: 1mm; row-gap: 0.25mm; font-size: 6.1pt; align-content: start;
        min-width: 0;
      }
      .fields > div:nth-child(odd) { color: #475569; white-space: nowrap; }
      .fields > div:nth-child(even) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .strong { font-weight: 700; }
      .mono { font-family: "Consolas", monospace; }
      .classbox {
        width: 18mm; border: 1px solid #334155; display: flex; flex-direction: column;
        justify-content: center; align-items: center; flex-shrink: 0;
      }
      .box-label { font-size: 5.2pt; color: #475569; margin-top: 0.6mm; }
      .box-value { font-size: 10pt; font-weight: 800; line-height: 1; }
      .box-value.room { color: #b91c1c; }
      .card-foot {
        display: flex; justify-content: space-between; align-items: flex-end;
        border-top: 1px solid #cbd5e1; margin-top: 0.8mm; padding-top: 0.5mm;
        font-size: 5.4pt; color: #475569; min-height: 5mm;
      }
      .sign { text-align: right; }
      @media print { body { padding: 0; } }
    </style></head><body>
    ${sheets}
    <script>window.onload=function(){setTimeout(function(){window.print()},250)}</script>
    </body></html>`)
  win.document.close()
}
