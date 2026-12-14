import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ChevronLeft, ChevronRight, Printer, RefreshCw } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { fetchAllRpcRows } from '../lib/fetch-all'
import { usePeriod } from '../context/PeriodContext'
import { Alert, EmptyState, PageHeader, Spinner } from '../components/ui'
import { BiodataSheet, type BiodataSheetItem } from '../components/BiodataSheet'
import { getSignedUrlsMap } from '../lib/signed-urls'
import type { RegionReferenceItem } from '../lib/biodata-format'
import type { BiodataPrintSettings, KepsekInfo } from '../lib/biodata-types'

interface PrintBatchItem extends BiodataSheetItem {
  photo?: {
    storage_path?: string | null
  }
}

interface BatchPrintResponse {
  total: number
  offset: number
  limit: number
  academic_year_id: string | null
  items: PrintBatchItem[]
  print_settings: Partial<BiodataPrintSettings>
  kepsek: KepsekInfo | null
  regions: RegionReferenceItem[]
}

interface ClassroomOption {
  id: string
  name: string
  grade_level: number | null
}

const CHUNK_SIZE = 50

export default function BiodataPrintPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const { selectedAcademicYear } = usePeriod()

  const initialClassroomId = searchParams.get('classroomId') || ''
  const [classroomId, setClassroomId] = useState(initialClassroomId)
  const [includeDraft, setIncludeDraft] = useState(false)
  const [chunkIndex, setChunkIndex] = useState(0)

  const [classrooms, setClassrooms] = useState<ClassroomOption[]>([])
  const [batch, setBatch] = useState<BatchPrintResponse | null>(null)
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({})
  const [assetUrls, setAssetUrls] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    async function loadClassrooms() {
      try {
        const data = await fetchAllRpcRows<{
          classroom_id: string | null
          classroom_name: string | null
          grade_level: number | null
        }>('biodata_list', {
          p_academic_year_id: selectedAcademicYear?.id ?? null,
          p_grade_level: null,
          p_classroom_id: null,
          p_status: null,
          p_search: null,
        })
        if (cancelled) return
        const map = new Map<string, ClassroomOption>()
        for (const r of data) {
          if (r.classroom_id && r.classroom_name) {
            map.set(r.classroom_id, {
              id: r.classroom_id,
              name: r.classroom_name,
              grade_level: r.grade_level,
            })
          }
        }
        setClassrooms(
          Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'id', { numeric: true })),
        )
      } catch {
        // biarkan kosong jika gagal memuat daftar rombel
      }
    }
    void loadClassrooms()
    return () => {
      cancelled = true
    }
  }, [selectedAcademicYear?.id])

  const loadBatch = useCallback(async () => {
    setLoading(true)
    setError(null)
    const { data, error: err } = await supabase.rpc('biodata_batch_print_data', {
      p_classroom_id: classroomId || null,
      p_student_ids: null,
      p_academic_year_id: selectedAcademicYear?.id ?? null,
      p_include_draft: includeDraft,
      p_offset: chunkIndex * CHUNK_SIZE,
      p_limit: CHUNK_SIZE,
    })
    if (err) {
      setError(err.message)
      setBatch(null)
      setLoading(false)
      return
    }
    const res = data as BatchPrintResponse
    setBatch(res)

    const photoPaths = (res.items ?? []).map((it) => it.photo?.storage_path)
    const assetPaths = [
      res.print_settings?.logo_path,
      res.print_settings?.stamp_path,
      res.kepsek?.signature_path,
    ]
    const [pMap, aMap] = await Promise.all([
      getSignedUrlsMap('student-photos', photoPaths),
      getSignedUrlsMap('school-assets', assetPaths),
    ])
    setPhotoUrls(pMap)
    setAssetUrls(aMap)
    setLoading(false)
  }, [classroomId, selectedAcademicYear?.id, includeDraft, chunkIndex])

  useEffect(() => {
    void loadBatch()
  }, [loadBatch])

  const totalChunks = useMemo(() => {
    if (!batch || batch.total <= 0) return 1
    return Math.ceil(batch.total / CHUNK_SIZE)
  }, [batch])

  const logoUrl = batch?.print_settings?.logo_path ? assetUrls[batch.print_settings.logo_path] ?? null : null
  const stampUrl = batch?.print_settings?.stamp_path ? assetUrls[batch.print_settings.stamp_path] ?? null : null
  const signatureUrl = batch?.kepsek?.signature_path ? assetUrls[batch.kepsek.signature_path] ?? null : null

  return (
    <div>
      <div className="no-print">
        <PageHeader
          title="Cetak Massal Biodata Rapor (A4)"
          description="Cetak lembaran identitas peserta didik per rombel dalam batch maksimal 50 halaman agar browser tetap ringan."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Link to="/biodata" className="btn-secondary">
                <ArrowLeft className="h-4 w-4" /> Daftar Biodata
              </Link>
              <button type="button" className="btn-secondary" onClick={() => void loadBatch()} disabled={loading}>
                <RefreshCw className="h-4 w-4" /> Muat Ulang
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={() => window.print()}
                disabled={loading || !batch || batch.items.length === 0}
              >
                <Printer className="h-4 w-4" /> Cetak Batch Ini ({batch?.items.length ?? 0} hal.)
              </button>
            </div>
          }
        />

        <div className="card card-pad mb-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end">
            <div>
              <label className="label">Filter Rombel</label>
              <select
                className="input"
                value={classroomId}
                onChange={(e) => {
                  const val = e.target.value
                  setClassroomId(val)
                  setChunkIndex(0)
                  if (val) setSearchParams({ classroomId: val })
                  else setSearchParams({})
                }}
              >
                <option value="">Semua Rombel yang Diizinkan</option>
                {classrooms.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2 pb-2">
              <input
                id="include-draft"
                type="checkbox"
                checked={includeDraft}
                onChange={(e) => {
                  setIncludeDraft(e.target.checked)
                  setChunkIndex(0)
                }}
              />
              <label htmlFor="include-draft" className="text-sm text-slate-700 cursor-pointer">
                Sertakan biodata non-final (watermark <strong>DRAFT</strong>)
              </label>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                className="btn-secondary !px-2.5 !py-1.5 text-xs"
                disabled={chunkIndex <= 0 || loading}
                onClick={() => setChunkIndex((i) => Math.max(0, i - 1))}
              >
                <ChevronLeft className="h-4 w-4" /> Sebelumnya
              </button>
              <span className="text-xs font-medium text-slate-600">
                Batch {chunkIndex + 1} / {totalChunks} ({batch?.total ?? 0} siswa)
              </span>
              <button
                type="button"
                className="btn-secondary !px-2.5 !py-1.5 text-xs"
                disabled={chunkIndex + 1 >= totalChunks || loading}
                onClick={() => setChunkIndex((i) => i + 1)}
              >
                Berikutnya <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {error && (
          <div className="mb-4">
            <Alert tone="error" title="Gagal Memuat Data Cetak">{error}</Alert>
          </div>
        )}
      </div>

      {loading ? (
        <div className="no-print card card-pad flex items-center justify-center gap-2 py-12 text-slate-500">
          <Spinner /> Menyiapkan lembaran cetak A4...
        </div>
      ) : !batch || batch.items.length === 0 ? (
        <div className="no-print">
          <EmptyState
            title="Tidak ada biodata siap cetak"
            description={
              includeDraft
                ? 'Tidak ditemukan siswa pada rombel atau periode ini.'
                : 'Belum ada siswa berstatus Final pada filter ini. Centang opsi "Sertakan biodata non-final" untuk mencetak pratinjau ber-watermark DRAFT.'
            }
            icon={<Printer className="h-6 w-6" />}
          />
        </div>
      ) : (
        <div className="space-y-6 print:space-y-0">
          {batch.items.map((item) => (
            <BiodataSheet
              key={item.student.id}
              item={item}
              printSettings={batch.print_settings}
              kepsek={batch.kepsek}
              regions={batch.regions}
              photoUrl={item.photo?.storage_path ? photoUrls[item.photo.storage_path] ?? null : null}
              logoUrl={logoUrl}
              stampUrl={stampUrl}
              signatureUrl={signatureUrl}
            />
          ))}
        </div>
      )}
    </div>
  )
}
