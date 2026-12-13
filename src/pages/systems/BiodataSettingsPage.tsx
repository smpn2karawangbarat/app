import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  CalendarClock,
  CheckCircle2,
  MapPin,
  Plus,
  Printer,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
} from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import { Alert, Badge, PageHeader, Spinner } from '../../components/ui'
import { getSignedUrl, getSignedUrlsMap } from '../../lib/signed-urls'
import type { RegionReferenceItem } from '../../lib/biodata-format'
import type { BiodataPrintSettings, KepsekInfo } from '../../lib/biodata-types'

interface AcademicYearOption {
  id: string
  code: string
  name: string
  is_active: boolean
}

interface PeriodInfo {
  id?: string
  academic_year_id: string
  is_open: boolean
  opens_at: string | null
  closes_at: string | null
  is_currently_open: boolean
}

interface SettingsPayload {
  academic_year_id: string | null
  academic_years: AcademicYearOption[]
  period: PeriodInfo | null
  print_settings: Partial<BiodataPrintSettings>
  active_kepsek: KepsekInfo | null
  kepsek_list: KepsekInfo[]
  regions: RegionReferenceItem[]
}

const MAX_ASSET_BYTES = 2 * 1024 * 1024 // 2 MB

function toLocalInputValue(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export default function BiodataSettingsPage() {
  const { context } = useAuth()
  const [selectedAyId, setSelectedAyId] = useState<string>('')
  const [data, setData] = useState<SettingsPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  // Period form
  const [periodOpen, setPeriodOpen] = useState(false)
  const [opensAt, setOpensAt] = useState('')
  const [closesAt, setClosesAt] = useState('')
  const [savingPeriod, setSavingPeriod] = useState(false)

  // Print settings form
  const [city, setCity] = useState('Karawang')
  const [signingDate, setSigningDate] = useState('')
  const [logoPath, setLogoPath] = useState<string | null>(null)
  const [stampPath, setStampPath] = useState<string | null>(null)
  const [assetUrls, setAssetUrls] = useState<Record<string, string>>({})
  const [uploadingAsset, setUploadingAsset] = useState<'logo' | 'stamp' | 'signature' | null>(null)
  const [savingPrint, setSavingPrint] = useState(false)

  // Kepsek form
  const [kepsekId, setKepsekId] = useState<string | null>(null)
  const [kepsekName, setKepsekName] = useState('')
  const [kepsekNip, setKepsekNip] = useState('')
  const [kepsekAyId, setKepsekAyId] = useState('')
  const [kepsekSigPath, setKepsekSigPath] = useState<string | null>(null)
  const [kepsekSigPreview, setKepsekSigPreview] = useState<string | null>(null)
  const [kepsekIsDefault, setKepsekIsDefault] = useState(true)
  const [kepsekIsActive, setKepsekIsActive] = useState(true)
  const [kepsekValidFrom, setKepsekValidFrom] = useState('')
  const [kepsekValidTo, setKepsekValidTo] = useState('')
  const [savingKepsek, setSavingKepsek] = useState(false)

  // Region form
  const [regSearch, setRegSearch] = useState('')
  const [regKec, setRegKec] = useState('Karawang Barat')
  const [regName, setRegName] = useState('')
  const [regType, setRegType] = useState<'Kelurahan' | 'Desa'>('Kelurahan')
  const [savingRegion, setSavingRegion] = useState(false)

  const load = useCallback(async (ayId?: string) => {
    setLoading(true)
    setError(null)
    const { data: res, error: err } = await supabase.rpc('biodata_settings_get', {
      p_academic_year_id: ayId || null,
    })
    if (err) {
      setError(err.message)
      setLoading(false)
      return
    }
    const payload = res as SettingsPayload
    setData(payload)
    if (!ayId && payload.academic_year_id) {
      setSelectedAyId(payload.academic_year_id)
    }

    setPeriodOpen(Boolean(payload.period?.is_open))
    setOpensAt(toLocalInputValue(payload.period?.opens_at))
    setClosesAt(toLocalInputValue(payload.period?.closes_at))

    setCity(payload.print_settings?.city || 'Karawang')
    setSigningDate(payload.print_settings?.signing_date || '')
    setLogoPath(payload.print_settings?.logo_path || null)
    setStampPath(payload.print_settings?.stamp_path || null)

    const paths: (string | null | undefined)[] = [
      payload.print_settings?.logo_path,
      payload.print_settings?.stamp_path,
      ...(payload.kepsek_list ?? []).map((k) => k.signature_path),
    ]
    const urls = await getSignedUrlsMap('school-assets', paths)
    setAssetUrls(urls)

    // Populate form with current default/active kepsek if editing none
    if (!kepsekId && payload.active_kepsek) {
      const k = payload.active_kepsek
      setKepsekId(k.id ?? null)
      setKepsekName(k.full_name || '')
      setKepsekNip(k.nip || '')
      setKepsekAyId(k.academic_year_id || '')
      setKepsekSigPath(k.signature_path || null)
      setKepsekSigPreview(k.signature_path ? urls[k.signature_path] ?? null : null)
      setKepsekIsDefault(Boolean(k.is_default))
      setKepsekIsActive(k.is_active ?? true)
      setKepsekValidFrom(k.valid_from || '')
      setKepsekValidTo(k.valid_to || '')
    }
    setLoading(false)
  }, [kepsekId])

  useEffect(() => {
    void load(selectedAyId || undefined)
  }, [selectedAyId]) // eslint-disable-line react-hooks/exhaustive-deps

  function startNewKepsek() {
    setKepsekId(null)
    setKepsekName('')
    setKepsekNip('')
    setKepsekAyId('')
    setKepsekSigPath(null)
    setKepsekSigPreview(null)
    setKepsekIsDefault(true)
    setKepsekIsActive(true)
    setKepsekValidFrom('')
    setKepsekValidTo('')
  }

  function editKepsek(k: KepsekInfo) {
    setKepsekId(k.id ?? null)
    setKepsekName(k.full_name || '')
    setKepsekNip(k.nip || '')
    setKepsekAyId(k.academic_year_id || '')
    setKepsekSigPath(k.signature_path || null)
    setKepsekSigPreview(k.signature_path ? assetUrls[k.signature_path] ?? null : null)
    setKepsekIsDefault(Boolean(k.is_default))
    setKepsekIsActive(k.is_active ?? true)
    setKepsekValidFrom(k.valid_from || '')
    setKepsekValidTo(k.valid_to || '')
  }

  async function savePeriod(e: FormEvent) {
    e.preventDefault()
    if (!selectedAyId) return
    setSavingPeriod(true)
    setError(null)
    setMsg(null)
    const { error: err } = await supabase.rpc('biodata_period_upsert', {
      p_academic_year_id: selectedAyId,
      p_is_open: periodOpen,
      p_opens_at: opensAt ? new Date(opensAt).toISOString() : null,
      p_closes_at: closesAt ? new Date(closesAt).toISOString() : null,
      p_semester_id: null,
    })
    setSavingPeriod(false)
    if (err) {
      setError(err.message)
      return
    }
    setMsg('Pengaturan periode pengisian biodata berhasil disimpan.')
    await load(selectedAyId)
  }

  async function uploadSchoolAsset(kind: 'logo' | 'stamp' | 'signature', file: File | undefined) {
    if (!file || !context?.school_id) return
    setError(null)
    if (file.size > MAX_ASSET_BYTES) {
      setError('Ukuran berkas maksimal 2 MB.')
      return
    }
    const lowerName = file.name.toLowerCase()
    if (kind === 'signature') {
      if (file.type !== 'image/png' || !lowerName.endsWith('.png')) {
        setError('Tanda tangan Kepala Sekolah wajib berformat PNG transparan (.png).')
        return
      }
    } else {
      if (!['image/png', 'image/jpeg', 'image/jpg'].includes(file.type)) {
        setError('Logo/stempel harus berformat PNG atau JPG.')
        return
      }
    }

    const ext = kind === 'signature' ? 'png' : lowerName.endsWith('.png') ? 'png' : 'jpg'
    const path = `${context.school_id}/${kind}/${kind}-${Date.now()}.${ext}`

    setUploadingAsset(kind)
    const { error: upErr } = await supabase.storage
      .from('school-assets')
      .upload(path, file, { upsert: true, contentType: file.type })
    setUploadingAsset(null)
    if (upErr) {
      setError(upErr.message)
      return
    }

    const signed = await getSignedUrl('school-assets', path)
    if (signed) {
      setAssetUrls((prev) => ({ ...prev, [path]: signed }))
    }

    if (kind === 'logo') {
      setLogoPath(path)
      setMsg('Logo sekolah diunggah. Klik "Simpan Pengaturan Cetak" untuk menerapkan.')
    } else if (kind === 'stamp') {
      setStampPath(path)
      setMsg('Stempel sekolah diunggah. Klik "Simpan Pengaturan Cetak" untuk menerapkan.')
    } else {
      setKepsekSigPath(path)
      setKepsekSigPreview(signed)
      setMsg('TTD PNG transparan diunggah. Klik "Simpan Data Kepala Sekolah" untuk menyimpan.')
    }
  }

  async function savePrintSettings(e: FormEvent) {
    e.preventDefault()
    setSavingPrint(true)
    setError(null)
    setMsg(null)
    const { error: err } = await supabase.rpc('biodata_print_settings_save', {
      p_city: city,
      p_signing_date: signingDate || null,
      p_logo_path: logoPath,
      p_stamp_path: stampPath,
    })
    setSavingPrint(false)
    if (err) {
      setError(err.message)
      return
    }
    setMsg('Pengaturan cetak biodata berhasil disimpan.')
    await load(selectedAyId)
  }

  async function saveKepsek(e: FormEvent) {
    e.preventDefault()
    if (!kepsekName.trim()) {
      setError('Nama Kepala Sekolah wajib diisi.')
      return
    }
    setSavingKepsek(true)
    setError(null)
    setMsg(null)
    const { error: err } = await supabase.rpc('biodata_kepsek_save', {
      p_id: kepsekId,
      p_full_name: kepsekName.trim(),
      p_nip: kepsekNip.trim() || null,
      p_academic_year_id: kepsekAyId || null,
      p_signature_path: kepsekSigPath,
      p_valid_from: kepsekValidFrom || null,
      p_valid_to: kepsekValidTo || null,
      p_is_default: kepsekIsDefault,
      p_is_active: kepsekIsActive,
    })
    setSavingKepsek(false)
    if (err) {
      setError(err.message)
      return
    }
    setMsg('Data Kepala Sekolah dan TTD berhasil disimpan.')
    await load(selectedAyId)
  }

  async function deleteKepsek(id: string) {
    setError(null)
    setMsg(null)
    const { error: err } = await supabase.rpc('biodata_kepsek_delete', { p_id: id })
    if (err) {
      setError(err.message)
      return
    }
    if (kepsekId === id) startNewKepsek()
    setMsg('Baris Kepala Sekolah dihapus.')
    await load(selectedAyId)
  }

  async function saveRegion(e: FormEvent) {
    e.preventDefault()
    if (!regKec.trim() || !regName.trim()) return
    setSavingRegion(true)
    setError(null)
    setMsg(null)
    const { error: err } = await supabase.rpc('biodata_region_upsert', {
      p_kecamatan: regKec.trim(),
      p_name: regName.trim(),
      p_type: regType,
    })
    setSavingRegion(false)
    if (err) {
      setError(err.message)
      return
    }
    setRegName('')
    setMsg('Referensi wilayah ditambahkan/diperbarui.')
    await load(selectedAyId)
  }

  async function deleteRegion(id: string) {
    setError(null)
    const { error: err } = await supabase.rpc('biodata_region_delete', { p_id: id })
    if (err) {
      setError(err.message)
      return
    }
    await load(selectedAyId)
  }

  const filteredRegions = useMemo(() => {
    const q = regSearch.trim().toLowerCase()
    const list = data?.regions ?? []
    if (!q) return list
    return list.filter(
      (r) => r.name.toLowerCase().includes(q) || r.kecamatan.toLowerCase().includes(q),
    )
  }, [data?.regions, regSearch])

  if (loading && !data) {
    return (
      <div className="card card-pad flex items-center justify-center gap-2 py-12 text-slate-500">
        <Spinner /> Memuat pengaturan biodata & Kepala Sekolah...
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pengaturan Biodata & Kepala Sekolah"
        description="Atur masa pengisian biodata oleh siswa/orang tua, Kepala Sekolah aktif (berlaku 3 tahun pelajaran terakhir), TTD PNG transparan, dan referensi wilayah cetak."
      />

      {error && (
        <Alert tone="error" title="Terjadi Kesalahan">{error}</Alert>
      )}
      {msg && (
        <Alert tone="success" title="Berhasil">{msg}</Alert>
      )}

      {/* 1. Periode Pengisian Biodata */}
      <form onSubmit={(e) => void savePeriod(e)} className="card card-pad space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-5 w-5 text-brand-600" />
            <h2 className="text-base font-semibold text-slate-800">1. Periode Pengisian Biodata</h2>
          </div>
          <Badge tone={data?.period?.is_currently_open ? 'green' : 'slate'}>
            Status Saat Ini: {data?.period?.is_currently_open ? 'Dibuka untuk Siswa/Ortu' : 'Tutup'}
          </Badge>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="label">Tahun Pelajaran</label>
            <select
              className="input"
              value={selectedAyId}
              onChange={(e) => setSelectedAyId(e.target.value)}
            >
              {(data?.academic_years ?? []).map((ay) => (
                <option key={ay.id} value={ay.id}>
                  {ay.code} {ay.is_active ? '(Aktif)' : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Buka Mulai (opsional)</label>
            <input
              type="datetime-local"
              className="input"
              value={opensAt}
              onChange={(e) => setOpensAt(e.target.value)}
            />
          </div>
          <div>
            <label className="label">Tutup Pada (opsional)</label>
            <input
              type="datetime-local"
              className="input"
              value={closesAt}
              onChange={(e) => setClosesAt(e.target.value)}
            />
          </div>
          <div className="flex flex-col justify-end gap-2">
            <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={periodOpen}
                onChange={(e) => setPeriodOpen(e.target.checked)}
              />
              Izinkan Siswa / Ortu mengisi
            </label>
            <button type="submit" className="btn-primary" disabled={savingPeriod}>
              {savingPeriod ? <Spinner /> : <Save className="h-4 w-4" />} Simpan Periode
            </button>
          </div>
        </div>
      </form>

      {/* 2. Kepala Sekolah Aktif + TTD PNG Transparan */}
      <div className="card card-pad space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <UserCheck className="h-5 w-5 text-brand-600" />
            <div>
              <h2 className="text-base font-semibold text-slate-800">2. Kepala Sekolah & Tanda Tangan Digital</h2>
              <p className="text-xs text-slate-500">
                Penetapan Kepala Sekolah aktif (<em>default</em>) berlaku untuk <strong>3 tahun pelajaran terakhir</strong> (semua angkatan aktif). Baris per tahun pelajaran bersifat opsional untuk menimpa periode tertentu.
              </p>
            </div>
          </div>
          <button type="button" className="btn-secondary !py-1.5 text-xs" onClick={startNewKepsek}>
            <Plus className="h-3.5 w-3.5" /> Tambah Baris Kepsek
          </button>
        </div>

        {data?.active_kepsek && (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            Kepala Sekolah aktif untuk tahun terpilih:{' '}
            <strong>{data.active_kepsek.full_name}</strong>
            {data.active_kepsek.nip ? ` (NIP. ${data.active_kepsek.nip})` : ''}
          </div>
        )}

        <form onSubmit={(e) => void saveKepsek(e)} className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="space-y-3 lg:col-span-2">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="label">Nama Lengkap & Gelar Kepala Sekolah *</label>
                <input
                  type="text"
                  className="input"
                  required
                  placeholder="Contoh: Dr. H. Ahmad Fauzi, M.Pd."
                  value={kepsekName}
                  onChange={(e) => setKepsekName(e.target.value)}
                />
              </div>
              <div>
                <label className="label">NIP Kepala Sekolah</label>
                <input
                  type="text"
                  className="input"
                  placeholder="Contoh: 19700101 199501 1 001"
                  value={kepsekNip}
                  onChange={(e) => setKepsekNip(e.target.value)}
                />
              </div>
              <div>
                <label className="label">Cakupan Tahun Pelajaran</label>
                <select
                  className="input"
                  value={kepsekAyId}
                  onChange={(e) => setKepsekAyId(e.target.value)}
                >
                  <option value="">Default (3 Tahun Pelajaran Terakhir)</option>
                  {(data?.academic_years ?? []).map((ay) => (
                    <option key={ay.id} value={ay.id}>
                      Khusus Tahun {ay.code}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="label">Berlaku Dari</label>
                  <input
                    type="date"
                    className="input"
                    value={kepsekValidFrom}
                    onChange={(e) => setKepsekValidFrom(e.target.value)}
                  />
                </div>
                <div>
                  <label className="label">Sampai</label>
                  <input
                    type="date"
                    className="input"
                    value={kepsekValidTo}
                    onChange={(e) => setKepsekValidTo(e.target.value)}
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-5 pt-1">
              <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={kepsekIsDefault}
                  onChange={(e) => setKepsekIsDefault(e.target.checked)}
                />
                Jadikan Kepala Sekolah Default (3 tahun aktif)
              </label>
              <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={kepsekIsActive}
                  onChange={(e) => setKepsekIsActive(e.target.checked)}
                />
                Aktif
              </label>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button type="submit" className="btn-primary" disabled={savingKepsek}>
                {savingKepsek ? <Spinner /> : <Save className="h-4 w-4" />}
                {kepsekId ? 'Perbarui Data Kepala Sekolah' : 'Simpan Kepala Sekolah Baru'}
              </button>
              {kepsekId && (
                <button type="button" className="btn-secondary" onClick={startNewKepsek}>
                  Batal Edit
                </button>
              )}
            </div>
          </div>

          {/* Upload & Pratinjau TTD PNG Transparan */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              TTD Kepala Sekolah (PNG Transparan)
            </div>
            <div className="checkerboard-bg flex h-28 items-center justify-center rounded-lg border border-slate-300 p-2">
              {kepsekSigPreview ? (
                <img
                  src={kepsekSigPreview}
                  alt="Pratinjau TTD Kepala Sekolah"
                  className="max-h-24 w-auto object-contain"
                />
              ) : (
                <span className="text-xs text-slate-500">Belum ada TTD PNG</span>
              )}
            </div>
            <p className="text-[11px] text-slate-500">
              Wajib berformat <strong>.png</strong> transparan (maks 2 MB). Disimpan privat di bucket <code>school-assets</code>.
            </p>
            <div className="flex flex-wrap gap-2">
              <label className="btn-secondary !py-1.5 text-xs cursor-pointer">
                {uploadingAsset === 'signature' ? <Spinner /> : <Upload className="h-3.5 w-3.5" />}
                Unggah TTD PNG
                <input
                  type="file"
                  accept="image/png"
                  className="hidden"
                  disabled={uploadingAsset !== null}
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    e.target.value = ''
                    void uploadSchoolAsset('signature', f)
                  }}
                />
              </label>
              {kepsekSigPath && (
                <button
                  type="button"
                  className="btn-ghost !py-1.5 text-xs text-red-600"
                  onClick={() => {
                    setKepsekSigPath(null)
                    setKepsekSigPreview(null)
                  }}
                >
                  Hapus TTD
                </button>
              )}
            </div>
          </div>
        </form>

        {(data?.kepsek_list ?? []).length > 0 && (
          <div className="overflow-x-auto border-t border-slate-100 pt-3">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50">
                  <th className="th">Nama</th>
                  <th className="th">NIP</th>
                  <th className="th">Cakupan</th>
                  <th className="th">TTD</th>
                  <th className="th">Status</th>
                  <th className="th text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.kepsek_list ?? []).map((k) => (
                  <tr key={k.id}>
                    <td className="td font-medium">{k.full_name}</td>
                    <td className="td font-mono text-xs">{k.nip ?? '—'}</td>
                    <td className="td text-xs">
                      {k.academic_year_code ? `Tahun ${k.academic_year_code}` : 'Default (3 Tahun Aktif)'}
                    </td>
                    <td className="td">
                      {k.signature_path ? <Badge tone="green">PNG Ada</Badge> : <Badge tone="slate">Belum</Badge>}
                    </td>
                    <td className="td">
                      <div className="flex gap-1">
                        {k.is_default && <Badge tone="blue">Default</Badge>}
                        <Badge tone={k.is_active ? 'green' : 'slate'}>
                          {k.is_active ? 'Aktif' : 'Nonaktif'}
                        </Badge>
                      </div>
                    </td>
                    <td className="td text-right space-x-1">
                      <button
                        type="button"
                        className="btn-secondary !px-2 !py-1 text-xs"
                        onClick={() => editKepsek(k)}
                      >
                        Ubah
                      </button>
                      {k.id && (
                        <button
                          type="button"
                          className="btn-ghost !px-2 !py-1 text-xs text-red-600"
                          onClick={() => void deleteKepsek(k.id!)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 3. Pengaturan Cetak & Aset Sekolah */}
      <form onSubmit={(e) => void savePrintSettings(e)} className="card card-pad space-y-4">
        <div className="flex items-center gap-2">
          <Printer className="h-5 w-5 text-brand-600" />
          <h2 className="text-base font-semibold text-slate-800">3. Pengaturan Cetak, Logo & Stempel</h2>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="label">Kota Penandatanganan</label>
            <input
              type="text"
              className="input"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Karawang"
            />
          </div>
          <div>
            <label className="label">Tanggal Cetak Biodata</label>
            <input
              type="date"
              className="input"
              value={signingDate}
              onChange={(e) => setSigningDate(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <label className="label">Logo Sekolah (opsional)</label>
            <div className="checkerboard-bg flex h-20 items-center justify-center rounded-lg border border-slate-300 p-1">
              {logoPath && assetUrls[logoPath] ? (
                <img src={assetUrls[logoPath]} alt="Logo Sekolah" className="max-h-16 w-auto object-contain" />
              ) : (
                <span className="text-xs text-slate-500">Tanpa logo</span>
              )}
            </div>
            <div className="flex gap-2">
              <label className="btn-secondary !py-1 text-xs cursor-pointer">
                {uploadingAsset === 'logo' ? <Spinner /> : <Upload className="h-3.5 w-3.5" />} Unggah
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    e.target.value = ''
                    void uploadSchoolAsset('logo', f)
                  }}
                />
              </label>
              {logoPath && (
                <button type="button" className="btn-ghost !py-1 text-xs text-red-600" onClick={() => setLogoPath(null)}>
                  Hapus
                </button>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <label className="label">Stempel Sekolah (opsional)</label>
            <div className="checkerboard-bg flex h-20 items-center justify-center rounded-lg border border-slate-300 p-1">
              {stampPath && assetUrls[stampPath] ? (
                <img src={assetUrls[stampPath]} alt="Stempel Sekolah" className="max-h-16 w-auto object-contain" />
              ) : (
                <span className="text-xs text-slate-500">Tanpa stempel</span>
              )}
            </div>
            <div className="flex gap-2">
              <label className="btn-secondary !py-1 text-xs cursor-pointer">
                {uploadingAsset === 'stamp' ? <Spinner /> : <Upload className="h-3.5 w-3.5" />} Unggah
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    e.target.value = ''
                    void uploadSchoolAsset('stamp', f)
                  }}
                />
              </label>
              {stampPath && (
                <button type="button" className="btn-ghost !py-1 text-xs text-red-600" onClick={() => setStampPath(null)}>
                  Hapus
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2">
          <span className="inline-flex items-center gap-1 text-xs text-slate-500">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Semua aset disimpan di bucket privat dan dirender lewat signed URL.
          </span>
          <button type="submit" className="btn-primary" disabled={savingPrint}>
            {savingPrint ? <Spinner /> : <Save className="h-4 w-4" />} Simpan Pengaturan Cetak
          </button>
        </div>
      </form>

      {/* 4. Referensi Wilayah */}
      <div className="card card-pad space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MapPin className="h-5 w-5 text-brand-600" />
            <div>
              <h2 className="text-base font-semibold text-slate-800">4. Referensi Wilayah (Kelurahan / Desa)</h2>
              <p className="text-xs text-slate-500">
                Digunakan untuk format cetak alamat otomatis (`Kel.` / `Desa`) dengan pencocokan fuzzy 80%.
              </p>
            </div>
          </div>
          <input
            type="text"
            className="input max-w-xs"
            placeholder="Cari kecamatan atau nama..."
            value={regSearch}
            onChange={(e) => setRegSearch(e.target.value)}
          />
        </div>

        <form onSubmit={(e) => void saveRegion(e)} className="grid grid-cols-1 gap-2 sm:grid-cols-4">
          <input
            type="text"
            className="input"
            placeholder="Kecamatan"
            required
            value={regKec}
            onChange={(e) => setRegKec(e.target.value)}
          />
          <input
            type="text"
            className="input"
            placeholder="Nama Kelurahan / Desa"
            required
            value={regName}
            onChange={(e) => setRegName(e.target.value)}
          />
          <select
            className="input"
            value={regType}
            onChange={(e) => setRegType(e.target.value as 'Kelurahan' | 'Desa')}
          >
            <option value="Kelurahan">Kelurahan</option>
            <option value="Desa">Desa</option>
          </select>
          <button type="submit" className="btn-secondary" disabled={savingRegion}>
            {savingRegion ? <Spinner /> : <Plus className="h-4 w-4" />} Tambah Wilayah
          </button>
        </form>

        <div className="max-h-64 overflow-y-auto rounded-lg border border-slate-200">
          <table className="w-full border-collapse text-sm">
            <thead className="sticky top-0 bg-slate-50">
              <tr className="border-b border-slate-200">
                <th className="th">Kecamatan</th>
                <th className="th">Nama</th>
                <th className="th">Jenis</th>
                <th className="th text-right">Hapus</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRegions.map((r) => (
                <tr key={r.id ?? `${r.kecamatan}-${r.name}`}>
                  <td className="td">{r.kecamatan}</td>
                  <td className="td font-medium">{r.name}</td>
                  <td className="td">
                    <Badge tone={r.type === 'Kelurahan' ? 'blue' : 'green'}>{r.type}</Badge>
                  </td>
                  <td className="td text-right">
                    {r.id && (
                      <button
                        type="button"
                        className="btn-ghost !px-2 !py-1 text-xs text-red-600"
                        onClick={() => void deleteRegion(r.id!)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
