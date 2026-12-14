import {
  cleanOptionalText,
  formatAlamat,
  formatJenisKelamin,
  formatKelasRomawi,
  formatPekerjaan,
  formatTanggalId,
  properCase,
  shouldShowWali,
  type RegionReferenceItem,
} from '../lib/biodata-format'
import type {
  BiodataPrintSettings,
  BiodataSupplements,
  BiodataWorkflowStatus,
  Cat2FieldEntry,
  GuardianData,
  KepsekInfo,
} from '../lib/biodata-types'

export interface BiodataSheetItem {
  student: {
    id: string
    full_name: string
    nisd: string
    nisn: string | null
    gender: 'L' | 'P' | null
    birth_place: string | null
    birth_date: string | null
    religion: string | null
    classroom_name: string | null
  }
  cat2: Record<string, Cat2FieldEntry>
  supplements: Partial<BiodataSupplements>
  guardians: {
    ayah: GuardianData | null
    ibu: GuardianData | null
    wali: GuardianData | null
  }
  status: {
    status: BiodataWorkflowStatus
  }
}

export interface BiodataSheetProps {
  item: BiodataSheetItem
  printSettings: Partial<BiodataPrintSettings>
  kepsek: KepsekInfo | null
  regions: RegionReferenceItem[]
  photoUrl?: string | null
  logoUrl?: string | null
  stampUrl?: string | null
  signatureUrl?: string | null
}

function getCat2(cat2: Record<string, Cat2FieldEntry>, key: string): string | null {
  return cleanOptionalText(cat2?.[key]?.effective ?? cat2?.[key]?.sim ?? cat2?.[key]?.dapodik)
}

function GreySilhouette() {
  return (
    <svg viewBox="0 0 120 160" className="h-full w-full bg-slate-100 text-slate-300" aria-hidden="true">
      <rect width="120" height="160" fill="#f1f5f9" />
      <circle cx="60" cy="54" r="24" fill="#cbd5e1" />
      <path d="M20 144c0-25 18-42 40-42s40 17 40 42v16H20v-16z" fill="#cbd5e1" />
      <text x="60" y="152" textAnchor="middle" fontSize="10" fill="#94a3b8" fontFamily="sans-serif">
        3 x 4
      </text>
    </svg>
  )
}

