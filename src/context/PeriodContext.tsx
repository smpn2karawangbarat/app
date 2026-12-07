import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { supabase } from '../lib/supabase'

export interface SchoolInfo {
  id: string
  name: string
  npsn: string | null
}

export interface AcademicYearOption {
  id: string
  code: string
  name: string
  is_active: boolean
}

export interface SemesterOption {
  id: string
  academic_year_id: string
  code: string
  name: string
  semester_no: number
  is_active: boolean
}

interface PeriodOptions {
  school: SchoolInfo | null
  academic_years: AcademicYearOption[]
  semesters: SemesterOption[]
  active_academic_year_id: string | null
  active_semester_id: string | null
}

interface PeriodState {
  loading: boolean
  error: string | null
  school: SchoolInfo | null
  academicYears: AcademicYearOption[]
  semesters: SemesterOption[]
  selectedAcademicYearId: string | null
  selectedSemesterId: string | null
  selectedAcademicYear: AcademicYearOption | null
  selectedSemester: SemesterOption | null
  semestersForYear: (academicYearId: string) => SemesterOption[]
  setAcademicYear: (id: string) => void
  setSemester: (id: string) => void
  refresh: () => Promise<void>
}

const STORAGE_KEY = 'sim.period.v1'
const OPTIONS_CACHE_KEY = 'sim.period.options.v1'
const OPTIONS_TTL_MS = 10 * 60 * 1000
const PeriodContext = createContext<PeriodState | undefined>(undefined)

/**
 * Fallback periode aktif untuk halaman login.
 * Tujuan: halaman login tidak memanggil `login_period_options` berulang kali
 * saat banyak siswa masuk bersamaan (query ini menjadi bottleneck).
 * Perbarui konstanta ini bila tahun pelajaran/semester aktif berubah.
 */
const FALLBACK_OPTIONS: PeriodOptions = {
  school: {
    id: '7cb68121-6293-44f6-abed-8a732122352c',
    name: 'SMPN 2 Karawang Barat',
    npsn: '20217931',
  },
  academic_years: [
    {
      id: 'bccc0392-5762-4c4a-9097-1e0e70e2dc75',
      code: '2026/2027',
      name: 'Tahun Pelajaran 2026/2027',
      is_active: true,
    },
  ],
  semesters: [
    {
      id: '2eb69f80-f79e-4c94-9578-a1148d90799c',
      academic_year_id: 'bccc0392-5762-4c4a-9097-1e0e70e2dc75',
      code: '20261',
      name: 'Ganjil',
      semester_no: 1,
      is_active: true,
    },
    {
      id: '4263b902-3fef-40ea-8a34-07fe0c74177f',
      academic_year_id: 'bccc0392-5762-4c4a-9097-1e0e70e2dc75',
      code: '20262',
      name: 'Genap',
      semester_no: 2,
      is_active: false,
    },
  ],
  active_academic_year_id: 'bccc0392-5762-4c4a-9097-1e0e70e2dc75',
  active_semester_id: '2eb69f80-f79e-4c94-9578-a1148d90799c',
}

function readSaved(): { academicYearId?: string; semesterId?: string } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? (JSON.parse(raw) as { academicYearId?: string; semesterId?: string }) : {}
  } catch {
    return {}
  }
}

