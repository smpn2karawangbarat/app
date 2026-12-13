import { useEffect, useState, useMemo } from 'react'
import { GitCompare, Filter, X, Check, Clock, AlertTriangle, FileEdit, Search } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import {
  PageHeader,
  Alert,
  Badge,
  Spinner,
} from '../../components/ui'
import { TableExportToolbar } from '../../components/TableExportToolbar'

interface CompareRow {
  student_id: string
  student_name: string
  student_nisd: string
  classroom_name: string
  grade_level: number
  field_key: string
  field_label: string
  value_dapodik: string | null
  value_sim: string | null
  status: 'match' | 'diff' | 'acknowledged' | 'pending_dapodik'
  note: string | null
  resolved_at: string | null
  resolved_by_name: string | null
}

interface FilterState {
  grade: string
  status: string
  field: string
  search: string
}

const FIELD_OPTIONS = [
  { value: '', label: 'Semua Field' },
  { value: 'address', label: 'Alamat Siswa' },
  { value: 'previous_school', label: 'Sekolah Asal' },
  { value: 'child_order', label: 'Anak Ke-' },
  { value: 'phone_home', label: 'Telepon Rumah' },
  { value: 'phone_mobile', label: 'HP Siswa' },
  { value: 'father_name', label: 'Nama Ayah' },
  { value: 'father_occupation', label: 'Pekerjaan Ayah' },
  { value: 'mother_name', label: 'Nama Ibu' },
  { value: 'mother_occupation', label: 'Pekerjaan Ibu' },
  { value: 'guardian_name', label: 'Nama Wali' },
  { value: 'guardian_occupation', label: 'Pekerjaan Wali' },
]

const STATUS_OPTIONS = [
  { value: '', label: 'Semua Status' },
  { value: 'diff', label: 'Selisih' },
  { value: 'match', label: 'Match' },
  { value: 'acknowledged', label: 'Dikonfirmasi' },
  { value: 'pending_dapodik', label: 'Menunggu Dapodik' },
]

