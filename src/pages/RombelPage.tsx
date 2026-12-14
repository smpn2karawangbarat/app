import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  BookOpen,
  Building2,
  ClipboardList,
  GraduationCap,
  Search,
  UserCog,
  Users,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { usePeriod, type SemesterOption } from '../context/PeriodContext'
import { PageHeader, Spinner, EmptyState, Alert, Badge } from '../components/ui'
import { Modal } from '../components/Modal'
import { Pagination, usePagination } from '../components/Pagination'
import { TableExportToolbar } from '../components/TableExportToolbar'
import { fetchAllRows } from '../lib/fetch-all'

interface Classroom {
  id: string
  name: string
  grade_level: number
  parallel: string
  student_count: number
  curriculum: string | null
  class_type: string | null
  room: { id: string; name: string } | null
  academic_year: { id: string; code: string; school_id: string } | null
}

interface HomeroomInfo {
  classroom_id: string
  semester_id: string
  teacher_id: string
  teacher_name: string
}

interface Member {
  membership_id: string
  student_id: string
  full_name: string
  nisd: string
  nisn: string | null
  status: string
}

interface TeacherOption {
  id: string
  full_name: string
  nip: string | null
  nuptk: string | null
}

interface RoomOption {
  id: string
  name: string
  code: string | null
}

interface AssignmentRow {
  id: string
  jjm: number
  is_homeroom: boolean
  curriculum_status: string | null
  subject: { code: string; name: string } | null
  teacher: { full_name: string; nuptk: string | null } | null
  semester: { id: string; code: string; name: string } | null
}

