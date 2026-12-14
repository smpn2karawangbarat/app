export type AppRole =
  | 'superadmin'
  | 'operator'
  | 'kepala_sekolah'
  | 'guru'
  | 'wali_kelas'
  | 'siswa'
  | 'orang_tua'

export interface UserContext {
  user_id: string
  full_name: string
  email: string | null
  school_id: string
  school_name: string
  school_npsn: string
  primary_role: AppRole
  roles: AppRole[]
  teacher_id: string | null
  student_id: string | null
  homeroom_classroom_ids: string[]
}

export const ROLE_LABELS: Record<AppRole, string> = {
  superadmin: 'SuperAdmin',
  operator: 'Operator',
  kepala_sekolah: 'Kepala Sekolah',
  guru: 'Guru',
  wali_kelas: 'Wali Kelas',
  siswa: 'Siswa',
  orang_tua: 'Orang Tua/Wali',
}

export interface ImportResult {
  ok: boolean
  import_id?: string
  entity?: string
  status?: string
  error?: string
  message?: string
  total?: number
  success?: number
  update?: number
  skip?: number
  errorCount?: number
  review?: number
  issues?: ImportIssue[]
}

export interface ImportIssue {
  row?: number
  severity: 'error' | 'warning' | 'review' | string
  code: string
  message: string
}

export type ImportEntity =
  | 'school'
  | 'academic_period'
  | 'teacher'
  | 'student'
  | 'classroom'
  | 'class_membership'
  | 'subject'
  | 'teaching_assignment'

export interface ImportHistoryRow {
  id: string
  entity: ImportEntity
  status: string
  file_name: string | null
  row_count: number
  success_count: number
  update_count: number
  skip_count: number
  error_count: number
  review_count: number
  created_at: string
  rolled_back_at: string | null
  summary: Record<string, unknown> | null
}
