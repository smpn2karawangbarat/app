import type { ComponentType } from 'react'
import {
  LayoutDashboard,
  School,
  CalendarDays,
  Users,
  GraduationCap,
  DoorOpen,
  Building2,
  BookOpen,
  ClipboardList,
  Mail,
  Upload,
  History,
  GitCompare,
  PenLine,
  NotebookPen,
  CalendarCheck,
  MonitorPlay,
  Trophy,
  Sparkles,
  Library,
  BarChart3,
  FileText,
  IdCard,
  SlidersHorizontal,
  ShieldCheck,
  UserCog,
  ScrollText,
  Activity,
  Settings,
  type LucideProps,
} from 'lucide-react'
import type { AppRole } from './lib/types'

export type NavStatus = 'ready' | 'wip'

export interface NavItem {
  label: string
  to: string
  icon: ComponentType<LucideProps>
  status: NavStatus
  roles: AppRole[] | 'all'
  description?: string
}

export interface NavGroup {
  id: string
  label: string
  icon: ComponentType<LucideProps>
  items: NavItem[]
}

const ADMIN: AppRole[] = ['superadmin', 'operator']
const STAFF: AppRole[] = ['superadmin', 'operator', 'kepala_sekolah']
const ALL: AppRole[] = ['superadmin', 'operator', 'kepala_sekolah', 'guru', 'wali_kelas', 'siswa', 'orang_tua']

