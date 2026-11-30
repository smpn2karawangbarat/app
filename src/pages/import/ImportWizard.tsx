import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  School,
  CalendarDays,
  Users,
  GraduationCap,
  DoorOpen,
  UserPlus,
  BookOpen,
  ClipboardList,
  Upload,
  FileSpreadsheet,
  Download,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ArrowLeft,
  History,
  ListChecks,
  ShieldAlert,
  RefreshCw,
} from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import { ENTITIES, ENTITY_BY_KEY, autoMap, type EntityDef } from '../../lib/import-config'
import {
  parseFile,
  buildTable,
  buildMappedRows,
  findDuplicates,
  downloadTemplate,
  sha256Hex,
  type ParsedFile,
  type CellIssue,
} from '../../lib/import-parser'
import type { ImportEntity, ImportResult } from '../../lib/types'
import {
  PageHeader,
  Alert,
  Badge,
  Spinner,
  StatusBadge,
} from '../../components/ui'

const ENTITY_ICONS: Record<ImportEntity, typeof School> = {
  school: School,
  academic_period: CalendarDays,
  teacher: Users,
  student: GraduationCap,
  classroom: DoorOpen,
  class_membership: UserPlus,
  subject: BookOpen,
  teaching_assignment: ClipboardList,
}

const DUMMY_ROWS: Record<ImportEntity, Record<string, string>[]> = {
  school: [
    {
      NPSN: '00000099',
      'Nama Sekolah': 'SMP Dummy Import',
      'Jenjang Pendidikan': 'SMP',
      'Status Sekolah': 'Swasta',
      'Alamat Sekolah': 'Jalan Dummy No. 9',
      Kelurahan: 'Dummy',
      Kecamatan: 'Dummy',
      Kabupaten: 'Dummy',
      Provinsi: 'Jawa Barat',
      'Kode Pos': '40000',
      Telepon: '0267000009',
      Email: 'dummy@sekolah.local',
    },
  ],
  academic_period: [
    {
      'Tahun Pelajaran': '2027/2028',
      'Nama Tahun Pelajaran': 'Tahun Pelajaran 2027/2028',
      'Tanggal Mulai TP': '2027-07-01',
      'Tanggal Selesai TP': '2028-06-30',
      Semester: '20271',
      'Semester Ke': '1',
      'Nama Semester': 'Ganjil',
      'Tanggal Mulai Semester': '2027-07-01',
      'Tanggal Selesai Semester': '2027-12-31',
      Aktif: 'false',
    },
  ],
  teacher: [
    {
      Nama: 'Guru Dummy Import',
      NUPTK: '9999000011112222',
      NIP: '',
      JK: 'L',
      Kepegawaian: 'PPPK Paruh Waktu',
      'Jenis PTK': 'Guru Mata Pelajaran',
      Email: 'dummy.guru@sekolah.local',
    },
    {
      Nama: 'Guru Tanpa Nuptk Dummy',
      NUPTK: '',
      NIP: '',
      JK: 'P',
      Kepegawaian: 'GTY/PTY',
      'Jenis PTK': 'Guru Mata Pelajaran',
      Email: '',
    },
  ],
  student: [
    {
      Nama: 'Siswa Dummy Import Satu',
      NIPD: '2499000001',
      NISN: '',
      JK: 'L',
      'Tempat Lahir': 'Karawang',
      'Tanggal Lahir': '2012-02-03',
      Agama: 'Islam',
    },
    {
      Nama: 'Siswa Dummy Import Dua',
      NIPD: '2499000002',
      NISN: '',
      JK: 'P',
      'Tempat Lahir': 'Karawang',
      'Tanggal Lahir': '2012-04-05',
      Agama: 'Islam',
    },
  ],
  classroom: [
    {
      'Tahun Pelajaran': '2026/2027',
      Tingkat: '7',
      Paralel: 'Z',
      'Nama Rombel': '7.Z',
      'Jenis Rombel': 'Kelas',
      Kurikulum: 'Kurikulum SMP Merdeka',
      'Jml Siswa': '0',
    },
  ],
  class_membership: [
    {
      NIPD: '2499000001',
      'Nama Rombel': '7.Z',
      'Tahun Pelajaran': '2026/2027',
      Aktif: 'true',
    },
    {
      NIPD: '2499000002',
      'Nama Rombel': '7.Z',
      'Tahun Pelajaran': '2026/2027',
      Aktif: 'true',
    },
  ],
  subject: [
    {
      'Kode Matpel': '999999999',
      'Nama Matpel': 'Mapel Dummy Import',
      Kurikulum: 'Kurikulum SMP Merdeka',
    },
  ],
  teaching_assignment: [
    {
      Semester: '20261',
      'Nama Rombel': '7.Z',
      'Kode Matpel': '999999999',
      'Nama Matpel': 'Mapel Dummy Import',
      NUPTK: '9999000011112222',
      'Nama PTK': 'Guru Dummy Import',
      JK: 'L',
      Kepegawaian: 'PPPK Paruh Waktu',
      'PTK Induk': 'Induk',
      JJM: '4',
      'SK Mengajar': 'SK/DUMMY/001',
      'Tgl SK Mengajar': '2026-07-13',
      'Status di Kurikulum': 'Matpel Wajib',
    },
  ],
}