export default function RombelPage() {
  const { context } = useAuth()
  const {
    semesters,
    selectedAcademicYear,
    selectedAcademicYearId,
    selectedSemester,
  } = usePeriod()
  const roles = context?.roles?.length ? context.roles : context ? [context.primary_role] : []
  const canManage = roles.some((r) => ['superadmin', 'operator'].includes(r))
  const isStaff = roles.some((r) => ['superadmin', 'operator', 'kepala_sekolah'].includes(r))

  const [classrooms, setClassrooms] = useState<Classroom[]>([])
  const [homerooms, setHomerooms] = useState<HomeroomInfo[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [tingkatFilter, setTingkatFilter] = useState('all')
  const [sortKey, setSortKey] = useState<'name' | 'grade' | 'homeroom'>('name')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const [rooms, setRooms] = useState<RoomOption[]>([])
  const [roomFor, setRoomFor] = useState<Classroom | null>(null)
  const [homeroomFor, setHomeroomFor] = useState<Classroom | null>(null)
  const [membersFor, setMembersFor] = useState<Classroom | null>(null)
  const [assignmentsFor, setAssignmentsFor] = useState<Classroom | null>(null)

  async function loadClassrooms() {
    setLoading(true)
    setError(null)
    try {
      let data = await fetchAllRows<Classroom>(
        'classrooms',
        'id,name,grade_level,parallel,student_count,curriculum,class_type,room:rooms(id,name),academic_year:academic_years(id,code,school_id)',
        { orderBy: { column: 'name' } },
      )

      // Guru/wali kelas hanya melihat kelas yang diampu (teaching_assignments).
      if (!isStaff) {
        const teacherId = context?.teacher_id
        if (!teacherId) {
          data = []
        } else {
          const assignments = await fetchAllRows<{ classroom_id: string }>(
            'teaching_assignments',
            'classroom_id',
            { filter: (q) => q.eq('teacher_id', teacherId) },
          )
          const allowed = new Set(assignments.map((a) => a.classroom_id))
          data = data.filter((c) => allowed.has(c.id))
        }
      }

      setClassrooms(data)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  async function loadHomerooms() {
    // RPC SECURITY DEFINER agar Guru/Walas juga melihat nama wali kelas
    // (RLS teaching_assignments hanya memperlihatkan penugasan sendiri).
    const { data, error: err } = await supabase.rpc('classroom_homerooms', {
      p_academic_year_id: selectedAcademicYearId || null,
    })
    if (err) return
    const rows = (data ?? []) as unknown as {
      classroom_id: string
      semester_id: string
      teacher_id: string
      teacher_name: string
    }[]
    setHomerooms(
      rows.map((r) => ({
        classroom_id: r.classroom_id,
        semester_id: r.semester_id,
        teacher_id: r.teacher_id,
        teacher_name: r.teacher_name ?? '',
      })),
    )
  }

  async function loadRooms() {
    try {
      const data = await fetchAllRows<RoomOption>('rooms', 'id,name,code', {
        orderBy: { column: 'name' },
      })
      setRooms(data)
    } catch {
      // abaikan; ruang opsional
    }
  }

  useEffect(() => {
    void loadClassrooms()
    void loadHomerooms()
    void loadRooms()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [context?.teacher_id, isStaff, selectedAcademicYearId])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const out = classrooms.filter((c) => {
      if (selectedAcademicYearId && c.academic_year?.id !== selectedAcademicYearId) return false
      if (tingkatFilter !== 'all' && String(c.grade_level) !== tingkatFilter) return false
      if (!q) return true
      return (
        c.name.toLowerCase().includes(q) ||
        String(c.grade_level).includes(q) ||
        c.parallel.toLowerCase().includes(q)
      )
    })
    out.sort((a, b) => {
      const av =
        sortKey === 'name'
          ? a.name
          : sortKey === 'grade'
            ? String(a.grade_level).padStart(2, '0')
            : homeroomOf(a)?.teacher_name ?? ''
      const bv =
        sortKey === 'name'
          ? b.name
          : sortKey === 'grade'
            ? String(b.grade_level).padStart(2, '0')
            : homeroomOf(b)?.teacher_name ?? ''
      const cmp = av.localeCompare(bv, 'id', { numeric: true, sensitivity: 'base' })
      return sortDir === 'asc' ? cmp : -cmp
    })
    return out
  }, [
    classrooms,
    query,
    tingkatFilter,
    selectedAcademicYearId,
    sortKey,
    sortDir,
    homerooms,
    semesters,
    selectedSemester,
  ])

  const pagination = usePagination(filtered.length, 15)
  useEffect(() => {
    pagination.setPage(1)
  }, [query, tingkatFilter, sortKey, sortDir, pagination.setPage])

  function toggleSort(key: 'name' | 'grade' | 'homeroom') {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    else {
      setSortKey(key)
      setSortDir('asc')
    }
  }

  function SortIcon({ column }: { column: 'name' | 'grade' | 'homeroom' }) {
    if (sortKey !== column) return <ArrowUpDown className="ml-1 inline h-3.5 w-3.5 text-slate-400" />
    return sortDir === 'asc' ? (
      <ArrowUp className="ml-1 inline h-3.5 w-3.5 text-brand-600" />
    ) : (
      <ArrowDown className="ml-1 inline h-3.5 w-3.5 text-brand-600" />
    )
  }

  function homeroomOf(c: Classroom): HomeroomInfo | null {
    const candidates = homerooms.filter((h) => h.classroom_id === c.id)
    if (candidates.length === 0) return null
    const yearId = c.academic_year?.id
    // Untuk tahun pelajaran yang sedang dipilih, tampilkan wali kelas pada
    // semester yang dipilih saja (jangan meminjam semester lain).
    if (selectedSemester && c.academic_year?.id === selectedAcademicYearId) {
      return candidates.find((h) => h.semester_id === selectedSemester.id) ?? null
    }
    const activeSem = semesters.find((s) => s.academic_year_id === yearId && s.is_active)
    if (activeSem) {
      const match = candidates.find((h) => h.semester_id === activeSem.id)
      if (match) return match
    }
    return candidates[0] ?? null
  }

  async function refreshAll() {
    await Promise.all([loadClassrooms(), loadHomerooms()])
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Rombel & Anggota"
        description={
          isStaff
            ? 'Wali kelas dapat diklik untuk diganti. Gunakan tombol Anggota Rombel dan Pembelajaran untuk melihat detail kelas.'
            : 'Anda hanya melihat rombel yang Anda ampu. Gunakan tombol Anggota Rombel dan Pembelajaran untuk melihat detail kelas.'
        }
      />

      <div className="mb-2 space-y-2">
        {notice && <Alert tone="success">{notice}</Alert>}
        {error && <Alert tone="error">{error}</Alert>}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            className="input pl-9"
            placeholder="Cari rombel / tingkat / paralel…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <select
          className="input max-w-[180px]"
          value={tingkatFilter}
          onChange={(e) => setTingkatFilter(e.target.value)}
          aria-label="Filter tingkat"
        >
          <option value="all">Semua tingkat</option>
          <option value="7">Tingkat 7</option>
          <option value="8">Tingkat 8</option>
          <option value="9">Tingkat 9</option>
        </select>
        <TableExportToolbar
          title="Rombel & Anggota"
          subtitle={`${context?.school_name ?? ''} · ${selectedAcademicYear?.code ?? ''} ${
            selectedSemester?.name ?? ''
          }`}
          columns={['No', 'Rombel', 'Tingkat', 'Paralel', 'TP', 'Jml Siswa', 'Ruang', 'Wali Kelas']}
          rows={filtered.map((c, i) => [
            i + 1,
            c.name,
            c.grade_level,
            c.parallel,
            c.academic_year?.code ?? '—',
            c.student_count,
            c.room?.name ?? '—',
            homeroomOf(c)?.teacher_name ?? 'Belum ditetapkan',
          ])}
          disabled={filtered.length === 0}
        />
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Spinner /> Memuat rombel…
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          title="Belum ada rombel"
          description="Impor data rombel atau pilih tahun pelajaran lain."
        />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100">
              <thead className="bg-slate-50">
                <tr>
                  <th className="th">
                    <button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('name')}>
                      Rombel <SortIcon column="name" />
                    </button>
                  </th>
                  <th className="th">
                    <button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('grade')}>
                      Tingkat <SortIcon column="grade" />
                    </button>
                  </th>
                  <th className="th">Paralel</th>
                  <th className="th">TP</th>
                  <th className="th">Jml Siswa</th>
                  <th className="th">Ruang</th>
                  <th className="th">
                    <button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('homeroom')}>
                      Wali Kelas <SortIcon column="homeroom" />
                    </button>
                  </th>
                  <th className="th text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagination.slice(filtered).map((c) => {
                  const hr = homeroomOf(c)
                  return (
                    <tr key={c.id} className="hover:bg-slate-50/60">
                      <td className="td font-semibold text-brand-700">{c.name}</td>
                      <td className="td">{c.grade_level}</td>
                      <td className="td">{c.parallel}</td>
                      <td className="td">{c.academic_year?.code ?? '—'}</td>
                      <td className="td">{c.student_count}</td>
                      <td className="td">{c.room?.name ?? '—'}</td>
                      <td className="td">
                        {hr ? (
                          canManage ? (
                            <button
                              type="button"
                              onClick={() => setHomeroomFor(c)}
                              className="inline-flex items-center gap-1 text-brand-700 underline decoration-dotted underline-offset-2 hover:text-brand-800"
                              title="Klik untuk mengganti wali kelas"
                            >
                              <UserCog className="h-3.5 w-3.5" /> {hr.teacher_name}
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-slate-700">
                              <UserCog className="h-3.5 w-3.5 text-slate-400" /> {hr.teacher_name}
                            </span>
                          )
                        ) : canManage ? (
                          <button
                            type="button"
                            onClick={() => setHomeroomFor(c)}
                            className="text-xs font-medium text-amber-700 underline decoration-dotted underline-offset-2"
                          >
                            Belum ditetapkan — klik untuk mengatur
                          </button>
                        ) : (
                          <span className="text-slate-400">Belum ditetapkan</span>
                        )}
                      </td>
                      <td className="td">
                        <div className="flex flex-wrap justify-end gap-1">
                          {canManage && (
                            <button
                              type="button"
                              className="btn-secondary !px-2 !py-1 text-xs"
                              onClick={() => setRoomFor(c)}
                              title="Atur ruang rombel"
                            >
                              <Building2 className="h-3.5 w-3.5" /> Ruang
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn-secondary !px-2 !py-1 text-xs"
                            onClick={() => setMembersFor(c)}
                          >
                            <Users className="h-3.5 w-3.5" /> Anggota Rombel
                          </button>
                          <button
                            type="button"
                            className="btn-secondary !px-2 !py-1 text-xs"
                            onClick={() => setAssignmentsFor(c)}
                          >
                            <BookOpen className="h-3.5 w-3.5" /> Pembelajaran
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <Pagination
            page={pagination.page}
            pageSize={pagination.pageSize}
            total={filtered.length}
            onPageChange={pagination.setPage}
            onPageSizeChange={pagination.setPageSize}
            itemLabel="rombel"
          />
        </div>
      )}

      {homeroomFor && (
        <HomeroomModal
          classroom={homeroomFor}
          semestersForClass={semesters.filter((s) => s.academic_year_id === homeroomFor.academic_year?.id)}
          defaultSemesterId={
            selectedSemester && homeroomFor.academic_year?.id === selectedAcademicYearId
              ? selectedSemester.id
              : semesters.find(
                  (s) => s.academic_year_id === homeroomFor.academic_year?.id && s.is_active,
                )?.id ?? ''
          }
          onClose={() => setHomeroomFor(null)}
          onSaved={async (teacherName) => {
            setHomeroomFor(null)
            setNotice(`Wali kelas ${homeroomFor.name} ditetapkan: ${teacherName}.`)
            await refreshAll()
          }}
        />
      )}

      {membersFor && (
        <MembersModal
          classroom={membersFor}
          canManage={canManage}
          onClose={() => setMembersFor(null)}
          onChanged={refreshAll}
        />
      )}

      {assignmentsFor && (
        <AssignmentsModal
          classroom={assignmentsFor}
          semestersForClass={semesters.filter(
            (s) => s.academic_year_id === assignmentsFor.academic_year?.id,
          )}
          defaultSemesterId={
            selectedSemester && assignmentsFor.academic_year?.id === selectedAcademicYearId
              ? selectedSemester.id
              : ''
          }
          onClose={() => setAssignmentsFor(null)}
        />
      )}

      {roomFor && (
        <RoomAssignModal
          classroom={roomFor}
          rooms={rooms}
          onClose={() => setRoomFor(null)}
          onSaved={async () => {
            setRoomFor(null)
            setNotice(`Ruang ${roomFor.name} diperbarui.`)
            await loadClassrooms()
          }}
        />
      )}
    </div>
  )
}

