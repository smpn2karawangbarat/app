import { type ReactNode } from 'react'
import { Navigate, Outlet, Route, Routes, useLocation, Link } from 'react-router-dom'
import { ShieldAlert, LogOut, Home, Loader2 } from 'lucide-react'
import { useAuth } from './context/AuthContext'
import Layout from './components/Layout'
import LoginPage from './pages/LoginPage'
import DashboardPage from './pages/DashboardPage'
import ImportWizard from './pages/import/ImportWizard'
import ImportHistoryPage from './pages/import/ImportHistoryPage'
import SinkronDapodikPage from './pages/import/SinkronDapodikPage'
import DapodikComparePage from './pages/import/DapodikComparePage'
import WipPage from './pages/WipPage'
import ProfilePage from './pages/ProfilePage'
import AppearancePage from './pages/AppearancePage'
import EmailBelajarPage from './pages/EmailBelajarPage'
import EkskulPage from './pages/EkskulPage'
import RoomsPage from './pages/RoomsPage'
import MonitoringPage from './pages/MonitoringPage'
import AssessmentPage from './pages/AssessmentPage'
import LjoPage from './pages/LjoPage'
import PublicResultsPage from './pages/PublicResultsPage'
import BiodataPage from './pages/BiodataPage'
import BiodataFormPage from './pages/BiodataFormPage'
import BiodataPrintPage from './pages/BiodataPrintPage'
import BiodataSettingsPage from './pages/systems/BiodataSettingsPage'
import GuardianManagementPage from './pages/systems/GuardianManagementPage'
import ParentHomePage from './pages/ortu/ParentHomePage'
import ParentChildDetailPage from './pages/ortu/ParentChildDetailPage'
import ParentAccountPage from './pages/ortu/ParentAccountPage'
import {
  SekolahPage,
  TahunPelajaranPage,
  GuruPage,
  SiswaPage,
  RombelPage,
  MapelPage,
  PembelajaranPage,
} from './pages/dataConfigs'
import { UsersPage, AuditLogPage, SecurityPage } from './pages/systems/SystemPages'
import { NAV_GROUPS, canAccess, type NavItem } from './navigation'
import type { AppRole } from './lib/types'

function findItem(path: string): NavItem | undefined {
  for (const g of NAV_GROUPS) {
    const found = g.items.find((it) => it.to === path)
    if (found) return found
  }
  return undefined
}

function FullScreenLoader({ label }: { label: string }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-100 text-slate-500">
      <Loader2 className="h-7 w-7 animate-spin text-brand-600" />
      <p className="text-sm">{label}</p>
    </div>
  )
}

function NoProfile() {
  const { signOut, context } = useAuth()
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 px-4">
      <div className="card card-pad max-w-md text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-600">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h1 className="text-lg font-semibold text-slate-900">Profil pengguna belum lengkap</h1>
        <p className="mt-2 text-sm text-slate-600">
          Akun autentikasi berhasil masuk, tetapi belum memiliki profil/role sekolah. Hubungi
          SuperAdmin untuk melengkapi data pengguna.
        </p>
        {context?.email && <p className="mt-2 text-xs text-slate-400">{context.email}</p>}
        <button className="btn-secondary mt-4" onClick={() => void signOut()}>
          <LogOut className="h-4 w-4" /> Keluar
        </button>
      </div>
    </div>
  )
}

function Protected() {
  const { session, context, loading } = useAuth()
  const location = useLocation()

  if (loading) return <FullScreenLoader label="Memeriksa sesi…" />
  if (!session) return <Navigate to="/login" replace state={{ from: location }} />
  if (!context) return <NoProfile />
  return <Outlet />
}

function Guard({
  path,
  allowedRoles,
  children,
}: {
  path: string
  allowedRoles?: AppRole[] | 'all'
  children: ReactNode
}) {
  const { context } = useAuth()
  const item = findItem(path)
  const roles: AppRole[] = context?.roles?.length
    ? context.roles
    : context
      ? [context.primary_role]
      : []

  const effectiveRoles = allowedRoles ?? item?.roles
  if (effectiveRoles && !canAccess(effectiveRoles, roles)) {
    return (
      <div className="card card-pad text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-600">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h1 className="text-lg font-semibold text-slate-900">Akses ditolak</h1>
        <p className="mt-1 text-sm text-slate-500">
          Peran Anda tidak memiliki kewenangan untuk membuka halaman ini. Halaman tetap dijaga oleh
          RLS di sisi database.
        </p>
        <Link to="/" className="btn-secondary mt-4">
          <Home className="h-4 w-4" /> Kembali ke Dashboard
        </Link>
      </div>
    )
  }

  return <>{children}</>
}

