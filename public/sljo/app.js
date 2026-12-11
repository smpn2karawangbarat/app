(function () {
  'use strict'

  var CFG = window.SLJO_CONFIG || {}
  var EVENT_ID = new URLSearchParams(location.search).get('event') || ''
  var $ = function (id) { return document.getElementById(id) }
  var state = {
    event: null,
    classes: [],
    participants: [],
    detail: null,
    paper: null,
    nopes: '',
    subjectId: '',
    answers: {},
    device: '',
    page: 0,
    saveTimer: null,
    saving: false,
    lastSaved: null,
    filtersReady: false,
    pin: '',
  }

  var EYE_SVG = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>'
  var EYE_OFF_SVG = '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c6.5 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3.5 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" y1="2" x2="22" y2="22"/></svg>'

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    })
  }

  function num(value) {
    if (value == null || value === '') return null
    var n = Number(value)
    return Number.isFinite(n) ? n : null
  }

  function fmtScore(value) {
    var n = num(value)
    if (n == null) return '—'
    return n.toLocaleString('id-ID', { maximumFractionDigits: 2 })
  }

  function fmtDate(iso) {
    if (!iso) return '—'
    var d = new Date(iso)
    if (Number.isNaN(d.getTime())) return '—'
    return d.toLocaleDateString('id-ID', {
      weekday: 'long', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta',
    })
  }

  function fmtTime(iso) {
    if (!iso) return '—'
    var d = new Date(iso)
    if (Number.isNaN(d.getTime())) return '—'
    return d.toLocaleTimeString('id-ID', {
      hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Jakarta',
    }).replace(':', '.')
  }

  function fmtDateTime(iso) {
    if (!iso) return '—'
    var d = new Date(iso)
    if (Number.isNaN(d.getTime())) return '—'
    return d.toLocaleString('id-ID', {
      day: 'numeric', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Jakarta',
    }).replace(':', '.')
  }

  function setView(which) {
    ;['home', 'detail', 'exam'].forEach(function (name) {
      var el = $('view-' + name)
      if (el) el.hidden = name !== which
    })
  }

  function toast(message) {
    var el = $('toast')
    if (!el) return
    el.textContent = message
    el.hidden = false
    clearTimeout(toast._timer)
    toast._timer = setTimeout(function () { el.hidden = true }, 2800)
  }

  function showModal(opts) {
    var root = $('modalRoot')
    var actions = ''
    if (opts.cancelText) {
      actions += '<button type="button" class="btn btn-secondary" data-act="cancel">' + esc(opts.cancelText) + '</button>'
    }
    actions += '<button type="button" class="btn btn-primary" data-act="ok">' + esc(opts.okText || 'OK') + '</button>'
    root.innerHTML =
      '<div class="modal-back" role="dialog" aria-modal="true">' +
      '<div class="modal"><h3>' + esc(opts.title || '') + '</h3>' +
      (opts.bodyHtml || '') +
      '<div class="m-actions">' + actions + '</div></div></div>'
    var back = root.querySelector('.modal-back')
    function close() { root.innerHTML = '' }
    back.addEventListener('click', function (e) {
      if (e.target === back) {
        if (opts.onCancel) opts.onCancel()
        close()
      }
    })
    back.querySelectorAll('button').forEach(function (b) {
      b.addEventListener('click', function () {
        var act = b.getAttribute('data-act')
        close()
        if (act === 'ok') { if (opts.onOk) opts.onOk() }
        else if (opts.onCancel) opts.onCancel()
      })
    })
  }

  function showPinDialog(opts) {
    var root = $('modalRoot')
    root.innerHTML =
      '<div class="modal-back" role="dialog" aria-modal="true" aria-labelledby="pinTitle">' +
      '<div class="modal"><h3 id="pinTitle">Masukkan PIN</h3>' +
      '<p>PIN adalah <b>tanggal lahir</b> dengan format <b>DDMMYYYY</b> (contoh: 31122012).</p>' +
      '<div class="pin-field"><input id="pinInput" type="password" inputmode="numeric" maxlength="8" ' +
      'autocomplete="off" spellcheck="false" placeholder="DDMMYYYY" aria-label="PIN tanggal lahir">' +
      '<button type="button" class="pin-eye" id="pinToggle" aria-label="Tampilkan PIN" title="Tampilkan PIN">' +
      EYE_SVG + '</button></div>' +
      '<p class="error-text" id="pinMsg" hidden></p>' +
      '<div class="m-actions"><button type="button" class="btn btn-secondary" data-act="cancel">Batal</button>' +
      '<button type="button" class="btn btn-primary" data-act="ok" id="pinOk">Buka</button></div>' +
      '</div></div>'
    var input = $('pinInput')
    var msg = $('pinMsg')
    var ok = $('pinOk')
    function close() { root.innerHTML = '' }
    function showError(text) { msg.textContent = text; msg.hidden = false }
    function attempt() {
      var pin = input.value.replace(/\D/g, '')
      if (pin.length !== 8) { showError('PIN harus 8 digit (DDMMYYYY).'); input.focus(); return }
      ok.disabled = true
      msg.hidden = true
      api('sljo_check_pin', {
        p_event_id: EVENT_ID,
        p_participant_no: state.nopes || opts.participantNo,
        p_pin: pin,
      }).then(function () {
        close()
        opts.onSuccess(pin)
      }).catch(function (err) {
        var text = err.message || 'PIN tidak valid.'
        if (err.data && err.data.locked_until && !/coba lagi/i.test(text)) {
          text += ' Coba lagi setelah ' + fmtDateTime(err.data.locked_until) + ' WIB.'
        }
        showError(text)
        input.select()
      }).then(function () { ok.disabled = false })
    }
    $('pinToggle').addEventListener('click', function () {
      var show = input.type === 'password'
      input.type = show ? 'text' : 'password'
      this.innerHTML = show ? EYE_OFF_SVG : EYE_SVG
      this.setAttribute('aria-label', show ? 'Sembunyikan PIN' : 'Tampilkan PIN')
      this.setAttribute('title', show ? 'Sembunyikan PIN' : 'Tampilkan PIN')
      input.focus()
    })
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') attempt() })
    root.querySelector('[data-act="cancel"]').addEventListener('click', function () {
      close()
      if (opts.onCancel) opts.onCancel()
    })
    ok.addEventListener('click', attempt)
    if (opts.message) showError(opts.message)
    setTimeout(function () { input.focus() }, 30)
  }

  function fatal(message) {
    setView('home')
    $('infoCard').innerHTML =
      '<h2>sLJO</h2><p class="error-text">' + esc(message) + '</p>' +
      '<p class="hint">Minta link sLJO yang benar kepada pengawas/guru.</p>'
    $('hTitle').textContent = 'sLJO'
    $('hSub').textContent = 'Lembar Jawaban Online'
  }

  function api(name, args) {
    if (!CFG.url || !CFG.key) return Promise.reject(new Error('Konfigurasi sLJO belum lengkap.'))
    return fetch(CFG.url.replace(/\/+$/, '') + '/rest/v1/rpc/' + name, {
      method: 'POST',
      headers: {
        apikey: CFG.key,
        Authorization: 'Bearer ' + CFG.key,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(args || {}),
    }).then(function (res) {
      return res.text().then(function (text) {
        var data = null
        try { data = text ? JSON.parse(text) : null } catch (e) { data = null }
        if (!res.ok) {
          var msg = data && (data.message || data.hint || data.details)
          throw new Error(msg || ('Gagal menghubungi server (' + res.status + ').'))
        }
        if (data && data.error) {
          var err = new Error(data.message || data.error)
          err.code = data.error
          err.data = data
          throw err
        }
        return data
      })
    })
  }

  // ---------------------------------------------------------------------------
  // Header / info
  // ---------------------------------------------------------------------------
  function renderHeader() {
    var ev = state.event
    if (!ev) return
    $('hTitle').textContent = 'sLJO · ' + ev.title
    $('hSub').textContent = 'Lembar Jawaban Online'
    $('hSchool').textContent = ev.school_name || ''
    document.title = 'sLJO · ' + ev.title
  }

  function renderInfo() {
    var ev = state.event
    $('infoCard').innerHTML =
      '<div class="info-head"><div>' +
      '<div class="info-title">' + esc(ev.title) + '</div>' +
      '<div class="info-meta">' + esc(ev.type) + ' · Semester ' + esc(ev.semester_name) +
      ' · ' + esc(ev.academic_year_code) + ' · ' + esc(ev.school_name) + '</div>' +
      '</div><span class="badge ' + (ev.status === 'active' ? 'badge-green' : 'badge-slate') + '">' +
      (ev.status === 'active' ? 'Aktif' : 'Ditutup') + '</span></div>' +
      '<div class="instructions"><ol>' +
      '<li>Kerjakan ujian di kertas terlebih dahulu.</li>' +
      '<li>Pilih <b>Tingkat</b> dan <b>Kelas</b>, lalu pilih namamu.</li>' +
      '<li>Pindahkan jawaban ke lembar ini (A/B/C/D) untuk setiap nomor.</li>' +
      '<li>Pilih perangkat HP yang digunakan, lalu klik <b>Kirim Jawaban</b>.</li>' +
      '</ol></div>' +
      '<p class="hint" style="margin-top:10px">Jangan menutup halaman saat mengerjakan. Jawaban tersimpan otomatis dan dapat dilanjutkan.</p>'
  }

  // ---------------------------------------------------------------------------
  // Filters & daftar peserta
  // ---------------------------------------------------------------------------
  function setupFilters() {
    if (state.filtersReady) return
    state.filtersReady = true

    var tingkat = $('fTingkat')
    var grades = []
    state.classes.forEach(function (c) {
      var g = num(c.grade_level)
      if (g != null && grades.indexOf(g) < 0) grades.push(g)
    })
    grades.sort(function (a, b) { return a - b })
    tingkat.innerHTML = '<option value="">Semua tingkat</option>' + grades.map(function (g) {
      return '<option value="' + g + '">Tingkat ' + g + '</option>'
    }).join('')

    tingkat.addEventListener('change', function () {
      populateClasses()
      clearParticipants()
    })
    $('fKelas').addEventListener('change', function () {
      clearTimeout(state.searchTimer)
      var q = $('fSearch').value.trim()
      if (this.value) loadParticipants(q)
      else if (q.length >= 2) loadParticipants(q)
      else clearParticipants()
    })
    $('fSearch').addEventListener('input', function () {
      clearTimeout(state.searchTimer)
      var q = this.value.trim()
      state.searchTimer = setTimeout(function () {
        if (q.length >= 2) loadParticipants(q)
        else if ($('fKelas').value) loadParticipants('')
        else clearParticipants()
      }, 280)
    })
  }

  function populateClasses() {
    var grade = $('fTingkat').value
    var sel = $('fKelas')
    var list = state.classes.filter(function (c) {
      return !grade || String(c.grade_level) === grade
    })
    sel.innerHTML = '<option value="">Pilih kelas</option>' + list.map(function (c) {
      return '<option value="' + esc(c.id) + '">' + esc(c.name) + ' (' + c.students + ' siswa)</option>'
    }).join('')
  }

  function clearParticipants() {
    state.participants = []
    var list = $('studentList')
    list.hidden = true
    list.innerHTML = ''
    $('hintHome').textContent = 'Pilih kelas atau cari nama untuk menampilkan daftar peserta.'
  }

  function loadParticipants(query) {
    var grade = $('fTingkat').value
    var classroom = $('fKelas').value
    var q = (query || '').trim()
    if (!classroom && q.length < 2) { clearParticipants(); return }
    var list = $('studentList')
    list.hidden = false
    list.innerHTML = '<li class="empty">Memuat peserta&hellip;</li>'
    $('hintHome').textContent = 'Memuat peserta…'
    api('sljo_participants', {
      p_event_id: EVENT_ID,
      p_grade_level: grade ? Number(grade) : null,
      p_classroom_id: classroom || null,
      p_query: q || null,
    }).then(function (res) {
      state.participants = res.participants || []
      renderParticipants()
    }).catch(function (err) {
      list.innerHTML = '<li class="empty error-text">' + esc(err.message) + '</li>'
      $('hintHome').textContent = 'Gagal memuat peserta.'
    })
  }

  function renderParticipants() {
    var list = $('studentList')
    if (!state.participants.length) {
      list.innerHTML = '<li class="empty">Tidak ada peserta yang cocok.</li>'
      $('hintHome').textContent = 'Tidak ada peserta yang cocok.'
      return
    }
    $('hintHome').textContent = state.participants.length + ' peserta ditemukan. Pilih namamu.'
    list.innerHTML = ''
    state.participants.forEach(function (p) {
      var li = document.createElement('li')
      li.innerHTML =
        '<div><div class="name">' + esc(p.full_name) + '</div>' +
        '<span class="nopes">' + esc(p.participant_no || '') + '</span></div>' +
        '<div class="meta">' + esc(p.classroom_name || '—') + '<span class="nopes">' + esc(p.nisd || '') + '</span></div>'
      li.addEventListener('click', function () {
        location.hash = '#/siswa/' + encodeURIComponent(p.participant_no)
      })
      list.appendChild(li)
    })
  }

  function renderHome() {
    setView('home')
    if (state.event) renderInfo()
    if (!state.filtersReady) {
      loadEventMeta().catch(function (err) { fatal(err.message) })
    }
  }

  function loadEventMeta() {
    return api('sljo_event', { p_event_id: EVENT_ID }).then(function (res) {
      state.event = res.event
      state.classes = res.classes || []
      renderHeader()
      setupFilters()
      populateClasses()
      renderInfo()
    })
  }

  // ---------------------------------------------------------------------------
  // Detail siswa
  // ---------------------------------------------------------------------------
  function openDetail(nopes) {
    setView('detail')
    state.nopes = nopes
    state.pin = ''
    $('detailCard').innerHTML = '<div class="loading">Memuat data peserta&hellip;</div>'
    $('scheduleCard').hidden = true
    $('scheduleCard').innerHTML = ''
    window.scrollTo(0, 0)
    api('sljo_student', { p_event_id: EVENT_ID, p_participant_no: nopes }).then(function (res) {
      if (res.event) {
        state.event = res.event
        renderHeader()
      }
      state.detail = res
      renderDetail(res)
    }).catch(function (err) {
      $('detailCard').innerHTML =
        '<button type="button" class="back" id="btnBack">← Kembali</button>' +
        '<p class="error-text">' + esc(err.message) + '</p>'
      $('btnBack').addEventListener('click', goHome)
    })
  }

  function renderDetail(res) {
    var s = res.student
    var rows = [
      ['NIPD', s.nisd], ['NISN', s.nisn], ['Nama', s.full_name], ['Kelas', s.classroom_name],
      ['No. Peserta', s.participant_no], ['Ruang', s.room_name], ['No. Meja', s.seat_no], ['Agama', s.religion],
    ].filter(function (x) { return x[1] })
    $('detailCard').innerHTML =
      '<button type="button" class="back" id="btnBack">← Kembali ke daftar</button>' +
      '<h2>Data Peserta</h2>' +
      '<div class="detail-grid">' + rows.map(function (r) {
        return '<div class="k">' + esc(r[0]) + '</div><div class="v">' + esc(r[1]) + '</div>'
      }).join('') + '</div>'

    var subjects = res.subjects || []
    var html =
      '<h2>Jadwal Mata Pelajaran</h2>' +
      '<div class="jadwal-wrap"><table class="jadwal"><thead><tr>' +
      '<th>No</th><th>Hari, Tanggal</th><th>Mata Pelajaran</th><th>Status</th><th>Aksi</th>' +
      '</tr></thead><tbody>'
    subjects.forEach(function (m, index) {
      var info = subjectStatus(m)
      html += '<tr>' +
        '<td>' + (index + 1) + '</td>' +
        '<td>' + esc(fmtDate(m.starts_at)) + '<span class="sub">' + esc(fmtTime(m.starts_at)) +
        ' – ' + esc(fmtTime(m.ends_at)) + ' WIB</span></td>' +
        '<td><span class="mp">' + esc(m.name) + '</span><span class="sub">' + esc(m.code) +
        ' · ' + esc(m.question_count) + ' soal</span></td>' +
        '<td>' + info.badge + '</td>' +
        '<td>' + info.action + '</td>' +
        '</tr>'
    })
    html += '</tbody></table></div>' +
      '<p class="hint">Tombol Kerjakan mengikuti jadwal. Jawaban dapat dilanjutkan bila terputus. ' +
      'Nilai dan status remedial muncul setelah jawaban dikirim.</p>'
    $('scheduleCard').hidden = false
    $('scheduleCard').innerHTML = html

    $('btnBack').addEventListener('click', goHome)
    $('scheduleCard').querySelectorAll('button[data-subject]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = btn.getAttribute('data-subject')
        var subject = subjects.filter(function (m) { return m.subject_id === id })[0]
        if (!subject) return
        if (subject.answer_status === 'submitted') {
          showResult(subject)
        } else {
          state.nopes = s.participant_no
          showPinDialog({
            participantNo: s.participant_no,
            onSuccess: function (pin) {
              state.pin = pin
              location.hash = '#/ujian/' + encodeURIComponent(s.participant_no) + '/' + encodeURIComponent(id)
            },
          })
        }
      })
    })
  }

  function subjectStatus(m) {
    var scoreText = ''
    if (m.answer_status === 'submitted') {
      scoreText = m.score == null ? ' · nilai menunggu kunci' : ' · Nilai ' + fmtScore(m.score)
      var rem = ''
      if (m.remedial === true) rem = ' <span class="badge badge-red">Remedial</span>'
      else if (m.remedial === false) rem = ' <span class="badge badge-green">Tuntas</span>'
      return {
        badge: '<span class="badge badge-green">Selesai' + esc(scoreText) + '</span>' + rem,
        action: '<button type="button" class="btn btn-secondary btn-sm" data-subject="' + esc(m.subject_id) + '">Lihat Nilai</button>',
      }
    }
    if (m.allow_essay) {
      return {
        badge: '<span class="badge badge-amber">Gunakan LJO aplikasi</span>',
        action: '<button type="button" class="btn btn-secondary btn-sm" disabled>Esai</button>',
      }
    }
    if (m.status === 'open') {
      var label = m.in_progress ? 'Lanjutkan' : 'Kerjakan'
      return {
        badge: '<span class="badge badge-blue">' + (m.in_progress ? 'Sedang dikerjakan' : 'Bisa dikerjakan') + '</span>',
        action: '<button type="button" class="btn btn-primary btn-sm" data-subject="' + esc(m.subject_id) + '">' + label + '</button>',
      }
    }
    if (m.status === 'upcoming') {
      return { badge: '<span class="badge badge-slate">Belum dibuka</span>', action: '<button class="btn btn-secondary btn-sm" disabled>Belum dibuka</button>' }
    }
    return { badge: '<span class="badge badge-slate">Ditutup</span>', action: '<button class="btn btn-secondary btn-sm" disabled>Ditutup</button>' }
  }

  function showResult(m) {
    var html = '<div class="score-box"><div class="value">' + fmtScore(m.score) + '</div>' +
      '<div class="label">dari ' + fmtScore(m.max_score) + '</div></div>'
    if (m.score == null) {
      html += '<p class="hint" style="text-align:center">Nilai akan muncul setelah kunci jawaban diinput/diperbarui oleh guru.</p>'
    } else {
      html += '<p class="hint" style="text-align:center">Benar ' + esc(m.correct_count) + ' dari ' + esc(m.question_count) + ' soal.</p>'
      if (m.kkm != null) {
        html += '<p style="text-align:center">KKM ' + esc(fmtScore(m.kkm)) + ' · ' +
          (m.remedial ? '<span class="badge badge-red">Remedial: Ya</span>' : '<span class="badge badge-green">Remedial: Tidak</span>') + '</p>'
      }
    }
    if (m.submitted_at) {
      html += '<p class="hint" style="text-align:center">Dikirim ' + esc(fmtDateTime(m.submitted_at)) + ' WIB.</p>'
    }
    showModal({ title: 'Hasil ' + m.name, bodyHtml: html, okText: 'Tutup' })
  }

  // ---------------------------------------------------------------------------
  // Lembar jawaban
  // ---------------------------------------------------------------------------
  function openExam(nopes, subjectId) {
    setView('exam')
    state.nopes = nopes
    state.subjectId = subjectId
    $('examBox').innerHTML = '<div class="loading">Menyiapkan lembar jawaban&hellip;</div>'
    window.scrollTo(0, 0)
    api('sljo_paper', {
      p_event_id: EVENT_ID,
      p_participant_no: nopes,
      p_subject_id: subjectId,
      p_pin: state.pin || null,
    }).then(function (res) {
      if (res.submitted) {
        showModal({
          title: 'Sudah Dikirim',
          bodyHtml: '<p>Jawaban untuk mapel ini sudah dikirim.</p>' +
            (res.score == null ? '<p class="hint">Nilai menunggu kunci jawaban.</p>' :
              '<div class="score-box"><div class="value">' + fmtScore(res.score) + '</div>' +
              '<div class="label">dari ' + fmtScore(res.max_score) + '</div></div>') +
            (res.kkm != null && res.score != null
              ? '<p style="text-align:center">KKM ' + esc(fmtScore(res.kkm)) + ' · ' +
                (res.remedial ? '<span class="badge badge-red">Remedial: Ya</span>' : '<span class="badge badge-green">Remedial: Tidak</span>') + '</p>'
              : ''),
          okText: 'Kembali',
          onOk: function () { location.hash = '#/siswa/' + encodeURIComponent(nopes) },
        })
        $('examBox').innerHTML = ''
        return
      }
      state.paper = res
      state.answers = Object.assign({}, res.answers || {})
      state.device = res.device || ''
      state.page = 0
      state.lastSaved = null
      renderExam()
    }).catch(function (err) {
      if ((err.code || '').indexOf('pin_') === 0) {
        state.pin = ''
        $('examBox').innerHTML = ''
        var pinMessage = err.message || 'Masukkan PIN tanggal lahir.'
        if (err.data && err.data.locked_until && !/coba lagi/i.test(pinMessage)) {
          pinMessage += ' Coba lagi setelah ' + fmtDateTime(err.data.locked_until) + ' WIB.'
        }
        showPinDialog({
          participantNo: nopes,
          message: pinMessage,
          onSuccess: function (pin) {
            state.pin = pin
            openExam(nopes, subjectId)
          },
          onCancel: function () { location.hash = '#/siswa/' + encodeURIComponent(nopes) },
        })
        return
      }
      var data = err.data || {}
      var body = '<p>' + esc(err.message) + '</p>'
      if (data.starts_at && data.ends_at) {
        body += '<p class="hint">Jadwal: ' + esc(fmtDate(data.starts_at)) + ', ' +
          esc(fmtTime(data.starts_at)) + ' – ' + esc(fmtTime(data.ends_at)) + ' WIB.</p>'
      }
      showModal({
        title: err.code === 'window' ? 'Di Luar Jadwal' : 'Tidak Dapat Dibuka',
        bodyHtml: body,
        okText: 'Kembali',
        onOk: function () { location.hash = '#/siswa/' + encodeURIComponent(nopes) },
      })
      $('examBox').innerHTML = ''
    })
  }

  function renderExam() {
    var paper = state.paper
    var subject = paper.subject
    var student = paper.student
    var total = Number(subject.question_count) || 0
    var perPage = Number(subject.per_page) || 10
    var pages = Math.max(1, Math.ceil(total / perPage))
    if (state.page >= pages) state.page = pages - 1
    var start = state.page * perPage
    var end = Math.min(total, start + perPage)
    var options = ['A', 'B', 'C', 'D']

    var rows = ''
    for (var i = start; i < end; i++) {
      var qno = i + 1
      var selected = state.answers[String(qno)] || ''
      rows += '<div class="answer-row"><div class="qnum">' + qno + '.</div><div class="answer-opts">' +
        options.map(function (o) {
          return '<button type="button" class="ans-btn' + (selected === o ? ' cur' : '') +
            '" data-q="' + qno + '" data-o="' + o + '">' + o + '</button>'
        }).join('') + '</div></div>'
    }

    var pageButtons = ''
    for (var p = 0; p < pages; p++) {
      var answered = true
      for (var k = p * perPage; k < Math.min(total, (p + 1) * perPage); k++) {
        if (!state.answers[String(k + 1)]) { answered = false; break }
      }
      pageButtons += '<button type="button" data-page="' + p + '" class="' +
        (p === state.page ? 'cur ' : '') + (answered ? 'answered' : '') + '">' + (p + 1) + '</button>'
    }

    var devices = ['', 'Sendiri', 'Teman', 'Pengawas', 'Sekolah', 'Lainnya']
    var deviceHtml = devices.map(function (d) {
      return '<option value="' + esc(d) + '"' + (state.device === d ? ' selected' : '') + '>' +
        (d ? esc(d) : '-- Pilih perangkat (HP) --') + '</option>'
    }).join('')

    $('examBox').innerHTML =
      '<div class="exam-head"><div class="who"><div><b>' + esc(student.full_name) + '</b></div>' +
      '<div class="meta">Kelas ' + esc(student.classroom_name || '—') + ' · ' + esc(student.participant_no) + '</div></div>' +
      '<div class="mapel">' + esc(subject.name) + '<div class="meta">' + total + ' soal · ' + pages + ' halaman</div></div></div>' +
      (paper.resumed ? '<div class="notice">Melanjutkan jawaban yang tersimpan' +
        (paper.started_at ? ' sejak ' + esc(fmtDateTime(paper.started_at)) + ' WIB' : '') + '.</div>' : '') +
      '<div class="card"><p class="hint" style="margin-top:0">Pilih A, B, C, atau D untuk setiap nomor. ' +
      'Tekan pilihan yang sama untuk membatalkan.</p>' +
      '<div class="answer-grid">' + rows + '</div>' +
      '<div class="pages">' + pageButtons + '</div>' +
      '<div class="pager"><button type="button" class="btn btn-secondary btn-sm" id="prevPage">← Sebelumnya</button>' +
      '<span class="info">Soal ' + (start + 1) + '–' + end + ' dari ' + total + '</span>' +
      '<button type="button" class="btn btn-secondary btn-sm" id="nextPage">Berikutnya →</button></div></div>' +
      '<div class="card"><h2>Perangkat (HP) yang Digunakan</h2><select id="deviceSelect">' + deviceHtml + '</select>' +
      '<p class="hint">Wajib dipilih sebelum mengirim.</p></div>' +
      '<div class="sticky-actions"><div class="actions">' +
      '<button type="button" class="btn btn-secondary" id="cancelExam">Batal</button>' +
      '<button type="button" class="btn btn-primary" id="submitExam">Kirim Jawaban</button>' +
      '</div><div class="save-state" id="saveState"></div></div>'

    bindExam(pages, perPage, total)
    updateSaveState()
  }

  function bindExam(pages, perPage, total) {
    $('examBox').querySelectorAll('.ans-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var q = btn.getAttribute('data-q')
        var o = btn.getAttribute('data-o')
        state.answers[q] = state.answers[q] === o ? '' : o
        btn.parentNode.querySelectorAll('.ans-btn').forEach(function (b) {
          b.classList.toggle('cur', b === btn && state.answers[q] === o)
        })
        updatePageButtons(perPage, total)
        scheduleSave()
      })
    })
    $('examBox').querySelectorAll('.pages button').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.page = Number(btn.getAttribute('data-page'))
        renderExam()
        window.scrollTo({ top: 0, behavior: 'smooth' })
      })
    })
    $('prevPage').addEventListener('click', function () {
      if (state.page > 0) { state.page--; renderExam(); window.scrollTo({ top: 0, behavior: 'smooth' }) }
    })
    $('nextPage').addEventListener('click', function () {
      if (state.page < pages - 1) { state.page++; renderExam(); window.scrollTo({ top: 0, behavior: 'smooth' }) }
    })
    $('deviceSelect').addEventListener('change', function () {
      state.device = this.value
      scheduleSave()
    })
    $('cancelExam').addEventListener('click', function () {
      showModal({
        title: 'Keluar dari lembar jawaban?',
        bodyHtml: '<p>Jawaban yang sudah dipilih akan disimpan dan dapat dilanjutkan nanti.</p>',
        okText: 'Ya, keluar',
        cancelText: 'Tetap di sini',
        onOk: function () { location.hash = '#/siswa/' + encodeURIComponent(state.nopes) },
      })
    })
    $('submitExam').addEventListener('click', function () { submitExam(total) })
  }

  function updatePageButtons(perPage, total) {
    $('examBox').querySelectorAll('.pages button').forEach(function (btn) {
      var p = Number(btn.getAttribute('data-page'))
      var answered = true
      for (var k = p * perPage; k < Math.min(total, (p + 1) * perPage); k++) {
        if (!state.answers[String(k + 1)]) { answered = false; break }
      }
      btn.classList.toggle('answered', answered)
    })
  }

  function scheduleSave() {
    clearTimeout(state.saveTimer)
    state.saveTimer = setTimeout(function () { saveDraft(false) }, 650)
  }

  function saveDraft(silent) {
    if (!state.paper) return
    if (!Object.keys(state.answers).length && !state.device) return
    if (state.saving) { scheduleSave(); return }
    state.saving = true
    updateSaveState('Menyimpan…')
    api('sljo_save', {
      p_event_id: EVENT_ID,
      p_participant_no: state.nopes,
      p_subject_id: state.subjectId,
      p_answers: state.answers,
      p_device: state.device || null,
    }).then(function (res) {
      state.lastSaved = res.saved_at || new Date().toISOString()
      updateSaveState()
      if (!silent) toast('Jawaban tersimpan')
    }).catch(function (err) {
      if (err.code === 'submitted') {
        showModal({
          title: 'Sudah Dikirim',
          bodyHtml: '<p>' + esc(err.message) + '</p>',
          okText: 'Kembali',
          onOk: function () { location.hash = '#/siswa/' + encodeURIComponent(state.nopes) },
        })
      } else if (err.code === 'window') {
        showModal({ title: 'Di Luar Jadwal', bodyHtml: '<p>' + esc(err.message) + '</p>', okText: 'Kembali',
          onOk: function () { location.hash = '#/siswa/' + encodeURIComponent(state.nopes) } })
      } else {
        updateSaveState('Gagal menyimpan: ' + err.message)
      }
    }).then(function () {
      state.saving = false
    })
  }

  function updateSaveState(extra) {
    var el = $('saveState')
    if (!el) return
    if (extra) { el.textContent = extra; return }
    if (!state.lastSaved) { el.textContent = ''; return }
    el.textContent = 'Tersimpan ' + fmtTime(state.lastSaved) + ' WIB'
  }

  function submitExam(total) {
    var unanswered = []
    for (var i = 1; i <= total; i++) {
      if (!state.answers[String(i)]) unanswered.push(i)
    }
    if (unanswered.length) {
      showModal({
        title: 'Masih Ada Soal Kosong',
        bodyHtml: '<p>Nomor yang belum dijawab: <b>' + esc(unanswered.join(', ')) + '</b></p>' +
          '<p>Lengkapi semua soal sebelum mengirim.</p>',
        okText: 'OK',
      })
      return
    }
    if (!state.device) {
      showModal({ title: 'Pilih Perangkat', bodyHtml: '<p>Silakan pilih HP yang digunakan sebelum mengirim.</p>', okText: 'OK' })
      return
    }
    showModal({
      title: 'Kirim Jawaban?',
      bodyHtml: '<p>Jawaban tidak dapat diubah setelah dikirim.</p>',
      okText: 'Kirim',
      cancelText: 'Batal',
      onOk: function () {
        var btn = $('submitExam')
        if (btn) btn.disabled = true
        api('sljo_submit', {
          p_event_id: EVENT_ID,
          p_participant_no: state.nopes,
          p_subject_id: state.subjectId,
          p_answers: state.answers,
          p_device: state.device,
        }).then(function (res) {
          showSubmitResult(res)
        }).catch(function (err) {
          if (err.code === 'incomplete') {
            showModal({
              title: 'Masih Ada Soal Kosong',
              bodyHtml: '<p>Nomor belum dijawab: <b>' + esc((err.data.unanswered || []).join(', ')) + '</b></p>',
              okText: 'OK',
            })
          } else if (err.code === 'submitted') {
            showModal({
              title: 'Sudah Dikirim',
              bodyHtml: '<p>' + esc(err.message) + '</p>',
              okText: 'Kembali',
              onOk: function () { location.hash = '#/siswa/' + encodeURIComponent(state.nopes) },
            })
          } else {
            showModal({ title: 'Gagal Mengirim', bodyHtml: '<p>' + esc(err.message) + '</p>', okText: 'OK' })
          }
          if (btn) btn.disabled = false
        })
      },
    })
  }

  function showSubmitResult(res) {
    var html = ''
    if (res.key_ready && res.score != null) {
      html += '<div class="score-box"><div class="value">' + fmtScore(res.score) + '</div>' +
        '<div class="label">dari ' + fmtScore(res.max_score) + '</div></div>' +
        '<p class="hint" style="text-align:center">Benar ' + esc(res.correct_count) + ' dari ' + esc(res.question_count) + ' soal.</p>'
      if (res.kkm != null) {
        html += '<p style="text-align:center">KKM ' + esc(fmtScore(res.kkm)) + ' · ' +
          (res.remedial ? '<span class="badge badge-red">Remedial: Ya</span>' : '<span class="badge badge-green">Remedial: Tidak</span>') + '</p>'
      }
    } else {
      html += '<p>Jawaban berhasil dikirim.</p>' +
        '<p class="hint">Kunci jawaban belum lengkap. Nilai akan muncul setelah guru menginput/memperbarui kunci.</p>'
    }
    html += '<p class="hint" style="text-align:center">Terkirim ' + esc(fmtDateTime(res.submitted_at)) + ' WIB. ' +
      'Data sudah masuk ke aplikasi guru.</p>'
    showModal({
      title: 'Jawaban Terkirim',
      bodyHtml: html,
      okText: 'Selesai',
      onOk: function () { location.hash = '#/siswa/' + encodeURIComponent(state.nopes) },
    })
  }

  // ---------------------------------------------------------------------------
  // Router & init
  // ---------------------------------------------------------------------------
  function goHome() {
    if (location.hash === '#/' || location.hash === '' || location.hash === '#') {
      renderHome()
    } else {
      location.hash = '#/'
    }
  }

  function route() {
    var hash = location.hash.replace(/^#\/?/, '')
    var parts = hash.split('/').filter(Boolean)
    if (parts[0] === 'siswa' && parts[1]) {
      openDetail(decodeURIComponent(parts[1]))
      return
    }
    if (parts[0] === 'ujian' && parts[1] && parts[2]) {
      openExam(decodeURIComponent(parts[1]), decodeURIComponent(parts[2]))
      return
    }
    renderHome()
  }

  function init() {
    if (!EVENT_ID) {
      fatal('Link sLJO tidak lengkap. Parameter event tidak ditemukan.')
      return
    }
    if (!CFG.url || !CFG.key) {
      fatal('Konfigurasi sLJO belum diisi.')
      return
    }
    $('btnRefresh').addEventListener('click', function () { location.reload() })
    var direct = /^#\/(siswa|ujian)\//.test(location.hash)
    if (direct) {
      // Link langsung: cukup satu RPC detail (tanpa ambil daftar kelas/peserta).
      route()
      return
    }
    loadEventMeta().then(route).catch(function (err) {
      fatal(err.message)
    })
  }

  window.addEventListener('hashchange', route)
  window.addEventListener('scroll', function () {
    var el = $('toTop')
    if (el) el.classList.toggle('show', window.pageYOffset > 500)
  }, { passive: true })
  $('toTop').addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }) })

  init()
})()