function RoomAssignModal({
  classroom,
  rooms,
  onClose,
  onSaved,
}: {
  classroom: Classroom
  rooms: RoomOption[]
  onClose: () => void
  onSaved: () => void | Promise<void>
}) {
  const [roomId, setRoomId] = useState(classroom.room?.id ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    setSaving(true)
    setError(null)
    const { error: err } = await supabase
      .from('classrooms')
      .update({ room_id: roomId || null })
      .eq('id', classroom.id)
    setSaving(false)
    if (err) setError(err.message)
    else await onSaved()
  }

  return (
    <Modal
      title={`Atur Ruang · ${classroom.name}`}
      description="Ruang dipakai untuk kelas dan dapat menjadi default ruang peserta LJO."
      onClose={onClose}
      size="md"
    >
      <div className="space-y-3">
        {error && <Alert tone="error">{error}</Alert>}
        <div>
          <label className="label" htmlFor="classroom-room">Ruang</label>
          <select
            id="classroom-room"
            className="input"
            value={roomId}
            onChange={(e) => setRoomId(e.target.value)}
          >
            <option value="">— Tanpa ruang —</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}{r.code ? ` · ${r.code}` : ''}
              </option>
            ))}
          </select>
          {rooms.length === 0 && (
            <p className="mt-1 text-xs text-amber-700">
              Belum ada data ruang. Tambahkan di menu Data Referensi → Ruang.
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2">
          <button className="btn-secondary" onClick={onClose}>Batal</button>
          <button className="btn-primary" onClick={() => void save()} disabled={saving}>
            {saving ? <Spinner /> : <Building2 className="h-4 w-4" />} Simpan
          </button>
        </div>
      </div>
    </Modal>
  )
}

