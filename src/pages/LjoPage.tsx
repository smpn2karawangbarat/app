import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Clock,
  Eye,
  EyeOff,
  IdCard,
  KeyRound,
  Send,
  Save,
  UserRound,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { PageHeader, Spinner, Alert, EmptyState, Badge } from '../components/ui'
import { Modal } from '../components/Modal'

interface LjoStudent {
  student_id: string
  nisd: string
  nisn: string | null
  full_name: string
  gender: string | null
  birth_place: string | null
  birth_date: string | null
  religion: string | null
  classroom_name: string | null
  learning_email: string | null
  photo_path: string | null
}

interface LjoSubject {
  subject_id: string
  subject_code: string
  subject_name: string
  subject_religion: string | null
  starts_at: string
  ends_at: string
  question_count: number
  per_page: number
  options_count: number
  max_score: number
  kkm: number | null
  allow_essay: boolean
  essay_prompt: string | null
  survey_schema: unknown
  answer_status: string
  score: number | null
  correct_count: number | null
  remedial: boolean | null
  submitted_at: string | null
  makeup_until: string | null
  is_open: boolean
  status: 'open' | 'upcoming' | 'closed' | 'submitted'
}

interface LjoEvent {
  id: string
  type: string
  title: string
  status: string
  start_date: string | null
  end_date: string | null
  academic_year_code: string
  semester_name: string
  participant_no: string | null
  room_name: string | null
  seat_no: string | null
  subjects: LjoSubject[]
}

interface LjoOverview {
  student: LjoStudent
  events: LjoEvent[]
  server_now: string
}

interface LjoPaper {
  subject_id: string
  event_id: string
  event_type: string
  event_title: string
  subject_code: string
  subject_name: string
  starts_at: string
  ends_at: string
  question_count: number
  per_page: number
  options_count: number
  max_score: number
  allow_essay: boolean
  essay_prompt: string | null
  survey_schema: unknown
  status: string
  submitted: boolean
  answers: Record<string, string>
  essay_answer: string | null
  survey_answers: Record<string, unknown> | null
  score: number | null
  correct_count: number | null
  submitted_at: string | null
  is_open: boolean
  server_now: string
}

interface SurveyQuestion {
  id: string
  label: string
  type: string
  options: string[]
  min: number
  max: number
}

function formatDateTime(value: string | null) {
  if (!value) return '—'
  return new Date(value).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}
function formatDate(value: string | null) {
  if (!value) return '—'
  return new Date(`${value}T00:00:00`).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}
function pageLetter(index: number) {
  return String.fromCharCode(65 + index)
}
function pinMessage(payload: { message?: string; locked_until?: string | null }) {
  const msg = payload.message || 'PIN tidak valid.'
  if (!payload.locked_until || /coba lagi/i.test(msg)) return msg
  return `${msg} Coba lagi setelah ${formatDateTime(payload.locked_until)}.`
}
function statusBadge(subject: LjoSubject) {
  if (subject.status === 'submitted') return <Badge tone="green">Selesai</Badge>
  if (subject.status === 'open') return <Badge tone="blue">Bisa dikerjakan</Badge>
  if (subject.status === 'upcoming') return <Badge tone="amber">Belum dibuka</Badge>
  return <Badge tone="slate">Ditutup</Badge>
}
function parseSurvey(schema: unknown): SurveyQuestion[] {
  if (!schema) return []
  const raw = Array.isArray(schema)
    ? schema
    : (schema as { questions?: unknown }).questions
  if (!Array.isArray(raw)) return []
  return raw
    .map((item, i) => {
      const q = item as Record<string, unknown>
      return {
        id: String(q.id ?? `q${i + 1}`),
        label: String(q.label ?? q.question ?? `Pertanyaan ${i + 1}`),
        type: String(q.type ?? 'text'),
        options: Array.isArray(q.options) ? q.options.map((o) => String(o)) : [],
        min: Number(q.min ?? 1),
        max: Number(q.max ?? 5),
      }
    })
    .filter((q) => q.id)
}

