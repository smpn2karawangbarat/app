import { useEffect, useMemo, useState } from 'react'
import * as XLSX from 'xlsx'
import Papa from 'papaparse'
import {
  Search,
  Sparkles,
  UserCog,
  Users,
  Plus,
  Pencil,
  Trash2,
  Copy,
  Download,
  Upload,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { usePeriod } from '../context/PeriodContext'
import { PageHeader, Spinner, EmptyState, Alert, Badge } from '../components/ui'
import { Modal } from '../components/Modal'
import { Pagination, usePagination } from '../components/Pagination'

interface Ekskul {
  id: string
  name: string
  category: string
  description: string | null
  academic_year_id: string
  pembina_teacher_id: string | null
  pembina_name: string | null
  is_active: boolean
  member_count: number
}

interface Member {
  member_id: string
  student_id: string
  full_name: string
  nisd: string
  nisn: string | null
  rombel: string | null
  joined_at: string
  is_active: boolean
}

interface TeacherOption {
  id: string
  full_name: string
}

interface ImportMemberRow {
  name: string
  nisn: string
  nisd: string
}

const CATEGORIES = ['Olahraga', 'Seni', 'Akademik', 'Keagamaan', 'Kepramukaan', 'Lainnya']

function norm(v: unknown) {
  return String(v ?? '').replace(/\s+/g, ' ').trim()
}

function parseMemberMatrix(matrix: unknown[][]): ImportMemberRow[] {
  if (matrix.length === 0) return []
  const headerIndex = matrix.findIndex((row) =>
    row.some((c) => {
      const h = norm(c).toLowerCase()
      return h.includes('nisn') || h.includes('nipd') || h.includes('nama')
    }),
  )
  const header = (matrix[headerIndex >= 0 ? headerIndex : 0] ?? []).map((c) =>
    norm(c).toLowerCase(),
  )
  const find = (aliases: string[]) =>
    header.findIndex((h) => aliases.some((a) => h === a || h.includes(a)))
  const iName = find(['nama siswa', 'nama'])
  const iNisn = find(['nisn'])
  const iNisd = find(['nipd', 'nisd', 'nomor induk'])
  const start = (headerIndex >= 0 ? headerIndex : 0) + 1
  const rows: ImportMemberRow[] = []
  for (let r = start; r < matrix.length; r++) {
    const row = matrix[r] ?? []
    const name = iName >= 0 ? norm(row[iName]) : ''
    const nisn = iNisn >= 0 ? norm(row[iNisn]) : ''
    const nisd = iNisd >= 0 ? norm(row[iNisd]) : ''
    if (!name && !nisn && !nisd) continue
    if (!nisn && !nisd) continue
    rows.push({ name, nisn, nisd })
  }
  return rows
}

async function parseMemberFile(file: File): Promise<ImportMemberRow[]> {
  const name = file.name.toLowerCase()
  if (name.endsWith('.csv') || name.endsWith('.txt')) {
    const text = await file.text()
    const parsed = Papa.parse<string[]>(text, { header: false, skipEmptyLines: 'greedy' })
    return parseMemberMatrix((parsed.data ?? []) as unknown[][])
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
  return parseMemberMatrix(matrix)
}

function slugName(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'ekskul'
}

export default function EkskulPage() {
  const { context } = useAuth()
  const { academicYears, selectedAcademicYearId } = usePeriod()
  const roles = context?.roles?.length ? context.roles : context ? [context.primary_role] : []
  const isAdmin = roles.some((r) => ['superadmin', 'operator'].includes(r))
  const isStaff = roles.some((r) => ['superadmin', 'operator', 'kepala_sekolah'].includes(r))
  const myTeacherId = context?.teacher_id ?? null

  const [yearId, setYearId] = useState<string>(selectedAcademicYearId ?? '')
  const [rows, setRows] = useState<Ekskul[]>([])
  const [teachers, setTeachers] = useState<TeacherOption[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Ekskul | null>(null)
  const [form, setForm] = useState({
    name: '',
    category: 'Lainnya',
    pembina_teacher_id: '',
    description: '',
    is_active: true,
  })
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [membersFor, setMembersFor] = useState<Ekskul | null>(null)

  useEffect(() => {
    setYearId(selectedAcademicYearId ?? '')
  }, [selectedAcademicYearId])

  async function load() {
    setLoading(true)
    setError(null)
    const [eRes, tRes] = await Promise.all([
      supabase.rpc('ekskul_overview', { p_academic_year_id: yearId || null }),
      supabase
        .from('teachers')
        .select('id,full_name')
        .eq('is_active', true)
        .order('full_name')
        .limit(2000),
    ])
    if (eRes.error) setError(eRes.error.message)
    else setRows((eRes.data ?? []) as unknown as Ekskul[])
    if (tRes.error) setError(tRes.error.message)
    else setTeachers((tRes.data ?? []) as unknown as TeacherOption[])
    setLoading(false)
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [yearId])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return rows
    return rows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        (r.pembina_name ?? '').toLowerCase().includes(q),
    )
  }, [rows, query])

  const pagination = usePagination(filtered.length, 15)
  useEffect(() => {
    pagination.setPage(1)
  }, [query, pagination.setPage])

  function canManageMembers(e: Ekskul) {
    return isAdmin || (myTeacherId !== null && e.pembina_teacher_id === myTeacherId)
  }

  function openCreate() {
    setEditing(null)
    setForm({
      name: '',
      category: 'Lainnya',
      pembina_teacher_id: '',
      description: '',
      is_active: true,
    })
    setFormError(null)
    setFormOpen(true)
  }

  function openEdit(e: Ekskul) {
    setEditing(e)
    setForm({
      name: e.name,
      category: e.category,
      pembina_teacher_id: e.pembina_teacher_id ?? '',
      description: e.description ?? '',
      is_active: e.is_active,
    })
    setFormError(null)
    setFormOpen(true)
  }

  async function save() {
    setSaving(true)
    setFormError(null)
    const { error: err } = await supabase.rpc('ekskul_save', {
      p_id: editing?.id ?? null,
      p_name: form.name,
      p_category: form.category,
      p_pembina_teacher_id: form.pembina_teacher_id || null,
      p_description: form.description,
      p_academic_year_id: yearId || selectedAcademicYearId || null,
      p_is_active: form.is_active,
    })
    setSaving(false)
    if (err) {
      setFormError(err.message)
      return
    }
    setFormOpen(false)
    setNotice(editing ? 'Data ekskul diperbarui.' : 'Ekskul baru ditambahkan.')
    await load()
  }

  async function remove(e: Ekskul) {
    if (!window.confirm(`Hapus ekskul ${e.name} beserta anggotanya?`)) return
    const { error: err } = await supabase.rpc('ekskul_delete', { p_id: e.id })
    if (err) setError(err.message)
    else {
      setNotice(`Ekskul ${e.name} dihapus.`)
      await load()
    }
  }

  return (
    <div>
      <PageHeader
        title="Ekstrakurikuler"
        description="Data ekskul, pembina, dan anggota. Admin/Operator mengelola ekskul; Pembina Ekskul dapat mengelola anggota ekskulnya."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              className="input max-w-[200px]"
              value={yearId}
              onChange={(e) => setYearId(e.target.value)}
              aria-label="Tahun pelajaran"
            >
              <option value="">Semua tahun</option>
              {academicYears.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.code}
                </option>
              ))}
            </select>
            {isAdmin && (
              <button className="btn-primary" onClick={openCreate}>
                <Plus className="h-4 w-4" /> Tambah Ekskul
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
          placeholder="Cari ekskul / pembina…"
        />
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Spinner /> Memuat ekskul…
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Sparkles className="h-5 w-5" />}
          title="Belum ada ekskul"
          description="Tambahkan ekskul dan tentukan pembina."
        />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100">
              <thead className="bg-slate-50">
                <tr>
                  <th className="th">Nama Ekskul</th>
                  <th className="th">Kategori</th>
                  <th className="th">Pembina</th>
                  <th className="th">Jml Anggota</th>
                  <th className="th">Status</th>
                  <th className="th text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagination.slice(filtered).map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50/60">
                    <td className="td font-semibold text-brand-700">{e.name}</td>
                    <td className="td">{e.category}</td>
                    <td className="td">
                      <span className="inline-flex items-center gap-1">
                        <UserCog className="h-3.5 w-3.5 text-slate-400" />
                        {e.pembina_name ?? 'Belum ditetapkan'}
                      </span>
                    </td>
                    <td className="td">{e.member_count}</td>
                    <td className="td">
                      {e.is_active ? <Badge tone="green">Aktif</Badge> : <Badge tone="red">Nonaktif</Badge>}
                    </td>
                    <td className="td">
                      <div className="flex flex-wrap justify-end gap-1">
                        {(isStaff || canManageMembers(e)) && (
                          <button
                            type="button"
                            className="btn-secondary !px-2 !py-1 text-xs"
                            onClick={() => setMembersFor(e)}
                          >
                            <Users className="h-3.5 w-3.5" /> Anggota
                          </button>
                        )}
                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              className="btn-secondary !px-2 !py-1 text-xs"
                              onClick={() => openEdit(e)}
                              title="Edit ekskul"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              className="btn-secondary !px-2 !py-1 text-xs text-red-600"
                              onClick={() => void remove(e)}
                              title="Hapus ekskul"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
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
            itemLabel="ekskul"
          />
        </div>
      )}

      {formOpen && (
        <Modal
          title={editing ? `Edit Ekskul · ${editing.name}` : 'Tambah Ekskul'}
          description="Tentukan nama, kategori, pembina, dan tahun pelajaran."
          onClose={() => setFormOpen(false)}
          size="lg"
        >
          <div className="space-y-3">
            {formError && <Alert tone="error">{formError}</Alert>}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="ekskul-name">Nama Ekskul</label>
                <input
                  id="ekskul-name"
                  className="input"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="contoh: Basket"
                  required
                />
              </div>
              <div>
                <label className="label" htmlFor="ekskul-category">Kategori</label>
                <select
                  id="ekskul-category"
                  className="input"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="label" htmlFor="ekskul-pembina">Pembina</label>
              <select
                id="ekskul-pembina"
                className="input"
                value={form.pembina_teacher_id}
                onChange={(e) => setForm({ ...form, pembina_teacher_id: e.target.value })}
              >
                <option value="">— Belum ditetapkan —</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>{t.full_name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="ekskul-desc">Deskripsi (opsional)</label>
              <textarea
                id="ekskul-desc"
                className="input min-h-[70px]"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-600">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
              />
              Aktif
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" className="btn-secondary" onClick={() => setFormOpen(false)}>
                Batal
              </button>
              <button type="button" className="btn-primary" onClick={() => void save()} disabled={saving || !form.name.trim()}>
                {saving ? <Spinner /> : <Sparkles className="h-4 w-4" />} Simpan
              </button>
            </div>
          </div>
        </Modal>
      )}

      {membersFor && (
        <MembersModal
          ekskul={membersFor}
          canManage={canManageMembers(membersFor)}
          onClose={() => setMembersFor(null)}
          onChanged={load}
        />
      )}
    </div>
  )
}