/* ========================================================================== */
/* Modal ganti wali kelas                                                     */
/* ========================================================================== */

function HomeroomModal({
  classroom,
  semestersForClass,
  defaultSemesterId,
  onClose,
  onSaved,
}: {
  classroom: Classroom
  semestersForClass: SemesterOption[]
  defaultSemesterId: string
  onClose: () => void
  onSaved: (teacherName: string) => void | Promise<void>
}) {
  const [teachers, setTeachers] = useState<TeacherOption[]>([])
  const [query, setQuery] = useState('')
  const [semesterId, setSemesterId] = useState(defaultSemesterId || semestersForClass[0]?.id || '')
  const [selectedTeacherId, setSelectedTeacherId] = useState('')
  const [current, setCurrent] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      const [tRes, hRes] = await Promise.all([
        supabase
          .from('teachers')
          .select('id, full_name, nip, nuptk')
          .eq('is_active', true)
          .order('full_name')
          .limit(2000),
        semesterId
          ? supabase
              .from('teaching_assignments')
              .select('teacher:teachers(full_name)')
              .eq('classroom_id', classroom.id)
              .eq('semester_id', semesterId)
              .eq('is_homeroom', true)
              .maybeSingle()
          : Promise.resolve({ data: null, error: null }),
      ])
      if (cancelled) return
      if (tRes.error) setError(tRes.error.message)
      else setTeachers((tRes.data ?? []) as unknown as TeacherOption[])
      const row = hRes.data as unknown as { teacher: { full_name: string } | null } | null
      setCurrent(row?.teacher?.full_name ?? null)
      setLoading(false)
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [classroom.id, semesterId])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return teachers
    return teachers.filter(
      (t) =>
        t.full_name.toLowerCase().includes(q) ||
        (t.nip ?? '').includes(q) ||
        (t.nuptk ?? '').includes(q),
    )
  }, [teachers, query])

  const pagination = usePagination(filtered.length, 10)
  useEffect(() => {
    pagination.setPage(1)
  }, [query, pagination.setPage])

  async function save() {
    if (!semesterId) {
      setError('Pilih semester terlebih dahulu.')
      return
    }
    if (!selectedTeacherId) {
      setError('Pilih guru yang akan menjadi wali kelas.')
      return
    }
    setSaving(true)
    setError(null)
    const teacher = teachers.find((t) => t.id === selectedTeacherId)
    const { error: err } = await supabase.rpc('admin_set_homeroom', {
      p_classroom_id: classroom.id,
      p_semester_id: semesterId,
      p_teacher_id: selectedTeacherId,
    })
    setSaving(false)
    if (err) {
      setError(err.message)
      return
    }
    await onSaved(teacher?.full_name ?? 'Guru')
  }

  return (
    <Modal
      title={`Ganti Wali Kelas · ${classroom.name}`}
      description="Satu kelas hanya memiliki satu wali kelas per semester. Jika guru belum mengajar di kelas ini, sistem membuat penugasan Wali Kelas (JJM 0)."
      onClose={onClose}
      size="lg"
    >
      <div className="space-y-3">
        {error && <Alert tone="error">{error}</Alert>}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="homeroom-semester">Semester</label>
            <select
              id="homeroom-semester"
              className="input"
              value={semesterId}
              onChange={(e) => {
                setSemesterId(e.target.value)
                setSelectedTeacherId('')
              }}
            >
              {semestersForClass.length === 0 && <option value="">Belum ada semester</option>}
              {semestersForClass.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} · {s.name}
                </option>
              ))}
            </select>
            <p className="mt-1 text-xs text-slate-500">
              Wali kelas saat ini: <b>{current ?? 'Belum ditetapkan'}</b>
            </p>
          </div>
          <div>
            <label className="label" htmlFor="homeroom-search">Cari guru</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                id="homeroom-search"
                className="input pl-9"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="nama / NIP / NUPTK"
              />
            </div>
          </div>
        </div>

        <div className="max-h-[300px] overflow-auto rounded-lg border border-slate-200">
          <table className="min-w-full divide-y divide-slate-100">
            <thead className="sticky top-0 bg-slate-50">
              <tr>
                <th className="th w-8" />
                <th className="th">Nama Guru</th>
                <th className="th">NIP / NUPTK</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagination.slice(filtered).map((t) => (
                <tr
                  key={t.id}
                  className="cursor-pointer hover:bg-slate-50/60"
                  onClick={() => setSelectedTeacherId(t.id)}
                >
                  <td className="td">
                    <input
                      type="radio"
                      name="homeroom-teacher"
                      checked={selectedTeacherId === t.id}
                      onChange={() => setSelectedTeacherId(t.id)}
                    />
                  </td>
                  <td className="td">{t.full_name}</td>
                  <td className="td font-mono text-xs">{t.nip || t.nuptk || '—'}</td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td className="td text-slate-500" colSpan={3}>
                    Tidak ada guru yang cocok.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <Pagination
          page={pagination.page}
          pageSize={pagination.pageSize}
          total={filtered.length}
          onPageChange={pagination.setPage}
          onPageSizeChange={pagination.setPageSize}
          itemLabel="guru"
        />

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Batal
          </button>
          <button type="button" className="btn-primary" onClick={() => void save()} disabled={saving || loading}>
            {saving ? <Spinner /> : <UserCog className="h-4 w-4" />} Simpan Wali Kelas
          </button>
        </div>
      </div>
    </Modal>
  )
}

