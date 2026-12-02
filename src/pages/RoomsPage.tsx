import { useEffect, useMemo, useState } from 'react'
import * as XLSX from 'xlsx'
import Papa from 'papaparse'
import { Download, FileSpreadsheet, Pencil, Plus, Search, Trash2, Upload } from 'lucide-react'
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

interface ImportRoomRow {
  code: string
  name: string
  capacity: number
  location: string
  is_active: boolean
}

const emptyForm = { name: '', code: '', capacity: 0, location: '', is_active: true }

function cellText(value: unknown) {
  return String(value ?? '').replace(/\s+/g, ' ').trim()
}

function parseRoomMatrix(matrix: unknown[][]): ImportRoomRow[] {
  if (matrix.length === 0) return []
  const headerIndex = matrix.findIndex((row) =>
    row.some((cell) => {
      const h = cellText(cell).toLowerCase()
      return h.includes('nama ruang') || h === 'nama' || h.includes('kode ruang')
    }),
  )
  const header = (matrix[headerIndex >= 0 ? headerIndex : 0] ?? []).map((cell) =>
    cellText(cell).toLowerCase(),
  )
  const find = (aliases: string[]) =>
    header.findIndex((h) => aliases.some((a) => h === a || h.includes(a)))
  const iCode = find(['kode ruang', 'kode'])
  const iName = find(['nama ruang', 'nama'])
  const iCapacity = find(['kapasitas', 'daya tampung'])
  const iLocation = find(['lokasi', 'gedung', 'bangunan'])
  const iStatus = find(['status', 'aktif'])
  const start = (headerIndex >= 0 ? headerIndex : 0) + 1
  const rows: ImportRoomRow[] = []
  for (let r = start; r < matrix.length; r++) {
    const row = matrix[r] ?? []
    const name = iName >= 0 ? cellText(row[iName]) : ''
    const code = iCode >= 0 ? cellText(row[iCode]) : ''
    if (!name && !code) continue
    const statusText = iStatus >= 0 ? cellText(row[iStatus]).toLowerCase() : ''
    rows.push({
      code,
      name,
      capacity: Math.max(0, Number((iCapacity >= 0 ? cellText(row[iCapacity]) : '').replace(/\D/g, '')) || 0),
      location: iLocation >= 0 ? cellText(row[iLocation]) : '',
      is_active: !(statusText.includes('non') || statusText.includes('tidak') || statusText === '0'),
    })
  }
  return rows
}

