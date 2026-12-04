import { useEffect, useMemo, useState } from 'react'
import { Search, ArrowDown, ArrowUp, ArrowUpDown, Camera, Trash2, Upload, UserRound } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { supabase } from '../lib/supabase'
import { usePeriod } from '../context/PeriodContext'
import { fetchAllRows } from '../lib/fetch-all'
import { PageHeader, Spinner, Alert, EmptyState, Badge } from '../components/ui'
import { Modal } from '../components/Modal'
import { Pagination, usePagination } from '../components/Pagination'
import { TableExportToolbar } from '../components/TableExportToolbar'

interface StudentRow {
  id: string
  full_name: string
  nisd: string
  nisn: string | null
  gender: 'L' | 'P' | null
  status: string
}

interface MembershipRow {
  student_id: string
  academic_year_id: string
  is_active: boolean
  classroom: { id: string; name: string } | null
}

type SortKey = 'name' | 'kelas' | 'gender'
type SortDir = 'asc' | 'desc'

interface PhotoRow {
  student_id: string
  storage_path: string
  photo_type: string
}

interface PhotoItem {
  photo_type: string
  storage_path: string
  mime_type: string | null
  size_bytes: number | null
}

interface PhotoContext {
  student_id: string
  full_name: string
  cohort_code: string | null
  identifier: string
  can_manage: boolean
  photos: PhotoItem[]
}

