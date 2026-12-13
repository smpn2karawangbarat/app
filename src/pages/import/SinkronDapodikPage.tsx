import { useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  Upload,
  FileJson,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  RefreshCw,
  ArrowRight,
  History,
  GitCompare,
  Info,
  FileCode2,
} from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import {
  parseSyncFile,
  chunkRows,
  toRpcRows,
  type ParsedSyncPackage,
  type SyncStudentRow,
  type SyncIssue,
} from '../../lib/sync-package'
import {
  PageHeader,
  Alert,
  Badge,
  Spinner,
} from '../../components/ui'

type Step = 'upload' | 'preview' | 'applying' | 'done'

interface PreviewResult {
  ok: boolean
  total: number
  insert: number
  update: number
  unchanged: number
  conflict: number
  invalid: number
  rows_with_cat2_diff: number
  issues: Array<{ row: number; code: string; message?: string }>
  dry_run: boolean
}

interface ApplyResult {
  ok: boolean
  error?: string
  run_id: string
  rows: number
  inserted: number
  updated: number
  unchanged: number
  absent: number
  errors: number
  issues: Array<{ row: number; code: string; message: string }>
  finalized: boolean
}

interface ChunkProgress {
  current: number
  total: number
  inserted: number
  updated: number
  unchanged: number
  errors: number
}

