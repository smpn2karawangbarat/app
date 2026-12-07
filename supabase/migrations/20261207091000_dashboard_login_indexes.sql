-- =============================================================================
-- 0038 — Indeks untuk RLS & dashboard/login saat banyak pengguna
--   Query count teaching_assignments pada dashboard siswa sangat mahal karena
--   RLS mengecek class_memberships per baris. Indeks komposit + penghapusan
--   count sekolah untuk siswa (di frontend) mengurangi beban login.
-- =============================================================================

create index if not exists idx_class_memberships_student_active_class
  on public.class_memberships(student_id, is_active, classroom_id);

create index if not exists idx_teaching_assignments_teacher_class
  on public.teaching_assignments(teacher_id, classroom_id);

create index if not exists idx_assessment_participants_event_active
  on public.assessment_participants(event_id, is_active);

create index if not exists idx_assessment_answers_student_subject
  on public.assessment_answers(student_id, assessment_subject_id);

analyze public.class_memberships;
analyze public.teaching_assignments;
analyze public.assessment_participants;
analyze public.assessment_answers;
