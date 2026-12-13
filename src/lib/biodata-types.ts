import type { RegionReferenceItem } from './biodata-format'

export type BiodataWorkflowStatus = 'draft' | 'diajukan' | 'divalidasi_walas' | 'final'

export const BIODATA_STATUS_META: Record<
  BiodataWorkflowStatus,
  { label: string; tone: 'slate' | 'blue' | 'amber' | 'green' }
> = {
  draft: { label: 'Draf', tone: 'slate' },
  diajukan: { label: 'Diajukan', tone: 'amber' },
  divalidasi_walas: { label: 'Divalidasi Walas', tone: 'blue' },
  final: { label: 'Final', tone: 'green' },
}

export interface BiodataListItem {
  student_id: string
  full_name: string
  nisd: string
  nisn: string | null
  gender: 'L' | 'P' | null
  classroom_id: string | null
  classroom_name: string | null
  grade_level: number | null
  status: BiodataWorkflowStatus
  needs_review: boolean
  locked: boolean
  has_photo: boolean
  completeness_pct: number
  kelurahan: string | null
  kecamatan: string | null
  region_unlisted: boolean
  updated_at: string | null
}

export interface Cat2FieldEntry {
  sim: string | null
  dapodik: string | null
  effective: string | null
  compare_status: string | null
}

export interface GuardianData {
  id?: string
  relation: 'ayah' | 'ibu' | 'wali'
  full_name: string | null
  occupation: string | null
  phone: string | null
  address: string | null
  birth_year: number | null
  education: string | null
  is_alive: boolean | null
  hubungan_wali: string | null
  hubungan_wali_lainnya: string | null
  source?: string
}

export interface BiodataSupplements {
  status_dalam_keluarga: string | null
  jenis_tinggal: string | null
  admitted_class: string | null
  admitted_date: string | null
  dusun: string | null
  has_guardian: boolean | null
  notes: string | null
}

export interface KepsekInfo {
  id?: string
  academic_year_id?: string | null
  academic_year_code?: string | null
  full_name: string
  nip: string | null
  signature_path: string | null
  valid_from?: string | null
  valid_to?: string | null
  is_default?: boolean
  is_active?: boolean
}

export interface BiodataPrintSettings {
  city: string | null
  signing_date: string | null
  logo_path: string | null
  stamp_path: string | null
}

export interface BiodataDetailData {
  student: {
    id: string
    full_name: string
    nisd: string
    nisn: string | null
    gender: 'L' | 'P' | null
    birth_place: string | null
    birth_date: string | null
    religion: string | null
    classroom_id: string | null
    classroom_name: string | null
    grade_level: number | null
    academic_year_id: string | null
    academic_year_code: string | null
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
    needs_review: boolean
    locked: boolean
    submitted_at: string | null
    submitted_by_name: string | null
    validated_at: string | null
    validated_by_name: string | null
  }
  period: {
    academic_year_id: string | null
    academic_year_code: string | null
    is_open: boolean
    opens_at: string | null
    closes_at: string | null
    is_currently_open: boolean
  }
  photo: {
    storage_path: string | null
    cohort_code: string | null
    identifier: string | null
  }
  print_settings: Partial<BiodataPrintSettings>
  kepsek: KepsekInfo | null
  regions: RegionReferenceItem[]
  permissions: {
    can_edit_cat2_cat3: boolean
    can_submit: boolean
    can_validate: boolean
    can_finalize: boolean
    can_unlock: boolean
    can_upload_photo: boolean
    can_print: boolean
  }
}