export function BiodataSheet({
  item,
  printSettings,
  kepsek,
  regions,
  photoUrl,
  logoUrl,
  stampUrl,
  signatureUrl,
}: BiodataSheetProps) {
  const { student, cat2, supplements, guardians, status } = item
  const isDraft = status.status !== 'final'

  const nisLabel = cleanOptionalText(student.nisn)
    ? `${student.nisd} / ${student.nisn}`
    : student.nisd

  const ttlPlace = properCase(student.birth_place)
  const ttlDate = formatTanggalId(student.birth_date)
  const ttl = ttlPlace && ttlDate !== '-' ? `${ttlPlace}, ${ttlDate}` : ttlPlace || ttlDate

  const alamatSiswa = formatAlamat(
    {
      address: getCat2(cat2, 'address'),
      rt: getCat2(cat2, 'rt'),
      rw: getCat2(cat2, 'rw'),
      kelurahan: getCat2(cat2, 'kelurahan'),
      kecamatan: getCat2(cat2, 'kecamatan'),
    },
    regions,
  )

  const telpSiswa = getCat2(cat2, 'phone_home') ?? getCat2(cat2, 'phone_mobile') ?? '-'
  const sekolahAsal = properCase(getCat2(cat2, 'previous_school')) || '-'
  const kelasDiterima = formatKelasRomawi(supplements.admitted_class || student.classroom_name)
  const tglDiterima = formatTanggalId(supplements.admitted_date)

  const ayahName = properCase(guardians.ayah?.full_name ?? getCat2(cat2, 'father_name')) || '-'
  const ibuName = properCase(guardians.ibu?.full_name ?? getCat2(cat2, 'mother_name')) || '-'

  const rawOrtuAddr = cleanOptionalText(guardians.ayah?.address) ?? cleanOptionalText(guardians.ibu?.address)
  const alamatOrtu = rawOrtuAddr
    ? formatAlamat({ address: rawOrtuAddr }, regions).text
    : alamatSiswa.text

  const telpOrtu = cleanOptionalText(guardians.ayah?.phone) ?? cleanOptionalText(guardians.ibu?.phone) ?? '-'

  const ayahOcc = guardians.ayah?.is_alive === false
    ? 'Sudah Meninggal'
    : formatPekerjaan(guardians.ayah?.occupation ?? getCat2(cat2, 'father_occupation'))
  const ibuOcc = guardians.ibu?.is_alive === false
    ? 'Sudah Meninggal'
    : formatPekerjaan(guardians.ibu?.occupation ?? getCat2(cat2, 'mother_occupation'))

  const showWali = shouldShowWali({
    waliName: guardians.wali?.full_name ?? getCat2(cat2, 'guardian_name'),
    ayahName: guardians.ayah?.full_name ?? getCat2(cat2, 'father_name'),
    ibuName: guardians.ibu?.full_name ?? getCat2(cat2, 'mother_name'),
    hasGuardian: supplements.has_guardian ?? null,
    jenisTinggal: supplements.jenis_tinggal ?? null,
  })

  const waliName = showWali ? properCase(guardians.wali?.full_name ?? getCat2(cat2, 'guardian_name')) || '-' : '-'
  const waliAddr = showWali && cleanOptionalText(guardians.wali?.address)
    ? formatAlamat({ address: guardians.wali?.address }, regions).text
    : '-'
  const waliPhone = showWali ? cleanOptionalText(guardians.wali?.phone) ?? '-' : '-'
  const waliOcc = showWali
    ? formatPekerjaan(guardians.wali?.occupation ?? getCat2(cat2, 'guardian_occupation'))
    : '-'

  const city = properCase(printSettings.city) || 'Karawang'
  const signDate = formatTanggalId(printSettings.signing_date)
  const signLine = signDate !== '-' ? `${city}, ${signDate}` : `${city}, ................................`

  return (
    <div className="biodata-sheet mx-auto border border-slate-200 shadow-sm print:border-0 print:shadow-none">
      {isDraft && (
        <div
          className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center overflow-hidden"
          aria-hidden="true"
        >
          <div className="-rotate-30 select-none text-[88pt] font-bold tracking-[0.2em] text-red-500/15">
            DRAFT
          </div>
        </div>
      )}

      <div className="relative z-20">
        {logoUrl && (
          <div className="mb-2 flex justify-center">
            <img src={logoUrl} alt="Logo Sekolah" className="h-12 w-auto object-contain" />
          </div>
        )}

        <h2 className="mb-6 text-center text-[13pt] font-bold uppercase tracking-wide">
          IDENTITAS PESERTA DIDIK
        </h2>

        <table className="w-full border-collapse text-[10.5pt] leading-[1.45]">
          <colgroup>
            <col style={{ width: '26px' }} />
            <col style={{ width: '220px' }} />
            <col style={{ width: '14px' }} />
            <col />
          </colgroup>
          <tbody>
            <Row no="1." label="Nama Lengkap Peserta Didik" value={student.full_name.toUpperCase()} bold />
            <Row no="2." label="Nomor Induk / NISN" value={nisLabel} />
            <Row no="3." label="Tempat, Tanggal Lahir" value={ttl} />
            <Row no="4." label="Jenis Kelamin" value={formatJenisKelamin(student.gender)} />
            <Row no="5." label="Agama" value={cleanOptionalText(student.religion) ?? '-'} />
            <Row no="6." label="Status dalam Keluarga" value={cleanOptionalText(supplements.status_dalam_keluarga) ?? '-'} />
            <Row no="7." label="Anak ke" value={getCat2(cat2, 'child_order') ?? '-'} />
            <Row no="8." label="Alamat Peserta Didik" value={alamatSiswa.text} />
            <Row no="9." label="Nomor Telepon Rumah" value={telpSiswa} />
            <Row no="10." label="Sekolah Asal" value={sekolahAsal} />
            <tr>
              <td className="align-top py-0.5">11.</td>
              <td className="align-top py-0.5">Diterima di sekolah ini</td>
              <td className="align-top py-0.5"></td>
              <td className="align-top py-0.5"></td>
            </tr>
            <SubRow label="Di kelas" value={kelasDiterima} />
            <SubRow label="Pada tanggal" value={tglDiterima} />
            <Row no="12." label="Nama Orang Tua" value="" />
            <SubRow label="a. Ayah" value={ayahName} />
            <SubRow label="b. Ibu" value={ibuName} />
            <Row no="13." label="Alamat Orang Tua" value={alamatOrtu} />
            <SubRow label="Nomor Telepon Rumah / HP" value={telpOrtu} />
            <Row no="14." label="Pekerjaan Orang Tua" value="" />
            <SubRow label="a. Ayah" value={ayahOcc} />
            <SubRow label="b. Ibu" value={ibuOcc} />
            <Row no="15." label="Nama Wali Peserta Didik" value={waliName} />
            <Row no="16." label="Alamat Wali Peserta Didik" value={waliAddr} />
            <SubRow label="Nomor Telepon Rumah / HP" value={waliPhone} />
            <Row no="17." label="Pekerjaan Wali Peserta Didik" value={waliOcc} />
          </tbody>
        </table>

        <div className="mt-10 grid grid-cols-3 gap-4 px-4">
          {/* Kolom Kiri: Kosong */}
          <div></div>

          {/* Kolom Tengah: Pas Foto 3x4 */}
          <div className="flex justify-start">
            <div className="h-[4cm] w-[3cm] overflow-hidden border border-slate-400">
              {photoUrl ? (
                <img src={photoUrl} alt="Pas Foto 3x4" className="h-full w-full object-cover object-top" />
              ) : (
                <GreySilhouette />
              )}
            </div>
          </div>

          {/* Kolom Kanan: TTD Kepala Sekolah */}
          <div className="flex justify-start">
            <div className="relative min-w-[230px] text-[10.5pt]">
              <div>{signLine}</div>
              <div>Kepala Sekolah,</div>

              <div className="relative my-2 h-20 w-48">
                {stampUrl && (
                  <img
                    src={stampUrl}
                    alt="Stempel Sekolah"
                    className="pointer-events-none absolute -left-8 top-0 h-20 w-20 object-contain opacity-85"
                  />
                )}
                {signatureUrl && (
                  <img
                    src={signatureUrl}
                    alt="Tanda Tangan Kepala Sekolah"
                    className="pointer-events-none relative z-10 h-20 w-auto object-contain"
                  />
                )}
              </div>

              <div className="font-bold underline">{kepsek?.full_name || '................................'}</div>
              <div>NIP. {cleanOptionalText(kepsek?.nip) ?? '................................'}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function Row({ no, label, value, bold }: { no: string; label: string; value: string; bold?: boolean }) {
  return (
    <tr>
      <td className="align-top py-0.5">{no}</td>
      <td className="align-top py-0.5">{label}</td>
      <td className="align-top py-0.5">:</td>
      <td className={`align-top py-0.5 ${bold ? 'font-bold' : ''}`}>{value}</td>
    </tr>
  )
}

function SubRow({ label, value }: { label: string; value: string }) {
  return (
    <tr>
      <td className="align-top py-0.5"></td>
      <td className="align-top py-0.5 pl-4">{label}</td>
      <td className="align-top py-0.5">:</td>
      <td className="align-top py-0.5">{value}</td>
    </tr>
  )
}
