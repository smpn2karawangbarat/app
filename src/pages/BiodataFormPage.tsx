import { useCallback, useEffect, useState, type KeyboardEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  FileText,
  Lock,
  Pencil,
  Printer,
  Send,
  ShieldCheck,
  Unlock,
  Upload,
  UserRound,
  X,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { usePeriod } from '../context/PeriodContext'
import { Alert, Badge, PageHeader, Spinner } from '../components/ui'
import { Modal } from '../components/Modal'
import { BiodataSheet } from '../components/BiodataSheet'
import {
  DECEASED_OCCUPATION_LABEL,
  HUBUNGAN_WALI_OPTIONS,
  JENIS_TINGGAL_OPTIONS,
  REF_PEKERJAAN_OPTIONS,
  STATUS_KELUARGA_OPTIONS,
  cleanOptionalText,
  formatAlamat,
  formatJenisKelamin,
  formatPekerjaan,
  formatTanggalId,
  properCase,
} from '../lib/biodata-format'
import {
  BIODATA_STATUS_META,
  type BiodataDetailData,
  type GuardianData,
} from '../lib/biodata-types'
import { getSignedUrl } from '../lib/signed-urls'

type TabKey = 'identitas' | 'alamat' | 'ortu' | 'foto' | 'pratinjau'

interface BiodataFormPageProps {
  studentIdOverride?: string
  actingAs?: 'ayah' | 'ibu' | 'wali' | null
  embedded?: boolean
}

function LockedCat1Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2.5">
      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
        <span>{label}</span>
        <span
          className="inline-flex items-center gap-1 rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-medium text-slate-600"
          title="Data mutlak Dapodik (Kategori 1). Koreksi hanya lewat Dapodik lalu sinkron ulang."
        >
          <Lock className="h-3 w-3" /> Dapodik
        </span>
      </div>
      <div className="mt-1 text-sm font-medium text-slate-800">{value || '—'}</div>
    </div>
  )
}

interface InlineFieldProps {
  label: string
  value: string | null | undefined
  displayValue?: string
  canEdit: boolean
  type?: 'text' | 'textarea' | 'date' | 'number' | 'select'
  options?: { value: string; label: string }[]
  placeholder?: string
  hint?: string
  compareBadge?: { status: string | null; dapodik: string | null }
  disabled?: boolean
  onSave: (nextVal: string) => Promise<void>
}