/* ========================================================================== */
/* Modal daftar anggota rombel                                                */
/* ========================================================================== */

function MembersModal({
  classroom,
  canManage,
  onClose,
  onChanged,
}: {
  classroom: Classroom
  canManage: boolean
  onClose: () => void
  onChanged: () => void | Promise<void>
}) {
  const [members, setMembers] = useState<Member[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [nisd, setNisd] = useState('')
  const [busy, setBusy] = useState(false)

  async function load(): Promise<Member[]> {
    setLoading(true)
    setError(null)
    try {
      const rows = await fetchAllRows<{
        id: string
        student: { id: string; full_name: string; nisd: string; nisn: string | null; status: string } | null
      }>('class_memberships', 'id, student:students(id,full_name,nisd,nisn,status)', {
        filter: (q) => q.eq('classroom_id', classroom.id).eq('is_active', true),
      })
      const mapped = rows
        .filter((r) => r.student)
        .map((r) => ({
          membership_id: r.id,
          student_id: r.student?.id ?? '',
          full_name: r.student?.full_name ?? '',
          nisd: r.student?.nisd ?? '',
          nisn: r.student?.nisn ?? null,
          status: r.student?.status ?? '',
        }))
        .sort((a, b) => a.full_name.localeCompare(b.full_name))
      setMembers(mapped)
      setLoading(false)
      return mapped
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setLoading(false)
      return []
    }
  }

  useEffect(() => {
    void load()
  }, [classroom.id])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return members
    return members.filter(
      (m) => m.full_name.toLowerCase().includes(q) || m.nisd.toLowerCase().includes(q),
    )
  }, [members, query])

  const pagination = usePagination(filtered.length, 15)
  useEffect(() => {
    pagination.setPage(1)
  }, [query, pagination.setPage])

  async function syncCount(rows: Member[]) {
    await supabase.from('classrooms').update({ student_count: rows.length }).eq('id', classroom.id)
  }

  async function addMember() {
    const value = nisd.trim()
    if (!value) return
    setBusy(true)
    setError(null)
    const { data: student, error: sErr } = await supabase
      .from('students')
      .select('id, full_name, nisd, status')
      .eq('nisd', value)
      .maybeSingle()
    if (sErr || !student) {
      setError(`Siswa dengan NIPD "${value}" tidak ditemukan.`)
      setBusy(false)
      return
    }
    const { data: existing } = await supabase
      .from('class_memberships')
      .select('id')
      .eq('student_id', student.id)
      .eq('classroom_id', classroom.id)
      .maybeSingle()
    if (existing) {
      setError('Siswa sudah menjadi anggota rombel ini.')
      setBusy(false)
      return
    }
    const { error: mErr } = await supabase.from('class_memberships').insert({
      school_id: classroom.academic_year?.school_id ?? null,
      student_id: student.id,
      classroom_id: classroom.id,
      academic_year_id: classroom.academic_year?.id ?? null,
      is_active: true,
    })
    if (mErr) {
      setError(mErr.message)
      setBusy(false)
      return
    }
    setNisd('')
    const rows = await load()
    await syncCount(rows)
    await onChanged()
    setBusy(false)
  }

  async function removeMember(m: Member) {
    if (!window.confirm(`Keluarkan ${m.full_name} dari ${classroom.name}?`)) return
    setBusy(true)
    setError(null)
    const { error: err } = await supabase
      .from('class_memberships')
      .delete()
      .eq('id', m.membership_id)
    if (err) setError(err.message)
    else {
      const rows = await load()
      await syncCount(rows)
      await onChanged()
    }
    setBusy(false)
  }

  return (
    <Modal
      title={`Anggota Rombel · ${classroom.name}`}
      description={`${classroom.student_count} siswa terdaftar · tahun ${classroom.academic_year?.code ?? '—'}`}
      onClose={onClose}
      size="xl"
    >
      <div className="space-y-3">
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              className="input pl-9"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari nama / NIPD…"
            />
          </div>
          {canManage && (
            <div className="flex gap-2">
              <input
                className="input w-40"
                value={nisd}
                onChange={(e) => setNisd(e.target.value)}
                placeholder="NIPD siswa"
              />
              <button type="button" className="btn-secondary" onClick={() => void addMember()} disabled={busy || !nisd.trim()}>
                <Users className="h-4 w-4" /> Tambah
              </button>
            </div>
          )}
        </div>

        {loading ? (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Spinner /> Memuat anggota…
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<GraduationCap className="h-5 w-5" />}
            title="Belum ada anggota"
            description="Impor Anggota Rombel atau tambahkan siswa lewat NIPD."
          />
        ) : (
          <>
            <div className="max-h-[360px] overflow-auto rounded-lg border border-slate-200">
              <table className="min-w-full divide-y divide-slate-100">
                <thead className="sticky top-0 bg-slate-50">
                  <tr>
                    <th className="th">Nama</th>
                    <th className="th">NIPD</th>
                    <th className="th">NISN</th>
                    <th className="th">Status</th>
                    {canManage && <th className="th text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagination.slice(filtered).map((m) => (
                    <tr key={m.membership_id} className="hover:bg-slate-50/60">
                      <td className="td">{m.full_name}</td>
                      <td className="td font-mono text-xs">{m.nisd}</td>
                      <td className="td font-mono text-xs">{m.nisn || '—'}</td>
                      <td className="td">{m.status}</td>
                      {canManage && (
                        <td className="td text-right">
                          <button
                            type="button"
                            className="text-xs text-red-600 hover:underline"
                            onClick={() => void removeMember(m)}
                            disabled={busy}
                          >
                            Keluarkan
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
              itemLabel="siswa"
            />
          </>
        )}
        <div className="flex justify-end">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Tutup
          </button>
        </div>
      </div>
    </Modal>
  )
}

/* ========================================================================== */
/* Modal daftar pembelajaran kelas                                            */
/* ========================================================================== */

function AssignmentsModal({
  classroom,
  semestersForClass,
  defaultSemesterId,
  onClose,
}: {
  classroom: Classroom
  semestersForClass: SemesterOption[]
  defaultSemesterId: string
  onClose: () => void
}) {
  const [rows, setRows] = useState<AssignmentRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [semesterFilter, setSemesterFilter] = useState<string>(defaultSemesterId || 'all')
  const [query, setQuery] = useState('')

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      const { data, error: err } = await supabase
        .from('teaching_assignments')
        .select(
          'id,jjm,is_homeroom,curriculum_status, subject:subjects(code,name), teacher:teachers(full_name,nuptk), semester:semesters(id,code,name)',
        )
        .eq('classroom_id', classroom.id)
        .limit(2000)
      if (cancelled) return
      if (err) setError(err.message)
      else setRows((data ?? []) as unknown as AssignmentRow[])
      setLoading(false)
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [classroom.id])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return rows.filter((r) => {
      if (semesterFilter !== 'all' && r.semester?.id !== semesterFilter) return false
      if (!q) return true
      return (
        (r.subject?.name ?? '').toLowerCase().includes(q) ||
        (r.subject?.code ?? '').toLowerCase().includes(q) ||
        (r.teacher?.full_name ?? '').toLowerCase().includes(q)
      )
    })
  }, [rows, semesterFilter, query])

  const pagination = usePagination(filtered.length, 10)
  useEffect(() => {
    pagination.setPage(1)
  }, [query, semesterFilter, pagination.setPage])

  return (
    <Modal
      title={`Pembelajaran · ${classroom.name}`}
      description={`Daftar penugasan rombel–mapel–guru. Tahun ${classroom.academic_year?.code ?? '—'}.`}
      onClose={onClose}
      size="xl"
    >
      <div className="space-y-3">
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              className="input pl-9"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari mapel / kode / guru…"
            />
          </div>
          <select
            className="input max-w-[220px]"
            value={semesterFilter}
            onChange={(e) => setSemesterFilter(e.target.value)}
            aria-label="Filter semester"
          >
            <option value="all">Semua semester</option>
            {semestersForClass.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} · {s.name}
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Spinner /> Memuat pembelajaran…
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<BookOpen className="h-5 w-5" />}
            title="Belum ada pembelajaran"
            description="Impor data pembelajaran atau tambahkan melalui menu Pembelajaran."
          />
        ) : (
          <>
            <div className="max-h-[360px] overflow-auto rounded-lg border border-slate-200">
              <table className="min-w-full divide-y divide-slate-100">
                <thead className="sticky top-0 bg-slate-50">
                  <tr>
                    <th className="th">Semester</th>
                    <th className="th">Mata Pelajaran</th>
                    <th className="th">Kode</th>
                    <th className="th">Guru</th>
                    <th className="th">JJM</th>
                    <th className="th">Wali</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagination.slice(filtered).map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/60">
                      <td className="td">{r.semester?.code ?? '—'}</td>
                      <td className="td">{r.subject?.name ?? '—'}</td>
                      <td className="td font-mono text-xs">{r.subject?.code ?? '—'}</td>
                      <td className="td">{r.teacher?.full_name ?? '—'}</td>
                      <td className="td">{r.jjm}</td>
                      <td className="td">
                        {r.is_homeroom ? <Badge tone="green">Wali Kelas</Badge> : <span className="text-slate-400">—</span>}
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
              itemLabel="pembelajaran"
            />
          </>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="inline-flex items-center gap-1.5 text-xs text-slate-500">
            <ClipboardList className="h-3.5 w-3.5" /> Perubahan pembelajaran dilakukan di menu
            Pembelajaran.
          </p>
          <div className="flex gap-2">
            <Link to="/pembelajaran" className="btn-secondary">
              Buka Menu Pembelajaran <ArrowRight className="h-4 w-4" />
            </Link>
            <button type="button" className="btn-secondary" onClick={onClose}>
              Tutup
            </button>
          </div>
        </div>
      </div>
    </Modal>
  )
}