type Step = 1 | 2 | 3

export default function ImportWizard() {
  const { context } = useAuth()
  const [entityKey, setEntityKey] = useState<ImportEntity>('teacher')
  const entity = ENTITY_BY_KEY[entityKey]

  const [parsed, setParsed] = useState<ParsedFile | null>(null)
  const [sheetIdx, setSheetIdx] = useState(0)
  const [mapping, setMapping] = useState<Record<string, string>>({})
  const [step, setStep] = useState<Step>(1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<ImportResult | null>(null)
  const [isDummy, setIsDummy] = useState(false)

  useEffect(() => {
    setParsed(null)
    setMapping({})
    setSheetIdx(0)
    setResult(null)
    setError(null)
    setIsDummy(false)
  }, [entityKey])

  const table = parsed?.sheets[sheetIdx] ?? null

  const mapped = useMemo(() => {
    if (!table) return null
    return buildMappedRows(entity, table, mapping)
  }, [entity, table, mapping])

  const duplicateIssues = useMemo<CellIssue[]>(
    () => (mapped ? findDuplicates(entity.key, mapped.rows) : []),
    [entity.key, mapped],
  )

  const allIssues = useMemo<CellIssue[]>(
    () => [...(mapped?.issues ?? []), ...duplicateIssues],
    [mapped?.issues, duplicateIssues],
  )

  const errorCount = allIssues.filter((i) => i.severity === 'error').length
  const warningCount = allIssues.filter((i) => i.severity === 'warning').length
  const unmappedRequired = entity.fields.filter(
    (f) => f.required && !mapping[f.key],
  )

  const sourceRowCount = table?.rows.length ?? 0
  const parsedRowCount = mapped?.rows.length ?? 0

  async function handleFile(file: File | undefined) {
    if (!file) return
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      const next = await parseFile(file, entity)
      setParsed(next)
      setSheetIdx(0)
      setMapping(autoMap(entity, next.sheets[0].headers))
      setIsDummy(false)
      setStep(2)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  async function loadDummy() {
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      const headers = entity.fields.map((f) => f.aliases[0])
      const rows = DUMMY_ROWS[entity.key]
      const matrix = [headers, ...rows.map((r) => headers.map((h) => r[h] ?? ''))]
      const tableDummy = buildTable('DUMMY', matrix, entity)
      const content = JSON.stringify({ entity: entity.key, rows, at: Date.now() })
      const hash = await sha256Hex(new TextEncoder().encode(content).buffer)
      setParsed({
        fileName: `dummy-${entity.key}-${Date.now()}.xlsx`,
        fileHash: hash,
        sheets: [tableDummy],
        warnings: [
          'Data DUMMY untuk pengujian mekanisme import. Jangan gunakan sebagai data produksi.',
          'Baris dummy memakai sekolah/tahun/rombel demo yang sudah di-seed.',
        ],
        sensitiveHeaders: [],
      })
      setSheetIdx(0)
      setMapping(autoMap(entity, tableDummy.headers))
      setIsDummy(true)
      setStep(2)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  function changeSheet(idx: number) {
    setSheetIdx(idx)
    const s = parsed?.sheets[idx]
    if (s) setMapping(autoMap(entity, s.headers))
  }

  async function apply() {
    if (!parsed || !mapped || !table) return
    if (errorCount > 0 || unmappedRequired.length > 0) return
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      const { data, error: rpcError } = await supabase.rpc('import_apply', {
        p_entity: entity.key,
        p_rows: mapped.rows,
        p_meta: {
          file_name: parsed.fileName,
          file_hash: parsed.fileHash,
          strategy: 'upsert',
          school_id: context?.school_id ?? null,
        },
      })
      if (rpcError) {
        setError(rpcError.message)
      } else {
        setResult(data as ImportResult)
        setStep(3)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  function reset() {
    setParsed(null)
    setMapping({})
    setResult(null)
    setError(null)
    setStep(1)
    setIsDummy(false)
  }

  return (
    <div>
      <PageHeader
        title="Import Dapodik"
        description="Unggah XLSX/CSV, petakan kolom, validasi, lalu impor secara atomik. File yang sama tidak dapat diimpor dua kali."
        actions={
          <Link to="/import/riwayat" className="btn-secondary">
            <History className="h-4 w-4" /> Riwayat Import
          </Link>
        }
      />

      {/* Step indicator */}
      <ol className="mb-5 flex flex-wrap items-center gap-2 text-xs">
        {[
          { n: 1, label: 'Pilih entitas' },
          { n: 2, label: 'Unggah & petakan' },
          { n: 3, label: 'Hasil' },
        ].map((s, idx) => (
          <li key={s.n} className="flex items-center gap-2">
            <span
              className={`flex h-6 w-6 items-center justify-center rounded-full font-semibold ${
                step === s.n
                  ? 'bg-brand-600 text-white'
                  : step > s.n
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'bg-slate-200 text-slate-500'
              }`}
            >
              {step > s.n ? <CheckCircle2 className="h-3.5 w-3.5" /> : s.n}
            </span>
            <span className={step === s.n ? 'font-semibold text-slate-800' : 'text-slate-500'}>
              {s.label}
            </span>
            {idx < 2 && <span className="mx-1 h-px w-6 bg-slate-300" />}
          </li>
        ))}
      </ol>

      {error && (
        <div className="mb-4">
          <Alert tone="error" title="Terjadi kesalahan">
            {error}
          </Alert>
        </div>
      )}

      {step === 1 && (
        <div>
          <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-sm font-semibold text-slate-800">Pilih jenis data</h2>
            <p className="text-xs text-slate-500">Urutan disarankan mengikuti nomor.</p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {ENTITIES.slice()
              .sort((a, b) => a.order - b.order)
              .map((e) => {
                const Icon = ENTITY_ICONS[e.key]
                const active = entityKey === e.key
                return (
                  <button
                    key={e.key}
                    onClick={() => setEntityKey(e.key)}
                    className={`card card-pad text-left transition ${
                      active
                        ? 'border-brand-400 ring-2 ring-brand-100'
                        : 'hover:border-brand-200 hover:shadow'
                    }`}
                  >
                    <div className="flex items-start justify-between">
                      <div
                        className={`rounded-lg p-2 ${
                          active ? 'bg-brand-50 text-brand-700' : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                      <span className="text-[11px] font-semibold text-slate-400">#{e.order}</span>
                    </div>
                    <div className="mt-2 text-sm font-semibold text-slate-800">{e.label}</div>
                    <div className="mt-0.5 text-xs leading-snug text-slate-500">{e.description}</div>
                  </button>
                )
              })}
          </div>

          <div className="mt-5 card card-pad">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-800">
                  Mulai: {entity.label}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Unduh template, unggah file, atau muat data dummy untuk menguji mekanisme.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button className="btn-secondary" onClick={() => downloadTemplate(entity)}>
                  <Download className="h-4 w-4" /> Template XLSX
                </button>
                <button className="btn-secondary" onClick={() => void loadDummy()} disabled={busy}>
                  <Sparkles className="h-4 w-4" /> Muat Data Dummy
                </button>
                <label className="btn-primary cursor-pointer">
                  <Upload className="h-4 w-4" /> Pilih File
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv,text/csv"
                    className="hidden"
                    onChange={(e) => void handleFile(e.target.files?.[0])}
                  />
                </label>
              </div>
            </div>
            {busy && (
              <div className="mt-3 flex items-center gap-2 text-xs text-slate-500">
                <Spinner /> Memproses file…
              </div>
            )}
            <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">
              <div className="flex items-center gap-1.5 font-semibold text-slate-600">
                <ShieldAlert className="h-3.5 w-3.5" /> Kolom sensitif tidak diimpor
              </div>
              <p className="mt-1 leading-relaxed">
                NIK, KK, NPWP, rekening bank, nama ibu kandung, alamat detail, kontak pribadi,
                koordinat, dan data KIP/KPS tidak dipetakan serta tidak disimpan.
              </p>
            </div>
          </div>
        </div>
      )}

      {step === 2 && parsed && table && (
        <div className="space-y-4">
          <div className="card card-pad">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="h-5 w-5 text-brand-600" />
                <div>
                  <div className="text-sm font-semibold text-slate-800">{parsed.fileName}</div>
                  <div className="text-xs text-slate-500">
                    {sourceRowCount} baris sumber · {parsed.sheets.length} sheet · hash{' '}
                    <code className="rounded bg-slate-100 px-1">{parsed.fileHash.slice(0, 10)}…</code>
                  </div>
                </div>
              </div>
              <div className="flex gap-2">
                <button className="btn-ghost" onClick={reset}>
                  <ArrowLeft className="h-4 w-4" /> Ganti file
                </button>
              </div>
            </div>

            {parsed.warnings.length > 0 && (
              <div className="mt-3 space-y-2">
                {parsed.warnings.map((w, i) => (
                  <Alert key={i} tone="warning">
                    {w}
                  </Alert>
                ))}
              </div>
            )}

            {parsed.sheets.length > 1 && (
              <div className="mt-3 flex items-center gap-2 text-xs">
                <span className="font-semibold text-slate-600">Worksheet:</span>
                <select
                  className="input w-auto py-1"
                  value={sheetIdx}
                  onChange={(e) => changeSheet(Number(e.target.value))}
                >
                  {parsed.sheets.map((s, i) => (
                    <option key={`${s.sheetName}-${i}`} value={i}>
                      {s.sheetName} ({s.rows.length} baris)
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
            <div className="card card-pad lg:col-span-2">
              <h3 className="mb-1 text-sm font-semibold text-slate-800">Pemetaan kolom</h3>
              <p className="mb-3 text-xs text-slate-500">
                Wajib: {entity.fields.filter((f) => f.required).map((f) => f.label).join(', ')}
              </p>
              <div className="space-y-2">
                {entity.fields.map((f) => {
                  const value = mapping[f.key] ?? ''
                  const matched = Boolean(value)
                  return (
                    <div key={f.key}>
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-medium text-slate-700">
                          {f.label}
                          {f.required && <span className="ml-1 text-red-500">*</span>}
                        </label>
                        {f.required && !matched && (
                          <span className="text-[10px] font-semibold text-red-500">belum dipetakan</span>
                        )}
                      </div>
                      <select
                        className={`input mt-0.5 py-1.5 ${f.required && !matched ? 'border-red-300' : ''}`}
                        value={value}
                        onChange={(e) =>
                          setMapping((m) => ({ ...m, [f.key]: e.target.value }))
                        }
                      >
                        <option value="">— tidak diimpor —</option>
                        {table.headers.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                    </div>
                  )
                })}
              </div>
            </div>

            <div className="lg:col-span-3 space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <StatMini label="Baris sumber" value={sourceRowCount} />
                <StatMini label="Siap diproses" value={parsedRowCount} tone="green" />
                <StatMini label="Error" value={errorCount} tone={errorCount ? 'red' : 'slate'} />
                <StatMini label="Peringatan" value={warningCount} tone={warningCount ? 'amber' : 'slate'} />
              </div>

              <div className="card overflow-hidden">
                <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-2.5">
                  <ListChecks className="h-4 w-4 text-slate-500" />
                  <span className="text-sm font-semibold text-slate-800">Pratinjau</span>
                  <span className="text-xs text-slate-400">5 baris pertama</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-100 text-xs">
                    <thead className="bg-slate-50">
                      <tr>
                        <th className="th">#</th>
                        {table.headers.slice(0, 8).map((h) => (
                          <th key={h} className="th">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {table.rows.slice(0, 5).map((r, i) => (
                        <tr key={i}>
                          <td className="td text-slate-400">{i + 1}</td>
                          {table.headers.slice(0, 8).map((h) => (
                            <td key={h} className="td max-w-[180px] truncate" title={r[h]}>
                              {r[h] || '—'}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {table.headers.length > 8 && (
                  <div className="border-t border-slate-100 px-4 py-2 text-[11px] text-slate-400">
                    +{table.headers.length - 8} kolom lain tidak ditampilkan
                  </div>
                )}
              </div>
            </div>
          </div>

          {allIssues.length > 0 && (
            <div className="card overflow-hidden">
              <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-2.5">
                <AlertTriangle className="h-4 w-4 text-amber-500" />
                <span className="text-sm font-semibold text-slate-800">Laporan validasi</span>
                <Badge tone="red">{errorCount} error</Badge>
                <Badge tone="amber">{warningCount} peringatan</Badge>
              </div>
              <div className="max-h-64 overflow-auto">
                <table className="min-w-full divide-y divide-slate-100 text-xs">
                  <thead className="sticky top-0 bg-slate-50">
                    <tr>
                      <th className="th">Baris</th>
                      <th className="th">Tingkat</th>
                      <th className="th">Pesan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {allIssues.slice(0, 200).map((i, idx) => (
                      <tr key={idx}>
                        <td className="td">{i.row}</td>
                        <td className="td">
                          {i.severity === 'error' ? (
                            <Badge tone="red">Error</Badge>
                          ) : (
                            <Badge tone="amber">Peringatan</Badge>
                          )}
                        </td>
                        <td className="td whitespace-normal">{i.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {allIssues.length > 200 && (
                <div className="border-t border-slate-100 px-4 py-2 text-[11px] text-slate-400">
                  Menampilkan 200 dari {allIssues.length} catatan.
                </div>
              )}
            </div>
          )}

          <div className="card card-pad flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="text-xs text-slate-500">
              {isDummy && <Badge tone="violet">Data dummy</Badge>}{' '}
              {errorCount > 0
                ? 'Perbaiki error pada file sebelum mengimpor. Tidak ada data yang ditulis.'
                : unmappedRequired.length > 0
                  ? `Kolom wajib belum dipetakan: ${unmappedRequired.map((f) => f.label).join(', ')}`
                  : `${parsedRowCount} baris siap diimpor secara atomik.`}
            </div>
            <div className="flex gap-2">
              <button className="btn-secondary" onClick={reset} disabled={busy}>
                Batal
              </button>
              <button
                className="btn-primary"
                onClick={() => void apply()}
                disabled={busy || errorCount > 0 || unmappedRequired.length > 0 || parsedRowCount === 0}
              >
                {busy ? <Spinner /> : <Upload className="h-4 w-4" />}
                {busy ? 'Mengimpor…' : `Impor ${parsedRowCount} Baris`}
              </button>
            </div>
          </div>
        </div>
      )}

      {step === 3 && result && (
        <div className="space-y-4">
          {result.ok ? (
            <div className="card card-pad">
              <div className="flex items-start gap-3">
                <div className="rounded-full bg-emerald-100 p-2 text-emerald-600">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="text-lg font-semibold text-slate-900">Import selesai</h2>
                  <p className="text-sm text-slate-500">
                    {ENTITY_BY_KEY[result.entity ?? entity.key]?.label ?? entity.label} ·{' '}
                    <StatusBadge status={result.status ?? 'completed'} />
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
                    <StatMini label="Total" value={result.total ?? 0} />
                    <StatMini label="Baru" value={result.success ?? 0} tone="green" />
                    <StatMini label="Diperbarui" value={result.update ?? 0} tone="blue" />
                    <StatMini label="Dilewati" value={result.skip ?? 0} />
                    <StatMini label="Perlu review" value={result.review ?? 0} tone="amber" />
                  </div>
                </div>
              </div>

              {(result.issues?.length ?? 0) > 0 && (
                <div className="mt-4">
                  <Alert tone="warning" title="Catatan import">
                    <ul className="max-h-48 space-y-1 overflow-auto">
                      {result.issues!.slice(0, 100).map((i, idx) => (
                        <li key={idx}>
                          Baris {i.row ?? '—'}: {i.message}
                        </li>
                      ))}
                    </ul>
                  </Alert>
                </div>
              )}

              <div className="mt-4 flex flex-wrap gap-2">
                <button className="btn-primary" onClick={reset}>
                  <RefreshCw className="h-4 w-4" /> Import Lagi
                </button>
                <Link to="/import/riwayat" className="btn-secondary">
                  <History className="h-4 w-4" /> Lihat Riwayat & Rollback
                </Link>
                <Link to="/" className="btn-ghost">
                  Ke Dashboard <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          ) : (
            <div className="card card-pad">
              <div className="flex items-start gap-3">
                <div className="rounded-full bg-red-100 p-2 text-red-600">
                  <AlertTriangle className="h-6 w-6" />
                </div>
                <div className="flex-1">
                  <h2 className="text-lg font-semibold text-slate-900">Import gagal</h2>
                  <p className="mt-1 text-sm text-slate-600">
                    {result.message ??
                      result.error ??
                      'Terjadi kesalahan saat menerapkan data. Tidak ada perubahan yang disimpan.'}
                  </p>
                  {result.import_id && (
                    <p className="mt-2 text-xs text-slate-400">
                      ID import: <code>{result.import_id}</code>
                    </p>
                  )}
                  <div className="mt-3 flex gap-2">
                    <button className="btn-secondary" onClick={() => setStep(2)}>
                      <ArrowLeft className="h-4 w-4" /> Perbaiki & coba lagi
                    </button>
                    <Link to="/import/riwayat" className="btn-ghost">
                      Riwayat Import
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function StatMini({
  label,
  value,
  tone = 'slate',
}: {
  label: string
  value: number
  tone?: 'slate' | 'green' | 'red' | 'amber' | 'blue'
}) {
  const tones: Record<string, string> = {
    slate: 'text-slate-900',
    green: 'text-emerald-600',
    red: 'text-red-600',
    amber: 'text-amber-600',
    blue: 'text-sky-600',
  }
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
        {label}
      </div>
      <div className={`text-lg font-bold ${tones[tone]}`}>{value}</div>
    </div>
  )
}