async function parseRoomFile(file: File): Promise<ImportRoomRow[]> {
  const name = file.name.toLowerCase()
  if (name.endsWith('.csv') || name.endsWith('.txt')) {
    const text = await file.text()
    const parsed = Papa.parse<string[]>(text, { header: false, skipEmptyLines: 'greedy' })
    return parseRoomMatrix((parsed.data ?? []) as unknown[][])
  }
  const buffer = await file.arrayBuffer()
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true })
  const sheet = wb.Sheets[wb.SheetNames[0]]
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: false,
    defval: '',
    blankrows: false,
  }) as unknown[][]
  return parseRoomMatrix(matrix)
}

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
  const [importOpen, setImportOpen] = useState(false)
  const [importRows, setImportRows] = useState<ImportRoomRow[]>([])
  const [importError, setImportError] = useState<string | null>(null)
  const [importBusy, setImportBusy] = useState(false)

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

  function downloadRoomTemplate() {
    const ws = XLSX.utils.aoa_to_sheet([
      ['Kode Ruang', 'Nama Ruang', 'Kapasitas', 'Lokasi', 'Status'],
      ['R.01', 'Ruang Kelas 01', 32, 'Gedung A', 'Aktif'],
      ['R.02', 'Ruang Kelas 02', 32, 'Gedung A', 'Aktif'],
    ])
    ws['!cols'] = [{ wch: 14 }, { wch: 28 }, { wch: 10 }, { wch: 18 }, { wch: 10 }]
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Ruang')
    XLSX.writeFile(wb, 'template-import-ruang.xlsx')
  }

  async function handleImportFile(file: File | null) {
    setImportError(null)
    if (!file) return
    try {
      const parsed = await parseRoomFile(file)
      if (parsed.length === 0) {
        setImportRows([])
        setImportError('Tidak ada baris ruang yang terbaca. Periksa header Kode Ruang/Nama Ruang.')
        return
      }
      setImportRows(parsed)
    } catch (e) {
      setImportRows([])
      setImportError(e instanceof Error ? e.message : String(e))
    }
  }

  async function runImport() {
    if (importRows.length === 0) return
    setImportBusy(true)
    setImportError(null)
    try {
      const existing = await fetchAllRows<RoomRow>(
        'rooms',
        'id,name,code,capacity,location,is_active',
      )
      const byCode = new Map(
        existing
          .filter((r) => Boolean(r.code))
          .map((r) => [(r.code ?? '').toLowerCase(), r]),
      )
      const byName = new Map(existing.map((r) => [r.name.toLowerCase(), r]))
      let created = 0
      let updated = 0
      const errors: string[] = []

      for (const [index, row] of importRows.entries()) {
        const name = row.name.trim()
        if (!name) {
          errors.push(`Baris ${index + 1}: Nama Ruang kosong`)
          continue
        }
        const match =
          (row.code ? byCode.get(row.code.toLowerCase()) : undefined) ??
          byName.get(name.toLowerCase())
        const payload = {
          school_id: context?.school_id,
          name,
          code: row.code.trim() || null,
          capacity: row.capacity,
          location: row.location.trim() || null,
          is_active: row.is_active,
        }
        if (match) {
          const { error: err } = await supabase
            .from('rooms')
            .update(payload)
            .eq('id', match.id)
          if (err) errors.push(`Baris ${index + 1}: ${err.message}`)
          else updated++
        } else {
          const { error: err } = await supabase.from('rooms').insert(payload)
          if (err) errors.push(`Baris ${index + 1}: ${err.message}`)
          else created++
        }
      }

      setNotice(
        `Impor ruang selesai: ${created} baru, ${updated} diperbarui${
          errors.length ? `, ${errors.length} gagal` : ''
        }.`,
      )
      if (errors.length) setImportError(errors.slice(0, 8).join('\n'))
      else {
        setImportOpen(false)
        setImportRows([])
      }
      await load()
    } catch (e) {
      setImportError(e instanceof Error ? e.message : String(e))
    } finally {
      setImportBusy(false)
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
              <>
                <button
                  className="btn-secondary"
                  onClick={() => {
                    setImportRows([])
                    setImportError(null)
                    setImportOpen(true)
                  }}
                >
                  <Upload className="h-4 w-4" /> Impor Ruang
                </button>
                <button className="btn-primary" onClick={openCreate}>
                  <Plus className="h-4 w-4" /> Tambah Ruang
                </button>
              </>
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
      {importOpen && (
        <Modal
          title="Impor Ruang"
          description="Unggah CSV/XLSX. Minimal kolom Kode Ruang dan Nama Ruang; kapasitas/lokasi/status opsional."
          onClose={() => setImportOpen(false)}
          size="lg"
        >
          <div className="space-y-3">
            {importError && (
              <Alert tone="error">
                <div className="whitespace-pre-line">{importError}</div>
              </Alert>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <label className="btn-secondary cursor-pointer">
                <FileSpreadsheet className="h-4 w-4" /> Pilih File CSV/XLSX
                <input
                  type="file"
                  accept=".csv,.txt,.xlsx,.xls"
                  className="hidden"
                  onChange={(e) => void handleImportFile(e.target.files?.[0] ?? null)}
                />
              </label>
              <button type="button" className="btn-secondary" onClick={downloadRoomTemplate}>
                <Download className="h-4 w-4" /> Unduh Template
              </button>
              <span className="text-xs text-slate-500">
                {importRows.length > 0
                  ? `${importRows.length} baris siap diimpor`
                  : 'Belum ada file dipilih'}
              </span>
            </div>

            <div className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
              Format yang didukung: <strong>Kode Ruang, Nama Ruang, Kapasitas, Lokasi, Status</strong>.
              File ekspor Dapodik dengan kolom <strong>Jenis Prasarana, Kode Ruang, Nama Ruang</strong>
              juga dapat dibaca (Jenis Prasarana diabaikan).
            </div>

            {importRows.length > 0 && (
              <div className="max-h-64 overflow-auto rounded-lg border border-slate-200">
                <table className="min-w-full divide-y divide-slate-100 text-xs">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="th">No</th>
                      <th className="th">Kode</th>
                      <th className="th">Nama Ruang</th>
                      <th className="th">Kapasitas</th>
                      <th className="th">Lokasi</th>
                      <th className="th">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {importRows.slice(0, 10).map((r, i) => (
                      <tr key={`${r.code}-${r.name}-${i}`}>
                        <td className="td text-slate-500">{i + 1}</td>
                        <td className="td font-mono">{r.code || '—'}</td>
                        <td className="td">{r.name || '—'}</td>
                        <td className="td">{r.capacity}</td>
                        <td className="td">{r.location || '—'}</td>
                        <td className="td">{r.is_active ? 'Aktif' : 'Nonaktif'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {importRows.length > 10 && (
                  <div className="px-3 py-2 text-[11px] text-slate-400">
                    Menampilkan 10 baris pertama dari {importRows.length} baris.
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button className="btn-secondary" onClick={() => setImportOpen(false)}>Batal</button>
              <button
                className="btn-primary"
                onClick={() => void runImport()}
                disabled={importBusy || importRows.length === 0}
              >
                {importBusy ? <Spinner /> : <Upload className="h-4 w-4" />} Impor
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
