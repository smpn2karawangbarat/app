import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

export type Accent = 'emerald' | 'blue' | 'violet' | 'indigo' | 'teal' | 'rose' | 'slate'
export type FontSize = 'sm' | 'md' | 'lg'
export type Density = 'comfortable' | 'compact'
export type ColorMode = 'light' | 'dark' | 'system'

export interface Appearance {
  accent: Accent
  fontSize: FontSize
  density: Density
  mode: ColorMode
}

const STORAGE_KEY = 'sim.appearance.v1'

export const DEFAULT_APPEARANCE: Appearance = {
  accent: 'emerald',
  fontSize: 'md',
  density: 'comfortable',
  mode: 'light',
}

const ACCENTS: Accent[] = ['emerald', 'blue', 'violet', 'indigo', 'teal', 'rose', 'slate']
const FONT_SIZES: FontSize[] = ['sm', 'md', 'lg']
const DENSITIES: Density[] = ['comfortable', 'compact']
const MODES: ColorMode[] = ['light', 'dark', 'system']

function readSaved(): Appearance {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_APPEARANCE
    const parsed = JSON.parse(raw) as Partial<Appearance>
    return {
      accent: ACCENTS.includes(parsed.accent as Accent)
        ? (parsed.accent as Accent)
        : DEFAULT_APPEARANCE.accent,
      fontSize: FONT_SIZES.includes(parsed.fontSize as FontSize)
        ? (parsed.fontSize as FontSize)
        : DEFAULT_APPEARANCE.fontSize,
      density: DENSITIES.includes(parsed.density as Density)
        ? (parsed.density as Density)
        : DEFAULT_APPEARANCE.density,
      mode: MODES.includes(parsed.mode as ColorMode)
        ? (parsed.mode as ColorMode)
        : DEFAULT_APPEARANCE.mode,
    }
  } catch {
    return DEFAULT_APPEARANCE
  }
}

function resolveMode(mode: ColorMode): 'light' | 'dark' {
  if (mode !== 'system') return mode
  if (typeof window === 'undefined') return 'light'
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function applyAppearance(a: Appearance) {
  const el = document.documentElement
  const resolved = resolveMode(a.mode)
  el.dataset.accent = a.accent
  el.dataset.font = a.fontSize
  el.dataset.density = a.density
  el.dataset.mode = resolved
  el.dataset.modeSetting = a.mode
  el.style.colorScheme = resolved
}

interface ThemeState {
  appearance: Appearance
  setAppearance: (patch: Partial<Appearance>) => void
  reset: () => void
}

const ThemeContext = createContext<ThemeState | undefined>(undefined)

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [appearance, setAppearanceState] = useState<Appearance>(() => readSaved())

  useEffect(() => {
    applyAppearance(appearance)
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(appearance))
    } catch {
      // Mode privat / localStorage diblokir: preferensi tetap berlaku sesi ini.
    }

    if (appearance.mode !== 'system' || typeof window === 'undefined') return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => applyAppearance(appearance)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [appearance])

  const setAppearance = useCallback((patch: Partial<Appearance>) => {
    setAppearanceState((prev) => ({ ...prev, ...patch }))
  }, [])

  const reset = useCallback(() => {
    setAppearanceState(DEFAULT_APPEARANCE)
  }, [])

  const value = useMemo<ThemeState>(
    () => ({ appearance, setAppearance, reset }),
    [appearance, setAppearance, reset],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme() {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme harus dipakai di dalam ThemeProvider')
  return ctx
}
