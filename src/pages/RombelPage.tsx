import { useEffect, useState } from 'react'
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
  academic_year: { code: string } | null
}

export default function RombelPage() {
  const [classrooms, setClassrooms] = useState<Classroom[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<Classroom | null>(null)
  const [members, setMembers] = useState<Member[]>([])
  const [membersLoading, setMembersLoading] = useState(false)

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      const { data, error: err } = await supabase
        .from('classrooms')
        .select('id, name, grade_level, parallel, student_count, academic_year:academic_years(code)')
        .order('name')
        .limit(2000)
      if (cancelled) return
      if (err) setError(err.message)
      else setClassrooms((data ?? []) as unknown as Classroom[])
      setLoading(false)
    }
    void load()
    return () => { cancelled = true }
  }, [])

  async function open(c: Classroom) {
    setSelected(c)
    setMembersLoading(true)
    const { data, error: err } = await supabase
      .from('class_memberships')
      .select('id, is_active, student:students(id, full_name, nisd, status)')
      .eq('classroom_id', c.id)
      .eq('is_active', true)
    if (err) { setError(err.message); setMembers([]) }
    else {
      const m = (data ?? []).map((r: any) => ({
        id: r.id,
        full_name: r.student?.full_name ?? '-',
        nisd: r.student?.nisd ?? '-',
        status: r.student?.status ?? '-',
        is_active: r.is_active,
      }))
      setMembers(m)
    }
    setMembersLoading(false)
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Rombel & Anggota" description="Klik rombel untuk melihat anggota (baca-saja)." />
      {error && <Alert tone="error">{error}</Alert>}
      {loading ? <Spinner /> : classrooms.length === 0 ? (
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
              {classrooms.map((c) => (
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