function InlineField({
  label,
  value,
  displayValue,
  canEdit,
  type = 'text',
  options = [],
  placeholder = 'Belum diisi',
  hint,
  compareBadge,
  disabled = false,
  onSave,
}: InlineFieldProps) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value ?? '')
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (!editing) setDraft(value ?? '')
  }, [value, editing])

  const editable = canEdit && !disabled

  function startEdit() {
    if (!editable) return
    setDraft(value ?? '')
    setErr(null)
    setEditing(true)
  }

  async function commit() {
    setSaving(true)
    setErr(null)
    try {
      await onSave(draft)
      setEditing(false)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Gagal menyimpan')
    } finally {
      setSaving(false)
    }
  }

  function cancel() {
    setDraft(value ?? '')
    setErr(null)
    setEditing(false)
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement | HTMLSelectElement>) {
    if (e.key === 'Enter' && type !== 'textarea') {
      e.preventDefault()
      void commit()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      cancel()
    }
  }

  const shown = displayValue !== undefined ? displayValue : cleanOptionalText(value) ?? ''

  return (
    <div
      className={`rounded-lg border px-3 py-2.5 transition ${
        editing ? 'border-brand-400 bg-brand-50/30' : 'border-slate-200 bg-white'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</span>
        <div className="flex items-center gap-1.5">
          {compareBadge?.status === 'diff' && (
            <Badge tone="amber" className="text-[10px]">
              Selisih Dapodik: {compareBadge.dapodik || '—'}
            </Badge>
          )}
          {editable && !editing && (
            <button
              type="button"
              onClick={startEdit}
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-brand-600"
              title="Ubah field ini (atau klik dua kali nilai)"
              aria-label={`Ubah ${label}`}
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {editing ? (
        <div className="mt-1.5 space-y-2">
          {type === 'textarea' ? (
            <textarea
              className="input min-h-[68px]"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              autoFocus
              disabled={saving}
            />
          ) : type === 'select' ? (
            <select
              className="input"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              autoFocus
              disabled={saving}
            >
              <option value="">— Pilih —</option>
              {options.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          ) : (
            <input
              type={type}
              className="input"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              autoFocus
              disabled={saving}
            />
          )}
          {err && <div className="text-xs text-red-600">{err}</div>}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void commit()}
              disabled={saving}
              className="btn-primary !px-2.5 !py-1 text-xs"
            >
              {saving ? <Spinner /> : <Check className="h-3.5 w-3.5" />} Simpan
            </button>
            <button
              type="button"
              onClick={cancel}
              disabled={saving}
              className="btn-secondary !px-2.5 !py-1 text-xs"
            >
              <X className="h-3.5 w-3.5" /> Batal
            </button>
          </div>
        </div>
      ) : (
        <div
          onDoubleClick={startEdit}
          className={`mt-1 min-h-[22px] text-sm ${
            shown ? 'font-medium text-slate-800' : 'italic text-slate-400'
          } ${editable ? 'cursor-pointer rounded hover:bg-slate-50' : ''}`}
          title={editable ? 'Klik dua kali atau klik ikon pensil untuk mengubah' : undefined}
        >
          {shown || placeholder}
        </div>
      )}
      {hint && <div className="mt-1 text-[11px] text-slate-400">{hint}</div>}
    </div>
  )
}

export default function BiodataFormPage({
  studentIdOverride,
  actingAs = null,
  embedded = false,
}: BiodataFormPageProps) {
  const params = useParams<{ studentId: string }>()
  const { context, actingAs: sessionActingAs, setActingAs } = useAuth()
  const { selectedAcademicYear } = usePeriod()

  const targetStudentId = studentIdOverride ?? params.studentId ?? context?.student_id ?? null
  const isOrtu =
    context?.primary_role === 'orang_tua' || Boolean(context?.roles?.includes('orang_tua'))
  const effectiveActingAs = actingAs ?? (isOrtu ? (sessionActingAs ?? 'ayah') : null)

  const [tab, setTab] = useState<TabKey>('identitas')
  const [detail, setDetail] = useState<BiodataDetailData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [busyAction, setBusyAction] = useState(false)

  const [photoUrl, setPhotoUrl] = useState<string | null>(null)
  const [logoUrl, setLogoUrl] = useState<string | null>(null)
  const [stampUrl, setStampUrl] = useState<string | null>(null)
  const [signatureUrl, setSignatureUrl] = useState<string | null>(null)
  const [uploadingPhoto, setUploadingPhoto] = useState(false)

  const [unlockOpen, setUnlockOpen] = useState(false)
  const [unlockReason, setUnlockReason] = useState('')

  const loadDetail = useCallback(async () => {
    if (!targetStudentId) {
      setError('ID peserta didik tidak ditemukan.')
      setLoading(false)
      return
    }
    setLoading(true)
    setError(null)
    const { data, error: err } = await supabase.rpc('biodata_detail', {
      p_student_id: targetStudentId,
      p_academic_year_id: selectedAcademicYear?.id ?? null,
    })
    if (err) {
      setError(err.message)
      setDetail(null)
      setLoading(false)
      return
    }
    const d = data as BiodataDetailData
    setDetail(d)

    const [pUrl, lUrl, sUrl, sigUrl] = await Promise.all([
      getSignedUrl('student-photos', d.photo?.storage_path),
      getSignedUrl('school-assets', d.print_settings?.logo_path),
      getSignedUrl('school-assets', d.print_settings?.stamp_path),
      getSignedUrl('school-assets', d.kepsek?.signature_path),
    ])
    setPhotoUrl(pUrl)
    setLogoUrl(lUrl)
    setStampUrl(sUrl)
    setSignatureUrl(sigUrl)
    setLoading(false)
  }, [targetStudentId, selectedAcademicYear?.id])

  useEffect(() => {
    void loadDetail()
  }, [loadDetail])

  async function saveStudentFields(payload: Record<string, unknown>) {
    if (!targetStudentId) return
    const { error: err } = await supabase.rpc('biodata_save_student', {
      p_student_id: targetStudentId,
      p_payload: payload,
      p_acting_as: effectiveActingAs,
      p_academic_year_id: detail?.student.academic_year_id ?? selectedAcademicYear?.id ?? null,
    })
    if (err) throw new Error(err.message)
    setMsg('Perubahan biodata tersimpan.')
    await loadDetail()
  }

  async function saveGuardianFields(relation: 'ayah' | 'ibu' | 'wali', payload: Record<string, unknown>) {
    if (!targetStudentId) return
    const { error: err } = await supabase.rpc('biodata_save_guardian', {
      p_student_id: targetStudentId,
      p_relation: relation,
      p_payload: payload,
      p_acting_as: effectiveActingAs,
      p_academic_year_id: detail?.student.academic_year_id ?? selectedAcademicYear?.id ?? null,
    })
    if (err) throw new Error(err.message)
    setMsg(`Data ${relation === 'ayah' ? 'Ayah' : relation === 'ibu' ? 'Ibu' : 'Wali'} tersimpan.`)
    await loadDetail()
  }

  async function handleSubmit() {
    if (!targetStudentId) return
    setBusyAction(true)
    setError(null)
    setMsg(null)
    const { error: err } = await supabase.rpc('biodata_submit', {
      p_student_id: targetStudentId,
      p_acting_as: effectiveActingAs,
      p_academic_year_id: detail?.student.academic_year_id ?? selectedAcademicYear?.id ?? null,
    })
    setBusyAction(false)
    if (err) {
      setError(
        err.message.includes('DATA_WALI_BELUM_LENGKAP')
          ? 'Data Wali wajib dilengkapi (Nama, Hubungan Wali, Pekerjaan, HP, dan Alamat) karena Mempunyai Wali / Tinggal bersama Wali dipilih.'
          : err.message,
      )
      return
    }
    setMsg('Biodata berhasil diajukan untuk validasi Wali Kelas.')
    await loadDetail()
  }

  async function handleValidate() {
    if (!targetStudentId) return
    setBusyAction(true)
    setError(null)
    setMsg(null)
    const { error: err } = await supabase.rpc('biodata_validate', {
      p_student_id: targetStudentId,
      p_academic_year_id: detail?.student.academic_year_id ?? selectedAcademicYear?.id ?? null,
    })
    setBusyAction(false)
    if (err) {
      setError(err.message)
      return
    }
    setMsg('Biodata divalidasi Wali Kelas.')
    await loadDetail()
  }

  async function handleFinalize() {
    if (!targetStudentId) return
    setBusyAction(true)
    setError(null)
    setMsg(null)
    const { error: err } = await supabase.rpc('biodata_finalize', {
      p_student_ids: [targetStudentId],
      p_academic_year_id: detail?.student.academic_year_id ?? selectedAcademicYear?.id ?? null,
    })
    setBusyAction(false)
    if (err) {
      setError(err.message)
      return
    }
    setMsg('Biodata difinalisasi dan dikunci.')
    await loadDetail()
  }

  async function handleUnlock() {
    if (!targetStudentId || !unlockReason.trim()) return
    setBusyAction(true)
    setError(null)
    setMsg(null)
    const { error: err } = await supabase.rpc('biodata_unlock', {
      p_student_id: targetStudentId,
      p_reason: unlockReason.trim(),
      p_academic_year_id: detail?.student.academic_year_id ?? selectedAcademicYear?.id ?? null,
    })
    setBusyAction(false)
    if (err) {
      setError(err.message)
      return
    }
    setUnlockOpen(false)
    setUnlockReason('')
    setMsg('Kunci biodata dibuka kembali ke status Draf.')
    await loadDetail()
  }

  async function handlePhotoUpload(file: File | undefined) {
    if (!file || !detail) return
    if (!['image/jpeg', 'image/jpg', 'image/png'].includes(file.type)) {
      setError('Pas foto harus berformat JPG atau PNG.')
      return
    }
    if (file.size > 1048576) {
      setError('Ukuran pas foto maksimal 1 MB.')
      return
    }
    const cohort = detail.photo.cohort_code || 'umum'
    const ident = detail.photo.identifier || detail.student.nisd
    const ext = file.name.toLowerCase().endsWith('.png') ? 'png' : 'jpg'
    const storagePath = `${cohort}/photo-profil/${ident}.${ext}`

    setUploadingPhoto(true)
    setError(null)
    const { error: upErr } = await supabase.storage
      .from('student-photos')
      .upload(storagePath, file, { upsert: true, contentType: file.type })
    if (upErr) {
      setUploadingPhoto(false)
      setError(upErr.message)
      return
    }
    const { error: rpcErr } = await supabase.rpc('save_student_photo', {
      p_student_id: detail.student.id,
      p_photo_type: 'profile',
      p_storage_path: storagePath,
      p_mime_type: file.type,
      p_size_bytes: file.size,
    })
    setUploadingPhoto(false)
    if (rpcErr) {
      setError(rpcErr.message)
      return
    }
    setMsg('Pas foto berhasil diperbarui.')
    await loadDetail()
  }

  if (loading) {
    return (
      <div className="card card-pad flex items-center justify-center gap-2 py-12 text-slate-500">
        <Spinner /> Memuat formulir biodata...
      </div>
    )
  }

  if (!detail) {
    return (
      <Alert tone="error" title="Biodata Tidak Dapat Dibuka">
        {error || 'Data tidak ditemukan atau Anda tidak memiliki akses.'}
      </Alert>
    )
  }

  const { student, cat2, supplements, guardians, status, period, permissions, regions } = detail
  const statusMeta = BIODATA_STATUS_META[status.status] ?? BIODATA_STATUS_META.draft
  const canEdit = permissions.can_edit_cat2_cat3

  const cat2Val = (k: string) => cat2[k]?.effective ?? ''
  const cat2Cmp = (k: string) => ({
    status: cat2[k]?.compare_status ?? null,
    dapodik: cat2[k]?.dapodik ?? null,
  })

  const formattedStudentAddress = formatAlamat(
    {
      address: cat2Val('address'),
      rt: cat2Val('rt'),
      rw: cat2Val('rw'),
      kelurahan: cat2Val('kelurahan'),
      kecamatan: cat2Val('kecamatan'),
    },
    regions,
  ).text

  const ayahAlive = guardians.ayah?.is_alive !== false
  const ibuAlive = guardians.ibu?.is_alive !== false
  const showWaliBlock = Boolean(supplements.has_guardian) || supplements.jenis_tinggal === 'Wali'

  const occupationOptions = REF_PEKERJAAN_OPTIONS.map((o) => ({
    value: o.label,
    label: `${o.code} - ${o.label}`,
  }))

  const waliRelationOptions = HUBUNGAN_WALI_OPTIONS.map((h) => ({ value: h, label: h }))

  async function copyAddressToGuardian(relation: 'ayah' | 'ibu' | 'wali', source: 'siswa' | 'ayah') {
    const addr =
      source === 'siswa'
        ? formattedStudentAddress !== '-'
          ? formattedStudentAddress
          : cleanOptionalText(cat2Val('address')) ?? ''
        : cleanOptionalText(guardians.ayah?.address) ?? ''
    if (!addr) {
      setError(`Alamat ${source === 'siswa' ? 'Siswa' : 'Ayah'} masih kosong.`)
      return
    }
    try {
      await saveGuardianFields(relation, { address: addr })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal menyalin alamat')
    }
  }

  return (
    <div>
      {!embedded && (
        <div className="no-print">
          <PageHeader
            title={`Biodata: ${student.full_name}`}
            description={`NIPD ${student.nisd}${student.nisn ? ` · NISN ${student.nisn}` : ''} · Kelas ${student.classroom_name ?? '—'} · Tahun ${student.academic_year_code ?? '—'}`}
            actions={
              <div className="flex flex-wrap items-center gap-2">
                {context?.primary_role !== 'siswa' && (
                  <Link to={isOrtu ? '/ortu' : '/biodata'} className="btn-secondary">
                    <ArrowLeft className="h-4 w-4" /> Kembali
                  </Link>
                )}
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    setTab('pratinjau')
                    setTimeout(() => window.print(), 150)
                  }}
                >
                  <Printer className="h-4 w-4" /> Cetak A4
                </button>
              </div>
            }
          />
        </div>
      )}

      {isOrtu && !embedded && (
        <div className="no-print card card-pad mb-4 flex flex-col gap-3 border-brand-200 bg-brand-50/40 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-sm text-slate-800">
            <strong>Anda bertindak sebagai:</strong>{' '}
            <span className="text-xs text-slate-500">
              (pilihan ini dicatat di Audit Log saat menyimpan atau mengajukan biodata)
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(['ayah', 'ibu', 'wali'] as const).map((roleKey) => (
              <button
                key={roleKey}
                type="button"
                onClick={() => setActingAs(roleKey)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  effectiveActingAs === roleKey
                    ? 'bg-brand-600 text-white shadow-sm'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {roleKey === 'ayah' ? 'Ayah' : roleKey === 'ibu' ? 'Ibu' : 'Wali'}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Bar status & aksi workflow */}
      <div className="no-print card card-pad mb-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={statusMeta.tone}>
              {status.locked && <Lock className="h-3 w-3" />}
              Status: {statusMeta.label}
            </Badge>
            {status.needs_review && <Badge tone="amber">Perlu Ditinjau Walas</Badge>}
            <Badge tone={period.is_currently_open ? 'green' : 'slate'}>
              Periode Pengisian: {period.is_currently_open ? 'Dibuka' : 'Tutup'}
            </Badge>
            {canEdit && (
              <span className="text-xs text-slate-500">
                Tip: klik ikon pensil atau klik dua kali nilai untuk edit langsung.
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {permissions.can_submit && (
              <button
                type="button"
                className="btn-primary !py-1.5 text-xs"
                onClick={() => void handleSubmit()}
                disabled={busyAction}
              >
                <Send className="h-3.5 w-3.5" /> Ajukan Biodata
              </button>
            )}
            {permissions.can_validate && (
              <button
                type="button"
                className="btn-primary !py-1.5 text-xs"
                onClick={() => void handleValidate()}
                disabled={busyAction}
              >
                <ClipboardCheck className="h-3.5 w-3.5" /> Validasi Walas
              </button>
            )}
            {permissions.can_finalize && (
              <button
                type="button"
                className="btn-primary !py-1.5 text-xs"
                onClick={() => void handleFinalize()}
                disabled={busyAction}
              >
                <ShieldCheck className="h-3.5 w-3.5" /> Finalisasi & Kunci
              </button>
            )}
            {permissions.can_unlock && (
              <button
                type="button"
                className="btn-secondary !py-1.5 text-xs"
                onClick={() => setUnlockOpen(true)}
                disabled={busyAction}
              >
                <Unlock className="h-3.5 w-3.5" /> Buka Kunci
              </button>
            )}
          </div>
        </div>
      </div>

      {!period.is_currently_open && !permissions.can_edit_cat2_cat3 && status.status === 'draft' && (
        <div className="no-print mb-4">
          <Alert tone="warning" title="Masa Pengisian Sedang Ditutup">
            Periode pengisian biodata oleh Siswa/Orang Tua belum dibuka atau sudah berakhir. Hubungi Wali Kelas atau Operator.
          </Alert>
        </div>
      )}

      {error && (
        <div className="no-print mb-4">
          <Alert tone="error" title="Perhatian">{error}</Alert>
        </div>
      )}
      {msg && (
        <div className="no-print mb-4">
          <Alert tone="success" title="Tersimpan">{msg}</Alert>
        </div>
      )}

      {/* Tabs */}
      <div className="no-print mb-4 flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
        {(
          [
            { id: 'identitas', label: 'Identitas (Terkunci)', icon: Lock },
            { id: 'alamat', label: 'Alamat, Kontak & Suplemen', icon: FileText },
            { id: 'ortu', label: 'Orang Tua & Wali', icon: UserRound },
            { id: 'foto', label: 'Pas Foto 3x4', icon: Camera },
            { id: 'pratinjau', label: 'Pratinjau & Cetak A4', icon: Printer },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              tab === t.id
                ? 'bg-brand-600 text-white shadow-sm'
                : 'bg-white text-slate-600 hover:bg-slate-100'
            }`}
          >
            <t.icon className="h-3.5 w-3.5" /> {t.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Identitas Kategori 1 (Read-Only) */}
      {tab === 'identitas' && (
        <div className="card card-pad">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800">
            <Lock className="h-4 w-4 text-slate-500" />
            Data Identitas Utama (Kategori 1 — Terkunci Dapodik)
          </div>
          <p className="mb-4 text-xs text-slate-500">
            Kolom berikut bersifat mutlak mengikuti Dapodik dan dikunci oleh sistem. Jika ada kesalahan penulisan nama, tempat/tanggal lahir, jenis kelamin, agama, atau NISN, perbaiki melalui aplikasi Dapodik lalu lakukan Sinkron ulang.
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <LockedCat1Field label="Nama Lengkap" value={student.full_name.toUpperCase()} />
            <LockedCat1Field label="NIPD / Nomor Induk" value={student.nisd} />
            <LockedCat1Field label="NISN" value={student.nisn ?? '—'} />
            <LockedCat1Field label="Tempat Lahir" value={properCase(student.birth_place) || '—'} />
            <LockedCat1Field label="Tanggal Lahir" value={formatTanggalId(student.birth_date)} />
            <LockedCat1Field label="Jenis Kelamin" value={formatJenisKelamin(student.gender)} />
            <LockedCat1Field label="Agama" value={student.religion ?? '—'} />
            <LockedCat1Field label="Rombel Aktif" value={student.classroom_name ?? '—'} />
          </div>
        </div>
      )}

      {/* Tab 2: Alamat, Kontak & Suplemen */}
      {tab === 'alamat' && (
        <div className="space-y-4">
          <div className="card card-pad">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-800">Alamat & Kontak Peserta Didik</h3>
              <span className="text-xs text-slate-500">
                Hasil format cetak: <strong>{formattedStudentAddress}</strong>
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="sm:col-span-2 lg:col-span-3">
                <InlineField
                  label="Alamat Jalan / Blok / Perumahan"
                  value={cat2Val('address')}
                  canEdit={canEdit}
                  compareBadge={cat2Cmp('address')}
                  onSave={(v) => saveStudentFields({ address: v })}
                />
              </div>
              <InlineField
                label="RT"
                value={cat2Val('rt')}
                canEdit={canEdit}
                hint="Angka 1 digit otomatis diberi nol saat cetak (mis. 5 -> RT.05)"
                onSave={(v) => saveStudentFields({ rt: v })}
              />
              <InlineField
                label="RW"
                value={cat2Val('rw')}
                canEdit={canEdit}
                onSave={(v) => saveStudentFields({ rw: v })}
              />
              <InlineField
                label="Dusun (opsional)"
                value={supplements.dusun}
                canEdit={canEdit}
                hint="Disimpan sebagai data formulir; tidak dicetak di lembaran rapor"
                onSave={(v) => saveStudentFields({ dusun: v })}
              />
              <InlineField
                label="Kelurahan / Desa"
                value={cat2Val('kelurahan')}
                canEdit={canEdit}
                onSave={(v) => saveStudentFields({ kelurahan: v })}
              />
              <InlineField
                label="Kecamatan"
                value={cat2Val('kecamatan')}
                canEdit={canEdit}
                onSave={(v) => saveStudentFields({ kecamatan: v })}
              />
              <InlineField
                label="Telepon Rumah"
                value={cat2Val('phone_home')}
                canEdit={canEdit}
                compareBadge={cat2Cmp('phone_home')}
                onSave={(v) => saveStudentFields({ phone_home: v })}
              />
              <InlineField
                label="Nomor HP Siswa"
                value={cat2Val('phone_mobile')}
                canEdit={canEdit}
                compareBadge={cat2Cmp('phone_mobile')}
                onSave={(v) => saveStudentFields({ phone_mobile: v })}
              />
              <InlineField
                label="Sekolah Asal (SD/MI)"
                value={cat2Val('previous_school')}
                canEdit={canEdit}
                compareBadge={cat2Cmp('previous_school')}
                onSave={(v) => saveStudentFields({ previous_school: v })}
              />
              <InlineField
                label="Anak ke-"
                type="number"
                value={cat2Val('child_order')}
                canEdit={canEdit}
                compareBadge={cat2Cmp('child_order')}
                onSave={(v) => saveStudentFields({ child_order: v })}
              />
            </div>
          </div>

          <div className="card card-pad">
            <h3 className="mb-3 text-sm font-semibold text-slate-800">Keterangan Keluarga & Penerimaan</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <InlineField
                label="Status dalam Keluarga"
                type="select"
                value={supplements.status_dalam_keluarga}
                options={STATUS_KELUARGA_OPTIONS.map((o) => ({ value: o, label: o }))}
                canEdit={canEdit}
                onSave={(v) => saveStudentFields({ status_dalam_keluarga: v })}
              />
              <InlineField
                label="Jenis Tinggal"
                type="select"
                value={supplements.jenis_tinggal}
                options={JENIS_TINGGAL_OPTIONS.map((o) => ({ value: o, label: o }))}
                canEdit={canEdit}
                onSave={(v) => saveStudentFields({ jenis_tinggal: v })}
              />
              <InlineField
                label="Diterima di Kelas"
                value={supplements.admitted_class}
                canEdit={canEdit}
                hint="Contoh: 7.A (dicetak VII A)"
                onSave={(v) => saveStudentFields({ admitted_class: v })}
              />
              <InlineField
                label="Diterima Pada Tanggal"
                type="date"
                value={supplements.admitted_date}
                displayValue={supplements.admitted_date ? formatTanggalId(supplements.admitted_date) : ''}
                canEdit={canEdit}
                onSave={(v) => saveStudentFields({ admitted_date: v })}
              />
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Orang Tua & Wali */}
      {tab === 'ortu' && (
        <div className="space-y-4">
          {/* AYAH */}
          <GuardianCard
            title="Data Ayah"
            relation="ayah"
            guardian={guardians.ayah}
            isAlive={ayahAlive}
            canEdit={canEdit}
            occupationOptions={occupationOptions}
            onToggleAlive={(alive) =>
              saveGuardianFields('ayah', {
                is_alive: alive,
                occupation: alive ? (guardians.ayah?.is_alive === false ? '' : guardians.ayah?.occupation ?? '') : DECEASED_OCCUPATION_LABEL,
              })
            }
            onSave={(payload) => saveGuardianFields('ayah', payload)}
            addressShortcuts={
              canEdit
                ? [
                    {
                      label: 'Samakan dengan Alamat Siswa',
                      onClick: () => void copyAddressToGuardian('ayah', 'siswa'),
                    },
                  ]
                : []
            }
          />

          {/* IBU */}
          <GuardianCard
            title="Data Ibu"
            relation="ibu"
            guardian={guardians.ibu}
            isAlive={ibuAlive}
            canEdit={canEdit}
            occupationOptions={occupationOptions}
            onToggleAlive={(alive) =>
              saveGuardianFields('ibu', {
                is_alive: alive,
                occupation: alive ? (guardians.ibu?.is_alive === false ? '' : guardians.ibu?.occupation ?? '') : DECEASED_OCCUPATION_LABEL,
              })
            }
            onSave={(payload) => saveGuardianFields('ibu', payload)}
            addressShortcuts={
              canEdit
                ? [
                    {
                      label: 'Samakan dengan Alamat Siswa',
                      onClick: () => void copyAddressToGuardian('ibu', 'siswa'),
                    },
                    {
                      label: 'Samakan dengan Alamat Ayah',
                      onClick: () => void copyAddressToGuardian('ibu', 'ayah'),
                    },
                  ]
                : []
            }
          />

          {/* MEMPUNYAI WALI + BLOK WALI */}
          <div className="card card-pad">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-800">Wali Peserta Didik</h3>
                <p className="text-xs text-slate-500">
                  Aktifkan jika peserta didik mempunyai wali selain Ayah/Ibu kandung atau tinggal bersama Wali.
                </p>
              </div>
              <div className="flex items-center gap-4 text-sm">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="has_guardian"
                    checked={!showWaliBlock}
                    disabled={!canEdit || supplements.jenis_tinggal === 'Wali'}
                    onChange={() => void saveStudentFields({ has_guardian: false })}
                  />
                  <span>Tidak</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="has_guardian"
                    checked={showWaliBlock}
                    disabled={!canEdit}
                    onChange={() => void saveStudentFields({ has_guardian: true })}
                  />
                  <span>Ya, Mempunyai Wali</span>
                </label>
              </div>
            </div>

            {supplements.jenis_tinggal === 'Wali' && (
              <div className="mt-3 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                Jenis Tinggal adalah <strong>Wali</strong> — blok Data Wali wajib dilengkapi seluruhnya sebelum pengajuan.
              </div>
            )}

            {showWaliBlock && (
              <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
                <div className="flex flex-wrap justify-end gap-2">
                  {canEdit && (
                    <button
                      type="button"
                      className="btn-secondary !px-2.5 !py-1 text-xs"
                      onClick={() => void copyAddressToGuardian('wali', 'siswa')}
                    >
                      <Copy className="h-3.5 w-3.5" /> Samakan dengan Alamat Siswa
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <InlineField
                    label="Nama Lengkap Wali"
                    value={guardians.wali?.full_name}
                    canEdit={canEdit}
                    onSave={(v) => saveGuardianFields('wali', { full_name: v })}
                  />
                  <InlineField
                    label="Hubungan dengan Siswa"
                    type="select"
                    value={guardians.wali?.hubungan_wali}
                    options={waliRelationOptions}
                    canEdit={canEdit}
                    onSave={(v) => saveGuardianFields('wali', { hubungan_wali: v })}
                  />
                  {guardians.wali?.hubungan_wali === 'Lainnya' && (
                    <InlineField
                      label="Sebutkan Hubungan Wali"
                      value={guardians.wali?.hubungan_wali_lainnya}
                      canEdit={canEdit}
                      onSave={(v) => saveGuardianFields('wali', { hubungan_wali_lainnya: v })}
                    />
                  )}
                  <InlineField
                    label="Pekerjaan Wali"
                    type="select"
                    value={guardians.wali?.occupation}
                    displayValue={guardians.wali?.occupation ? formatPekerjaan(guardians.wali.occupation) : ''}
                    options={occupationOptions}
                    canEdit={canEdit}
                    onSave={(v) => saveGuardianFields('wali', { occupation: v })}
                  />
                  <InlineField
                    label="Telepon / HP Wali"
                    value={guardians.wali?.phone}
                    canEdit={canEdit}
                    onSave={(v) => saveGuardianFields('wali', { phone: v })}
                  />
                  <InlineField
                    label="Tahun Lahir Wali"
                    type="number"
                    value={guardians.wali?.birth_year ? String(guardians.wali.birth_year) : ''}
                    canEdit={canEdit}
                    onSave={(v) => saveGuardianFields('wali', { birth_year: v })}
                  />
                  <div className="sm:col-span-2 lg:col-span-3">
                    <InlineField
                      label="Alamat Wali"
                      value={guardians.wali?.address}
                      canEdit={canEdit}
                      onSave={(v) => saveGuardianFields('wali', { address: v })}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 4: Pas Foto 3x4 */}
      {tab === 'foto' && (
        <div className="card card-pad">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
            <div className="h-[160px] w-[120px] shrink-0 overflow-hidden rounded-lg border border-slate-300 bg-slate-100">
              {photoUrl ? (
                <img src={photoUrl} alt="Pas Foto Siswa" className="h-full w-full object-cover object-top" />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center text-xs text-slate-400">
                  <Camera className="mb-1 h-6 w-6" />
                  Belum ada foto
                </div>
              )}
            </div>
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-800">Pas Foto Rapor 3 x 4</h3>
              <p className="text-xs text-slate-500">
                Foto dipotong otomatis 3:4 dari bagian atas saat dicetak. Unggah foto hanya dapat dilakukan oleh Admin/Operator atau Wali Kelas.
              </p>
              {permissions.can_upload_photo && (
                <label className="btn-primary inline-flex cursor-pointer">
                  {uploadingPhoto ? <Spinner /> : <Upload className="h-4 w-4" />}
                  {uploadingPhoto ? 'Mengunggah...' : 'Unggah Pas Foto (JPG/PNG, maks 1 MB)'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png"
                    className="hidden"
                    disabled={uploadingPhoto}
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      e.target.value = ''
                      void handlePhotoUpload(f)
                    }}
                  />
                </label>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab 5: Pratinjau & Cetak A4 */}
      {tab === 'pratinjau' && (
        <div className="space-y-4">
          <div className="no-print flex items-center justify-between rounded-lg border border-slate-200 bg-white px-4 py-3">
            <div className="flex items-center gap-2 text-xs text-slate-600">
              <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              {status.status === 'final'
                ? 'Dokumen berstatus FINAL (tanpa watermark DRAFT).'
                : 'Dokumen belum berstatus FINAL — cetakan menyertakan watermark DRAFT.'}
            </div>
            <button type="button" className="btn-primary" onClick={() => window.print()}>
              <Printer className="h-4 w-4" /> Cetak / Simpan PDF (A4)
            </button>
          </div>
          <div className="overflow-x-auto pb-6">
            <BiodataSheet
              item={detail}
              printSettings={detail.print_settings}
              kepsek={detail.kepsek}
              regions={detail.regions}
              photoUrl={photoUrl}
              logoUrl={logoUrl}
              stampUrl={stampUrl}
              signatureUrl={signatureUrl}
            />
          </div>
        </div>
      )}

      {/* Modal Buka Kunci (Admin) */}
      {unlockOpen && (
        <Modal
          onClose={() => setUnlockOpen(false)}
          title="Buka Kunci Biodata"
        >
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              Biodata yang sudah difinalisasi akan dikembalikan ke status <strong>Draf</strong> agar dapat diperbaiki. Alasan pembukaan kunci wajib dicatat di Audit Log.
            </p>
            <div>
              <label className="label">Alasan Buka Kunci</label>
              <textarea
                className="input min-h-[80px]"
                placeholder="Contoh: Koreksi alamat/pekerjaan orang tua sesuai dokumen KK terbaru"
                value={unlockReason}
                onChange={(e) => setUnlockReason(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setUnlockOpen(false)}>
                Batal
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={busyAction || !unlockReason.trim()}
                onClick={() => void handleUnlock()}
              >
                {busyAction ? <Spinner /> : <Unlock className="h-4 w-4" />} Konfirmasi Buka Kunci
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}

function GuardianCard({
  title,
  relation,
  guardian,
  isAlive,
  canEdit,
  occupationOptions,
  onToggleAlive,
  onSave,
  addressShortcuts,
}: {
  title: string
  relation: 'ayah' | 'ibu'
  guardian: GuardianData | null
  isAlive: boolean
  canEdit: boolean
  occupationOptions: { value: string; label: string }[]
  onToggleAlive: (alive: boolean) => Promise<void>
  onSave: (payload: Record<string, unknown>) => Promise<void>
  addressShortcuts: { label: string; onClick: () => void }[]
}) {
  const [busyAlive, setBusyAlive] = useState(false)

  async function handleAliveChange(next: boolean) {
    setBusyAlive(true)
    try {
      await onToggleAlive(next)
    } finally {
      setBusyAlive(false)
    }
  }

  return (
    <div className="card card-pad">
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="text-sm font-semibold text-slate-800">{title}</h3>
          <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs">
            <span className="font-medium text-slate-500">Status Hidup:</span>
            <label className="inline-flex items-center gap-1 cursor-pointer">
              <input
                type="radio"
                name={`alive_${relation}`}
                checked={isAlive}
                disabled={!canEdit || busyAlive}
                onChange={() => void handleAliveChange(true)}
              />
              <span>Masih Hidup</span>
            </label>
            <label className="inline-flex items-center gap-1 cursor-pointer">
              <input
                type="radio"
                name={`alive_${relation}`}
                checked={!isAlive}
                disabled={!canEdit || busyAlive}
                onChange={() => void handleAliveChange(false)}
              />
              <span>Sudah Meninggal</span>
            </label>
          </div>
        </div>

        {addressShortcuts.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {addressShortcuts.map((s) => (
              <button
                key={s.label}
                type="button"
                className="btn-secondary !px-2.5 !py-1 text-xs"
                onClick={s.onClick}
              >
                <Copy className="h-3.5 w-3.5" /> {s.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <InlineField
          label={`Nama ${relation === 'ayah' ? 'Ayah' : 'Ibu'}`}
          value={guardian?.full_name}
          canEdit={canEdit}
          onSave={(v) => onSave({ full_name: v })}
        />
        <InlineField
          label={`Pekerjaan ${relation === 'ayah' ? 'Ayah' : 'Ibu'}`}
          type="select"
          value={isAlive ? guardian?.occupation : DECEASED_OCCUPATION_LABEL}
          displayValue={
            isAlive
              ? guardian?.occupation
                ? formatPekerjaan(guardian.occupation)
                : ''
              : '98 - Sudah Meninggal (otomatis)'
          }
          options={occupationOptions}
          canEdit={canEdit}
          disabled={!isAlive}
          hint={!isAlive ? 'Terkunci otomatis ke kode 98 (Sudah Meninggal)' : undefined}
          onSave={(v) => onSave({ occupation: v })}
        />
        <InlineField
          label={`Telepon / HP ${relation === 'ayah' ? 'Ayah' : 'Ibu'}`}
          value={guardian?.phone}
          canEdit={canEdit}
          disabled={!isAlive}
          onSave={(v) => onSave({ phone: v })}
        />
        <InlineField
          label="Tahun Lahir"
          type="number"
          value={guardian?.birth_year ? String(guardian.birth_year) : ''}
          canEdit={canEdit}
          onSave={(v) => onSave({ birth_year: v })}
        />
        <InlineField
          label="Pendidikan Terakhir"
          value={guardian?.education}
          canEdit={canEdit}
          onSave={(v) => onSave({ education: v })}
        />
        <div className="sm:col-span-2 lg:col-span-3">
          <InlineField
            label={`Alamat ${relation === 'ayah' ? 'Ayah' : 'Ibu'}`}
            value={guardian?.address}
            canEdit={canEdit}
            disabled={!isAlive}
            onSave={(v) => onSave({ address: v })}
          />
        </div>
      </div>
    </div>
  )
}
