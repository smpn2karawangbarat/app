import { Link, useLocation } from 'react-router-dom'
import { Clock, ArrowLeft, Home, Construction } from 'lucide-react'

export default function WipPage({ title, description }: { title?: string; description?: string }) {
  const location = useLocation()
  const label = title ?? 'Modul ini'
  return (
    <div>
      <div className="card card-pad">
        <div className="flex flex-col items-start gap-4 sm:flex-row">
          <div className="rounded-2xl bg-amber-50 p-4 text-amber-600">
            <Construction className="h-8 w-8" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold text-slate-900">{label}</h1>
              <span className="badge bg-amber-100 text-amber-700">
                <Clock className="h-3.5 w-3.5" /> Dalam Pengembangan
              </span>
            </div>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
              {description ??
                'Fitur ini direncanakan pada tahap berikutnya. Fondasi database, autentikasi, dan hak akses sudah disiapkan agar modul dapat dibangun tanpa mengubah skema inti.'}
            </p>
            <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
              Rute: <code>{location.pathname}</code> — belum tersedia. Label ini sengaja ditampilkan
              agar tidak ada fitur yang terkesan selesai sebelum diuji.
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link to="/" className="btn-primary">
                <Home className="h-4 w-4" /> Dashboard
              </Link>
              <Link to="/import" className="btn-secondary">
                <ArrowLeft className="h-4 w-4" /> Modul Import (tersedia)
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
