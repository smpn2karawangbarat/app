import { describe, expect, it } from 'vitest'
import {
  formatAlamat,
  formatJenisKelamin,
  formatKelasRomawi,
  formatPekerjaan,
  formatTanggalId,
  isDeceasedOccupation,
  padRtRw,
  properCase,
  shouldShowWali,
  type RegionReferenceItem,
} from './biodata-format'

const KARAWANG_REGIONS: RegionReferenceItem[] = [
  { kecamatan: 'Karawang Barat', name: 'Karawang Kulon', type: 'Kelurahan' },
  { kecamatan: 'Karawang Barat', name: 'Nagasari', type: 'Kelurahan' },
  { kecamatan: 'Telukjambe Timur', name: 'Sukaluyu', type: 'Desa' },
]

describe('biodata-format', () => {
  it('properCase mempertahankan singkatan standar', () => {
    expect(properCase('sdn karawang kulon ii')).toBe('SDN Karawang Kulon II')
    expect(properCase('smp negeri 2')).toBe('SMP Negeri 2')
    expect(properCase('pns/tni/polri')).toBe('PNS/TNI/POLRI')
  })

  it('formatTanggalId memvalidasi tanggal kalender nyata', () => {
    expect(formatTanggalId('2014-07-17')).toBe('17 Juli 2014')
    expect(formatTanggalId('2012-02-30')).toBe('-')
    expect(formatTanggalId('')).toBe('-')
    expect(formatTanggalId(null)).toBe('-')
  })

  it('formatJenisKelamin & formatKelasRomawi', () => {
    expect(formatJenisKelamin('L')).toBe('Laki-Laki')
    expect(formatJenisKelamin('p')).toBe('Perempuan')
    expect(formatJenisKelamin(null)).toBe('-')
    expect(formatKelasRomawi('7.A')).toBe('VII A')
    expect(formatKelasRomawi('8B')).toBe('VIII B')
    expect(formatKelasRomawi('Kelas 9 c')).toBe('IX C')
  })

  it('padRtRw memberi nol di depan dan mengabaikan nol/strip', () => {
    expect(padRtRw('5')).toBe('05')
    expect(padRtRw('12')).toBe('12')
    expect(padRtRw('0')).toBeNull()
    expect(padRtRw('-')).toBeNull()
    expect(padRtRw('')).toBeNull()
  })

  it('formatAlamat membersihkan awalan ganda, RT/RW 1 digit, dan mencocokkan wilayah', () => {
    const res1 = formatAlamat(
      {
        address: 'jl. tuparev no. 10',
        rt: '3',
        rw: '09',
        kelurahan: 'Kel. Kel. Nagasari',
        kecamatan: 'Kec. Karawang Barat',
      },
      KARAWANG_REGIONS,
    )
    expect(res1.text).toBe('Jl. Tuparev No. 10 RT.03 RW.09 Kel. Nagasari Kec. Karawang Barat')
    expect(res1.regionUnlisted).toBe(false)

    // Fuzzy >= 0.8 ("Sukaluyuu" -> "Sukaluyu") & awalan ganda "Desa Desa"
    const res2 = formatAlamat(
      {
        address: 'perum btb blok c',
        rt: '0',
        rw: '-',
        kelurahan: 'Desa Desa Sukaluyuu',
        kecamatan: 'Telukjambe Timur',
      },
      KARAWANG_REGIONS,
    )
    expect(res2.text).toBe('Perum Btb Blok C Desa Sukaluyu Kec. Telukjambe Timur')
    expect(res2.regionUnlisted).toBe(false)

    // Wilayah di luar daftar -> dicetak tanpa awalan dan regionUnlisted = true
    const res3 = formatAlamat(
      {
        address: 'kp. baru',
        kelurahan: 'Desa Luar Daerah',
        kecamatan: 'Kecamatan Lain',
      },
      KARAWANG_REGIONS,
    )
    expect(res3.text).toBe('Kp. Baru Luar Daerah Kec. Lain')
    expect(res3.regionUnlisted).toBe(true)
  })

  it('shouldShowWali menangani wali sama dengan ayah/ibu serta hasGuardian / jenisTinggal', () => {
    expect(
      shouldShowWali({ waliName: 'Budi Santoso', ayahName: 'budi santoso', ibuName: 'Siti Aminah' }),
    ).toBe(false)
    expect(
      shouldShowWali({ waliName: 'Siti Aminah', ayahName: 'Budi Santoso', ibuName: 'siti aminah' }),
    ).toBe(false)
    expect(
      shouldShowWali({ waliName: 'Ahmad', ayahName: 'Budi', ibuName: 'Siti', hasGuardian: false }),
    ).toBe(false)
    expect(
      shouldShowWali({
        waliName: 'Ahmad',
        ayahName: 'Budi',
        ibuName: 'Siti',
        jenisTinggal: 'Wali',
      }),
    ).toBe(true)
    expect(
      shouldShowWali({ waliName: 'Ahmad', ayahName: 'Budi', ibuName: 'Siti', hasGuardian: true }),
    ).toBe(true)
  })

  it('formatPekerjaan dan isDeceasedOccupation menangani kode 98', () => {
    expect(formatPekerjaan('98')).toBe('Sudah Meninggal')
    expect(formatPekerjaan('5')).toBe('PNS/TNI/Polri')
    expect(isDeceasedOccupation('98')).toBe(true)
    expect(isDeceasedOccupation('Sudah Meninggal')).toBe(true)
    expect(isDeceasedOccupation('Wiraswasta')).toBe(false)
  })
})
