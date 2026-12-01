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
const PeriodContext = createContext<PeriodState | undefined>(undefined)

function readSaved(): { academicYearId?: string; semesterId?: string } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? (JSON.parse(raw) as { academicYearId?: string; semesterId?: string }) : {}
  } catch {
    return {}
  }
}

export function PeriodProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [options, setOptions] = useState<PeriodOptions | null>(null)
  const [academicYearId, setAcademicYearId] = useState<string | null>(null)
  const [semesterId, setSemesterId] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    setLoading(true)
    const { data, error: rpcError } = await supabase.rpc('login_period_options')
    if (rpcError) {
      setError(rpcError.message)
      setLoading(false)
      return
    }
    const parsed = (data as PeriodOptions | null) ?? null
    setOptions(parsed)
    setError(null)

    const years = parsed?.academic_years ?? []
    const sems = parsed?.semesters ?? []
    const saved = readSaved()

    const year =
      years.find((y) => y.id === saved.academicYearId) ??
      years.find((y) => y.id === parsed?.active_academic_year_id) ??
      years.find((y) => y.is_active) ??
      years[0] ??
      null

    const semester =
      sems.find((s) => s.id === saved.semesterId && s.academic_year_id === year?.id) ??
      sems.find((s) => s.id === parsed?.active_semester_id && s.academic_year_id === year?.id) ??
      sems.find((s) => s.academic_year_id === year?.id && s.is_active) ??
      sems.find((s) => s.academic_year_id === year?.id) ??
      null

    setAcademicYearId(year?.id ?? null)
    setSemesterId(semester?.id ?? null)
    setLoading(false)
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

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
      refresh,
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
    refresh,
  ])

  return <PeriodContext.Provider value={value}>{children}</PeriodContext.Provider>
}

export function usePeriod() {
  const ctx = useContext(PeriodContext)
  if (!ctx) throw new Error('usePeriod harus dipakai di dalam PeriodProvider')
  return ctx
}