function readOptionsCache(): { data: PeriodOptions; at: number } | null {
  try {
    const raw = localStorage.getItem(OPTIONS_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { data?: PeriodOptions; at?: number }
    if (!parsed.data || !Array.isArray(parsed.data.academic_years)) return null
    return { data: parsed.data, at: Number(parsed.at) || 0 }
  } catch {
    return null
  }
}

function writeOptionsCache(data: PeriodOptions) {
  try {
    localStorage.setItem(OPTIONS_CACHE_KEY, JSON.stringify({ data, at: Date.now() }))
  } catch {
    // abaikan (mode privat)
  }
}

function pickSelection(options: PeriodOptions, saved: { academicYearId?: string; semesterId?: string }) {
  const years = options.academic_years ?? []
  const sems = options.semesters ?? []
  const year =
    years.find((y) => y.id === saved.academicYearId) ??
    years.find((y) => y.id === options.active_academic_year_id) ??
    years.find((y) => y.is_active) ??
    years[0] ??
    null
  const semester =
    sems.find((s) => s.id === saved.semesterId && s.academic_year_id === year?.id) ??
    sems.find((s) => s.id === options.active_semester_id && s.academic_year_id === year?.id) ??
    sems.find((s) => s.academic_year_id === year?.id && s.is_active) ??
    sems.find((s) => s.academic_year_id === year?.id) ??
    null
  return { yearId: year?.id ?? null, semesterId: semester?.id ?? null }
}

export function PeriodProvider({ children }: { children: ReactNode }) {
  const initialCache = readOptionsCache()
  const initialOptions = initialCache?.data ?? FALLBACK_OPTIONS
  const initialPick = pickSelection(initialOptions, readSaved())

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [options, setOptions] = useState<PeriodOptions | null>(initialOptions)
  const [academicYearId, setAcademicYearId] = useState<string | null>(initialPick.yearId)
  const [semesterId, setSemesterId] = useState<string | null>(initialPick.semesterId)

  const fetchOptions = useCallback(async () => {
    setLoading(true)
    const { data, error: rpcError } = await supabase.rpc('login_period_options')
    if (rpcError) {
      setError(rpcError.message)
      setLoading(false)
      return
    }
    const parsed = (data as PeriodOptions | null) ?? null
    if (!parsed) {
      setError('Periode tidak tersedia')
      setLoading(false)
      return
    }
    setOptions(parsed)
    writeOptionsCache(parsed)
    setError(null)

    const pick = pickSelection(parsed, readSaved())
    setAcademicYearId(pick.yearId)
    setSemesterId(pick.semesterId)
    setLoading(false)
  }, [])

  // Saat halaman login: gunakan cache/fallback, JANGAN panggil DB.
  // Setelah login (hash bukan /login), ambil opsi terbaru di belakang layar.
  useEffect(() => {
    const cached = readOptionsCache()
    if (cached && Date.now() - cached.at < OPTIONS_TTL_MS) return
    if (window.location.hash.includes('/login') || window.location.hash.includes('/publik')) return
    void fetchOptions()
  }, [fetchOptions])

  useEffect(() => {
    const onHashChange = () => {
      if (window.location.hash.includes('/login') || window.location.hash.includes('/publik')) return
      const cached = readOptionsCache()
      if (cached && Date.now() - cached.at < OPTIONS_TTL_MS) return
      void fetchOptions()
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [fetchOptions])

  useEffect(() => {
    if (!academicYearId && !semesterId) return
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ academicYearId, semesterId }),
      )
    } catch {
      // localStorage dapat ditolak pada mode privat; abaikan.
    }
  }, [academicYearId, semesterId])

  const semestersForYear = useCallback(
    (yearId: string) => (options?.semesters ?? []).filter((s) => s.academic_year_id === yearId),
    [options],
  )

  const setAcademicYear = useCallback(
    (id: string) => {
      setAcademicYearId(id)
      const list = (options?.semesters ?? []).filter((s) => s.academic_year_id === id)
      const next =
        list.find((s) => s.is_active) ?? list[0] ?? null
      setSemesterId(next?.id ?? null)
    },
    [options],
  )

  const setSemester = useCallback(
    (id: string) => {
      const sem = (options?.semesters ?? []).find((s) => s.id === id) ?? null
      setSemesterId(id)
      if (sem) setAcademicYearId(sem.academic_year_id)
    },
    [options],
  )

  const value = useMemo<PeriodState>(() => {
    const academicYears = options?.academic_years ?? []
    const semesters = options?.semesters ?? []
    const selectedAcademicYear = academicYears.find((y) => y.id === academicYearId) ?? null
    const selectedSemester = semesters.find((s) => s.id === semesterId) ?? null
    return {
      loading,
      error,
      school: options?.school ?? null,
      academicYears,
      semesters,
      selectedAcademicYearId: academicYearId,
      selectedSemesterId: semesterId,
      selectedAcademicYear,
      selectedSemester,
      semestersForYear,
      setAcademicYear,
      setSemester,
      refresh: fetchOptions,
    }
  }, [
    loading,
    error,
    options,
    academicYearId,
    semesterId,
    semestersForYear,
    setAcademicYear,
    setSemester,
    fetchOptions,
  ])

  return <PeriodContext.Provider value={value}>{children}</PeriodContext.Provider>
}

export function usePeriod() {
  const ctx = useContext(PeriodContext)
  if (!ctx) throw new Error('usePeriod harus dipakai di dalam PeriodProvider')
  return ctx
}