export default function SiswaPage() {
  const { context } = useAuth()
  const { selectedAcademicYearId, selectedAcademicYear, selectedSemester } = usePeriod()
  const [students, setStudents] = useState<StudentRow[]>([])
  const [memberships, setMemberships] = useState<MembershipRow[]>([])
  const [photos, setPhotos] = useState<PhotoRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [classFilter, setClassFilter] = useState('all')
  const [tingkatFilter, setTingkatFilter] = useState('all')
  const [photoFilter, setPhotoFilter] = useState<'all' | 'has' | 'none'>('all')
  const [showPhotos, setShowPhotos] = useState(false)
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({})
  const [sortKey, setSortKey] = useState<SortKey>('name')
  const [sortDir, setSortDir] = useState<SortDir>('asc')
  const [photoFor, setPhotoFor] = useState<StudentRow | null>(null)
  const [photoCtx, setPhotoCtx] = useState<PhotoContext | null>(null)
  const [photoUrl, setPhotoUrl] = useState<string | null>(null)
  const [photoPath, setPhotoPath] = useState<string | null>(null)
  const [photoBusy, setPhotoBusy] = useState(false)
  const [photoError, setPhotoError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      setError(null)
      try {
        const [studentRows, membershipRows, photoRows] = await Promise.all([
          fetchAllRows<StudentRow>(
            'students',
            'id,full_name,nisd,nisn,gender,status',
            { orderBy: { column: 'full_name' } },
          ),
          fetchAllRows<MembershipRow>(
            'class_memberships',
            'student_id,academic_year_id,is_active,classroom:classrooms(id,name)',
            { filter: (q) => q.eq('is_active', true) },
          ),
          fetchAllRows<PhotoRow>(
            'student_photos',
            'student_id,storage_path,photo_type',
            { filter: (q) => q.eq('photo_type', 'profile') },
          ).catch(() => [] as PhotoRow[]),
        ])
        if (!cancelled) {
          setStudents(studentRows)
          setMemberships(membershipRows)
          setPhotos(photoRows)
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e))
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [])

  const classByStudent = useMemo(() => {
    const map = new Map<string, string>()
    const preferred = new Map<string, string>()
    for (const m of memberships) {
      if (!m.classroom?.name) continue
      if (selectedAcademicYearId && m.academic_year_id === selectedAcademicYearId) {
        if (!preferred.has(m.student_id)) preferred.set(m.student_id, m.classroom.name)
      } else if (!map.has(m.student_id)) {
        map.set(m.student_id, m.classroom.name)
      }
    }
    for (const [id, name] of preferred) map.set(id, name)
    return map
  }, [memberships, selectedAcademicYearId])

  const classOptions = useMemo(() => {
    const names = new Set<string>()
    for (const m of memberships) {
      if (!m.classroom?.name) continue
      if (selectedAcademicYearId && m.academic_year_id !== selectedAcademicYearId) continue
      if (tingkatFilter !== 'all' && !m.classroom.name.startsWith(`${tingkatFilter}.`)) continue
      names.add(m.classroom.name)
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'id'))
  }, [memberships, selectedAcademicYearId, tingkatFilter])

  const photoByStudent = useMemo(() => {
    const map = new Map<string, string>()
    for (const p of photos) map.set(p.student_id, p.storage_path)
    return map
  }, [photos])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const out = students.filter((s) => {
      const kelas = classByStudent.get(s.id) ?? ''
      const hasPhoto = photoByStudent.has(s.id)
      if (tingkatFilter !== 'all' && !kelas.startsWith(`${tingkatFilter}.`)) return false
      if (classFilter === '__none__' && kelas) return false
      if (classFilter !== 'all' && classFilter !== '__none__' && kelas !== classFilter) return false
      if (photoFilter === 'has' && !hasPhoto) return false
      if (photoFilter === 'none' && hasPhoto) return false
      if (!q) return true
      return (
        s.full_name.toLowerCase().includes(q) ||
        s.nisd.toLowerCase().includes(q) ||
        (s.nisn ?? '').toLowerCase().includes(q) ||
        kelas.toLowerCase().includes(q)
      )
    })
    out.sort((a, b) => {
      const av =
        sortKey === 'name'
          ? a.full_name
          : sortKey === 'kelas'
            ? classByStudent.get(a.id) ?? ''
            : a.gender ?? ''
      const bv =
        sortKey === 'name'
          ? b.full_name
          : sortKey === 'kelas'
            ? classByStudent.get(b.id) ?? ''
            : b.gender ?? ''
      const cmp = av.localeCompare(bv, 'id', { numeric: true, sensitivity: 'base' })
      return sortDir === 'asc' ? cmp : -cmp
    })
    return out
  }, [students, query, classFilter, tingkatFilter, photoFilter, sortKey, sortDir, classByStudent, photoByStudent])

  const pagination = usePagination(filtered.length, 25)
  useEffect(() => {
    pagination.setPage(1)
  }, [query, classFilter, tingkatFilter, photoFilter, pagination.setPage])

  // Ambil signed URL hanya untuk foto pada halaman yang sedang tampil.
  useEffect(() => {
    if (!showPhotos) {
      setPhotoUrls({})
      return
    }
    const start = (pagination.page - 1) * pagination.pageSize
    const pageStudents = filtered.slice(start, start + pagination.pageSize)
    const paths = Array.from(
      new Set(
        pageStudents
          .map((s) => photoByStudent.get(s.id))
          .filter((p): p is string => Boolean(p)),
      ),
    )
    if (paths.length === 0) {
      setPhotoUrls({})
      return
    }
    let cancelled = false
    void (async () => {
      const { data } = await supabase.storage.from('student-photos').createSignedUrls(paths, 3600)
      if (cancelled) return
      const map: Record<string, string> = {}
      for (const item of data ?? []) {
        if (item.path && item.signedUrl) map[item.path] = item.signedUrl
      }
      setPhotoUrls(map)
    })()
    return () => {
      cancelled = true
    }
  }, [showPhotos, filtered, pagination.page, pagination.pageSize, photoByStudent])

  function toggleSort(key: SortKey) {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    else {
      setSortKey(key)
      setSortDir('asc')
    }
  }

  function SortIcon({ column }: { column: SortKey }) {
    if (sortKey !== column) return <ArrowUpDown className="ml-1 inline h-3.5 w-3.5 text-slate-400" />
    return sortDir === 'asc' ? (
      <ArrowUp className="ml-1 inline h-3.5 w-3.5 text-brand-600" />
    ) : (
      <ArrowDown className="ml-1 inline h-3.5 w-3.5 text-brand-600" />
    )
  }

  async function openPhoto(student: StudentRow) {
    setPhotoFor(student)
    setPhotoCtx(null)
    setPhotoUrl(null)
    setPhotoPath(null)
    setPhotoError(null)
    setPhotoBusy(true)
    const { data, error: err } = await supabase.rpc('student_photo_context', {
      p_student_id: student.id,
    })
    if (err) {
      setPhotoError(err.message)
      setPhotoBusy(false)
      return
    }
    const ctx = data as PhotoContext
    setPhotoCtx(ctx)
    const profile = (ctx.photos ?? []).find((p) => p.photo_type === 'profile')
    if (profile) {
      const { data: signed } = await supabase.storage
        .from('student-photos')
        .createSignedUrl(profile.storage_path, 3600)
      setPhotoUrl(signed?.signedUrl ?? null)
      setPhotoPath(profile.storage_path)
    } else if (ctx.cohort_code && ctx.identifier) {
      // File bisa saja sudah ada di folder Storage tetapi belum terindeks DB.
      // Coba ekstensi huruf kecil dan besar (Storage peka huruf besar/kecil).
      for (const ext of ['jpg', 'jpeg', 'png', 'JPG', 'JPEG', 'PNG']) {
        const path = `${ctx.cohort_code}/photo-profil/${ctx.identifier}.${ext}`
        const { data: signed, error: signErr } = await supabase.storage
          .from('student-photos')
          .createSignedUrl(path, 3600)
        if (!signErr && signed?.signedUrl) {
          setPhotoUrl(signed.signedUrl)
          setPhotoPath(path)
          break
        }
      }
    }
    setPhotoBusy(false)
  }

  async function uploadPhoto(file: File | null) {
    if (!file || !photoCtx || !photoFor) return
    setPhotoError(null)
    const allowed = ['image/jpeg', 'image/jpg', 'image/png']
    if (!allowed.includes(file.type)) {
      setPhotoError('Format harus JPG, JPEG, atau PNG.')
      return
    }
    if (file.size > 2097152) {
      setPhotoError('Ukuran maksimal 2 MB.')
      return
    }
    setPhotoBusy(true)
    try {
      const ext = (file.name.split('.').pop() || (file.type === 'image/png' ? 'png' : 'jpg')).toLowerCase()
      const cohort = photoCtx.cohort_code || 'lainnya'
      const path = `${cohort}/photo-profil/${photoCtx.identifier}.${ext}`
      const old = (photoCtx.photos ?? []).find((p) => p.photo_type === 'profile')
      const { error: uploadErr } = await supabase.storage
        .from('student-photos')
        .upload(path, file, { upsert: true, contentType: file.type })
      if (uploadErr) throw new Error(uploadErr.message)
      const { error: saveErr } = await supabase.rpc('save_student_photo', {
        p_student_id: photoCtx.student_id,
        p_photo_type: 'profile',
        p_storage_path: path,
        p_mime_type: file.type,
        p_size_bytes: file.size,
      })
      if (saveErr) throw new Error(saveErr.message)
      if (old && old.storage_path !== path) {
        await supabase.storage.from('student-photos').remove([old.storage_path])
      }
      await openPhoto(photoFor)
    } catch (e) {
      setPhotoError(e instanceof Error ? e.message : String(e))
      setPhotoBusy(false)
    }
  }

  async function deletePhoto() {
    if (!photoCtx || !photoFor) return
    if (!window.confirm('Hapus foto profil siswa ini?')) return
    setPhotoBusy(true)
    setPhotoError(null)
    const profile = (photoCtx.photos ?? []).find((p) => p.photo_type === 'profile')
    const { error: err } = await supabase.rpc('delete_student_photo', {
      p_student_id: photoCtx.student_id,
      p_photo_type: 'profile',
    })
    if (err) {
      setPhotoError(err.message)
      setPhotoBusy(false)
      return
    }
    const pathToRemove = profile?.storage_path ?? photoPath
    if (pathToRemove) await supabase.storage.from('student-photos').remove([pathToRemove])
    setPhotoUrl(null)
    setPhotoPath(null)
    await openPhoto(photoFor)
  }

  const exportRows = filtered.map((s, i) => [
    i + 1,
    s.full_name,
    s.nisd,
    s.nisn ?? '—',
    classByStudent.get(s.id) ?? '—',
    s.gender ?? '—',
    s.status,
  ])

  return (
    <div>
      <PageHeader
        title="Peserta Didik"
        description="Data siswa dan kelas dari keanggotaan rombel. Filter kelas, urutkan nama/kelas, lalu ekspor."
        actions={
          <TableExportToolbar
            title="Peserta Didik"
            subtitle={`${context?.school_name ?? ''} · ${selectedAcademicYear?.code ?? ''} ${
              selectedSemester?.name ?? ''
            }`}
            columns={['No', 'Nama', 'NIPD', 'NISN', 'Kelas', 'JK', 'Status']}
            rows={exportRows}
            disabled={filtered.length === 0}
          />
        }
      />

      {error && (
        <div className="mb-4">
          <Alert tone="error" title="Gagal memuat siswa">{error}</Alert>
        </div>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="relative max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            className="input pl-9"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nama / NIPD / NISN / kelas…"
          />
        </div>
        <select
          className="input max-w-[160px]"
          value={tingkatFilter}
          onChange={(e) => { setTingkatFilter(e.target.value); setClassFilter('all') }}
          aria-label="Filter tingkat"
        >
          <option value="all">Semua tingkat</option>
          <option value="7">Tingkat 7</option>
          <option value="8">Tingkat 8</option>
          <option value="9">Tingkat 9</option>
        </select>
        <select
          className="input max-w-[220px]"
          value={classFilter}
          onChange={(e) => setClassFilter(e.target.value)}
          aria-label="Filter kelas"
        >
          <option value="all">Semua kelas</option>
          {classOptions.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
          <option value="__none__">Tanpa kelas</option>
        </select>
        <select
          className="input max-w-[200px]"
          value={photoFilter}
          onChange={(e) => setPhotoFilter(e.target.value as 'all' | 'has' | 'none')}
          aria-label="Filter foto"
        >
          <option value="all">Semua foto</option>
          <option value="has">Sudah ada foto</option>
          <option value="none">Belum ada foto</option>
        </select>
        <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-600">
          <input
            type="checkbox"
            checked={showPhotos}
            onChange={(e) => setShowPhotos(e.target.checked)}
          />
          Tampilkan Foto
        </label>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Spinner /> Memuat siswa…
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          title="Tidak ada siswa"
          description="Ubah filter atau pastikan data siswa/anggota rombel sudah diimpor."
        />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100">
              <thead className="bg-slate-50">
                <tr>
                  <th className="th">No</th>
                  <th className="th">
                    <button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('name')}>
                      Nama <SortIcon column="name" />
                    </button>
                  </th>
                  <th className="th">NIPD</th>
                  <th className="th">NISN</th>
                  <th className="th">
                    <button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('kelas')}>
                      Kelas <SortIcon column="kelas" />
                    </button>
                  </th>
                  <th className="th">
                    <button type="button" className="inline-flex items-center hover:text-brand-700" onClick={() => toggleSort('gender')}>
                      JK <SortIcon column="gender" />
                    </button>
                  </th>
                  <th className="th">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagination.slice(filtered).map((s, idx) => (
                  <tr key={s.id} className="hover:bg-slate-50/60">
                    <td className="td text-slate-500">{(pagination.page - 1) * pagination.pageSize + idx + 1}</td>
                    <td className="td">
                      <div className="flex items-center gap-2">
                        {showPhotos && (
                          <div className="flex h-9 w-7 shrink-0 items-center justify-center overflow-hidden rounded border border-slate-200 bg-slate-50">
                            {photoByStudent.get(s.id) && photoUrls[photoByStudent.get(s.id)!] ? (
                              <img
                                src={photoUrls[photoByStudent.get(s.id)!]}
                                alt={`Foto ${s.full_name}`}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <UserRound className="h-4 w-4 text-slate-300" />
                            )}
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => void openPhoto(s)}
                          className="inline-flex items-center gap-1.5 text-left font-medium text-brand-700 hover:underline"
                          title="Lihat / ubah foto profil"
                        >
                          <Camera className="h-3.5 w-3.5 text-slate-400" />
                          {s.full_name}
                        </button>
                      </div>
                    </td>
                    <td className="td font-mono text-xs">{s.nisd}</td>
                    <td className="td font-mono text-xs">{s.nisn || '—'}</td>
                    <td className="td">
                      {classByStudent.get(s.id) ? (
                        <Badge tone="blue">{classByStudent.get(s.id)}</Badge>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="td">{s.gender ?? '—'}</td>
                    <td className="td">{s.status}</td>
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
            itemLabel="siswa"
          />
        </div>
      )}

      {photoFor && (
        <Modal
          title={`Foto Profil · ${photoFor.full_name}`}
          description="Walas/Admin dapat mengunggah JPG/JPEG/PNG maksimal 2 MB. Foto otomatis tampil jika sudah ada."
          onClose={() => setPhotoFor(null)}
          size="md"
        >
          <div className="space-y-4">
            {photoError && <Alert tone="error">{photoError}</Alert>}
            <div className="flex flex-col items-center gap-3">
              <div className="flex h-44 w-36 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                {photoBusy ? (
                  <Spinner />
                ) : photoUrl ? (
                  <img src={photoUrl} alt={`Foto ${photoFor.full_name}`} className="h-full w-full object-cover" />
                ) : (
                  <div className="flex flex-col items-center text-slate-400">
                    <UserRound className="h-14 w-14" />
                    <span className="mt-1 text-xs">Belum ada foto</span>
                  </div>
                )}
              </div>
              <div className="text-center text-xs text-slate-500">
                <div className="font-mono">NIPD {photoFor.nisd}{photoFor.nisn ? ` · NISN ${photoFor.nisn}` : ''}</div>
                <div>Kelas {classByStudent.get(photoFor.id) ?? '—'}</div>
                {photoCtx?.cohort_code && (
                  <div className="text-[11px] text-slate-400">
                    Folder: {photoCtx.cohort_code}/photo-profil/{photoCtx.identifier}
                  </div>
                )}
              </div>
            </div>

            {photoCtx?.can_manage ? (
              <div className="flex flex-wrap items-center justify-center gap-2">
                <label className="btn-secondary cursor-pointer">
                  <Upload className="h-4 w-4" /> Pilih Foto
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                    className="hidden"
                    onChange={(e) => void uploadPhoto(e.target.files?.[0] ?? null)}
                    disabled={photoBusy}
                  />
                </label>
                {photoUrl && (
                  <button type="button" className="btn-secondary text-red-600" onClick={() => void deletePhoto()} disabled={photoBusy}>
                    <Trash2 className="h-4 w-4" /> Hapus Foto
                  </button>
                )}
              </div>
            ) : (
              <p className="text-center text-xs text-slate-500">
                Hanya Walas kelas ini atau Admin/Operator yang dapat mengunggah foto.
              </p>
            )}

            <div className="flex justify-end">
              <button className="btn-secondary" onClick={() => setPhotoFor(null)}>Tutup</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
