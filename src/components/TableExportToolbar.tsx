import * as XLSX from 'xlsx'
import { Copy, FileSpreadsheet, FileText, Printer } from 'lucide-react'

export interface TableExportToolbarProps {
  title: string
  subtitle?: string
  columns: string[]
  rows: (string | number)[][]
  disabled?: boolean
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'tabel'
}

export function TableExportToolbar({
  title,
  subtitle,
  columns,
  rows,
  disabled = false,
}: TableExportToolbarProps) {
  function copyTable() {
    const lines = [columns, ...rows].map((row) => row.map((c) => String(c ?? '')).join('\t'))
    navigator.clipboard
      .writeText(lines.join('\n'))
      .catch(() => window.prompt('Salin tabel berikut:', lines.join('\n')))
  }

  function downloadExcel() {
    const ws = XLSX.utils.aoa_to_sheet([columns, ...rows])
    ws['!cols'] = columns.map((c) => ({ wch: Math.max(12, Math.min(40, c.length + 6)) }))
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, title.slice(0, 31) || 'Data')
    XLSX.writeFile(wb, `${slug(title)}.xlsx`)
  }

  function printTable() {
    const win = window.open('', '_blank', 'width=1100,height=800')
    if (!win) {
      window.alert('Popup diblokir. Izinkan popup untuk mencetak/menyimpan PDF.')
      return
    }
    const head = columns.map((c) => `<th>${escapeHtml(c)}</th>`).join('')
    const body = rows
      .map(
        (row, i) =>
          `<tr>${row
            .map((c, j) =>
              j === 0
                ? `<td class="no">${escapeHtml(c)}</td>`
                : `<td>${escapeHtml(c)}</td>`,
            )
            .join('')}</tr>`,
      )
      .join('')
    win.document.write(`<!doctype html><html lang="id"><head><meta charset="utf-8">
      <title>${escapeHtml(title)}</title>
      <style>
        *{box-sizing:border-box} body{font-family:Segoe UI,Arial,sans-serif;color:#0f172a;padding:24px}
        h1{font-size:18px;margin:0 0 4px} p{margin:0 0 14px;color:#64748b;font-size:12px}
        table{border-collapse:collapse;width:100%;font-size:12px}
        th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left;vertical-align:top}
        th{background:#e2e8f0;font-weight:600}
        tr:nth-child(even) td{background:#f8fafc}
        td.no{text-align:right;color:#64748b;width:42px}
        @media print{body{padding:0} h1{font-size:16px} table{font-size:11px}}
      </style></head><body>
      <h1>${escapeHtml(title)}</h1>
      <p>${escapeHtml(subtitle ?? '')} · Dicetak ${new Date().toLocaleString('id-ID')}</p>
      <table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>
      <script>window.onload=function(){setTimeout(function(){window.print()},200)}</script>
      </body></html>`)
    win.document.close()
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        className="btn-secondary !px-2 !py-1 text-xs"
        onClick={copyTable}
        disabled={disabled}
        title="Salin ke clipboard"
      >
        <Copy className="h-3.5 w-3.5" /> Copy
      </button>
      <button
        type="button"
        className="btn-secondary !px-2 !py-1 text-xs"
        onClick={downloadExcel}
        disabled={disabled}
        title="Unduh Excel"
      >
        <FileSpreadsheet className="h-3.5 w-3.5" /> Excel
      </button>
      <button
        type="button"
        className="btn-secondary !px-2 !py-1 text-xs"
        onClick={printTable}
        disabled={disabled}
        title="Simpan sebagai PDF lewat dialog cetak"
      >
        <FileText className="h-3.5 w-3.5" /> PDF
      </button>
      <button
        type="button"
        className="btn-secondary !px-2 !py-1 text-xs"
        onClick={printTable}
        disabled={disabled}
        title="Cetak"
      >
        <Printer className="h-3.5 w-3.5" /> Print
      </button>
    </div>
  )
}