/* ========================================================================== */
/* Modal anggota ekskul                                                       */
/* ========================================================================== */

function MembersModal({
  ekskul,
  canManage,
  onClose,
  onChanged,
}: {
  ekskul: Ekskul
  canManage: boolean
  onClose: () => void
  onChanged: () => void | Promise<void>
}) {
  const [members, setMembers] = useState<Member[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [identifier, setIdentifier] = useState('')
  const [busy, setBusy] = useState(false)
  const [showImport, setShowImport] = useState(false)
  const [importRows, setImportRows] = useState<ImportMemberRow[]>([])
  const [importFileName, setImportFileName] = useState('')
  const [importResult, setImportResult] = useState<{
    total: number
    created: number
    skipped: number
    errors: number
  } | null>(null)

  async function load(): Promise<Member[]> {
    setLoading(true)
    const { data, error: err } = await supabase.rpc('ekskul_members', { p_ekskul_id: ekskul.id })
    if (err) {
      setError(err.message)
      setLoading(false)
      return []
    }
    const list = (data ?? []) as unknown as Member[]
    setMembers(list)
    setLoading(false)
    return list
  }

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ekskul.id])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return members
    return members.filter(
      (m) =>
        m.full_name.toLowerCase().includes(q) ||
        (m.nisn ?? '').toLowerCase().includes(q) ||
        m.nisd.toLowerCase().includes(q),
    )
  }, [members, query])

  const pagination = usePagination(filtered.length, 15)
  useEffect(() => {
    pagination.setPage(1)
  }, [query, pagination.setPage])

  async function copyText(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      setNotice('Daftar anggota disalin ke clipboard.')
    } catch {
      setError('Gagal menyalin. Gunakan tombol Excel.')
    }
  }

  function exportRows() {
    return filtered.map((m, i) => [
      i + 1,
      m.full_name,
      m.nisn || m.nisd,
      ekskul.name,
      '',
    ])
  }

  function copyMembers() {
    const header = ['No', 'Nama Siswa', 'NISN', 'Rombel', 'Hapus']
    const lines = [header, ...exportRows()].map((r) => r.join('\t')).join('\n')
    void copyText(lines)
  }

  function downloadExcel() {
    const header = ['No', 'Nama Siswa', 'NISN', 'Rombel', 'Hapus']
    const ws = XLSX.utils.aoa_to_sheet([header, ...exportRows()])
    ws['!cols'] = [{ wch: 5 }, { wch: 38 }, { wch: 14 }, { wch: 18 }, { wch: 8 }]
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Anggota Ekskul')
    XLSX.writeFile(wb, `anggota-${slugName(ekskul.name)}.xlsx`)
  }

  async function addMember() {
    const value = identifier.trim()
    if (!value) return
    setBusy(true)
    setError(null)
    setNotice(null)
    const { data, error: err } = await supabase.rpc('ekskul_add_member', {
      p_ekskul_id: ekskul.id,
      p_identifier: value,
    })
    setBusy(false)
    if (err) {
      setError(err.message)
      return
    }
    const res = data as { full_name?: string; already_member?: boolean }
    setNotice(
      res.already_member
        ? `${res.full_name ?? 'Siswa'} sudah menjadi anggota.`
        : `${res.full_name ?? 'Siswa'} ditambahkan.`,
    )
    setIdentifier('')
    await load()
    await onChanged()
  }

  async function removeMember(m: Member) {
    if (!window.confirm(`Keluarkan ${m.full_name} dari ${ekskul.name}?`)) return
    setBusy(true)
    const { error: err } = await supabase.rpc('ekskul_remove_member', { p_member_id: m.member_id })
    setBusy(false)
    if (err) setError(err.message)
    else {
      setNotice(`${m.full_name} dikeluarkan.`)
      await load()
      await onChanged()
    }
  }

  async function clearMembers() {
    if (!window.confirm(`Hapus semua anggota ${ekskul.name}?`)) return
    setBusy(true)
    const { data, error: err } = await supabase.rpc('ekskul_clear_members', { p_ekskul_id: ekskul.id })
    setBusy(false)
    if (err) setError(err.message)
    else {
      const res = data as { deleted?: number }
      setNotice(`${res.deleted ?? 0} anggota dihapus.`)
      await load()
      await onChanged()
    }
  }

  async function onImportFile(file: File | null) {
    setImportRows([])
    setImportFileName(file?.name ?? '')
    setImportResult(null)
    setError(null)
    if (!file) return
    try {
      const rows = await parseMemberFile(file)
      if (rows.length === 0) {
        setError('Tidak ada baris anggota yang dapat dibaca.')
        return
      }
      setImportRows(rows)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  async function submitImport() {
    if (importRows.length === 0) return
    setBusy(true)
    setError(null)
    const { data, error: err } = await supabase.rpc('ekskul_import_members', {
      p_ekskul_id: ekskul.id,
      p_rows: importRows,
    })
    setBusy(false)
    if (err) {
      setError(err.message)
      return
    }
    const res = data as { total: number; created: number; skipped: number; errors: number }
    setImportResult(res)
    setShowImport(false)
    setImportRows([])
    await load()
    await onChanged()
  }

  return (
    <Modal
      title={`Anggota Ekskul · ${ekskul.name}`}
      description={`Pembina: ${ekskul.pembina_name ?? 'Belum ditetapkan'} · ${members.length} anggota`}
      onClose={onClose}
      size="xl"
    >
      <div className="space-y-3">
        {error && <Alert tone="error">{error}</Alert>}
        {notice && <Alert tone="success">{notice}</Alert>}
        {importResult && (
          <Alert tone="success" title="Import anggota selesai">
            {importResult.total} baris: {importResult.created} ditambahkan,{' '}
            {importResult.skipped} dilewati, {importResult.errors} gagal.
          </Alert>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              className="input pl-9"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari nama / NISN / NIPD…"
            />
          </div>
          <button type="button" className="btn-secondary" onClick={copyMembers} disabled={filtered.length === 0}>
            <Copy className="h-4 w-4" /> Copy
          </button>
          <button type="button" className="btn-secondary" onClick={downloadExcel} disabled={filtered.length === 0}>
            <Download className="h-4 w-4" /> Excel
          </button>
          {canManage && (
            <>
              <button type="button" className="btn-secondary" onClick={() => setShowImport(true)}>
                <Upload className="h-4 w-4" /> Import
              </button>
              <button
                type="button"
                className="btn-secondary text-red-600"
                onClick={() => void clearMembers()}
                disabled={busy || members.length === 0}
              >
                <Trash2 className="h-4 w-4" /> Hapus Semua
              </button>
            </>
          )}
        </div>

        {canManage && (
          <div className="flex flex-wrap gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
            <input
              className="input max-w-[220px]"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="NISN / NIPD siswa"
            />
            <button type="button" className="btn-primary" onClick={() => void addMember()} disabled={busy || !identifier.trim()}>
              <Plus className="h-4 w-4" /> Tambah Anggota
            </button>
          </div>
        )}

        {loading ? (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Spinner /> Memuat anggota…
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState icon={<Users className="h-5 w-5" />} title="Belum ada anggota" description="Tambah lewat NISN/NIPD atau import file." />
        ) : (
          <>
            <div className="max-h-[360px] overflow-auto rounded-lg border border-slate-200">
              <table className="min-w-full divide-y divide-slate-100">
                <thead className="sticky top-0 bg-slate-50">
                  <tr>
                    <th className="th w-10">No</th>
                    <th className="th">Nama Siswa</th>
                    <th className="th">NISN</th>
                    <th className="th">Kelas</th>
                    {canManage && <th className="th text-right">Hapus</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagination.slice(filtered).map((m, idx) => (
                    <tr key={m.member_id} className="hover:bg-slate-50/60">
                      <td className="td">{(pagination.page - 1) * pagination.pageSize + idx + 1}</td>
                      <td className="td font-medium text-slate-800">{m.full_name}</td>
                      <td className="td font-mono text-xs">{m.nisn || m.nisd}</td>
                      <td className="td">{m.rombel ?? '—'}</td>
                      {canManage && (
                        <td className="td text-right">
                          <button
                            type="button"
                            className="text-xs text-red-600 hover:underline"
                            onClick={() => void removeMember(m)}
                            disabled={busy}
                          >
                            Hapus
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
              itemLabel="anggota"
            />
            <p className="text-[11px] text-slate-400">
              Format Copy/Excel mengikuti e-Rapor: kolom <b>Rombel</b> berisi nama ekskul.
            </p>
          </>
        )}

        <div className="flex justify-end">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Tutup
          </button>
        </div>
      </div>

      {showImport && (
        <Modal
          title={`Import Anggota · ${ekskul.name}`}
          description="Format: Nama Siswa, NISN, NIPD (salah satu identitas wajib). File XLSX/CSV hasil Copy/Excel juga dapat dipakai."
          onClose={() => setShowImport(false)}
          size="lg"
        >
          <div className="space-y-3">
            <input
              type="file"
              accept=".xlsx,.xls,.csv,.txt"
              className="input"
              onChange={(e) => void onImportFile(e.target.files?.[0] ?? null)}
            />
            {importFileName && (
              <p className="text-xs text-slate-500">{importFileName} · {importRows.length} baris terbaca</p>
            )}
            {importRows.length > 0 && (
              <div className="max-h-52 overflow-auto rounded-lg border border-slate-200">
                <table className="min-w-full text-xs">
                  <thead className="sticky top-0 bg-slate-50">
                    <tr>
                      <th className="th">Nama</th>
                      <th className="th">NISN</th>
                      <th className="th">NIPD</th>
                    </tr>
                  </thead>
                  <tbody>
                    {importRows.slice(0, 50).map((r, i) => (
                      <tr key={i} className="border-t border-slate-100">
                        <td className="td">{r.name || '—'}</td>
                        <td className="td font-mono">{r.nisn || '—'}</td>
                        <td className="td font-mono">{r.nisd || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setShowImport(false)}>
                Batal
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={() => void submitImport()}
                disabled={busy || importRows.length === 0}
              >
                {busy ? <Spinner /> : <Upload className="h-4 w-4" />} Import {importRows.length || ''} Anggota
              </button>
            </div>
          </div>
        </Modal>
      )}
    </Modal>
  )
}
