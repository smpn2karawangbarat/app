import { useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { PageHeader, Spinner, EmptyState, Alert } from '../components/ui'

interface Member {
  id: string
  full_name: string
  nisd: string
  status: string
  is_active: boolean
}
interface Classroom {
  id: string
  name: string
  grade_level: number
  parallel: string
  student_count: number
  academic_year: { id: string; code: string } | null
}

export default function RombelPage() {
  const [classrooms, setClassrooms] = useState<Classroom[]>([])
  const [loading, setLoading] = useState(true)
  const [listError, setListError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<Classroom | null>(null)
  const [members, setMembers] = useState<Member[]>([])
  const [membersLoading, setMembersLoading] = useState(false)
  const [memberError, setMemberError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      setListError(null)
      const { data, error: err } = await supabase
        .from('classrooms')
        .select('id, name, grade_level, parallel, student_count, academic_year:academic_years(id, code)')
        .order('name')
        .limit(2000)
      if (cancelled) return
      if (err) setListError(err.message)
      else setClassrooms((data ?? []) as unknown as Classroom[])
      setLoading(false)
    }
    void load()
    return () => { cancelled = true }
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
      const m = (data ?? []).map((r) => {
        const row = r as unknown as { id: string; is_active: boolean; student: { full_name: string; nisd: string; status: string } | null }
        return {
          id: row.id,
          full_name: row.student?.full_name ?? '-',
          nisd: row.student?.nisd ?? '-',
          status: row.student?.status ?? '-',
          is_active: row.is_active,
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

  return (
    <div className="space-y-4">
      <PageHeader title="Rombel & Anggota" description="Klik rombel untuk melihat anggota (baca-saja)." />
      {listError && <Alert tone="error">{listError}</Alert>}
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
          {membersLoading ? <Spinner /> : members.length === 0 ? (
            <EmptyState title="Belum ada anggota" description="Impor Anggota Rombel terlebih dahulu." />
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-slate-50 text-left">
                  <th className="px-3 py-2">Nama</th>
                  <th className="px-3 py-2">NIPD</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {members.map((m) => (
                  <tr key={m.id} className="border-b">
                    <td className="px-3 py-2">{m.full_name}</td>
                    <td className="px-3 py-2">{m.nisd}</td>
                    <td className="px-3 py-2">{m.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  )
}