export const NAV_GROUPS: NavGroup[] = [
  {
    id: 'utama',
    label: 'Utama',
    icon: LayoutDashboard,
    items: [
      { label: 'Dashboard', to: '/', icon: LayoutDashboard, status: 'ready', roles: 'all' },
    ],
  },
  {
    id: 'referensi',
    label: 'Data Referensi',
    icon: School,
    items: [
      { label: 'Profil Sekolah', to: '/sekolah', icon: School, status: 'ready', roles: STAFF },
      { label: 'Tahun Pelajaran', to: '/tahun-pelajaran', icon: CalendarDays, status: 'ready', roles: STAFF },
      { label: 'Guru / PTK', to: '/guru', icon: Users, status: 'ready', roles: [...STAFF, 'guru', 'wali_kelas'] },
      { label: 'Peserta Didik', to: '/siswa', icon: GraduationCap, status: 'ready', roles: [...STAFF, 'guru', 'wali_kelas'] },
      { label: 'Rombel & Anggota', to: '/rombel', icon: DoorOpen, status: 'ready', roles: [...STAFF, 'guru', 'wali_kelas'] },
      { label: 'Ruang', to: '/ruang', icon: Building2, status: 'ready', roles: STAFF },
      { label: 'Mata Pelajaran', to: '/mapel', icon: BookOpen, status: 'ready', roles: STAFF },
      { label: 'Pembelajaran', to: '/pembelajaran', icon: ClipboardList, status: 'ready', roles: [...STAFF, 'guru', 'wali_kelas'] },
      { label: 'Email Belajar', to: '/email-belajar', icon: Mail, status: 'ready', roles: ADMIN },
    ],
  },
  {
    id: 'import',
    label: 'Import Dapodik',
    icon: Upload,
    items: [
      { label: 'Import Wizard', to: '/import', icon: Upload, status: 'ready', roles: ADMIN },
      { label: 'Sinkron Dapodik', to: '/import/sinkron', icon: Upload, status: 'ready', roles: ADMIN, description: 'Sinkronisasi Data Peserta Didik (Opsi A)' },
      { label: 'Halaman Pembanding', to: '/import/pembanding', icon: GitCompare, status: 'ready', roles: ADMIN, description: 'Rekonsiliasi Selisih Kategori 2' },
      { label: 'Riwayat Import', to: '/import/riwayat', icon: History, status: 'ready', roles: ADMIN },
    ],
  },
  {
    id: 'akademik',
    label: 'Akademik',
    icon: PenLine,
    items: [
      { label: 'Kegiatan Penilaian', to: '/akademik/penilaian', icon: PenLine, status: 'ready', roles: [...STAFF, 'guru', 'wali_kelas'] },
      { label: 'LJO', to: '/ljo', icon: MonitorPlay, status: 'ready', roles: ['siswa'] },
      { label: 'Jurnal Mengajar', to: '/akademik/jurnal', icon: NotebookPen, status: 'wip', roles: [...STAFF, 'guru', 'wali_kelas'] },
      { label: 'Presensi', to: '/akademik/presensi', icon: CalendarCheck, status: 'wip', roles: [...STAFF, 'guru', 'wali_kelas'] },
      { label: 'CBT / Ujian', to: '/akademik/cbt', icon: MonitorPlay, status: 'wip', roles: [...STAFF, 'guru'] },
    ],
  },
  {
    id: 'kesiswaan',
    label: 'Kesiswaan',
    icon: Trophy,
    items: [
      { label: 'Biodata Rapor', to: '/biodata', icon: IdCard, status: 'ready', roles: [...STAFF, 'wali_kelas'], description: 'Pengisian, validasi wali kelas, finalisasi, dan cetak A4 biodata' },
      { label: 'Biodata Saya', to: '/biodata/saya', icon: IdCard, status: 'ready', roles: ['siswa'], description: 'Lengkapi dan ajukan biodata rapor peserta didik' },
      { label: 'Akun Orang Tua', to: '/kesiswaan/akun-ortu', icon: Users, status: 'ready', roles: [...STAFF, 'wali_kelas'], description: 'Generator akun ortu-<NIPD>, kode tautan anak, dan kartu akses' },
      { label: 'Ekstrakurikuler', to: '/kesiswaan/ekskul', icon: Sparkles, status: 'ready', roles: [...STAFF, 'guru', 'wali_kelas'] },
      { label: 'Prestasi', to: '/kesiswaan/prestasi', icon: Trophy, status: 'wip', roles: [...STAFF, 'guru', 'wali_kelas'] },
      { label: 'Bimbingan Konseling', to: '/kesiswaan/bk', icon: Users, status: 'wip', roles: [...STAFF, 'guru', 'wali_kelas'] },
    ],
  },
  {
    id: 'lms',
    label: 'LMS',
    icon: Library,
    items: [
      { label: 'Materi & Tugas', to: '/lms/materi', icon: Library, status: 'wip', roles: [...STAFF, 'guru', 'wali_kelas', 'siswa'] },
      { label: 'Bank Soal', to: '/lms/bank-soal', icon: FileText, status: 'wip', roles: [...STAFF, 'guru'] },
    ],
  },
  {
    id: 'laporan',
    label: 'Laporan',
    icon: BarChart3,
    items: [
      { label: 'Rekap Akademik', to: '/laporan/akademik', icon: BarChart3, status: 'wip', roles: STAFF },
      { label: 'Ekspor e-Rapor', to: '/laporan/erapor', icon: FileText, status: 'wip', roles: [...STAFF, 'guru'] },
    ],
  },
  {
    id: 'sistem',
    label: 'Sistem',
    icon: Settings,
    items: [
      { label: 'Pengaturan Biodata', to: '/sistem/biodata-pengaturan', icon: SlidersHorizontal, status: 'ready', roles: ADMIN, description: 'Periode pengisian, Kepala Sekolah, TTD PNG, dan referensi wilayah' },
      { label: 'Pengguna & Role', to: '/sistem/pengguna', icon: UserCog, status: 'ready', roles: ['superadmin'] },
      { label: 'Monitoring Pengguna', to: '/sistem/monitoring', icon: Activity, status: 'ready', roles: [...STAFF, 'guru', 'wali_kelas'] },
      { label: 'Audit Log', to: '/sistem/audit', icon: ScrollText, status: 'ready', roles: ['superadmin', 'kepala_sekolah'] },
      { label: 'Keamanan & RLS', to: '/sistem/keamanan', icon: ShieldCheck, status: 'ready', roles: ['superadmin'] },
    ],
  },
  {
    id: 'ortu',
    label: 'Portal Orang Tua',
    icon: Users,
    items: [
      { label: 'Anak Saya', to: '/ortu', icon: Users, status: 'ready', roles: ['orang_tua'], description: 'Daftar anak tertaut dan informasi ringkas' },
      { label: 'Akun & Tautan', to: '/ortu/akun', icon: UserCog, status: 'ready', roles: ['orang_tua'], description: 'Pengaturan akun dan menautkan anak tambahan' },
    ],
  },
]

export function canAccess(roles: AppRole[] | 'all', userRoles: AppRole[]): boolean {
  if (roles === 'all') return true
  return roles.some((r) => userRoles.includes(r))
}

export const ALL_ROLES = ALL
