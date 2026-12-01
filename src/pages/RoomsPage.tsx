import { useEffect, useMemo, useState } from 'react'
import { Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { usePeriod } from '../context/PeriodContext'
import { fetchAllRows } from '../lib/fetch-all'
import { PageHeader, Spinner, Alert, EmptyState, Badge } from '../components/ui'
import { Modal } from '../components/Modal'
import { Pagination, usePagination } from '../components/Pagination'
import { TableExportToolbar } from '../components/TableExportToolbar'

interface RoomRow {
  id: string
  name: string
  code: string | null
  capacity: number
  location: string | null
  is_active: boolean
}

const emptyForm = { name: '', code: '', capacity: 0, location: '', is_active: true }

export default function RoomsPage() {
  const { context } = useAuth()
  const { school, selectedAcademicYear, selectedSemester } = usePeriod()
  const roles = context?.roles?.length ? context.roles : context ? [context.primary_role] : []
  const canManage = roles.some((r) => ['superadmin', 'operator'].includes(r))

  const [rows, setRows] = useState<RoomRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<RoomRow | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [busy, setBusy] = useState(false)

  async function load() {
    setLoading(true)
    setError(null)
    try {
      const data = await fetchAllRows<RoomRow>(
        'rooms',
        'id,name,code,capacity,location,is_active',
        { orderBy: { column: 'name' } },
      )
      setRows(data)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return rows
    return rows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        (r.code ?? '').toLowerCase().includes(q) ||
        (r.location ?? '').toLowerCase().includes(q),
    )
  }, [rows, query])

  const pagination = usePagination(filtered.length, 25)
  useEffect(() => {
    pagination.setPage(1)
  }, [query, pagination.setPage])

  function openCreate() {
    setEditing(null)
    setForm(emptyForm)
    setError(null)
    setShowForm(true)
  }
  function openEdit(r: RoomRow) {
    setEditing(r)
    setForm({
      name: r.name,
      code: r.code ?? '',
      capacity: r.capacity,
      location: r.location ?? '',
      is_active: r.is_active,
    })
    setError(null)
    setShowForm(true)
  }

  async function save() {
    setBusy(true)
    setError(null)
    try {
      if (!form.name.trim()) throw new Error('Nama ruang wajib diisi.')
      const payload = {
        school_id: context?.school_id,
        name: form.name.trim(),
        code: form.code.trim() || null,
        capacity: Number(form.capacity) || 0,
        location: form.location.trim() || null,
        is_active: form.is_active,
      }
      if (editing) {
        const { error: err } = await supabase.from('rooms').update(payload).eq('id', editing.id)
        if (err) throw new Error(err.message)
        setNotice(`Ruang ${payload.name} diperbarui.`)
      } else {
        const { error: err } = await supabase.from('rooms').insert(payload)
        if (err) throw new Error(err.message)
        setNotice(`Ruang ${payload.name} ditambahkan.`)
      }
      setShowForm(false)
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  async function remove(r: RoomRow) {
    if (!window.confirm(`Hapus ruang ${r.name}? Rombel yang memakai ruang ini akan menjadi tanpa ruang.`)) return
    const { error: err } = await supabase.from('rooms').delete().eq('id', r.id)
    if (err) setError(err.message)
    else {
      setNotice(`Ruang ${r.name} dihapus.`)
      await load()
    }
  }

  const exportRows = filtered.map((r, i) => [
    i + 1,
    r.name,
    r.code ?? '—',
    r.capacity,
    r.location ?? '—',
    r.is_active ? 'Aktif' : 'Nonaktif',
  ])

  return (
    <div>
      <PageHeader
        title="Data Ruang"
        description="Ruang kelas/ujian. Rombel dapat ditautkan ke ruang; peserta LJO dapat memakai ruang ujian."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <TableExportToolbar
              title="Data Ruang"
              subtitle={`${school?.name ?? ''} · ${selectedAcademicYear?.code ?? ''} ${
                selectedSemester?.name ?? ''
              }`}
              columns={['No', 'Nama Ruang', 'Kode', 'Kapasitas', 'Lokasi', 'Status']}
              rows={exportRows}
              disabled={filtered.length === 0}
            />
            {canManage && (
              <button className="btn-primary" onClick={openCreate}>
                <Plus className="h-4 w-4" /> Tambah Ruang
              </button>
            )}
          </div>
        }
      />

      <div className="mb-4 space-y-2">
        {notice && <Alert tone="success">{notice}</Alert>}
        {error && <Alert tone="error" title="Gagal">{error}</Alert>}
      </div>

      <div className="mb-3 relative max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
        <input
          className="input pl-9"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Cari ruang / kode / lokasi…"
        />
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Spinner /> Memuat ruang…
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState title="Belum ada ruang" description="Tambahkan ruang untuk kelas/ujian." />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100">
              <thead className="bg-slate-50">
                <tr>
                  <th className="th">No</th>
                  <th className="th">Nama Ruang</th>
                  <th className="th">Kode</th>
                  <th className="th">Kapasitas</th>
                  <th className="th">Lokasi</th>
                  <th className="th">Status</th>
                  {canManage && <th className="th text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagination.slice(filtered).map((r, idx) => (
                  <tr key={r.id} className="hover:bg-slate-50/60">
                    <td className="td text-slate-500">{(pagination.page - 1) * pagination.pageSize + idx + 1}</td>
                    <td className="td font-medium text-slate-800">{r.name}</td>
                    <td className="td font-mono text-xs">{r.code || '—'}</td>
                    <td className="td">{r.capacity}</td>
                    <td className="td">{r.location || '—'}</td>
                    <td className="td">{r.is_active ? <Badge tone="green">Aktif</Badge> : <Badge tone="red">Nonaktif</Badge>}</td>
                    {canManage && (
                      <td className="td text-right">
                        <button className="btn-secondary !px-2 !py-1 text-xs" onClick={() => openEdit(r)} title="Edit">
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button className="btn-secondary ml-1 !px-2 !py-1 text-xs text-red-600" onClick={() => void remove(r)} title="Hapus">
                          <Trash2 className="h-3.5 w-3.5" />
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
            itemLabel="ruang"
          />
        </div>
      )}

      {showForm && (
        <Modal
          title={editing ? `Edit Ruang · ${editing.name}` : 'Tambah Ruang'}
          description="Nama ruang wajib; kode/lokasi opsional."
          onClose={() => setShowForm(false)}
          size="md"
        >
          <div className="space-y-3">
            <div>
              <label className="label" htmlFor="room-name">Nama Ruang</label>
              <input id="room-name" className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="contoh: Ruang Kelas 7.A / Lab IPA" required />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="room-code">Kode</label>
                <input id="room-code" className="input" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="R-7A" />
              </div>
              <div>
                <label className="label" htmlFor="room-capacity">Kapasitas</label>
                <input id="room-capacity" type="number" className="input" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: Number(e.target.value) })} min={0} />
              </div>
            </div>
            <div>
              <label className="label" htmlFor="room-location">Lokasi</label>
              <input id="room-location" className="input" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="Gedung / lantai" />
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-600">
              <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} /> Aktif
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <button className="btn-secondary" onClick={() => setShowForm(false)}>Batal</button>
              <button className="btn-primary" onClick={() => void save()} disabled={busy || !form.name.trim()}>
                {busy ? <Spinner /> : <Plus className="h-4 w-4" />} Simpan
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