export default function SinkronDapodikPage() {
  const { context } = useAuth()
  const [step, setStep] = useState<Step>('upload')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  
  const [parsed, setParsed] = useState<ParsedSyncPackage | null>(null)
  const [previewResult, setPreviewResult] = useState<PreviewResult | null>(null)
  const [applyResult, setApplyResult] = useState<ApplyResult | null>(null)
  const [chunkProgress, setChunkProgress] = useState<ChunkProgress | null>(null)

  async function handleFile(file: File | undefined) {
    if (!file) return
    setBusy(true)
    setError(null)
    setParsed(null)
    setPreviewResult(null)
    setApplyResult(null)
    
    try {
      const pkg = await parseSyncFile(file)
      setParsed(pkg)
      
      if (pkg.issues.some((i) => i.severity === 'error')) {
        setError('Paket memiliki galat validasi. Perbaiki berkas dan unggah ulang.')
        setBusy(false)
        return
      }
      
      // Jalankan preview otomatis
      await runPreview(pkg)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }

  async function runPreview(pkg: ParsedSyncPackage) {
    setBusy(true)
    setError(null)
    
    try {
      const rows = toRpcRows(pkg.rows)
      const { data, error: rpcError } = await supabase.rpc('dapodik_sync_preview', {
        p_rows: rows,
        p_meta: {
          file_name: pkg.fileName,
          file_hash: pkg.fileHash,
        },
      })
      
      if (rpcError) throw rpcError
      if (!data || !data.ok) throw new Error(data?.error || 'Preview gagal')
      
      setPreviewResult(data as PreviewResult)
      setStep('preview')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  async function applySync() {
    if (!parsed || !previewResult) return
    
    setBusy(true)
    setError(null)
    setChunkProgress({ current: 0, total: 0, inserted: 0, updated: 0, unchanged: 0, errors: 0 })
    setStep('applying')
    
    try {
      const chunks = chunkRows(parsed.rows, 400)
      let runId: string | null = null
      let totalInserted = 0
      let totalUpdated = 0
      let totalUnchanged = 0
      let totalErrors = 0
      const allIssues: Array<{ row: number; code: string; message: string }> = []
      
      for (let i = 0; i < chunks.length; i++) {
        const chunk = chunks[i]
        const rows = toRpcRows(chunk)
        const isLast = i === chunks.length - 1
        
        setChunkProgress({
          current: i + 1,
          total: chunks.length,
          inserted: totalInserted,
          updated: totalUpdated,
          unchanged: totalUnchanged,
          errors: totalErrors,
        })
        
        const { data, error: rpcError } = (await supabase.rpc('dapodik_sync_apply', {
          p_rows: rows,
          p_meta: {
            run_id: runId,
            file_name: parsed.fileName,
            file_hash: parsed.fileHash,
            finalize: isLast,
          },
        })) as { data: ApplyResult | null; error: { message?: string } | null }
        
        if (rpcError) throw rpcError
        if (!data || !data.ok) throw new Error(data?.error || `Chunk ${i + 1} gagal`)
        
        if (!runId) runId = data.run_id
        totalInserted += data.inserted || 0
        totalUpdated += data.updated || 0
        totalUnchanged += data.unchanged || 0
        totalErrors += data.errors || 0
        
        if (data.issues && Array.isArray(data.issues)) {
          allIssues.push(...data.issues)
        }
      }
      
      setApplyResult({
        ok: true,
        run_id: runId!,
        rows: parsed.rows.length,
        inserted: totalInserted,
        updated: totalUpdated,
        unchanged: totalUnchanged,
        absent: 0,
        errors: totalErrors,
        issues: allIssues,
        finalized: true,
      })
      setStep('done')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setStep('preview')
    } finally {
      setBusy(false)
      setChunkProgress(null)
    }
  }

  function reset() {
    setStep('upload')
    setParsed(null)
    setPreviewResult(null)
    setApplyResult(null)
    setError(null)
    setChunkProgress(null)
  }

  const errorIssues = useMemo(
    () => parsed?.issues.filter((i) => i.severity === 'error') ?? [],
    [parsed],
  )
  const warningIssues = useMemo(
    () => parsed?.issues.filter((i) => i.severity === 'warning') ?? [],
    [parsed],
  )

  return (
    <div className="container mx-auto p-4 max-w-6xl">
      <PageHeader
        title="Sinkron Dapodik"
        description="Sinkronisasi Data Peserta Didik dari paket Dapodik (Opsi A, Sinkron v1)"
      />

      <div className="mb-6 flex items-center gap-3">
        <Link to="/import/riwayat" className="btn-secondary px-3 py-1.5 text-xs">
          <History className="w-4 h-4 mr-2" />
          Riwayat Sinkron
        </Link>
        <Link to="/import/pembanding" className="btn-secondary px-3 py-1.5 text-xs">
          <GitCompare className="w-4 h-4 mr-2" />
          Halaman Pembanding
        </Link>
      </div>

      <div className="mb-6">
        <Alert tone="info">
          <Info className="w-5 h-5" />
          <div>
            <div className="font-semibold mb-1">Sinkron v1: Data Peserta Didik saja</div>
            <div className="text-sm space-y-1">
              <p>• Paket harus berformat JSON/CSV hasil export dari sinkron.php (paket v2.0)</p>
              <p>• Kolom terlarang (NIK, email, tinggi/berat badan) akan menolak paket</p>
              <p>• Kategori 1 (nama, NIPD, NISN, TTL, JK, agama) terkunci; hanya dapat diubah via Dapodik</p>
              <p>• Kategori 2 (alamat, telepon, nama/pekerjaan ortu) disimpan dua nilai (Dapodik vs SIM) untuk dibandingkan</p>
              <p>• Sinkronisasi bersifat idempoten: unggah ulang berkas yang sama tidak menggandakan data</p>
            </div>
          </div>
        </Alert>
      </div>

      {error && (
        <div className="mb-6">
          <Alert tone="error">
            <XCircle className="w-5 h-5" />
            <div>
              <div className="font-semibold">Galat</div>
              <div className="text-sm mt-1">{error}</div>
            </div>
          </Alert>
        </div>
      )}

      {/* Step 1: Upload */}
      {step === 'upload' && (
        <div className="card card-pad p-8">
          <div className="text-center">
            <div className="mb-6">
              <Upload className="w-16 h-16 mx-auto text-brand-500 mb-4" />
              <h3 className="text-xl font-semibold mb-2">Unggah Paket Sinkron Dapodik</h3>
              <p className="text-gray-600 dark:text-gray-400">
                Pilih berkas JSON atau CSV hasil export sinkron.php (paket v2.0)
              </p>
            </div>

            <div className="max-w-md mx-auto">
              <input
                type="file"
                accept=".json,.csv"
                onChange={(e) => handleFile(e.target.files?.[0])}
                disabled={busy}
                className="block w-full text-sm text-gray-900 dark:text-gray-100 border border-gray-300 dark:border-gray-600 rounded-lg cursor-pointer bg-gray-50 dark:bg-gray-800 focus:outline-none file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-brand-50 dark:file:bg-brand-900 file:text-brand-700 dark:file:text-brand-200 hover:file:bg-brand-100 dark:hover:file:bg-brand-800"
              />
              
              {busy && (
                <div className="mt-4 flex items-center justify-center gap-2 text-gray-600 dark:text-gray-400">
                  <Spinner className="w-4 h-4" />
                  <span>Memproses paket...</span>
                </div>
              )}
            </div>

            <div className="mt-8 flex justify-center gap-4 text-sm text-gray-500 dark:text-gray-500">
              <div className="flex items-center gap-2">
                <FileJson className="w-5 h-5" />
                <span>JSON</span>
              </div>
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5" />
                <span>CSV</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Step 2: Preview */}
      {step === 'preview' && parsed && previewResult && (
        <div className="space-y-6">
          <div className="card card-pad p-6">
            <div className="flex items-start justify-between mb-4">
              <div>
                <h3 className="text-lg font-semibold mb-1">Pratinjau Sinkronisasi</h3>
                <p className="text-sm text-gray-600 dark:text-gray-400">
                  {parsed.fileName} ({parsed.format.toUpperCase()}, v{parsed.version})
                </p>
              </div>
              <Badge tone="blue">Dry-run</Badge>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
              <div className="bg-green-50 dark:bg-green-900/20 p-4 rounded-lg">
                <div className="text-2xl font-bold text-green-700 dark:text-green-400">
                  {previewResult.insert}
                </div>
                <div className="text-sm text-green-600 dark:text-green-500">Siswa Baru</div>
              </div>
              
              <div className="bg-blue-50 dark:bg-blue-900/20 p-4 rounded-lg">
                <div className="text-2xl font-bold text-blue-700 dark:text-blue-400">
                  {previewResult.update}
                </div>
                <div className="text-sm text-blue-600 dark:text-blue-500">Diperbarui</div>
              </div>
              
              <div className="bg-gray-50 dark:bg-gray-800 p-4 rounded-lg">
                <div className="text-2xl font-bold text-gray-700 dark:text-gray-400">
                  {previewResult.unchanged}
                </div>
                <div className="text-sm text-gray-600 dark:text-gray-500">Tanpa Perubahan</div>
              </div>
              
              <div className="bg-yellow-50 dark:bg-yellow-900/20 p-4 rounded-lg">
                <div className="text-2xl font-bold text-yellow-700 dark:text-yellow-400">
                  {previewResult.rows_with_cat2_diff}
                </div>
                <div className="text-sm text-yellow-600 dark:text-yellow-500">Selisih Kategori 2</div>
              </div>
            </div>

            {previewResult.conflict > 0 && (
              <div className="mb-4">
                <Alert tone="warning">
                  <AlertTriangle className="w-5 h-5" />
                  <div>
                    <div className="font-semibold">
                      {previewResult.conflict} konflik terdeteksi
                    </div>
                    <div className="text-sm mt-1">
                      Baris dengan konflik akan dilewati saat sinkronisasi. Periksa daftar isu di bawah.
                    </div>
                  </div>
                </Alert>
              </div>
            )}

            {previewResult.invalid > 0 && (
              <div className="mb-4">
                <Alert tone="error">
                  <XCircle className="w-5 h-5" />
                  <div>
                    <div className="font-semibold">
                      {previewResult.invalid} baris tidak valid
                    </div>
                    <div className="text-sm mt-1">
                      Baris tanpa peserta_didik_id/NIPD/nama akan dilewati.
                    </div>
                  </div>
                </Alert>
              </div>
            )}

            {warningIssues.length > 0 && (
              <div className="mb-4">
                <h4 className="text-sm font-semibold mb-2 flex items-center gap-2 text-yellow-700 dark:text-yellow-400">
                  <AlertTriangle className="w-4 h-4" />
                  Peringatan Parser ({warningIssues.length})
                </h4>
                <div className="space-y-1 text-sm">
                  {warningIssues.slice(0, 5).map((iss, idx) => (
                    <div key={idx} className="text-gray-700 dark:text-gray-300">
                      {iss.row > 0 && `Baris ${iss.row}: `}
                      {iss.message}
                    </div>
                  ))}
                  {warningIssues.length > 5 && (
                    <div className="text-gray-500 dark:text-gray-500">
                      ... dan {warningIssues.length - 5} peringatan lainnya
                    </div>
                  )}
                </div>
              </div>
            )}

            {previewResult.issues.length > 0 && (
              <div className="mb-4">
                <h4 className="text-sm font-semibold mb-2 flex items-center gap-2 text-red-700 dark:text-red-400">
                  <XCircle className="w-4 h-4" />
                  Isu Preview ({previewResult.issues.length})
                </h4>
                <div className="space-y-1 text-sm max-h-40 overflow-y-auto">
                  {previewResult.issues.slice(0, 10).map((iss, idx) => (
                    <div key={idx} className="text-gray-700 dark:text-gray-300">
                      Baris {iss.row}: {iss.code}
                      {iss.message && ` — ${iss.message}`}
                    </div>
                  ))}
                  {previewResult.issues.length > 10 && (
                    <div className="text-gray-500 dark:text-gray-500">
                      ... dan {previewResult.issues.length - 10} isu lainnya
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="bg-blue-50 dark:bg-blue-900/20 p-4 rounded-lg">
              <div className="flex items-start gap-3">
                <Info className="w-5 h-5 text-blue-600 dark:text-blue-400 flex-shrink-0 mt-0.5" />
                <div className="text-sm text-blue-800 dark:text-blue-200 space-y-1">
                  <p className="font-semibold">Konfirmasi Sinkronisasi</p>
                  <p>
                    Total {previewResult.total} baris akan diproses.{' '}
                    {previewResult.insert} siswa baru, {previewResult.update} diperbarui, {previewResult.unchanged} tanpa perubahan.
                  </p>
                  {previewResult.rows_with_cat2_diff > 0 && (
                    <p>
                      {previewResult.rows_with_cat2_diff} siswa memiliki selisih Kategori 2 (alamat/telepon/data ortu).
                      Lihat Halaman Pembanding untuk rekonsiliasi.
                    </p>
                  )}
                  <p className="font-medium mt-2">
                    Akun siswa/guru tidak akan dibuat otomatis. Gunakan Generator Akun setelah sinkronisasi.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="flex justify-between">
            <button className="btn-secondary" onClick={reset} disabled={busy}>
              Batal
            </button>
            <button className="btn-primary" onClick={applySync} disabled={busy}>
              {busy ? (
                <>
                  <Spinner className="mr-2" />
                  Menerapkan...
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4 mr-2" />
                  Terapkan Sinkronisasi
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Step 3: Applying */}
      {step === 'applying' && chunkProgress && (
        <div className="card card-pad p-8">
          <div className="text-center">
            <Spinner className="w-8 h-8 mx-auto mb-4" />
            <h3 className="text-xl font-semibold mb-2">Menerapkan Sinkronisasi...</h3>
            <p className="text-gray-600 dark:text-gray-400 mb-6">
              Chunk {chunkProgress.current} dari {chunkProgress.total}
            </p>
            
            <div className="max-w-md mx-auto">
              <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-3 mb-4">
                <div
                  className="bg-brand-600 h-3 rounded-full transition-all duration-300"
                  style={{
                    width: `${(chunkProgress.current / chunkProgress.total) * 100}%`,
                  }}
                />
              </div>
              
              <div className="grid grid-cols-3 gap-4 text-sm">
                <div>
                  <div className="font-semibold text-green-700 dark:text-green-400">
                    {chunkProgress.inserted}
                  </div>
                  <div className="text-gray-600 dark:text-gray-400">Ditambah</div>
                </div>
                <div>
                  <div className="font-semibold text-blue-700 dark:text-blue-400">
                    {chunkProgress.updated}
                  </div>
                  <div className="text-gray-600 dark:text-gray-400">Diperbarui</div>
                </div>
                <div>
                  <div className="font-semibold text-gray-700 dark:text-gray-400">
                    {chunkProgress.unchanged}
                  </div>
                  <div className="text-gray-600 dark:text-gray-400">Sama</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Step 4: Done */}
      {step === 'done' && applyResult && (
        <div className="card card-pad p-8">
          <div className="text-center">
            <CheckCircle2 className="w-16 h-16 mx-auto text-green-600 dark:text-green-400 mb-4" />
            <h3 className="text-xl font-semibold mb-2">Sinkronisasi Selesai</h3>
            <p className="text-gray-600 dark:text-gray-400 mb-6">
              Data siswa berhasil disinkronkan dari paket Dapodik
            </p>

            <div className="max-w-2xl mx-auto mb-6">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="bg-gray-50 dark:bg-gray-800 p-4 rounded-lg">
                  <div className="text-2xl font-bold text-gray-700 dark:text-gray-300">
                    {applyResult.rows}
                  </div>
                  <div className="text-sm text-gray-600 dark:text-gray-400">Total Baris</div>
                </div>
                
                <div className="bg-green-50 dark:bg-green-900/20 p-4 rounded-lg">
                  <div className="text-2xl font-bold text-green-700 dark:text-green-400">
                    {applyResult.inserted}
                  </div>
                  <div className="text-sm text-green-600 dark:text-green-500">Ditambah</div>
                </div>
                
                <div className="bg-blue-50 dark:bg-blue-900/20 p-4 rounded-lg">
                  <div className="text-2xl font-bold text-blue-700 dark:text-blue-400">
                    {applyResult.updated}
                  </div>
                  <div className="text-sm text-blue-600 dark:text-blue-500">Diperbarui</div>
                </div>
                
                <div className="bg-gray-50 dark:bg-gray-800 p-4 rounded-lg">
                  <div className="text-2xl font-bold text-gray-700 dark:text-gray-400">
                    {applyResult.unchanged}
                  </div>
                  <div className="text-sm text-gray-600 dark:text-gray-500">Tanpa Perubahan</div>
                </div>
              </div>
            </div>

            {applyResult.errors > 0 && (
              <div className="mb-6">
                <Alert tone="warning">
                  <AlertTriangle className="w-5 h-5" />
                  <div>
                    <div className="font-semibold">
                      {applyResult.errors} baris dilewati
                    </div>
                    <div className="text-sm mt-2 max-h-40 overflow-y-auto">
                      {applyResult.issues.slice(0, 10).map((iss, idx) => (
                        <div key={idx} className="mb-1">
                          Baris {iss.row}: {iss.code}
                          {iss.message && ` — ${iss.message}`}
                        </div>
                      ))}
                      {applyResult.issues.length > 10 && (
                        <div className="text-gray-500 mt-2">
                          ... dan {applyResult.issues.length - 10} isu lainnya
                        </div>
                      )}
                    </div>
                  </div>
                </Alert>
              </div>
            )}

            <div className="bg-blue-50 dark:bg-blue-900/20 p-4 rounded-lg mb-6 text-left">
              <div className="flex items-start gap-3">
                <Info className="w-5 h-5 text-blue-600 dark:text-blue-400 flex-shrink-0 mt-0.5" />
                <div className="text-sm text-blue-800 dark:text-blue-200 space-y-2">
                  <p className="font-semibold">Langkah Berikutnya:</p>
                  <ul className="list-disc list-inside space-y-1 ml-2">
                    <li>Periksa <strong>Halaman Pembanding</strong> untuk rekonsiliasi selisih Kategori 2</li>
                    <li>Gunakan <strong>Generator Akun</strong> di halaman Pengguna untuk membuat akun siswa baru</li>
                    <li>Lihat <strong>Riwayat Sinkron</strong> untuk detail run_id: {applyResult.run_id.substring(0, 8)}...</li>
                  </ul>
                </div>
              </div>
            </div>

            <div className="flex justify-center gap-3">
              <Link to="/import/pembanding" className="btn-secondary">
                <GitCompare className="w-4 h-4 mr-2" />
                Halaman Pembanding
              </Link>
              <Link to="/sistem/pengguna" className="btn-secondary">
                Generator Akun
              </Link>
              <button className="btn-primary" onClick={reset}>
                <Upload className="w-4 h-4 mr-2" />
                Sinkron Paket Baru
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
