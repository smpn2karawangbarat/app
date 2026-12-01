import { useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { PageHeader, Spinner, EmptyState, Alert } from '../components/ui'

interface Student {
  id: string
  full_name: string
  nisd: string
  status: string
}

interface Classroom {
  id: string
  name: string
  grade_level: number
  parallel: string
  student_count: number
  academic_year: { id: string; code: string; school_id: string } | null
}

export default function RombelPage() {
  const [classrooms, setClassrooms] = useState<Classroom[]>([])
  const [loading, setLoading] = useState(true)
  const [listError, setListError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<Classroom | null>(null)
  const [members, setMembers] = useState<Student[]>([])
  const [membersLoading, setMembersLoading] = useState(false)
  const [memberError, setMemberError] = useState<string | null>(null)
  const [homerooms, setHomerooms] = useState<Record<string, string>>({})

  async function fetchHomerooms() {
    const { data } = await supabase
      .from('teaching_assignments')
      .select('classroom_id, teacher:teachers(full_name)')
      .eq('is_homeroom', true)
    const map: Record<string, string> = {}
    for (const row of (data ?? []) as any[]) {
      const name = row.teacher?.full_name
      if (row.classroom_id && name) map[row.classroom_id] = name
    }
    setHomerooms(map)
  }

  useEffect(() => {
    async function fetchClassrooms() {
      setLoading(true)
      setListError(null)
      const { data, error: err } = await supabase
        .from('classrooms')
        .select(`
          id,
          name,
          grade_level,
          parallel,
          student_count,
          academic_years(id, code, school_id)
        `)
        .order('name')
        .limit(2000)
      if (err) setListError(err.message)
      else setClassrooms((data ?? []) as unknown as Classroom[])
      await fetchHomerooms()
      setLoading(false)
    }
    void fetchClassrooms()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function open(c: Classroom) {
    setSelected(c)
    setMembersLoading(true)
    setMemberError(null)
    const { data, error: err } = await supabase
      .from('class_memberships')
      .select('id, is_active, student:students(id, full_name, nisd, status)')
      .eq('classroom_id', c.id)
      .eq('is_active', true)
    if (err) { setMemberError(err.message); setMembers([]) }
    else {
      const m = (data ?? []).map((r: any) => {
        const student = r.student
        return {
          id: student?.id ?? '',
          full_name: student?.full_name ?? '-',
          nisd: student?.nisd ?? '-',
          status: student?.status ?? '-',
        }
      })
      setMembers(m)
    }
    setMembersLoading(false)
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return classrooms
    return classrooms.filter((c) =>
      c.name.toLowerCase().includes(q) || String(c.grade_level).includes(q) || c.parallel.toLowerCase().includes(q),
    )
  }, [classrooms, query])

  const [showCreate, setShowCreate] = useState(false)
  const [newClass, setNewClass] = useState({ name: '', grade_level: 0, parallel: '', school_id: '' })

  const handleCreate = async () => {
    if (!newClass.name || !newClass.parallel || newClass.grade_level <= 0 || !newClass.school_id) {
      setListError('Semua field wajib diisi')
      return
    }
    const { error } = await supabase
      .from('classrooms')
      .insert({
        name: newClass.name,
        grade_level: newClass.grade_level,
        parallel: newClass.parallel,
        student_count: 0,
        class_type: 'Kelas',
        curriculum: 'Kurikulum SMP Merdeka',
        academic_year_id: newClass.school_id,
      })
    if (error) setListError(error.message)
    else {
      setShowCreate(false)
      setNewClass({ name: '', grade_level: 0, parallel: '', school_id: '' })
      async function refresh() {
        const { data, error: err } = await supabase
          .from('classrooms')
          .select(`
            id,
            name,
            grade_level,
            parallel,
            student_count,
            academic_years(id, code, school_id)
          `)
          .order('name')
          .limit(2000)
        if (!err) setClassrooms((data ?? []) as unknown as Classroom[])
      }
      void refresh()
    }
  }

  const handleUpdate = async (c: Classroom) => {
    const { error } = await supabase
      .from('classrooms')
      .update({ name: c.name, grade_level: c.grade_level, parallel: c.parallel, student_count: c.student_count })
      .eq('id', c.id)
    if (error) setListError(error.message)
    else setSelected(null)
  }

  const handleDelete = async (c: Classroom) => {
    const { error } = await supabase.from('classrooms').delete().eq('id', c.id)
    if (error) setListError(error.message)
    else setSelected(null)
  }

  const addMember = async (nisd: string) => {
    if (!selected) return
    const { data: student, error: sErr } = await supabase
      .from('students')
      .select('id, full_name, status')
      .eq('nisd', nisd)
      .single()
    if (sErr) { setMemberError('Siswa dengan NIPD ' + nisd + ' tidak ditemukan'); return }
    const { data: classroom, error: cErr } = await supabase
      .from('classrooms')
      .select('id')
      .eq('name', selected.name)
      .single()
    if (cErr) { setMemberError('Rombel tidak ditemukan'); return }
    const { data: existing } = await supabase
      .from('class_memberships')
      .select('id')
      .eq('student_id', student.id)
      .eq('classroom_id', classroom.id)
      .single()
    if (existing) {
      setMemberError('Siswa sudah menjadi anggota rombel ini')
      return
    }
    const { error: mErr } = await supabase
      .from('class_memberships')
      .insert({
        school_id: selected.academic_year?.school_id || null,
        student_id: student.id,
        classroom_id: classroom.id,
        academic_year_id: selected.academic_year?.id || null,
        is_active: true,
      })
    if (mErr) setMemberError(mErr.message)
    else {
      async function refresh() {
        const { data, error: err } = await supabase
          .from('classrooms')
          .select(`
            id,
            name,
            grade_level,
            parallel,
            student_count,
            academic_years(id, code, school_id)
          `)
          .order('name')
          .limit(2000)
        if (!err) setClassrooms((data ?? []) as unknown as Classroom[])
      }
      void refresh()
    }
  }

  const handleRemoveMember = async (m: Student) => {
    if (!selected) return
    const { error } = await supabase
      .from('class_memberships')
      .delete()
      .eq('student_id', m.id)
      .eq('classroom_id', selected.id)
    if (error) setMemberError(error.message)
    else {
      async function refresh() {
        const { data, error: err } = await supabase
          .from('classrooms')
          .select(`
            id,
            name,
            grade_level,
            parallel,
            student_count,
            academic_years(id, code, school_id)
          `)
          .order('name')
          .limit(2000)
        if (!err) setClassrooms((data ?? []) as unknown as Classroom[])
      }
      void refresh()
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Rombel & Anggota" description="Klik rombel untuk melihat anggota (baca-saja)." />
      {listError && <Alert tone="error">{listError}</Alert>}
      {memberError && <Alert tone="error">{memberError}</Alert>}
      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
        <input className="input pl-9" placeholder="Cari rombel..." value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {loading ? <Spinner /> : filtered.length === 0 ? (
        <EmptyState title="Belum ada rombel" description="Impor data rombel terlebih dahulu." />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-slate-50 text-left">
                <th className="px-3 py-2">Rombel</th>
                <th className="px-3 py-2">Tingkat</th>
                <th className="px-3 py-2">Paralel</th>
                <th className="px-3 py-2">TP</th>
                <th className="px-3 py-2">Jml Siswa</th>
                <th className="px-3 py-2">Wali Kelas</th>
                <th className="px-3 py-2 action-btn">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr key={c.id} className="border-b hover:bg-slate-50 cursor-pointer" onClick={() => void open(c)}>
                  <td className="px-3 py-2 font-medium text-brand-700">{c.name}</td>
                  <td className="px-3 py-2">{c.grade_level}</td>
                  <td className="px-3 py-2">{c.parallel}</td>
                  <td className="px-3 py-2">{c.academic_year?.code ?? '-'}</td>
                  <td className="px-3 py-2">{c.student_count}</td>
                  <td className="px-3 py-2">{homerooms[c.id] ?? '-'}</td>
                  <td className="px-3 py-2">
                    <button className="text-xs text-slate-600 underline" onClick={() => void open(c)}>Lihat</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {selected && (
        <div className="card card-pad space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">Anggota {selected.name}</h3>
            <button className="text-xs text-slate-500" onClick={() => setSelected(null)}>Tutup</button>
          </div>
          {memberError && <Alert tone="error">{memberError}</Alert>}
          <div className="flex gap-2">
            <div className="text-sm text-slate-500">
              Wali Kelas: {homerooms[selected.id] ?? 'Belum ditetapkan'}
            </div>
          </div>
          <div>
            {membersLoading ? <Spinner /> : members.length === 0 ? (
              <EmptyState title="Belum ada anggota" description="Impor Anggota Rombel terlebih dahulu." />
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-slate-50 text-left">
                    <th className="px-3 py-2">Nama</th>
                    <th className="px-3 py-2">NIPD</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {members.map((m) => (
                    <tr key={m.id} className="border-b">
                      <td className="px-3 py-2">{m.full_name}</td>
                      <td className="px-3 py-2">{m.nisd}</td>
                      <td className="px-3 py-2">{m.status}</td>
                      <td className="px-3 py-2">
                        <button className="text-xs text-brand-600 underline" onClick={() => handleRemoveMember(m)}>Keluar</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <div className="mt-3">
            <input className="input w-full" placeholder="NIPD siswa" defaultValue="" />
            <button className="btn btn-sm btn-primary mt-1" onClick={() => alert('Fitur penambahan anggota akan segera hadir')}>Tambah Anggota</button>
          </div>
          {showCreate && (
            <div className="mt-3">
              <input className="input" placeholder="Nama rombel" defaultValue={newClass.name} onChange={(e) => setNewClass(prev => ({ ...prev, name: e.target.value }))} />
              <input className="input" placeholder="Tingkat" type="number" defaultValue={String(newClass.grade_level)} onChange={(e) => setNewClass(prev => ({ ...prev, grade_level: Number(e.target.value) }))} />
              <input className="input" placeholder="Paralel" defaultValue={newClass.parallel} onChange={(e) => setNewClass(prev => ({ ...prev, parallel: e.target.value }))} />
              <input className="input" placeholder="School ID" defaultValue={newClass.school_id} onChange={(e) => setNewClass(prev => ({ ...prev, school_id: e.target.value }))} />
              <button className="btn btn-sm btn-primary mt-1" onClick={handleCreate}>Buat Rombel</button>
              <button className="btn btn-sm btn-ghost mt-1" onClick={() => setShowCreate(false)}>Batal</button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}