export default function LjoPage() {
  const [overview, setOverview] = useState<LjoOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [photoUrl, setPhotoUrl] = useState<string | null>(null)

  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null)
  const [paper, setPaper] = useState<LjoPaper | null>(null)
  const [paperLoading, setPaperLoading] = useState(false)
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [essay, setEssay] = useState('')
  const [survey, setSurvey] = useState<Record<string, unknown>>({})
  const [page, setPage] = useState(0)
  const [reviewOpen, setReviewOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [pinOpen, setPinOpen] = useState(false)
  const [pinSubjectId, setPinSubjectId] = useState<string | null>(null)
  const [pinValue, setPinValue] = useState('')
  const [pinShow, setPinShow] = useState(false)
  const [pinError, setPinError] = useState<string | null>(null)
  const [pinBusy, setPinBusy] = useState(false)

  const answersRef = useRef(answers)
  const essayRef = useRef(essay)
  const surveyRef = useRef(survey)
  useEffect(() => {
    answersRef.current = answers
    essayRef.current = essay
    surveyRef.current = survey
  }, [answers, essay, survey])

  const selectedEvent = useMemo(() => {
    if (!overview || !paper) return null
    return overview.events.find((e) => e.id === paper.event_id) ?? null
  }, [overview, paper])

  async function loadOverview() {
    setLoading(true)
    setError(null)
    const { data, error: err } = await supabase.rpc('ljo_student_overview')
    if (err) setError(err.message)
    else {
      const parsed = data as unknown as LjoOverview
      setOverview(parsed)
      const path = parsed?.student?.photo_path
      if (path) {
        const { data: signed } = await supabase.storage
          .from('student-photos')
          .createSignedUrl(path, 3600)
        setPhotoUrl(signed?.signedUrl ?? null)
      } else {
        setPhotoUrl(null)
      }
    }
    setLoading(false)
  }

  useEffect(() => {
    void loadOverview()
  }, [])

  async function openPaper(subjectId: string, pin?: string) {
    setSelectedSubjectId(subjectId)
    setPaperLoading(true)
    setError(null)
    setNotice(null)
    const { data, error: err } = await supabase.rpc('ljo_get_paper', {
      p_subject_id: subjectId,
      ...(pin ? { p_pin: pin } : {}),
    })
    setPaperLoading(false)
    if (err) {
      setPinBusy(false)
      setError(err.message)
      setSelectedSubjectId(null)
      return
    }
    const parsed = data as unknown as LjoPaper & {
      error?: string
      message?: string
      attempts_left?: number
      locked_until?: string | null
    }
    if (parsed?.error) {
      setPinBusy(false)
      if (parsed.error.startsWith('pin_')) {
        setPinSubjectId(subjectId)
        setPinError(pinMessage(parsed))
        setPinOpen(true)
      } else {
        setError(parsed.message || parsed.error)
      }
      setSelectedSubjectId(null)
      return
    }
    setPinBusy(false)
    setPinOpen(false)
    setPinSubjectId(null)
    setPinValue('')
    setPinError(null)
    setPinShow(false)
    setPaper(parsed)
    setAnswers((parsed.answers ?? {}) as Record<string, string>)
    setEssay(parsed.essay_answer ?? '')
    setSurvey((parsed.survey_answers ?? {}) as Record<string, unknown>)
    setPage(0)
  }

  function requestPaper(subject: LjoSubject) {
    if (subject.status === 'submitted') {
      void openPaper(subject.subject_id)
      return
    }
    setPinSubjectId(subject.subject_id)
    setPinValue('')
    setPinError(null)
    setPinShow(false)
    setPinOpen(true)
  }

  async function submitPin() {
    if (!pinSubjectId) return
    const pin = pinValue.replace(/\D/g, '')
    if (pin.length !== 8) {
      setPinError('PIN harus 8 digit (DDMMYYYY).')
      return
    }
    setPinBusy(true)
    setPinError(null)
    await openPaper(pinSubjectId, pin)
  }

  function closePin() {
    if (pinBusy) return
    setPinOpen(false)
    setPinSubjectId(null)
    setPinValue('')
    setPinError(null)
    setPinShow(false)
  }

  async function saveDraft(silent = false) {
    if (!paper || paper.submitted) return
    setBusy(true)
    if (!silent) setError(null)
    const { error: err } = await supabase.rpc('ljo_save_answers', {
      p_subject_id: paper.subject_id,
      p_answers: answersRef.current,
      p_essay: essayRef.current || null,
      p_survey: surveyRef.current,
    })
    setBusy(false)
    if (err) {
      if (!silent) setError(err.message)
      return
    }
    if (!silent) setNotice('Draf jawaban disimpan.')
  }

  async function submit() {
    if (!paper) return
    setBusy(true)
    setError(null)
    const { data, error: err } = await supabase.rpc('ljo_submit', {
      p_subject_id: paper.subject_id,
      p_answers: answers,
      p_essay: essay || null,
      p_survey: survey,
    })
    setBusy(false)
    if (err) {
      setError(err.message)
      return
    }
    const result = data as { score?: number; correct_count?: number }
    setReviewOpen(false)
    setNotice(
      `Jawaban terkirim. Nilai ${result.score ?? 0} (${result.correct_count ?? 0} benar).`,
    )
    await openPaper(paper.subject_id)
    await loadOverview()
  }

  const questions = paper
    ? Array.from({ length: paper.question_count }, (_, i) => i + 1)
    : []
  const totalPages = paper ? Math.max(1, Math.ceil(paper.question_count / paper.per_page)) : 0
  const pageQuestions = paper
    ? questions.slice(page * paper.per_page, page * paper.per_page + paper.per_page)
    : []
  const answeredCount = questions.filter((q) => answers[String(q)]).length
  const unanswered = questions.filter((q) => !answers[String(q)])
  const surveyQuestions = parseSurvey(paper?.survey_schema)
  const choices = paper
    ? Array.from({ length: paper.options_count }, (_, i) => String.fromCharCode(65 + i))
    : []

  const pinModal = pinOpen ? (
    <Modal
      title="Masukkan PIN"
      description="PIN adalah tanggal lahir dengan format DDMMYYYY."
      onClose={closePin}
      size="sm"
      footer={
        <div className="flex justify-end gap-2">
          <button className="btn-secondary" onClick={closePin} disabled={pinBusy}>
            Batal
          </button>
          <button
            className="btn-primary"
            onClick={() => void submitPin()}
            disabled={pinBusy || pinValue.length !== 8}
          >
            {pinBusy ? <Spinner /> : <KeyRound className="h-4 w-4" />} Buka
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <div>
          <label className="label" htmlFor="ljo-pin">PIN (DDMMYYYY)</label>
          <div className="relative">
            <input
              id="ljo-pin"
              className="input pr-11 tracking-widest"
              type={pinShow ? 'text' : 'password'}
              inputMode="numeric"
              autoComplete="off"
              maxLength={8}
              value={pinValue}
              onChange={(e) => setPinValue(e.target.value.replace(/\D/g, '').slice(0, 8))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void submitPin()
              }}
              placeholder="DDMMYYYY"
              autoFocus
            />
            <button
              type="button"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-500 hover:bg-slate-100"
              onClick={() => setPinShow((v) => !v)}
              aria-label={pinShow ? 'Sembunyikan PIN' : 'Tampilkan PIN'}
              title={pinShow ? 'Sembunyikan PIN' : 'Tampilkan PIN'}
            >
              {pinShow ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>
        {pinError && <p className="text-sm text-red-600">{pinError}</p>}
        <p className="text-xs text-slate-500">
          Maksimal 5 percobaan. Jika habis, PIN terkunci selama 5 menit.
        </p>
      </div>
    </Modal>
  ) : null

  if (paper || paperLoading) {
    return (
      <div>
        <PageHeader
          title={paper ? `${paper.subject_name} · ${paper.event_type}` : 'LJO'}
          description={
            paper
              ? `${paper.event_title} · ${paper.question_count} soal · ${paper.max_score} skor maksimal`
              : 'Memuat lembar jawaban…'
          }
          actions={
            <button
              className="btn-secondary"
              onClick={() => {
                setPaper(null)
                setSelectedSubjectId(null)
                setNotice(null)
                setError(null)
              }}
            >
              <ArrowLeft className="h-4 w-4" /> Kembali
            </button>
          }
        />

        <div className="mb-4 space-y-2">
          {notice && <Alert tone="success">{notice}</Alert>}
          {error && <Alert tone="error" title="Gagal">{error}</Alert>}
        </div>

        {paperLoading || !paper ? (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Spinner /> Memuat soal…
          </div>
        ) : (
          <>
            <div className="mb-4 grid gap-3 sm:grid-cols-3">
              <div className="card card-pad">
                <div className="text-xs font-semibold uppercase text-slate-500">Jadwal</div>
                <div className="mt-1 text-sm text-slate-700">{formatDateTime(paper.starts_at)}</div>
                <div className="text-xs text-slate-400">s/d {formatDateTime(paper.ends_at)}</div>
              </div>
              <div className="card card-pad">
                <div className="text-xs font-semibold uppercase text-slate-500">Progres</div>
                <div className="mt-1 text-2xl font-bold text-slate-900">
                  {answeredCount}/{paper.question_count}
                </div>
                <div className="text-xs text-slate-400">soal terjawab</div>
              </div>
              <div className="card card-pad">
                <div className="text-xs font-semibold uppercase text-slate-500">Status</div>
                <div className="mt-2">
                  {paper.submitted ? (
                    <Badge tone="green">Sudah dikirim</Badge>
                  ) : (
                    <Badge tone="blue">Sedang dikerjakan</Badge>
                  )}
                </div>
                {paper.submitted && (
                  <div className="mt-1 text-xs text-slate-500">
                    Nilai {paper.score ?? 0} · {paper.correct_count ?? 0} benar
                  </div>
                )}
              </div>
            </div>

            {paper.submitted && (
              <div className="mb-4">
                <Alert tone="success" title="Jawaban sudah final">
                  Nilai Anda <strong>{paper.score ?? 0}</strong> dari {paper.max_score}. Jawaban
                  tidak dapat diubah lagi. Hubungi Admin/Walas jika perlu susulan.
                </Alert>
              </div>
            )}

            <div className="mb-3 flex flex-wrap items-center gap-1">
              {Array.from({ length: totalPages }, (_, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setPage(i)}
                  className={`rounded-md border px-3 py-1.5 text-xs font-medium ${
                    page === i
                      ? 'border-brand-600 bg-brand-600 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  Halaman {pageLetter(i)}
                </button>
              ))}
              <span className="ml-2 text-xs text-slate-400">
                Soal {page * paper.per_page + 1}–{Math.min((page + 1) * paper.per_page, paper.question_count)}
              </span>
            </div>

            <div className="card divide-y divide-slate-100">
              {pageQuestions.map((q) => (
                <div key={q} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">
                      {q}
                    </span>
                    <span className="text-sm text-slate-700">Soal nomor {q}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 pl-10 sm:pl-0">
                    {choices.map((c) => {
                      const active = answers[String(q)] === c
                      return (
                        <button
                          key={c}
                          type="button"
                          disabled={paper.submitted || !paper.is_open}
                          onClick={() => setAnswers((prev) => ({ ...prev, [String(q)]: c }))}
                          className={`h-9 w-9 rounded-md border text-sm font-semibold ${
                            active
                              ? 'border-brand-600 bg-brand-600 text-white'
                              : 'border-slate-200 bg-white text-slate-600 hover:border-brand-300 hover:bg-brand-50'
                          } disabled:cursor-not-allowed disabled:opacity-60`}
                        >
                          {c}
                        </button>
                      )
                    })}
                    {answers[String(q)] && !paper.submitted && (
                      <button
                        type="button"
                        className="ml-1 text-xs text-slate-400 hover:text-red-600"
                        onClick={() =>
                          setAnswers((prev) => {
                            const next = { ...prev }
                            delete next[String(q)]
                            return next
                          })
                        }
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-2">
                <button
                  className="btn-secondary"
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  disabled={page === 0}
                >
                  Sebelumnya
                </button>
                <button
                  className="btn-secondary"
                  onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                  disabled={page >= totalPages - 1}
                >
                  Berikutnya
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {!paper.submitted && (
                  <>
                    <button className="btn-secondary" onClick={() => void saveDraft()} disabled={busy}>
                      <Save className="h-4 w-4" /> Simpan Draf
                    </button>
                    <button className="btn-primary" onClick={() => setReviewOpen(true)} disabled={busy}>
                      <Send className="h-4 w-4" /> Review & Kirim
                    </button>
                  </>
                )}
              </div>
            </div>

            {(paper.allow_essay || surveyQuestions.length > 0) && (
              <div className="mt-6 grid gap-4 lg:grid-cols-2">
                {paper.allow_essay && (
                  <div className="card card-pad">
                    <h2 className="text-sm font-semibold text-slate-800">Jawaban Esai</h2>
                    {paper.essay_prompt && (
                      <p className="mt-1 text-sm text-slate-600">{paper.essay_prompt}</p>
                    )}
                    <textarea
                      className="input mt-3 min-h-[140px]"
                      value={essay}
                      onChange={(e) => setEssay(e.target.value)}
                      disabled={paper.submitted || !paper.is_open}
                      placeholder="Tulis jawaban esai di sini…"
                    />
                  </div>
                )}
                {surveyQuestions.length > 0 && (
                  <div className="card card-pad">
                    <h2 className="text-sm font-semibold text-slate-800">Survey</h2>
                    <div className="mt-3 space-y-3">
                      {surveyQuestions.map((q) => (
                        <div key={q.id}>
                          <label className="label" htmlFor={`survey-${q.id}`}>{q.label}</label>
                          {q.type === 'choice' && q.options.length > 0 ? (
                            <select
                              id={`survey-${q.id}`}
                              className="input"
                              value={String(survey[q.id] ?? '')}
                              onChange={(e) =>
                                setSurvey((prev) => ({ ...prev, [q.id]: e.target.value }))
                              }
                              disabled={paper.submitted || !paper.is_open}
                            >
                              <option value="">— Pilih —</option>
                              {q.options.map((o) => (
                                <option key={o} value={o}>{o}</option>
                              ))}
                            </select>
                          ) : q.type === 'scale' || q.type === 'rating' ? (
                            <select
                              id={`survey-${q.id}`}
                              className="input"
                              value={String(survey[q.id] ?? '')}
                              onChange={(e) =>
                                setSurvey((prev) => ({ ...prev, [q.id]: e.target.value }))
                              }
                              disabled={paper.submitted || !paper.is_open}
                            >
                              <option value="">— Pilih —</option>
                              {Array.from(
                                { length: Math.max(1, q.max - q.min + 1) },
                                (_, i) => q.min + i,
                              ).map((n) => (
                                <option key={n} value={n}>{n}</option>
                              ))}
                            </select>
                          ) : (
                            <textarea
                              id={`survey-${q.id}`}
                              className="input min-h-[70px]"
                              value={String(survey[q.id] ?? '')}
                              onChange={(e) =>
                                setSurvey((prev) => ({ ...prev, [q.id]: e.target.value }))
                              }
                              disabled={paper.submitted || !paper.is_open}
                            />
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {reviewOpen && (
              <Modal
                title="Review Jawaban"
                description="Periksa kembali sebelum mengirim. Setelah dikirim, jawaban tidak dapat diubah."
                onClose={() => setReviewOpen(false)}
                size="lg"
              >
                <div className="space-y-4">
                  <Alert tone={unanswered.length ? 'warning' : 'info'}>
                    <div>
                      Terjawab <strong>{answeredCount}</strong> dari {paper.question_count} soal.
                    </div>
                    {unanswered.length > 0 && (
                      <div className="mt-1 text-sm">
                        Belum dijawab: {unanswered.join(', ')}
                      </div>
                    )}
                    {paper.allow_essay && !essay.trim() && (
                      <div className="mt-1 text-sm text-red-700">Jawaban esai masih kosong.</div>
                    )}
                  </Alert>

                  <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200">
                    <table className="min-w-full divide-y divide-slate-100 text-sm">
                      <thead className="bg-slate-50">
                        <tr>
                          <th className="th">No</th>
                          <th className="th">Jawaban</th>
                          <th className="th">No</th>
                          <th className="th">Jawaban</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {Array.from({ length: Math.ceil(questions.length / 2) }, (_, i) => {
                          const a = i + 1
                          const b = i + 1 + Math.ceil(questions.length / 2)
                          return (
                            <tr key={i}>
                              <td className="td text-slate-500">{a}</td>
                              <td className="td font-mono">{answers[String(a)] || '—'}</td>
                              <td className="td text-slate-500">{b <= questions.length ? b : ''}</td>
                              <td className="td font-mono">
                                {b <= questions.length ? answers[String(b)] || '—' : ''}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>

                  <div className="flex justify-end gap-2">
                    <button className="btn-secondary" onClick={() => setReviewOpen(false)}>
                      Periksa Lagi
                    </button>
                    <button
                      className="btn-primary"
                      onClick={() => void submit()}
                      disabled={busy || unanswered.length > 0 || (paper.allow_essay && !essay.trim())}
                    >
                      {busy ? <Spinner /> : <CheckCircle2 className="h-4 w-4" />} Kirim Jawaban
                    </button>
                  </div>
                </div>
              </Modal>
            )}
          </>
        )}
        {pinModal}
      </div>
    )
  }

  return (
    <div>
      <PageHeader
        title="LJO — Lembar Jawaban Online"
        description="Pilih kegiatan dan mapel yang sedang aktif, isi jawaban, lalu kirim sekali. Setelah dikirim jawaban tidak dapat diubah."
      />

      <div className="mb-4 space-y-2">
        {notice && <Alert tone="success">{notice}</Alert>}
        {error && <Alert tone="error" title="Gagal">{error}</Alert>}
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Spinner /> Memuat kegiatan…
        </div>
      ) : !overview ? (
        <EmptyState
          icon={<ClipboardList className="h-5 w-5" />}
          title="Data LJO tidak tersedia"
          description="Pastikan akun Anda tertaut ke data siswa dan sudah terdaftar sebagai peserta."
        />
      ) : (
        <>
          <div className="card card-pad mb-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="flex h-28 w-24 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                {photoUrl ? (
                  <img src={photoUrl} alt={`Foto ${overview.student.full_name}`} className="h-full w-full object-cover" />
                ) : (
                  <UserRound className="h-10 w-10 text-slate-300" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-semibold text-slate-900">{overview.student.full_name}</h2>
                  <Badge tone="blue"><IdCard className="mr-1 h-3 w-3" /> Kartu Peserta</Badge>
                </div>
                <div className="mt-1 grid gap-x-6 gap-y-1 text-sm text-slate-600 sm:grid-cols-2">
                  <div>NIPD: <span className="font-mono">{overview.student.nisd}</span></div>
                  <div>NISN: <span className="font-mono">{overview.student.nisn ?? '—'}</span></div>
                  <div>Rombel: {overview.student.classroom_name ?? '—'}</div>
                  <div>Email Belajar: {overview.student.learning_email ?? '—'}</div>
                  <div>L/P: {overview.student.gender === 'L' ? 'L' : overview.student.gender === 'P' ? 'P' : '—'}</div>
                  <div>TTL: {[overview.student.birth_place, overview.student.birth_date ? formatDate(overview.student.birth_date) : ''].filter(Boolean).join(', ') || '—'}</div>
                  <div>Agama: {overview.student.religion ?? '—'}</div>
                  {selectedEvent && (
                    <>
                      <div>No. Peserta: <span className="font-mono">{selectedEvent.participant_no ?? '—'}</span></div>
                      <div>Ruang: {selectedEvent.room_name ?? '—'}</div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          {overview.events.length === 0 ? (
            <EmptyState
              icon={<ClipboardList className="h-5 w-5" />}
              title="Belum ada kegiatan penilaian"
              description="Anda akan melihat mapel LJO di sini setelah Admin/Operator membuat kegiatan dan mendaftarkan Anda sebagai peserta."
            />
          ) : (
            <div className="space-y-4">
              {overview.events.map((event) => (
                <div key={event.id} className="card overflow-hidden">
                  <div className="flex flex-col gap-2 border-b border-slate-100 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-semibold text-slate-900">{event.title}</h2>
                        <Badge tone={event.status === 'active' ? 'green' : 'slate'}>
                          {event.type}
                        </Badge>
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {event.academic_year_code} · {event.semester_name} ·{' '}
                        {formatDate(event.start_date)}–{formatDate(event.end_date)}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-3 text-xs text-slate-500">
                      <span>No. Peserta: <strong className="font-mono text-slate-700">{event.participant_no ?? '—'}</strong></span>
                      <span>Ruang: <strong className="text-slate-700">{event.room_name ?? '—'}</strong></span>
                    </div>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {event.subjects.map((s) => (
                      <div key={s.subject_id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-medium text-slate-800">{s.subject_name}</span>
                            <span className="font-mono text-[11px] text-slate-400">{s.subject_code}</span>
                            {statusBadge(s)}
                          </div>
                          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                            <span><CalendarDays className="mr-1 inline h-3 w-3" />{formatDateTime(s.starts_at)}</span>
                            <span><Clock className="mr-1 inline h-3 w-3" />s/d {formatDateTime(s.ends_at)}</span>
                            <span>{s.question_count} soal</span>
                            {s.allow_essay && <span>+ Esai</span>}
                            {s.kkm !== null && <span>KKM {s.kkm}</span>}
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          {s.answer_status === 'submitted' && (
                            <span className="text-right text-sm text-slate-600">
                              <span>
                                Nilai <strong className="text-slate-900">{s.score ?? 0}</strong>
                              </span>
                              {s.kkm !== null && s.remedial !== null && (
                                <span
                                  className={`ml-2 text-xs font-semibold ${
                                    s.remedial ? 'text-red-600' : 'text-emerald-600'
                                  }`}
                                >
                                  {s.remedial ? 'Remedial: Ya' : 'Remedial: Tidak'}
                                </span>
                              )}
                            </span>
                          )}
                          <button
                            className={s.status === 'open' || s.status === 'submitted' ? 'btn-primary' : 'btn-secondary'}
                            onClick={() => requestPaper(s)}
                            disabled={s.status === 'upcoming' || s.status === 'closed'}
                          >
                            {s.status === 'submitted'
                              ? 'Lihat Hasil'
                              : s.status === 'open'
                                ? 'Kerjakan'
                                : s.status === 'upcoming'
                                  ? 'Belum Dibuka'
                                  : 'Ditutup'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
      {pinModal}
    </div>
  )
}