export default function DapodikComparePage() {
  const { context } = useAuth()
  const [rows, setRows] = useState<CompareRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  
  const [filter, setFilter] = useState<FilterState>({
    grade: '',
    status: 'diff',
    field: '',
    search: '',
  })

  async function loadData() {
    setLoading(true)
    setError(null)
    
    try {
      const { data, error: rpcError } = await supabase.rpc('dapodik_compare_rows', {
        p_grade_level: filter.grade ? parseInt(filter.grade) : null,
        p_status: filter.status || null,
        p_field: filter.field || null,
      })
      
      if (rpcError) throw rpcError
      setRows(data || [])
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [filter.grade, filter.status, filter.field])

  const filteredRows = useMemo(() => {
    if (!filter.search) return rows
    const q = filter.search.toLowerCase()
    return rows.filter(
      (r) =>
        r.student_name.toLowerCase().includes(q) ||
        r.student_nisd.includes(q) ||
        r.classroom_name?.toLowerCase().includes(q),
    )
  }, [rows, filter.search])

  async function resolve(studentId: string, fieldKey: string, action: string) {
    setBusy(true)
    setError(null)
    
    try {
      const { data, error: rpcError } = await supabase.rpc('dapodik_compare_resolve', {
        p_student_id: studentId,
        p_field_key: fieldKey,
        p_action: action,
      })
      
      if (rpcError) throw rpcError
      if (!data?.ok) throw new Error('Resolve gagal')
      
      await loadData()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const summary = useMemo(() => {
    const byStatus = {
      diff: rows.filter((r) => r.status === 'diff').length,
      match: rows.filter((r) => r.status === 'match').length,
      acknowledged: rows.filter((r) => r.status === 'acknowledged').length,
      pending_dapodik: rows.filter((r) => r.status === 'pending_dapodik').length,
    }
    
    const byField: Record<string, number> = {}
    rows.forEach((r) => {
      if (r.status === 'diff') {
        byField[r.field_label] = (byField[r.field_label] || 0) + 1
      }
    })
    
    return { byStatus, byField }
  }, [rows])

  function StatusBadge({ status }: { status: string }) {
    const variants: Record<string, { label: string; color: string }> = {
      match: { label: 'Match', color: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300' },
      diff: { label: 'Selisih', color: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300' },
      acknowledged: { label: 'Dikonfirmasi', color: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300' },
      pending_dapodik: { label: 'Menunggu Dapodik', color: 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300' },
    }
    const v = variants[status] || { label: status, color: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-300' }
    return (
      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${v.color}`}>
        {v.label}
      </span>
    )
  }

  return (
    <div className="container mx-auto p-4 max-w-7xl">
      <PageHeader
        title="Halaman Pembanding"
        description="Rekonsiliasi selisih Kategori 2 antara data Dapodik dan SIM"
      />

      {error && (
        <Alert tone="error">
          <AlertTriangle className="w-5 h-5" />
          <div>
            <div className="font-semibold">Galat</div>
            <div className="text-sm mt-1">{error}</div>
          </div>
        </Alert>
      )}

      {/* Ringkasan */}
      <div className="card card-pad p-6 mb-6">
        <h3 className="text-lg font-semibold mb-4">Ringkasan</h3>
        
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
          <div className="bg-yellow-50 dark:bg-yellow-900/20 p-4 rounded-lg">
            <div className="text-2xl font-bold text-yellow-700 dark:text-yellow-400">
              {summary.byStatus.diff}
            </div>
            <div className="text-sm text-yellow-600 dark:text-yellow-500">Selisih</div>
          </div>
          
          <div className="bg-green-50 dark:bg-green-900/20 p-4 rounded-lg">
            <div className="text-2xl font-bold text-green-700 dark:text-green-400">
              {summary.byStatus.match}
            </div>
            <div className="text-sm text-green-600 dark:text-green-500">Match</div>
          </div>
          
          <div className="bg-blue-50 dark:bg-blue-900/20 p-4 rounded-lg">
            <div className="text-2xl font-bold text-blue-700 dark:text-blue-400">
              {summary.byStatus.acknowledged}
            </div>
            <div className="text-sm text-blue-600 dark:text-blue-500">Dikonfirmasi</div>
          </div>
          
          <div className="bg-purple-50 dark:bg-purple-900/20 p-4 rounded-lg">
            <div className="text-2xl font-bold text-purple-700 dark:text-purple-400">
              {summary.byStatus.pending_dapodik}
            </div>
            <div className="text-sm text-purple-600 dark:text-purple-500">Menunggu Dapodik</div>
          </div>
        </div>

        {Object.keys(summary.byField).length > 0 && (
          <div>
            <h4 className="text-sm font-semibold mb-2 text-gray-700 dark:text-gray-300">
              Selisih per Field:
            </h4>
            <div className="flex flex-wrap gap-2">
              {Object.entries(summary.byField)
                .sort((a, b) => b[1] - a[1])
                .map(([field, count]) => (
                  <span
                    key={field}
                    className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300"
                  >
                    {field}: {count}
                  </span>
                ))}
            </div>
          </div>
        )}
      </div>

      {/* Filter */}
      <div className="card card-pad p-4 mb-6">
        <div className="flex items-center gap-2 mb-3">
          <Filter className="w-5 h-5 text-gray-500" />
          <h3 className="font-semibold">Filter</h3>
        </div>
        
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <label className="block text-sm font-medium mb-1 text-gray-700 dark:text-gray-300">
              Tingkat
            </label>
            <select
              value={filter.grade}
              onChange={(e) => setFilter({ ...filter, grade: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-brand-500 focus:border-transparent"
            >
              <option value="">Semua Tingkat</option>
              <option value="7">Kelas 7</option>
              <option value="8">Kelas 8</option>
              <option value="9">Kelas 9</option>
            </select>
          </div>
          
          <div>
            <label className="block text-sm font-medium mb-1 text-gray-700 dark:text-gray-300">
              Status
            </label>
            <select
              value={filter.status}
              onChange={(e) => setFilter({ ...filter, status: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-brand-500 focus:border-transparent"
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          
          <div>
            <label className="block text-sm font-medium mb-1 text-gray-700 dark:text-gray-300">
              Field
            </label>
            <select
              value={filter.field}
              onChange={(e) => setFilter({ ...filter, field: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-brand-500 focus:border-transparent"
            >
              {FIELD_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          
          <div>
            <label className="block text-sm font-medium mb-1 text-gray-700 dark:text-gray-300">
              Cari Siswa
            </label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                type="text"
                value={filter.search}
                onChange={(e) => setFilter({ ...filter, search: e.target.value })}
                placeholder="Nama / NIPD / Kelas"
                className="w-full pl-9 pr-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 placeholder-gray-400 dark:placeholder-gray-500 focus:ring-2 focus:ring-brand-500 focus:border-transparent"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Tabel */}
      <div className="card overflow-hidden">
        <div className="p-4 border-b border-gray-200 dark:border-gray-700 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-gray-700 dark:text-gray-300">
              Daftar Perbandingan Kategori 2
            </div>
            <div className="text-xs text-gray-500 dark:text-gray-400">
              {filteredRows.length} baris ditampilkan
            </div>
          </div>
          <TableExportToolbar
            title="Pembanding Dapodik vs SIM"
            subtitle={`Total ${filteredRows.length} baris`}
            columns={['Siswa', 'NIPD', 'Rombel', 'Field', 'Nilai Dapodik', 'Nilai SIM', 'Status', 'Catatan']}
            rows={filteredRows.map((r) => [
              r.student_name,
              r.student_nisd,
              r.classroom_name || '-',
              r.field_label,
              r.value_dapodik || '',
              r.value_sim || '',
              r.status,
              r.note || '',
            ])}
            disabled={loading || filteredRows.length === 0}
          />
        </div>

        {loading ? (
          <div className="p-8 text-center">
            <Spinner className="w-8 h-8 mx-auto mb-4" />
            <p className="text-gray-600 dark:text-gray-400">Memuat data...</p>
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="p-8 text-center text-gray-500 dark:text-gray-400">
            {filter.search || filter.grade || filter.field
              ? 'Tidak ada data sesuai filter'
              : 'Tidak ada selisih Kategori 2'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-gray-50 dark:bg-gray-800">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 dark:text-gray-300 uppercase tracking-wider">
                    Siswa
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 dark:text-gray-300 uppercase tracking-wider">
                    Field
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 dark:text-gray-300 uppercase tracking-wider">
                    Nilai Dapodik
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 dark:text-gray-300 uppercase tracking-wider">
                    Nilai SIM
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 dark:text-gray-300 uppercase tracking-wider">
                    Status
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-700 dark:text-gray-300 uppercase tracking-wider">
                    Aksi
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white dark:bg-gray-900 divide-y divide-gray-200 dark:divide-gray-700">
                {filteredRows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-gray-50 dark:hover:bg-gray-800">
                    <td className="px-4 py-3">
                      <div className="text-sm font-medium text-gray-900 dark:text-gray-100">
                        {row.student_name}
                      </div>
                      <div className="text-xs text-gray-500 dark:text-gray-400">
                        {row.student_nisd} • {row.classroom_name || 'Tanpa Rombel'}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-sm text-gray-900 dark:text-gray-100">
                        {row.field_label}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-sm text-gray-700 dark:text-gray-300 max-w-xs truncate">
                        {row.value_dapodik || <span className="text-gray-400 italic">kosong</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-sm text-gray-700 dark:text-gray-300 max-w-xs truncate">
                        {row.value_sim || <span className="text-gray-400 italic">kosong</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={row.status} />
                      {row.resolved_at && (
                        <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                          {row.resolved_by_name} • {new Date(row.resolved_at).toLocaleDateString('id-ID')}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {row.status === 'diff' && (
                        <div className="flex gap-1">
                          <button
                            onClick={() => resolve(row.student_id, row.field_key, 'copy_to_sim')}
                            disabled={busy}
                            title="Salin nilai Dapodik ke SIM"
                            className="p-1.5 text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-900/30 rounded disabled:opacity-50"
                          >
                            <FileEdit className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => resolve(row.student_id, row.field_key, 'acknowledge')}
                            disabled={busy}
                            title="Terima selisih (dikonfirmasi)"
                            className="p-1.5 text-green-600 hover:bg-green-50 dark:text-green-400 dark:hover:bg-green-900/30 rounded disabled:opacity-50"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => resolve(row.student_id, row.field_key, 'pending_dapodik')}
                            disabled={busy}
                            title="Tandai sudah diperbaiki di Dapodik (menunggu sinkron ulang)"
                            className="p-1.5 text-purple-600 hover:bg-purple-50 dark:text-purple-400 dark:hover:bg-purple-900/30 rounded disabled:opacity-50"
                          >
                            <Clock className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                      {row.note && (
                        <div className="text-xs text-gray-500 dark:text-gray-400 mt-1 italic">
                          {row.note}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="mt-6 text-sm text-gray-600 dark:text-gray-400">
        <p className="mb-2">
          <strong>Keterangan Aksi:</strong>
        </p>
        <ul className="list-disc list-inside space-y-1 ml-2">
          <li><FileEdit className="w-4 h-4 inline mr-1" /> <strong>Salin ke SIM:</strong> Menyalin nilai Dapodik ke SIM, status menjadi Match</li>
          <li><Check className="w-4 h-4 inline mr-1" /> <strong>Terima Selisih:</strong> Mengakui perbedaan sebagai valid, status Dikonfirmasi</li>
          <li><Clock className="w-4 h-4 inline mr-1" /> <strong>Menunggu Dapodik:</strong> Data sudah diperbaiki di Dapodik, menunggu sinkron ulang</li>
        </ul>
      </div>
    </div>
  )
}