const PAGE_ELEMENTS: Record<string, ReactNode> = {
  '/': <DashboardPage />,
  '/sekolah': <SekolahPage />,
  '/tahun-pelajaran': <TahunPelajaranPage />,
  '/guru': <GuruPage />,
  '/siswa': <SiswaPage />,
  '/rombel': <RombelPage />,
  '/ruang': <RoomsPage />,
  '/mapel': <MapelPage />,
  '/pembelajaran': <PembelajaranPage />,
  '/email-belajar': <EmailBelajarPage />,
  '/akademik/penilaian': <AssessmentPage />,
  '/ljo': <LjoPage />,
  '/biodata': <BiodataPage />,
  '/biodata/saya': <BiodataFormPage />,
  '/kesiswaan/akun-ortu': <GuardianManagementPage />,
  '/kesiswaan/ekskul': <EkskulPage />,
  '/ortu': <ParentHomePage />,
  '/ortu/akun': <ParentAccountPage />,
  '/import': <ImportWizard />,
  '/import/sinkron': <SinkronDapodikPage />,
  '/import/pembanding': <DapodikComparePage />,
  '/import/riwayat': <ImportHistoryPage />,
  '/sistem/biodata-pengaturan': <BiodataSettingsPage />,
  '/sistem/pengguna': <UsersPage />,
  '/sistem/monitoring': <MonitoringPage />,
  '/sistem/audit': <AuditLogPage />,
  '/sistem/keamanan': <SecurityPage />,
}

function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 px-4">
      <div className="card card-pad max-w-md text-center">
        <div className="text-4xl font-black text-slate-300">404</div>
        <h1 className="mt-2 text-lg font-semibold text-slate-900">Halaman tidak ditemukan</h1>
        <p className="mt-1 text-sm text-slate-500">
          Rute yang Anda buka tidak tersedia pada Tahap 1.
        </p>
        <Link to="/" className="btn-primary mt-4">
          <Home className="h-4 w-4" /> Kembali ke Dashboard
        </Link>
      </div>
    </div>
  )
}

/** Rute navigasi: jika belum tersedia, tampilkan label "Dalam Pengembangan". */
function navRoutes() {
  const routes: { path: string; element: ReactNode }[] = []
  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      routes.push({
        path: item.to,
        element:
          item.status === 'wip' ? (
            <WipPage title={item.label} description={item.description} />
          ) : (
            PAGE_ELEMENTS[item.to] ?? <WipPage title={item.label} />
          ),
      })
    }
  }
  return routes
}

export default function App() {
  const { session, loading } = useAuth()

  return (
    <Routes>
      <Route
        path="/login"
        element={session && !loading ? <Navigate to="/" replace /> : <LoginPage />}
      />

      {/* Halaman publik tanpa login (hasil yang sudah dipublikasikan). */}
      <Route path="/publik/hasil" element={<PublicResultsPage />} />

      <Route element={<Protected />}>
        <Route element={<Layout />}>
          {navRoutes().map((r) => (
            <Route
              key={r.path}
              path={r.path}
              element={
                <Guard path={r.path}>
                  {r.element}
                </Guard>
              }
            />
          ))}
          <Route
            path="/biodata/cetak"
            element={
              <Guard
                path="/biodata/cetak"
                allowedRoles={['superadmin', 'operator', 'kepala_sekolah', 'wali_kelas']}
              >
                <BiodataPrintPage />
              </Guard>
            }
          />
          <Route
            path="/biodata/:studentId"
            element={
              <Guard
                path="/biodata/:studentId"
                allowedRoles={['superadmin', 'operator', 'kepala_sekolah', 'wali_kelas', 'siswa', 'orang_tua']}
              >
                <BiodataFormPage />
              </Guard>
            }
          />
          <Route
            path="/ortu/anak/:studentId"
            element={
              <Guard
                path="/ortu/anak/:studentId"
                allowedRoles={['orang_tua']}
              >
                <ParentChildDetailPage />
              </Guard>
            }
          />
          <Route
            path="/profil"
            element={
              <Guard path="/profil">
                <ProfilePage />
              </Guard>
            }
          />
          <Route
            path="/pengaturan/tampilan"
            element={
              <Guard path="/pengaturan/tampilan">
                <AppearancePage />
              </Guard>
            }
          />
        </Route>
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
