'use strict'
const svg = {
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 3q-1 .4-1 2m0 3h.01',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 16v-5m0-4h.01',
  full: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  close: 'M6 6l12 12M6 18L18 6',
  cube: 'M12 2l9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10M8 5l9 5',
  heat: 'M12 22c0 0-8-7-8-12a8 8 0 1 1 16 0c0 5-8 12-8 12ZM15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  trail:
    'M6 5a2 2 0 1 1-4 0 2 2 0 1 1 4 0m1 0h10a3.5 3.5 0 0 1 0 7H7a3.5 3.5 0 0 0 0 7h10m5 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  upload: 'M12 16V3M7 8l5-5 5 5M4 15v5h16v-5',
  out: 'M12 3v13m-5-5 5 5 5-5M4 16v5h16v-5',
  save: 'M6 3h12v18l-6-4-6 4z',
  loop: 'M3 11V9a3 3 0 0 1 3-3h14m-4-4 4 4-4 4m5 3v2a3 3 0 0 1-3 3H4m4 4-4-4 4-4',
  prev: 'M5 5v14m14 0L9 12l10-7z',
  next: 'M19 5v14M5 19l10-7L5 5z',
  play: 'M6 4v16l14-8Z',
  pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
  film: 'M2 5h13v14H2zM15 10l7-4v12l-7-4',
  edit: 'M4 16l12-12 4 4-12 12H4zm9-9 4 4',
}
function icon(id, w = 18) {
  return (
    '<svg width="' +
    w +
    '" height="' +
    w +
    '" viewBox="0 0 24 24" fill="' +
    (['play', 'pause'].includes(id) ? 'currentColor' : 'none') +
    '" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" aria-hidden="true"><path d="' +
    svg[id] +
    '"/></svg>'
  )
}
all('[data-i]').forEach((b) => b.insertAdjacentHTML('afterbegin', icon(b.dataset.i)))
const on = (id, f) => ($(id).onclick = f)
let match,
  who = 0,
  pos = 0,
  playing = false,
  loop = true,
  rate = 1,
  last = 0,
  compare = false,
  vid = null,
  asset = null,
  accessId = 0,
  stamp,
  closeHook = null
function toast(s) {
  $('toast').textContent = s
  $('toast').hidden = false
  clearTimeout(stamp)
  stamp = setTimeout(() => ($('toast').hidden = true), 4400)
}
function closeDialog() {
  if (closeHook) {
    let f = closeHook
    closeHook = null
    f()
  }
  $('dialog').close()
  $('body').innerHTML = ''
  if (document.fullscreenElement == null && $('player').classList.contains('expand')) dirty = true
}
function modal(title, html, wide = false) {
  stop()
  closeDialog()
  $('dt').textContent = title
  $('body').innerHTML = html
  $('dialog').classList.toggle('wide', wide)
  $('dialog').showModal()
}
on('close', closeDialog)
$('dialog').oncancel = (e) => {
  e.preventDefault()
  closeDialog()
}
const included = JSON.parse($('pack').textContent || 'null')
let baseTime = 0,
  issue = false,
  usingClip = false
function firstGame() {
  if (!included) {
    show(sample())
    jump(3.72)
    return
  }
  const raw = $('packedVideo')
  const media = raw
    ? URL.createObjectURL(
        new Blob(
          [...document.querySelectorAll('.packedChunk')].map((el) => {
            const bytes = atob(el.textContent)
            return Uint8Array.from(bytes, (ch) => ch.charCodeAt(0))
          }),
          { type: raw.dataset.mime },
        ),
      )
    : null
  show(structuredClone(included.game), media)
  if (media) {
    baseTime = included.baseTime
    usingClip = baseTime !== match.offset
  }
  jump(included.pos || 0)
}
function show(m, media = null, clip = false) {
  stop()
  hideVideo()
  if (asset && asset !== media) URL.revokeObjectURL(asset)
  asset = media
  if (m.example) {
    let initial = sample()
    m = {
      ...initial,
      created: m.created,
      call: ['IN', 'OUT', '?'].includes(m.call) ? m.call : 'IN',
      events: initial.events.concat(m.events.filter((e) => e[3])).sort((a, b) => a[0] - b[0]),
    }
  }
  match = m
  usingClip = clip
  baseTime = clip ? 0 : m.offset
  $('coachResult').hidden = true
  $('reply').textContent = ''
  $('compare').hidden = !!m.example && !media
  $('openDemo').textContent = 'Демо'
  $('openDemo').hidden = !!match.example
  $('openDemo').onclick = () => show(sample())
  $('replaceVid').onclick = openSourceFile
  $('localSource').onclick = openSourceFile
  $('syncBar').hidden = !!m.example && !media
  $('observedTitle').textContent = m.example ? 'Учебный розыгрыш' : 'По записи'
  showPoses = true
  $('poses').classList.add('on')
  $('ballTools').hidden = !!m.example
  if (!m.example) ballStatus()
  who = 0
  rate = m.example ? 0.5 : 1
  pos = 0
  angle('orbit')
  heat = false
  $('heat').classList.remove('on')
  $('ttl').innerHTML = m.example ? 'Алекс и Саша <i>vs</i> Макс и Женя' : esc(m.title)
  $('meta').textContent = m.example
    ? 'Учебный розыгрыш  ·  2 × 2  ·  6 секунд'
    : 'Парная игра   ·   ' +
      sec(m.offset) +
      ' – ' +
      sec(m.offset + m.dur) +
      '   ·   ' +
      (m.mode === 'vision' ? 'Apple Vision' : m.mode === 'pose' ? 'MediaPipe' : 'По цвету формы')
  $('flag').textContent = m.example ? '3D · По разметке' : '3D · Реконструкция'
  $('sub').innerHTML =
    '<span>Перетаскивай корт для поворота</span><span>·</span><span>' +
    (m.example
      ? 'Движения по разметке · пунктир показывает продолжение полёта'
      : 'Проверь на видео, где трекер потерял игрока или перепутал номера') +
    '</span>'
  $('foot').innerHTML =
    (m.example
      ? 'Учебная сцена. Стилизованные 3D-модели иллюстрируют игру. Положение стоп, замах и дуга мяча приблизительны.'
      : 'Видео остаётся на устройстве. Разбор сохраняется без исходного файла.') +
    ' &nbsp;·&nbsp; <button class="subtle" id="more">Как пользоваться</button>'
  on('more', help)
  $('speed').value = String(rate)
  setCall(m.call || '?')
  $('compare').title = 'Видео сверху, 3D снизу'
  $('compare').setAttribute('aria-label', 'Видео сверху, 3D снизу')
  $('loop').classList.toggle('on', loop)
  $('poses').hidden = !m.poses?.some((a) => a.length)
  pick(0)
  drawEvents()
  update()
  if (media) toggleVideo()
}
function setCall(result) {
  $('lineCard').hidden = !match.example
  if (!match.example) return
  match.call = result
  for (let [id, v] of [
    ['inBall', 'IN'],
    ['outBall', 'OUT'],
    ['unsure', '?'],
  ]) {
    $(id).classList.toggle('on', v === result)
    $(id).onclick = () => {
      setCall(v)
      drawEvents()
      update()
    }
  }
  $('callText').textContent =
    (result === '?' ? 'Без решения.' : result + ' · твоя отметка.') +
    ' Учебный эпизод. Решение можно изменить вручную.'
  $('reviewLine').onclick = () => {
    pick(0)
    jump(5.6)
    angle('top')
    if (!compare && asset) toggleVideo()
  }
}
function drawEvents() {
  renderCoach()
  $('list').innerHTML = match.events.length
    ? match.events
        .map(
          ([t, i, title], j) =>
            '<button data-event="' +
            j +
            '"><time>' +
            clock(match.offset + t) +
            '</time><small>' +
            esc(match.names[i].split(' ').at(-1)) +
            '</small><strong>' +
            esc(title) +
            (match.example && t === 5.6 && !match.events[j][3]
              ? ' · ' + (match.call === '?' ? '?' : match.call + ' вручную')
              : '') +
            '</strong></button>',
        )
        .join('')
    : '<p class="muted">Нажми «Отметить» на нужной секунде, чтобы сохранить удар или комментарий.</p>'
  if (!match.example && match.bounces?.length) {
    $('list').innerHTML += match.bounces
      .map(
        ([t], j) =>
          '<button data-bounce="' +
          j +
          '"><time>' +
          clock(match.offset + t) +
          '</time><small>Мяч</small><strong>Отскок · вручную</strong></button>',
      )
      .join('')
    all('[data-bounce]').forEach(
      (b) =>
        (b.onclick = () => {
          jump(match.bounces[b.dataset.bounce][0])
          angle('flight')
        }),
    )
  }
  $('ticks').innerHTML = match.events
    .map(([t]) => '<b style="left:' + (100 * t) / match.dur + '%"></b>')
    .join('')
  if (!match.example)
    $('ticks').innerHTML += (match.bounces || [])
      .map(([t]) => '<b style="background:#e4ff64;left:' + (100 * t) / match.dur + '%"></b>')
      .join('')
  all('[data-event]').forEach(
    (b) =>
      (b.onclick = () => {
        let [t, i] = match.events[b.dataset.event]
        pick(i)
        jump(t)
        if (match.example && camera !== 'flight') angle(t === 5.6 ? 'top' : 'focus')
      }),
  )
}
function pick(i) {
  who = i
  dirty = true
  all('[data-fast]').forEach((b) => {
    b.classList.toggle('on', +b.dataset.fast === who)
    b.onclick = () => pick(+b.dataset.fast)
  })
  $('hands').hidden = match.example
  for (let [id, value] of [
    ['righty', 1],
    ['lefty', -1],
  ]) {
    $(id).classList.toggle('on', (match.hands?.[i] === -1 ? -1 : 1) === value)
    $(id).onclick = () => {
      match.hands = ids.map((_, n) => (n === i ? value : match.hands?.[n] === -1 ? -1 : 1))
      pick(i)
      reball()
    }
  }
  $('swing').textContent = match.example
    ? 'Стойка и замах показаны условно.'
    : 'В какой руке ракетка у ' + ids[i] + '?'
  describeRig()
  $('roster').innerHTML = match.names
    .map(
      (n, j) =>
        '<button style="--c:' +
        colors[j] +
        '" class="player ' +
        (i === j ? 'sel' : '') +
        '" aria-pressed="' +
        (i === j) +
        '" data-who="' +
        j +
        '"><span class="ident">' +
        ids[j] +
        '</span><span>' +
        esc(n) +
        '</span><small>' +
        (j < 2 ? 'Ближняя' : 'Дальняя') +
        '</small></button>',
    )
    .join('')
  all('[data-who]').forEach((b) => (b.onclick = () => pick(+b.dataset.who)))
  let s = metrics(match, i),
    [title, advice, t] = lesson(match, i, s),
    pct = (x) => (x == null ? '—' : (match.example ? '≈' : '') + x + '%'),
    good = s.cover >= 55
  $('detail').innerHTML =
    '<div class="stats">' +
    [
      ['У кухни', good ? pct(s.near) : '—'],
      ['В линию', s.pair >= 55 ? pct(s.level) : '—'],
      ['Путь', good ? '≈' + s.len.toFixed(1).replace('.', ',') + ' м' : '—'],
    ]
      .map(([l, v]) => '<div><small>' + l + '</small><b>' + v + '</b></div>')
      .join('') +
    '</div><div class="advice"><strong>' +
    esc(title) +
    '</strong>' +
    esc(advice) +
    '</div><button class="cue" id="jump">' +
    icon('play', 13) +
    ' Смотреть с ' +
    clock(match.offset + t) +
    '</button>' +
    (match.example
      ? '<small>В кадре — ' + esc(match.notes[i]) + '</small>'
      : '<div class="actions"><button id="correct">Уточнить позицию</button><button id="rename">Имя</button></div><small>Покрытие по времени ≈ ' +
        s.cover +
        '%</small>')
  on('jump', () => {
    jump(t)
    start()
  })
  renderCoach()
  if (!match.example) {
    on('correct', correct)
    on('rename', () => {
      modal(
        'Имя игрока',
        '<label>' +
          ids[i] +
          '<input maxlength="42" id="renameIn"></label><div class="actions"><button class="primary" id="ren">Готово</button></div>',
      )
      $('renameIn').value = match.names[i]
      on('ren', () => {
        match.names[i] = $('renameIn').value.trim() || ids[i]
        closeDialog()
        pick(i)
        drawEvents()
      })
    })
  }
}
function describeRig() {
  let available = at(who, pos),
    pose = showPoses && match.poses && interpolate(match.poses[who], pos, 0.19),
    hit = match.example && match.hits.find((a) => a[1] === who && Math.abs(a[0] - pos) < 0.225)
  let msg =
    !available || available[2] === 0
      ? 'Вне кадра'
      : hit
        ? (hit[2] === 1 ? 'Справа' : 'Слева') + ' · схема'
        : pose
          ? 'Поза по видео'
          : 'Условная поза'
  if (camera === 'feet' && available && available[2] !== 0) {
    let r = bodyRig(who, pos, match),
      n = r.legs.filter((q) => q[4]).length
    msg = n === 2 ? 'Обе стопы ≈' : n ? 'Одна стопа ≈' : 'Стопы условно'
  }
  if (camera === 'flight') {
    let b = ballAt(pos),
      seen = observedBall(match, pos)
    msg = b
      ? b[2] < 0.08
        ? 'У пола'
        : 'Высота ≈ ' + b[2].toFixed(1).replace('.', ',') + ' м'
      : seen
        ? 'На видео ≈'
        : 'Нет траектории'
  }
  if (match.example && pos >= 5.59) msg = match.call === '?' ? 'Спорный мяч' : match.call + ' · твоя метка'
  let txt = (camera === 'flight' ? 'Мяч' : ids[who]) + '   /   ' + msg
  if ($('typeTag').textContent !== txt) $('typeTag').textContent = txt
}
function update() {
  dirty = true
  let frac = pos / match.dur
  $('scrub').value = frac * 10000
  $('scrub').style.setProperty('--p', frac * 100 + '%')
  $('time').innerHTML =
    sec(match.offset + pos) +
    '.' +
    String(Math.floor(((match.offset + pos + 0.00001) % 1) * 100)).padStart(2, '0') +
    ' <span>/ ' +
    sec(match.offset + match.dur) +
    '</span>'
}
function syncMovie() {
  if (vid && vid.readyState) {
    vid.currentTime = baseTime + pos
    vid.playbackRate = rate
  }
}
function jump(t) {
  stop()
  pos = clamp(t, 0, match.dur)
  syncMovie()
  update()
}
function togglePlay() {
  playing ? stop() : start()
}
function playIcon() {
  $('play').innerHTML = icon(playing ? 'pause' : 'play', 19)
  $('play').setAttribute('aria-label', playing ? 'Пауза' : 'Запустить')
}
function stop() {
  playing = false
  if (vid) vid.pause()
  playIcon()
}
function start() {
  if (issue && compare) {
    toast('Подключи видео сверху или нажми «Только 3D».')
    return
  }
  if (pos >= match.dur - 0.015) jump(0)
  playing = true
  last = performance.now()
  playIcon()
  if (vid) {
    if (!vid.readyState) syncMovie()
    vid.playbackRate = rate
    vid.play().catch(() => {
      if (playing && vid) {
        stop()
        toast('Не удалось запустить исходное видео')
      }
    })
  }
}
function run(now) {
  if (playing) {
    let dt = clamp((now - last) / 1000, 0, 0.16)
    last = now
    if (!compare) pos += dt * rate
    if (vid && vid.readyState && !vid.seeking) pos = clamp(vid.currentTime - baseTime, 0, match.dur)
    if (pos >= match.dur - 0.012 || vid?.ended) {
      if (loop) {
        pos = 0
        syncMovie()
        if (vid) vid.play().catch(stop)
      } else {
        pos = match.dur
        stop()
      }
    }
    update()
  }
  if (dirty) {
    describeRig()
    view()
    drawPlans()
    if (vid) videoOverlay()
    dirty = false
  }
  requestAnimationFrame(run)
}
function hideVideo() {
  if (recorderState) recorderState.stop()
  $('makeVideo').hidden = true
  accessId++
  issue = false
  $('videoNotice').hidden = true
  $('syncText').textContent = 'Видео выключено'
  $('compare').textContent = 'Видео + 3D'
  if (vid) vid.pause()
  vid = null
  compare = false
  $('source').hidden = true
  $('viewer').classList.remove('split')
  $('movie').replaceChildren()
  $('compare').classList.remove('on')
  $('overlay').hidden = true
  dirty = true
}
function toggleVideo() {
  if (match.example && !asset) {
    importMovie()
    return
  }
  stop()
  if (compare) {
    hideVideo()
    return
  }
  compare = true
  issue = false
  $('source').hidden = false
  $('videoNotice').hidden = true
  $('viewer').classList.add('split')
  $('compare').classList.add('on')
  $('compare').textContent = 'Только 3D'
  $('syncText').textContent = 'Загрузка…'
  let ticket = ++accessId
  function fail(e) {
    if (ticket !== accessId) return
    stop()
    issue = true
    $('videoNotice').hidden = false
    $('syncText').textContent = 'Нет сигнала'
    $('videoIssue').textContent = asset ? 'Файл не воспроизводится' : 'Подключи исходную запись'
    $('suggestion').textContent =
      'Выбери тот же файл, с которого делал разбор. Для новой игры нажми «Загрузить видео».'
  }
  if (!asset) {
    fail()
    return
  }
  {
    let movie = (vid = document.createElement('video'))
    movie.muted = true
    movie.playsInline = true
    movie.preload = 'auto'
    movie.onloadedmetadata = () => {
      if (ticket !== accessId) return
      syncMovie()
      $('makeVideo').hidden = false
      $('syncText').textContent = usingClip ? 'Фрагмент · общая шкала' : 'Файл · общая шкала'
      dirty = true
    }
    movie.onseeked = movie.onloadeddata = () => {
      if (ticket === accessId) dirty = true
    }
    movie.onclick = togglePlay
    movie.onerror = fail
    movie.src = asset
    $('movie').replaceChildren(movie)
    $('overlay').hidden = false
  }
  dirty = true
}
function openSourceFile() {
  stop()
  modal(
    'Подключить видео к разбору',
    '<p>' +
      esc(match.title) +
      ' · ' +
      clock(match.offset) +
      ' — ' +
      clock(match.offset + match.dur) +
      '</p><input type="file" id="sourceFile" accept="video/*,.m4v,.mov"><div id="howLong" class="fine"></div><label>В какой секунде файла начинается розыгрыш?<input type="number" id="sourceOffset" min="0" step="0.01"></label><small>Для готовой нарезки укажи 0. Для полного матча оставь время из разбора.</small><div id="err" class="msg"></div><div class="actions"><button class="primary" disabled id="pairSource">Показать вместе</button></div>',
  )
  let v = document.createElement('video'),
    url
  closeHook = () => {
    v.removeAttribute('src')
    if (url) URL.revokeObjectURL(url)
  }
  v.onloadedmetadata = () => {
    if (!$('pairSource')) return
    $('howLong').textContent = 'Длительность видео ' + clock(v.duration)
    $('sourceOffset').value = v.duration + 0.07 >= match.offset + match.dur ? match.offset : 0
    $('pairSource').disabled = false
  }
  v.onerror = () => {
    if ($('err')) $('err').textContent = 'Нужен читаемый видеофайл. Попробуй MP4 / H.264.'
  }
  $('sourceFile').onchange = (e) => {
    let f = e.target.files[0]
    if (!f) return
    if (url) URL.revokeObjectURL(url)
    $('pairSource').disabled = true
    v.preload = 'metadata'
    v.src = url = URL.createObjectURL(f)
  }
  on('pairSource', () => {
    let t = Number($('sourceOffset').value)
    if (!(Number.isFinite(t) && t >= 0 && t + match.dur <= v.duration + 0.075)) {
      $('err').textContent = 'Проверь начало. До конца видео не хватает времени для розыгрыша.'
      return
    }
    hideVideo()
    if (asset && asset !== url) URL.revokeObjectURL(asset)
    asset = url
    url = null
    baseTime = t
    usingClip = t !== match.offset
    closeDialog()
    toggleVideo()
  })
}
function videoOverlay() {
  if (!vid.videoWidth || !vid.clientHeight || !vid.clientWidth || !match.corners) {
    $('overlay').hidden = true
    return
  }
  let el = $('overlay')
  el.hidden = false
  let s = Math.min(vid.clientWidth / vid.videoWidth, vid.clientHeight / vid.videoHeight),
    w = (el.width = Math.round(vid.videoWidth * s)),
    h = (el.height = Math.round(vid.videoHeight * s)),
    g = el.getContext('2d'),
    pr = matrix(base, match.corners)
  ids.forEach((id, i) => {
    let p = at(i, pos)
    if (!p) return
    let [x, y] = pr(p)
    x *= w
    y *= h
    g.strokeStyle = colors[i]
    g.lineWidth = 2
    g.beginPath()
    g.ellipse(x, y, 16, 5, 0, 0, Math.PI * 2)
    g.stroke()
    g.fillStyle = colors[i]
    g.fillRect(x - 12, y + 6, 24, 15)
    g.fillStyle = '#122029'
    g.font = 'bold 11px Arial'
    g.textAlign = 'center'
    g.fillText(id, x, y + 18)
    if (i === who && camera === 'feet' && match.soles) {
      for (let foot of match.soles[i]) {
        let sole = interpolate(foot, pos, 0.136)
        if (!sole) continue
        let [u, v] = pr(sole)
        g.strokeStyle = '#cefa58'
        g.beginPath()
        g.arc(u * w, v * h, 6, 0, 6.284)
        g.stroke()
      }
    }
  })
  let spot = observedBall(match, pos)
  if (spot) {
    g.save()
    g.lineWidth = 1.7
    g.strokeStyle = '#edff5a'
    g.beginPath()
    g.arc(spot[0] * w, spot[1] * h, Math.max(7, w * 0.011), 0, 2 * Math.PI)
    g.stroke()
    g.restore()
  }
  for (let [t, x, y] of match.bounces || [])
    if (Math.abs(t - pos) < 0.095) {
      let [u, v] = pr([x, y])
      g.strokeStyle = 'white'
      g.beginPath()
      g.ellipse(u * w, v * h, 12, 5, 0, 0, Math.PI * 2)
      g.stroke()
    }
  // Actual pixels in the shoe loupe, independent of the inferred 3D joint height.
  let p = at(who, pos)
  if (camera === 'feet' && p && vid.readyState >= 2 && w > 200) {
    let [u, v] = pr(p),
      r = dist(pr([p[0] - 0.89, p[1]]), pr([p[0] + 0.89, p[1]])),
      vw = vid.videoWidth,
      vh = vid.videoHeight,
      sw = clamp(vw * r, Math.min(vw, 60), Math.min(vw, vh * 1.8)),
      sh = sw * 0.49,
      x = clamp(u * vw - sw / 2, 0, vw - sw),
      y = clamp(v * vh - sh * 0.6, 0, vh - sh),
      dw = Math.min(w * 0.41, h * 0.88, 274),
      dh = dw * 0.49,
      l = u < 0.5 ? w - dw - 8 : 8
    g.fillStyle = '#0f1828'
    g.fillRect(l - 2, 6, dw + 4, dh + 22)
    g.drawImage(vid, x, y, sw, sh, l, 8, dw, dh)
    g.fillStyle = '#f1f9ff'
    g.font = 'bold 10px Arial'
    g.textAlign = 'left'
    g.fillText(ids[who] + '  /  Видео', l + 3, dh + 21)
  }
}
on('play', togglePlay)
on('compare', toggleVideo)
$('scrub').oninput = (e) => jump((match.dur * e.target.value) / 10000)
on('prev', () => jump([...match.events].reverse().find((a) => a[0] < pos - 0.06)?.[0] ?? 0))
on('next', () => jump(match.events.find((a) => a[0] > pos + 0.06)?.[0] ?? match.dur))
on('loop', () => {
  $('loop').classList.toggle('on', (loop = !loop))
})
function speedTo(r) {
  rate = r
  $('speed').value = String(r)
  if (vid) vid.playbackRate = rate
}
$('speed').onchange = (e) => {
  speedTo(+e.target.value)
  e.target.blur?.()
}
const stepTime = (dir) => jump(pos + dir / (match.example ? 60 : match.fps || 30))
on('stepL', () => stepTime(-1))
on('stepR', () => stepTime(1))
on('poses', () => {
  $('poses').classList.toggle('on', (showPoses = !showPoses))
  dirty = true
})
on('trails', () => {
  $('trails').classList.toggle('on', (trails = !trails))
  dirty = true
})
on('heat', () => {
  $('heat').classList.toggle('on', (heat = !heat))
  dirty = true
})
on('plus', () => {
  zoom = Math.min(3, zoom * 1.22)
  dirty = true
})
on('minus', () => {
  zoom = Math.max(0.48, zoom / 1.22)
  dirty = true
})
on('full', () => $('player').classList.toggle('expand'))
all('[data-camera]').forEach((b) => (b.onclick = () => angle(b.dataset.camera)))
document.onkeydown = (e) => {
  if ($('dialog').open || ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return
  if (e.key === 'Escape') $('player').classList.remove('expand')
  if (e.code === 'Space') {
    e.preventDefault()
    togglePlay()
  }
  if (['ArrowRight', 'ArrowLeft', 'Period', 'Comma'].includes(e.code)) {
    e.preventDefault()
    stepTime(['Period', 'ArrowRight'].includes(e.code) ? 1 : -1)
  }
  if (e.key === '>' || e.key === '<') speedTo(clamp(rate + (e.key === '>' ? 0.25 : -0.25), 0.25, 2))
  if (/^[1-4]$/.test(e.key)) pick(+e.key - 1)
}
function help() {
  modal(
    'Как устроен разбор',
    '<h3>Видео и 3D</h3><p>Оригинал задаёт время для обеих панелей. Таймер останавливается при буферизации. «Подключить MP4» позволяет заменить исходник у текущего разбора. Для новой игры нажми «Загрузить видео». Разбор работает в браузере без платного API. Движения и полёт в примере восстановлены по ручным меткам.</p><h3>Для начала</h3><p>Включи «Крупно» или «Стопы» и выбери номер игрока. Кнопки 1–4 меняют игрока на паузе и во время игры. Води пальцем или мышью, чтобы повернуть корт. Колесо или два пальца меняют масштаб. Пробел — пауза, стрелки — шаг разметки, для примера 1/60 с. Вкладка «Стопы» показывает примерную опору. Пунктиром отмечена предполагаемая поднятая стопа. Зелёный контур означает, что модель видит пятку и носок, жёлтый — оценку по положению тела. Ракетка ориентирована по кисти и предплечью. Точный контакт и заступ проверяй по видео. Кнопка с меткой показывает карту позиций выбранного игрока.</p><h3>Полёт мяча</h3><p>В режиме «Мяч» камера следует за траекторией. Жёлтый след показывает пройденный путь, белый пунктир — оценку продолжения до следующего касания. Кольцо на полу показывает проекцию. Высота расчётная. На примере вручную уточнены траектории, постановка ног и время ударов. Короткая линия у ног отмечает выбранного игрока.</p><p>При загрузке отслеживаются небольшие жёлто-зелёные и оранжевые движущиеся объекты. Жёлтый круг поверх видео отмечает возможный мяч. Форма и другие предметы похожего цвета могут давать ложные метки. Для 3D укажи удары кнопкой «Отметить» и точки отскока на кадре. При согласованной геометрии камеры и нескольких подходящих наблюдениях программа уточняет дугу по видео. Иначе показывает расчётную дугу между заданными точками. Одна камера не даёт точной глубины. Невидимые отскоки программа сама не добавляет.</p><h3>Новая игра</h3><p>Открой видео. Сразу выбрана вся запись, при желании можно задать свой интервал. Лучше всего работает неподвижная камера, когда в кадре четыре угла корта и обе пары. При смене сторон, ракурса или монтаже начни новый отрезок.</p><h3>Как читать цифры</h3><p>«У кухни» — доля видимого времени у линии в полосе до 1 м за ней, с допуском 12 см внутрь. «В линию» — доля совместных наблюдений, когда разница по глубине не более метра. «Путь» — сумма перемещений каждые 0,3 с без скачков и мелкого дрожания. Пропуски длиннее 0,81 с в авторазборе не заполняются.</p><p>Пороги выбраны для подсказок. Выход к кухне зависит от фазы игры. Показатели не оценивают технику, нарушения, счёт и DUPR. Для примера вручную оценены позиции, касания и траектория. Знак ≈ на метке означает положение за кадром. В примере цифры ориентировочные. В обычном разборе покрытие показывает долю времени с позицией игрока, включая короткую интерполяцию. Оно не измеряет точность. При анализе файла оцениваются перемещения. Кнопка «Позы» показывает приближённое положение суставов по модели MediaPipe. При пересечениях перепроверь номера и опорные точки по видео. Удары можно отметить самостоятельно.</p><h3>База пиклбола</h3><p>Корт 6,10 × 13,41 м. От сетки до линии кухни 2,13 м. Для тренировки смотри, как партнёры двигаются вместе и когда останавливаются перед ударом. Конкретные подсказки выдаются по локальным правилам.</p><div class="stack"><a href="https://usapickleball.org/docs/rules/USAP-Official-Rulebook.pdf" target="_blank" rel="noopener">USA Pickleball · Правила и разметка</a><a href="https://usapickleball.org/pickleball-skills/level-two/pickleball-basics-positioning-tips/" target="_blank" rel="noopener">Позиция и игра у кухни</a><a href="https://usapickleball.org/skill-level/assessment/" target="_blank" rel="noopener">Навыки и самооценка</a></div>',
  )
}
on('help', help)
on('method', help)
on('home', firstGame)
on('review', () => {
  if (match.example) {
    jump(0)
    start()
  } else window.scrollTo(0, 0)
})
function addEvent() {
  modal(
    'Момент · ' + clock(match.offset + pos),
    '<label>Игрок<select id="by">' +
      match.names
        .map(
          (s, i) => '<option value="' + i + '" ' + (i === who ? 'selected' : '') + '>' + esc(s) + '</option>',
        )
        .join('') +
      '</select></label><div class="field"><label>Действие<select id="kind">' +
      [
        'Удар справа',
        'Удар слева',
        'Подача',
        'Приём',
        'Дроп',
        'Драйв',
        'Динк',
        'Удар с лёта',
        'Свеча',
        'Смэш',
        'Ошибка',
        'Выигрышный удар',
        'Заметка',
      ]
        .map((s) => '<option>' + s + '</option>')
        .join('') +
      '</select></label><label>Комментарий<input id="comment" maxlength="90"></label></div><p class="fine">Для 3D отметь удары по порядку. Если мяч коснулся площадки, нажми «Уточнить отскок» на соответствующем кадре.</p><div class="actions"><button class="primary" id="write">Добавить</button></div>' +
      match.events
        .map((e, j) =>
          e[3]
            ? '<div class="record"><div>' +
              clock(match.offset + e[0]) +
              ' · ' +
              esc(e[2]) +
              '</div><button data-remove="' +
              j +
              '">Убрать</button></div>'
            : '',
        )
        .join(''),
  )
  on('write', () => {
    let i = +$('by').value,
      kind = $('kind').value,
      p = at(i, pos),
      hit = kind !== 'Заметка' && kind !== 'Ошибка' && p
    if (hit && !match.example && match.bounces?.some((q) => Math.abs(q[0] - pos) < 0.012)) {
      closeDialog()
      toast('Уже отмечен отскок. Укажи соседний кадр для удара.')
      return
    }
    if (hit && !match.example)
      match.events = match.events.filter((q) => !q[4] || Math.abs(q[0] - pos) > 0.012)
    match.events.push([
      pos,
      i,
      kind + ($('comment').value.trim() ? ' · ' + $('comment').value.trim() : ''),
      true,
      !!hit,
      kind === 'Удар слева' ? -1 : 1,
    ])
    match.events.sort((a, b) => a[0] - b[0])
    reball()
    drawEvents()
    closeDialog()
  })
  all('[data-remove]').forEach(
    (b) =>
      (b.onclick = () => {
        match.events.splice(+b.dataset.remove, 1)
        reball()
        drawEvents()
        closeDialog()
      }),
  )
}
function reball() {
  if (match.example) return
  match.ball = []
  for (let [t, i, , , hit, side] of match.events) {
    let p = at(i, t)
    if (hit && p) {
      let pose = match.poses && interpolate(match.poses[i], t, 0.19),
        hand = match.hands?.[i] === -1 ? -1 : 1,
        k = hand === 1 ? 18 : 15
      if (pose) {
        let a = pose.slice(k, k + 3),
          arm = unit3(V(unit3(sub3(a, pose.slice(k - 6, k - 3))), [0, sign(i), 0.65], 0.52))
        match.ball.push([
          t,
          p[0] + a[0] / 100 + arm[0] * 0.24,
          p[1] + a[1] / 100 + arm[1] * 0.24,
          a[2] / 100 + arm[2] * 0.24,
        ])
      } else
        match.ball.push([
          t,
          p[0] - sign(i) * hand * (side === -1 ? -0.38 : 0.51),
          p[1] + sign(i) * 0.55,
          1.07,
        ])
    }
  }
  match.ball = match.ball
    .map(([t, x, y, z]) => [t, x, y, Math.max(0.08, z)])
    .concat(match.bounces || [])
    .sort((a, b) => a[0] - b[0])
  refineArcs(match)
  ballStatus()
  dirty = true
}
function ballStatus() {
  const n = match.spots?.length || 0,
    b = match.bounces?.length || 0
  $('found').textContent =
    (n ? 'Мяч на видео ≈ ' + n + ' кадр.' : 'На видео мяч не найден.') +
    '  ·  ' +
    (match.ball.length > 1
      ? 'Метки отскока — ' + b + (match.fits ? ' · Уточнено дуг — ' + match.fits : '')
      : 'Для 3D отметь удары')
}
on('add', addEvent)
const dbkey = 'pickleball.replay.v1'
function database() {
  try {
    return JSON.parse(localStorage.getItem(dbkey) || '[]')
  } catch {
    return []
  }
}
function storeMatches(a) {
  try {
    localStorage.setItem(dbkey, JSON.stringify(a))
    return true
  } catch {
    toast('Браузер не сохранил разбор. Используй экспорт JSON.')
    return false
  }
}
on('save', () => {
  let db = database()
  match.created = match.created || Date.now()
  let rest = db.filter((m) => m.created !== match.created)
  if (storeMatches([match, ...rest])) toast('Сохранено в «Мои матчи» в этом браузере')
  else if (match.poses && storeMatches([{ ...match, poses: null }, ...rest]))
    toast('Сохранены позиции без поз. Для полной копии экспортируй JSON.')
})
on('export', () => {
  let a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(match)], { type: 'application/json' }))
  a.download = 'Pickleball-Replay-' + Math.round(match.offset) + '-' + Date.now() + '.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
})
on('blenderExport', () => {
  const beginning = match.offset || 0,
    ending = beginning + match.dur
  modal(
    'Повтор в Blender',
    '<p>Выбери интервал по времени исходного видео. Для всей записи оставь поля как есть.</p><div class="field"><label>Начало, с<input id="blendIn" type="number" step="any"></label><label>Конец, с<input id="blendOut" type="number" step="any"></label><label>Скорость<select id="blendSpeed"><option value=".5">0,5×</option><option value="1">1×</option><option value=".25">0,25×</option></select></label></div><div class="actions"><button id="blendNow">С текущего момента</button><button id="blendAll">Весь разбор</button></div><p class="fine" id="blendInfo"></p><p>Скачай JSON и запусти «Открыть в Blender.command» из папки blender на Mac. Для Windows и Linux смотри README. В окне выбора укажи скачанный файл. Сцена сохранится в папке «Повторы».</p><div class="msg" id="blendError"></div><div class="actions"><button class="primary" id="blendDownload">Скачать JSON для Blender</button></div>',
  )
  const setRange = () => {
    $('blendIn').value = beginning
    $('blendOut').value = +ending.toFixed(6)
  }
  setRange()
  on('blendNow', () => {
    $('blendIn').value = +(beginning + pos).toFixed(4)
  })
  on('blendAll', setRange)
  $('blendInfo').textContent =
    (match.poses?.some((a) => a.length)
      ? 'Есть данные поз. '
      : 'Позы будут смоделированы по перемещениям. ') +
    (match.ball?.length >= 2
      ? 'Мяч появится на размеченных участках.'
      : 'Для траектории мяча отметь удары и отскоки в разборе.') +
    ' Видео в JSON не включается.'
  on('blendDownload', () => {
    const a = $('blendIn').valueAsNumber,
      b = $('blendOut').valueAsNumber
    if (!Number.isFinite(a + b) || a < beginning - 0.00001 || b > ending + 0.00001 || b <= a) {
      $('blendError').textContent =
        'Выбери интервал внутри записи от ' + clock(beginning) + ' до ' + clock(ending) + '.'
      return
    }
    const blender = {
      start: Math.max(0, a - beginning),
      end: Math.min(match.dur, b - beginning),
      speed: +$('blendSpeed').value,
    }
    const l = document.createElement('a')
    l.href = URL.createObjectURL(
      new Blob([JSON.stringify({ ...match, blender })], { type: 'application/json' }),
    )
    l.download =
      'Pickleball-Replay-Blender-' + Math.round(a) + '-' + Math.round(b) + '-' + Date.now() + '.json'
    l.click()
    setTimeout(() => URL.revokeObjectURL(l.href), 30000)
    closeDialog()
    toast('Выбери этот JSON в «Открыть в Blender.command»')
  })
})
function library() {
  let ms = database()
  modal(
    'Мои матчи',
    '<p>Здесь остаются координаты, оценки и заметки. Чтобы снова увидеть исходное видео, подключи тот же файл. Для переноса на другое устройство экспортируй разбор в JSON.</p><div class="actions"><button id="ex">Учебный пример</button><button id="json">Открыть JSON</button></div><hr>' +
      (ms.length
        ? ms
            .map(
              (m, i) =>
                '<div class="record"><div><strong>' +
                esc(m.title) +
                '</strong><small>' +
                new Date(m.created).toLocaleDateString('ru') +
                ' · ' +
                sec(m.offset) +
                ' – ' +
                sec(m.offset + m.dur) +
                '</small></div><button data-load="' +
                i +
                '">Открыть</button><button class="icon" title="Удалить" data-delete="' +
                i +
                '">' +
                icon('close') +
                '</button></div>',
            )
            .join('')
        : '<p>Открой видео, разбери розыгрыш и нажми «Сохранить».</p>'),
  )
  on('ex', () => {
    closeDialog()
    show(sample())
  })
  on('json', () => $('importFile').click())
  all('[data-load]').forEach(
    (b) =>
      (b.onclick = () => {
        closeDialog()
        show(ms[b.dataset.load])
      }),
  )
  all('[data-delete]').forEach(
    (b) =>
      (b.onclick = () => {
        if (b.textContent !== 'Удалить?') {
          b.textContent = 'Удалить?'
          b.classList.remove('icon')
          return
        }
        ms.splice(+b.dataset.delete, 1)
        storeMatches(ms)
        library()
      }),
  )
}
on('saved', library)
$('importFile').onchange = async (e) => {
  let f = e.target.files[0]
  e.target.value = ''
  if (!f) return
  try {
    let m = JSON.parse(await f.text()),
      num = Number.isFinite
    if (m.fps != null && (!num(m.fps) || m.fps < 1 || m.fps > 120)) throw Error()
    if (
      !Array.isArray(m.names) ||
      !Array.isArray(m.tracks) ||
      !Array.isArray(m.events) ||
      !Array.isArray(m.ball)
    )
      throw Error()
    if (!(
      num(m.dur) &&
      m.dur > 0 &&
      Number.isSafeInteger(Math.ceil(m.dur * 10)) &&
      num(m.offset) &&
      m.offset >= 0 &&
      m.names.length === 4 &&
      m.names.every((n) => typeof n === 'string') &&
      m.tracks.length === 4 &&
      m.tracks.every((a) =>
        a.every(
          (p, i) =>
            p.length >= 3 &&
            p.every(num) &&
            p[0] >= 0 &&
            p[0] <= m.dur + 0.001 &&
            (!i || a[i - 1][0] <= p[0]),
        ),
      ) &&
      m.events.every((a) => num(a[0]) && Number.isInteger(a[1]) && ids[a[1]] && typeof a[2] === 'string') &&
      m.ball.every((a) => a.length >= 4 && a.every(num))
    ))
      throw Error()
    if (
      m.poses &&
      (!Array.isArray(m.poses) ||
        m.poses.length !== 4 ||
        !m.poses.every((a) => a.every((f) => f.length === 40 && f.every(num))))
    )
      throw Error()
    if (
      m.soles &&
      (!Array.isArray(m.soles) ||
        m.soles.length !== 4 ||
        !m.soles.every(
          (a) => a.length === 2 && a.every((b) => b.every((f) => f.length === 5 && f.every(num))),
        ))
    )
      throw Error()
    if (
      m.spots &&
      !m.spots.every(
        (q) => q.length === 3 && q.every(num) && q[1] >= 0 && q[1] <= 1 && q[2] >= 0 && q[2] <= 1,
      )
    )
      throw Error()
    if (
      m.bounces &&
      !m.bounces.every((q) => q.length === 4 && q.every(num) && q[0] >= 0 && q[0] <= m.dur && q[3] === 0.037)
    )
      throw Error()
    if (m.aspect != null && (!num(m.aspect) || m.aspect <= 0 || m.aspect > 25)) throw Error()
    if (m.flight && !m.flight.every((v) => v === null || v === 0 || (num(v) && v >= 4 && v <= 16)))
      throw Error()
    if (m.drag && !m.drag.every((v) => v === null || (num(v) && v >= 0.03 && v <= 0.9))) throw Error()
    if (typeof m.title !== 'string' || (m.hands && !Array.isArray(m.hands))) throw Error()
    if (m.example) {
      const x = sample()
      m = { ...x, call: m.call, events: m.events.filter((a) => a[0] >= 0 && a[0] <= x.dur) }
    } else {
      if (m.corners.length !== 4 || !m.corners.every((a) => a.length === 2 && a.every(num))) throw Error()
      matrix(base, m.corners)
    }
    closeDialog()
    show(m)
  } catch {
    closeDialog()
    toast('Нужен JSON, экспортированный из PICKLEBALL REPLAY')
  }
}

// Local doubles analysis. All counts are tied to observation windows or explicit annotations.
function playerReport(m, i) {
  let s = metrics(m, i),
    [topic, observation, atTime] = lesson(m, i, s),
    name = m.names[i]
  const pct = (v) => (v == null ? '—' : v + '%'),
    enough = s.cover >= 55 && m.dur >= 2,
    shots = m.example ? m.hits.filter((a) => a[1] === i) : m.events.filter((a) => a[1] === i && a[4]),
    count = shots.length,
    events = m.events.filter((a) => a[1] === i && a[3]),
    errors = events.filter((a) => a[2].split(' · ')[0] === 'Ошибка'),
    wins = events.filter((a) => a[2].split(' · ')[0] === 'Выигрышный удар')
  let drill =
    'Сыграйте 10 коротких обменов по диагонали. После каждого удара возвращай ракетку перед собой и отмечай, успел ли подготовиться к ответу.'
  if (m.example) {
    drill = [
      'Попроси партнёра чередовать мячи в центр и вправо. После выпада вернись в стойку. Посчитай, сколько раз из 10 удалось встретить второй мяч в равновесии.',
      'После приёма выходи к линии через свою половину. Сыграйте 10 подач с заранее оговорённым сигналом, кто берёт центр при смене мест.',
      'Отработай 10 третьих ударов из глубины. В момент следующего удара соперника сделай короткую остановку. Проверь на видео, сохраняется ли баланс.',
      'Проведи серию по схеме «два в центр, один в свободную зону». После смены направления смещайся вместе с напарником и следи за ответом по центру.',
    ][i]
  } else if (!enough) {
    drill =
      'Выбери отрезок, на котором игрок виден целиком. Проверь номер и уточни его позицию в пропущенных кадрах.'
  } else if (s.pair >= 55 && s.narrow > 14) {
    drill =
      'Отработайте 10 мячей между партнёрами. Заранее договоритесь, кто берёт центр. После каждого обмена отмечайте, оставался ли второй игрок в своей зоне.'
  } else if (s.pair >= 55 && s.wide > 24) {
    drill =
      'Сыграйте 10 обменов с выходом от задней линии. В момент удара соперника останавливайтесь и проговаривайте, кто прикрывает короткий ответ, а кто глубокий.'
  } else if (s.transition > 32 || s.near < 50) {
    drill =
      'Попроси партнёра чередовать короткий и глубокий ответ. Сделай 10 выходов к кухне с остановкой перед ударом соперника. Отметь, сколько раз пришлось бить на бегу.'
  }
  let stats = enough
    ? 'У кухни ≈ ' + pct(s.near) + (s.pair >= 55 ? ' · В линию ≈ ' + pct(s.level) : '')
    : 'Видимость ' + pct(s.cover)
  let notes =
    (count ? 'Удары по меткам — ' + count : 'Удары не отмечены') +
    (errors.length ? ' · Ошибки — ' + errors.length : '') +
    (wins.length ? ' · Выигрышные — ' + wins.length : '')
  if (!m.example && errors.length >= 2) {
    atTime = errors[0][0]
    observation +=
      ' Проверь первую из отмеченных ошибок. Сравни положение ног и ракетки перед остальными ошибками.'
  }
  return { name, topic, observation, drill, stats, notes, time: Math.max(0, Math.min(m.dur, atTime || 0)) }
}
function renderCoach() {
  if (!$('coachResult').hidden && $('coachResult').dataset.stats !== JSON.stringify(teamSummary()))
    $('coachResult').hidden = true
  let list = ids.map((_, i) => playerReport(match, i))
  $('coachInfo').innerHTML = '<strong>На тренировку</strong>' + esc(list[who].drill)
  $('four').innerHTML = list
    .map(
      (p, i) =>
        '<article style="--c:' +
        colors[i] +
        '"><h3>' +
        ids[i] +
        ' · ' +
        esc(p.name) +
        '</h3><small>' +
        esc(p.stats) +
        '</small><small>' +
        esc(p.notes) +
        '</small><strong>' +
        esc(p.topic) +
        '</strong><p>' +
        esc(p.observation) +
        '</p><p><strong>Задание</strong> · ' +
        esc(p.drill) +
        '</p><button data-watch="' +
        i +
        '">Смотреть ' +
        clock(match.offset + p.time) +
        ' ↗</button></article>',
    )
    .join('')
  const note = match.example
    ? 'Учебный розыгрыш. Позиции и удары размечены вручную.'
    : 'Удары, ошибки и выигрышные мячи считаются только по твоим отметкам. Проверяй треки при перекрытиях.'
  $('coachNote').textContent =
    note +
    ' Показатели относятся к выбранному отрезку. Рейтинг DUPR не рассчитывается. Карточки игроков рассчитаны на устройстве. GPT подключается отдельно.'
  all('[data-watch]').forEach(
    (el) =>
      (el.onclick = () => {
        let i = +el.dataset.watch
        pick(i)
        angle('orbit')
        jump(list[i].time)
        $('player').scrollIntoView({ block: 'center', behavior: 'smooth' })
        if (!issue) start()
      }),
  )
  on('exportNotes', () => {
    let txt = [
      'PICKLEBALL REPLAY   /   ' + match.title,
      clock(match.offset) + ' – ' + clock(match.offset + match.dur),
      $('coachNote').textContent,
      ...list.map((p, i) =>
        [
          ids[i] + ' · ' + p.name + '  /  ' + clock(match.offset + p.time),
          p.stats,
          p.notes,
          p.topic,
          p.observation,
          'Упражнение · ' + p.drill,
        ].join('\n'),
      ),
      ...($('coachResult').hidden ? [] : ['Рекомендации GPT', $('reply').textContent]),
      'Ключевые моменты',
      ...match.events.map(
        ([t, i, s]) =>
          clock(t + match.offset) +
          '  ' +
          ids[i] +
          '  ' +
          s +
          (match.example && t === 5.6 ? ' · ' + match.call + ' (ручная отметка)' : ''),
      ),
    ].join('\n\n')
    let a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob(['\ufeff', txt], { type: 'text/plain;charset=utf-8' }))
    a.download = 'Pickleball-Replay-Analysis.txt'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1200)
  })
}

// Both panels are composited locally from the playable file, never from a cross-origin iframe.
let recorderState = null
async function dualRecording() {
  if (recorderState) {
    recorderState.stop()
    return
  }
  if (!vid || !compare || vid.readyState < 2) {
    toast('Для сохранения видео выбери MP4.')
    return
  }
  if (typeof MediaRecorder === 'undefined' || !court.captureStream) {
    toast('В этом браузере нет записи видео. Открой в Chrome или Arc.')
    return
  }
  let v = vid,
    stream,
    oldLoop = loop,
    oldRate = rate,
    job,
    parts = [],
    ticker,
    finished = false
  let fmt = ['video/mp4;codecs=avc1.42001f', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((q) =>
    MediaRecorder.isTypeSupported(q),
  )
  if (!fmt) {
    toast('Браузер не поддерживает запись MP4 или WebM.')
    return
  }
  let startAt = pos < match.dur - 0.16 ? pos : 0
  function restore() {
    clearInterval(ticker)
    stream?.getTracks().forEach((s) => s.stop())
    recorderState = null
    $('makeVideo').textContent = 'Записать повтор'
    $('makeVideo').classList.remove('on')
    loop = oldLoop
    $('loop').classList.toggle('on', loop)
    if (v === vid) {
      stop()
      speedTo(oldRate)
    }
  }
  function finish() {
    if (finished) return
    finished = true
    if (job?.state === 'recording') job.stop()
    restore()
  }
  try {
    stop()
    loop = false
    $('loop').classList.remove('on')
    jump(startAt)
    await seek(v, baseTime + startAt)
    if (v !== vid) return restore()
    let el = document.createElement('canvas')
    el.width = 1080
    el.height = 1360
    let g = el.getContext('2d')
    function draw() {
      if (v !== vid || !compare) return finish()
      g.fillStyle = '#0b131c'
      g.fillRect(0, 0, 1080, 1360)
      let put = (src, y, sh, w, h) => {
        let z = Math.min(1080 / w, sh / h)
        g.drawImage(src, (1080 - w * z) / 2, y + (sh - h * z) / 2, w * z, h * z)
      }
      put(v, 0, 608, v.videoWidth, v.videoHeight)
      put(court, 687, 673, court.width, court.height)
      g.fillStyle = '#192533'
      g.fillRect(0, 608, 1080, 79)
      g.fillStyle = '#cefa58'
      g.font = 'bold 29px Arial'
      g.textAlign = 'left'
      g.fillText('PICKLEBALL REPLAY   /   ВИДЕО + 3D', 30, 658)
      g.fillStyle = '#e3eff9'
      g.textAlign = 'right'
      g.fillText(clock(match.offset + pos) + '    ' + rate + '×', 1048, 658)
    }
    view()
    draw()
    stream = el.captureStream(25)
    job = new MediaRecorder(stream, { mimeType: fmt, videoBitsPerSecond: 6000000 })
    job.ondataavailable = (e) => {
      if (e.data.size) parts.push(e.data)
    }
    job.onerror = () => {
      finish()
      toast('Запись остановлена из-за ошибки браузера.')
    }
    job.onstop = () => {
      if (!parts.length) {
        toast('Видео не записалось. Проверь исходный файл.')
        return
      }
      let a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob(parts, { type: job.mimeType || fmt }))
      a.download = 'Pickleball-Replay-Video-3D.' + (fmt.includes('mp4') ? 'mp4' : 'webm')
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 30000)
    }
    job.start(500)
    recorderState = { stop: finish }
    $('makeVideo').textContent = 'Завершить запись'
    $('makeVideo').classList.add('on')
    start()
    ticker = setInterval(() => {
      if (v !== vid || !playing || v.ended) {
        finish()
        return
      }
      draw()
    }, 40)
  } catch (e) {
    finish()
    toast('Не получилось записать повтор. Проверь файл и браузер.')
  }
}
on('makeVideo', dualRecording)

function importMovie() {
  modal(
    'Новый разбор',
    '<div class="drop" id="drop"><h3>Выбери запись 2 × 2</h3><p>Перетащи файл сюда или выбери его с устройства. Лучше всего MP4 / H.264.</p><button class="primary" id="openFile">' +
      icon('upload') +
      ' Выбрать видео</button><input type="file" id="movieIn" accept="video/*,.mov,.m4v" hidden></div><hr><h3>YouTube или Google Диск</h3><div class="flex"><input id="url" type="url" placeholder="Вставь ссылку на видео"><button id="resolve">Открыть</button></div><div id="links"></div><p class="fine">Для анализа нужна картинка с корта. Можно открыть ссылку и записать матч из отдельной вкладки с разрешения браузера на компьютере. Или скачай свою запись с Диска и выбери файл выше.</p><div class="msg" id="err"></div><p class="fine">Кадры обрабатываются на устройстве. В режиме MediaPipe браузер загружает модель и библиотеку из интернета. Без сети доступно отслеживание по форме.</p>',
  )
  on('openFile', () => $('movieIn').click())
  $('movieIn').onchange = (e) => loadFile(e.target.files[0])
  let zone = $('drop')
  zone.ondragover = (e) => {
    e.preventDefault()
    zone.classList.add('over')
  }
  zone.ondragleave = () => zone.classList.remove('over')
  zone.ondrop = (e) => {
    e.preventDefault()
    loadFile(e.dataTransfer.files[0])
  }
  on('resolve', () => {
    let url
    try {
      url = new URL($('url').value.trim())
    } catch {}
    let isYT = url && ['www.youtube.com', 'youtube.com', 'm.youtube.com', 'youtu.be'].includes(url.hostname)
    if (
      !url ||
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      (!isYT && url.hostname !== 'drive.google.com')
    ) {
      $('err').textContent = 'Вставь ссылку https на YouTube или Google Диск.'
      return
    }
    $('err').textContent = ''
    $('links').innerHTML =
      '<div class="actions"><a class="btn" id="linkOut" target="_blank" rel="noopener noreferrer">Открыть в новой вкладке</a>' +
      (navigator.mediaDevices?.getDisplayMedia && window.MediaRecorder
        ? '<button id="record" class="primary">Захватить вкладку</button>'
        : '') +
      '</div><p class="fine">Открой видео в отдельной вкладке и поставь на паузу в начале матча. Вернись сюда, нажми «Захватить вкладку», выбери только вкладку с матчем и запусти воспроизведение. Звук не записывается. Если браузер не поддерживает захват вкладки, выбери исходный файл.</p>'
    $('linkOut').href = url.href
    if ($('record')) on('record', capture)
  })
}
async function capture() {
  let stream
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: { displaySurface: 'browser', frameRate: 30 },
      audio: false,
      selfBrowserSurface: 'exclude',
      monitorTypeSurfaces: 'exclude',
      surfaceSwitching: 'exclude',
    })
    let track = stream.getVideoTracks()[0],
      end = () => stream.getTracks().forEach((t) => t.stop())
    if (track.getSettings().displaySurface !== 'browser' || !$('record')) {
      end()
      if ($('err'))
        $('err').textContent =
          'Для приватности выбери только вкладку, где открыт матч. Если доступен лишь весь экран, загрузи файл.'
      return
    }
    let rec = new MediaRecorder(stream),
      pieces = [],
      cancel = false,
      ts = Date.now()
    modal(
      'Захват вкладки',
      '<p>Запусти видео во вкладке с матчем. Запись идёт без ограничения по времени. Когда матч закончится, вернись сюда и нажми «Завершить и разобрать».</p><h2 id="elapsed">00:00</h2><div class="actions"><button class="primary" id="finishRec">Завершить и разобрать</button></div>',
    )
    rec.ondataavailable = (e) => {
      if (e.data.size) pieces.push(e.data)
    }
    let finish = () => {
      if (rec.state !== 'inactive') rec.stop()
      end()
    }
    let timer = setInterval(() => {
      if ($('elapsed')) $('elapsed').textContent = sec((Date.now() - ts) / 1000)
    }, 500)
    closeHook = () => {
      cancel = true
      clearInterval(timer)
      finish()
    }
    rec.onstop = () => {
      clearInterval(timer)
      end()
      if (cancel) return
      closeHook = null
      let f = new File(pieces, 'Розыгрыш из вкладки.webm', { type: rec.mimeType })
      loadFile(f, (Date.now() - ts) / 1000)
    }
    track.onended = finish
    on('finishRec', finish)
    rec.start(800)
  } catch (e) {
    stream?.getTracks().forEach((t) => t.stop())
    if ($('err')) $('err').textContent = 'Захват не начался. Можно выбрать файл с устройства.'
    else {
      closeDialog()
      toast('Не удалось захватить вкладку')
    }
  }
}
function loadFile(f, recorded = 0) {
  if (!f) return
  let blob = URL.createObjectURL(f),
    v = document.createElement('video')
  v.muted = true
  v.playsInline = true
  v.preload = 'auto'
  modal('Открываю видео', '<p>Читаю первый кадр…</p>')
  closeHook = () => {
    v.pause()
    v.removeAttribute('src')
    URL.revokeObjectURL(blob)
  }
  v.onerror = () => {
    if (!$('dialog').open || !v.hasAttribute('src')) return
    $('body').innerHTML =
      '<p>Браузер не смог открыть видео. Выбери MP4 / H.264 или другой файл.</p><button id="again">Выбрать файл</button>'
    on('again', importMovie)
  }
  v.onloadeddata = () => {
    if (!v.hasAttribute('src')) return
    v.onloadeddata = null
    let duration = Number.isFinite(v.duration) ? v.duration : recorded
    if (!Number.isFinite(duration) || duration <= 0) {
      $('body').textContent = 'Не удалось определить длительность записи. Выбери видеофайл с устройства.'
      return
    }
    closeHook = null
    setup(v, blob, f.name, duration)
  }
  v.src = blob
}
function pen(c, p, col, s, r = 11) {
  let g = c.getContext('2d'),
    [x, y] = [p[0] * c.width, p[1] * c.height]
  g.beginPath()
  g.arc(x, y, r, 0, TAU)
  g.fillStyle = col
  g.fill()
  g.strokeStyle = '#101418'
  g.lineWidth = 2
  g.stroke()
  g.fillStyle = '#0c1014'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = 'bold ' + r + 'px Arial'
  g.fillText(s, x, y + 0.5)
}
function pointer(e, c) {
  let r = c.getBoundingClientRect(),
    z = Math.min(r.width / c.width, r.height / c.height),
    w = c.width * z,
    h = c.height * z
  let p = [(e.clientX - r.left - (r.width - w) / 2) / w, (e.clientY - r.top - (r.height - h) / 2) / h]
  if (p.every((x) => x >= 0 && x <= 1)) return p
}
function fitCan(c, v) {
  c.width = Math.min(1440, v.videoWidth)
  c.height = Math.round((v.videoHeight * c.width) / v.videoWidth)
}
function stillVideo(v, c) {
  c.getContext('2d').drawImage(v, 0, 0, c.width, c.height)
}
function setup(v, blob, filename, duration) {
  duration = Math.round(duration * 1000) / 1000
  let running = false,
    disposed = false,
    corners = [],
    marks = [],
    shirt = false,
    generation = 0
  modal(
    'Разметка корта',
    '<p class="fine">По умолчанию выбрана вся запись. При смене ракурса разбери части матча отдельно. Отметь четыре угла корта по периметру, начиная с левого конца ближней задней линии. Затем выбери правый конец этой линии, дальний правый угол и дальний левый.</p><h3 id="tip"></h3><canvas id="setupCanvas"></canvas><div id="opts"><input type="range" id="choose" aria-label="Начало фрагмента" min="0" step=".05" max="' +
      Math.max(0, duration - 0.01) +
      '" value="0"><div class="field"><label>Начало в секундах<input type="number" id="from" min="0" step=".05" value="0"></label><label>Конец в секундах<input type="number" id="to" step="any" value="' +
      duration +
      '"></label><label>Частота<select id="fps"><option value="12">12 кадров/с</option><option value="24">24 кадра/с</option><option value="6">6 кадров/с</option><option value="3">3 кадра/с</option><option value="10">10 кадров/с</option></select></label></div><label hidden id="nativeOption"><input type="checkbox" id="nativePose"> Apple Vision · обработать кадры на этом Mac</label><small id="rangeText"></small><div class="actions"><button id="whole">Вся запись</button><button id="undo">Шаг назад</button><button id="mode">По цвету формы</button><button class="primary" id="go">Разобрать всех</button></div></div><div class="msg" id="err"></div><div hidden id="busy"><progress id="progress" max="1" value="0"></progress><button id="cancel">Остановить</button></div>',
    true,
  )
  closeHook = () => {
    disposed = true
    generation++
    v.removeAttribute('src')
    URL.revokeObjectURL(blob)
  }
  const option = $('nativeOption')
  if (localApp)
    fetch('/api/status')
      .then((r) => r.json())
      .then((s) => {
        option.hidden = !s.vision || shirt
        option.dataset.ready = s.vision ? 'yes' : 'no'
      })
      .catch(() => {})
  let c = $('setupCanvas'),
    g = c.getContext('2d')
  fitCan(c, v)
  function draw() {
    if (disposed || running) return
    stillVideo(v, c)
    let radius = Math.max(10, c.width / 69)
    let hint = [
      '1 из 4 · Ближний левый угол',
      '2 из 4 · Ближний правый',
      '3 из 4 · Дальний правый',
      '4 из 4 · Дальний левый',
    ]
    $('tip').textContent =
      hint[corners.length] ||
      (shirt
        ? marks.length < 8
          ? ids[marks.length >> 1] +
            ' · ' +
            (marks.length < 4 ? 'Ближняя пара' : 'Дальняя пара') +
            ' · ' +
            (marks.length % 2 ? 'Центр футболки того же игрока' : 'Точка между стопами')
          : 'Готово. Проверь метки игроков.'
        : 'Проверь линии. «Разобрать всех» запустит MediaPipe, если не выбран другой режим.')
    g.strokeStyle = '#cefa58'
    g.lineWidth = 2.3
    g.beginPath()
    corners.forEach(([x, y], i) => {
      if (i) g.lineTo(x * c.width, y * c.height)
      else g.moveTo(x * c.width, y * c.height)
    })
    if (corners.length === 4) g.closePath()
    g.stroke()
    if (corners.length === 4) {
      let pr = matrix(base, corners)
      for (let y of [-K, 0, K]) {
        g.beginPath()
        for (let x of [-W, W]) {
          let [u, v] = pr([x, y])
          g.lineTo(u * c.width, v * c.height)
        }
        g.stroke()
      }
    }
    corners.forEach((p, j) => pen(c, p, '#cefa58', j + 1, radius))
    marks.forEach((p, j) => pen(c, p, colors[j >> 1], ids[j >> 1], radius * 0.94))
    $('go').disabled = corners.length !== 4 || (shirt && marks.length !== 8) || v.seeking
    $('undo').disabled = !corners.length
    $('rangeText').textContent =
      sec(+$('from').value) + ' – ' + sec(+$('to').value) + ' · Вся запись ' + sec(duration)
  }
  v.onseeked = draw
  c.onclick = (e) => {
    if (running) return
    let p = pointer(e, c)
    if (!p) return
    $('err').textContent = ''
    if (corners.length < 4) {
      corners.push(p)
      if (corners.length === 4) {
        let cross = corners.map(([x, y], i) => {
          let [a, b] = corners[(i + 1) % 4],
            [u, v] = corners[(i + 2) % 4]
          return (a - x) * (v - y) - (b - y) * (u - x)
        })
        if (!cross.every((z) => z < -0.001) && !cross.every((z) => z > 0.001)) {
          corners = []
          $('err').textContent = 'Порядок углов нарушен. Отметь их по периметру ещё раз.'
        }
      }
    } else if (shirt && marks.length < 8) {
      if (!(marks.length % 2)) {
        let q = matrix(corners, base)(p)
        if (q[1] * (marks.length < 4 ? 1 : -1) < 0) {
          $('err').textContent = 'Это другая половина корта.'
          return
        }
      } else if (p[1] >= marks.at(-1)[1]) {
        $('err').textContent = 'Выбери центр футболки выше стоп.'
        return
      }
      marks.push(p)
    }
    draw()
  }
  on('undo', () => {
    if (marks.length) marks.pop()
    else corners.pop()
    draw()
  })
  on('mode', () => {
    marks = []
    shirt = !shirt
    option.hidden = shirt || option.dataset.ready !== 'yes'
    $('mode').textContent = shirt ? 'Распознать автоматически' : 'По цвету формы'
    $('err').textContent = ''
    draw()
  })
  function fromChange(x) {
    x = clamp(x || 0, 0, Math.max(0, duration - 0.01))
    marks = []
    $('choose').value = x
    $('from').value = +x.toFixed(2)
    if (+$('to').value <= x) $('to').value = duration
    v.currentTime = x
    draw()
  }
  on('whole', () => {
    $('to').value = duration
    fromChange(0)
  })
  $('choose').oninput = (e) => fromChange(+e.target.value)
  $('from').onchange = (e) => fromChange(+e.target.value)
  $('to').onchange = draw
  function reset() {
    if (disposed) return
    running = false
    $('opts').hidden = false
    $('busy').hidden = true
    v.currentTime = +$('from').value
    draw()
  }
  on('cancel', () => {
    generation++
    reset()
  })
  on('go', async () => {
    let from = $('from').valueAsNumber,
      to = $('to').valueAsNumber,
      fps = +$('fps').value
    if (!Number.isFinite(from + to) || from < 0 || to > duration + 0.001 || to <= from) {
      $('err').textContent = 'Конец должен быть позже начала и в пределах записи.'
      return
    }
    const native = !shirt && $('nativePose').checked
    let run = ++generation
    running = true
    $('opts').hidden = true
    $('busy').hidden = false
    $('progress').value = 0
    $('err').textContent = ''
    $('tip').textContent = shirt
      ? 'Сравниваю цвет формы…'
      : native
        ? 'Запускаю Apple Vision…'
        : 'Загружаю модель MediaPipe…'
    try {
      let tracks = await analyse(
        v,
        from,
        to,
        corners,
        marks,
        (k, pts, pr) => {
          if (run !== generation) return
          stillVideo(v, c)
          pts.forEach((p, i) => {
            if (p) pen(c, pr(p), colors[i], ids[i], Math.max(11, c.width / 75))
          })
          $('progress').value = k
          $('tip').textContent =
            'Разбор · ' + Math.round(k * 100) + '% · В кадре ' + pts.filter(Boolean).length + ' из 4'
        },
        () => disposed || generation !== run,
        fps,
        native,
      )
      if (disposed || run !== generation) return
      if (tracks.every((a) => a.length < 2)) throw Error('Не найдено движений игроков.')
      let m = {
        title: filename.replace(/\.[^.]+$/, ''),
        created: 0,
        mode: shirt ? 'shirt' : native ? 'vision' : 'pose',
        dur: to - from,
        offset: from,
        corners,
        names: ids.map((n) => 'Игрок ' + n),
        tracks,
        poses: tracks.poses,
        soles: tracks.soles,
        fps,
        aspect: v.videoWidth / v.videoHeight,
        spots: tracks.spots,
        bounces: [],
        ball: [],
        events: [],
      }
      m.events = genEvents(m)
      disposed = true
      v.removeAttribute('src')
      closeHook = null
      closeDialog()
      show(m, blob)
      if (tracks.some((a) => a.length < 0.55 * fps * m.dur))
        toast('Часть игроков потеряна. Проверь исходник и уточни позиции.')
    } catch (e) {
      if (disposed || generation !== run) return
      reset()
      $('err').textContent =
        (shirt
          ? 'Не получилось обработать отрезок. Проверь разметку и формат видео.'
          : 'Модель не загрузилась или не нашла игроков. Попробуй «По цвету формы» и отметь каждого на первом кадре.') +
        ' ' +
        String(e.message).slice(0, 110)
    }
  })
  draw()
}
function attach() {
  modal(
    'Подключить исходник',
    '<p>Выбери ту же запись целиком. Начало разбора на ' +
      clock(match.offset) +
      '.</p><input type="file" id="pickOriginal" accept="video/*,.mov,.m4v"><div id="err" class="msg"></div>',
  )
  $('pickOriginal').onchange = (e) => {
    let file = e.target.files[0]
    if (!file) return
    let src = URL.createObjectURL(file),
      v = document.createElement('video')
    v.preload = 'metadata'
    v.onerror = () => {
      URL.revokeObjectURL(src)
      if ($('err')) $('err').textContent = 'Не удалось открыть видео.'
    }
    v.onloadedmetadata = () => {
      if (!$('pickOriginal') || v.duration + 0.15 < match.offset + match.dur) {
        v.onerror()
        if ($('err')) $('err').textContent = 'Запись короче сохранённого фрагмента.'
        return
      }
      closeDialog()
      hideVideo()
      if (asset) URL.revokeObjectURL(asset)
      asset = src
      baseTime = match.offset
      usingClip = false
      toggleVideo()
    }
    v.src = src
  }
}
function correct() {
  stop()
  if (!asset) {
    attach()
    return
  }
  if (!compare && asset) toggleVideo()
  let i = who,
    t = pos
  modal(
    'Позиция · ' + match.names[i],
    '<p>Укажи точку между стопами на ' +
      clock(match.offset + t) +
      '. Уточнение заменит метки игрока в пределах 0,2 с. Предыдущий и следующий отрезки сохранятся.</p><canvas id="setupCanvas"></canvas><div class="actions"><button id="cut">Игрок не виден</button></div>',
    true,
  )
  let c = $('setupCanvas'),
    v = vid
  let apply = (p) => {
    let v = match.tracks[i].filter((a) => Math.abs(a[0] - t) > (p ? 0.201 : 0.5))
    if (p) v.push([t, ...matrix(match.corners, base)(p)])
    if (match.soles) match.soles[i] = match.soles[i].map((a) => a.filter((r) => Math.abs(r[0] - t) > 0.22))
    match.tracks[i] = v.sort((a, b) => a[0] - b[0])
    match.events = genEvents(match)
      .concat(match.events.filter((e) => e[3]))
      .sort((a, b) => a[0] - b[0])
    reball()
    pick(i)
    drawEvents()
    closeDialog()
    dirty = true
  }
  let ready = () => {
    if (!c.isConnected) return
    fitCan(c, v)
    stillVideo(v, c)
    let p = at(i, t)
    if (p) pen(c, matrix(base, match.corners)(p), colors[i], ids[i], 16)
    c.onclick = (e) => {
      let q = pointer(e, c)
      if (q) apply(q)
    }
  }
  if (v.readyState >= 2 && !v.seeking) ready()
  else v.addEventListener('loadeddata', ready, { once: true })
  v.addEventListener('seeked', ready, { once: true })
  on('cut', () => apply(null))
}

function markBounce() {
  stop()
  if (match.example) return
  if (!asset) {
    attach()
    return
  }
  if (!compare && asset) toggleVideo()
  let t = pos,
    v = vid,
    bounces = match.bounces || [],
    eps = 0.48 / (match.fps || 12),
    prior = bounces.find((q) => Math.abs(q[0] - t) < eps),
    keep = bounces.filter((q) => Math.abs(q[0] - t) >= eps),
    ground = matrix(match.corners, base),
    project = matrix(base, match.corners)
  modal(
    'Отскок · ' + clock(match.offset + t),
    '<p>Нажми на корте в точке касания мяча с полом. При необходимости передвинь метку. Жёлтое кольцо показывает возможный мяч на этом кадре.</p><canvas id="setupCanvas"></canvas><div class="msg" id="err"></div><div class="actions">' +
      (prior ? '<button id="deleteBounce">Убрать метку</button>' : '') +
      '<button id="useBounce" disabled class="primary">Сохранить точку</button></div>',
    true,
  )
  let c = $('setupCanvas'),
    point = prior ? project(prior.slice(1)) : null
  function paint() {
    stillVideo(v, c)
    let g = c.getContext('2d'),
      q = observedBall(match, t)
    if (q) {
      g.beginPath()
      g.strokeStyle = '#e9ff5c'
      g.lineWidth = 2.4
      g.arc(q[0] * c.width, q[1] * c.height, 12, 0, TAU)
      g.stroke()
    }
    if (!point) return
    let [x, y] = point,
      u = x * c.width,
      w = y * c.height
    g.save()
    g.strokeStyle = 'white'
    g.shadowColor = '#061322'
    g.shadowBlur = 5
    g.lineWidth = 2
    g.beginPath()
    g.moveTo(u - 16, w)
    g.lineTo(u + 16, w)
    g.moveTo(u, w - 16)
    g.lineTo(u, w + 16)
    g.stroke()
    let size = Math.min(c.width * 0.3, c.height * 0.42),
      left = x < 0.5 ? c.width - size - 9 : 9
    g.imageSmoothingEnabled = false
    g.drawImage(
      v,
      (x - 0.042) * v.videoWidth,
      y * v.videoHeight - v.videoWidth * 0.042,
      0.084 * v.videoWidth,
      0.084 * v.videoWidth,
      left,
      8,
      size,
      size,
    )
    g.strokeRect(left, 8, size, size)
    g.beginPath()
    g.arc(left + size / 2, 8 + size / 2, 6, 0, TAU)
    g.stroke()
    g.restore()
    let a = ground(point),
      ok = Number.isFinite(a[0] + a[1]) && Math.abs(a[1]) < L + 4 && Math.abs(a[0]) < W + 4
    $('err').textContent = ok ? '' : 'Точка слишком далеко от корта. Уточни место или проверь разметку.'
    $('useBounce').disabled = !ok
  }
  const ready = () => {
    if (!c.isConnected || v.seeking || v.readyState < 2) return
    fitCan(c, v)
    paint()
    c.onclick = (e) => {
      let p = pointer(e, c)
      if (p) {
        point = p
        paint()
      }
    }
  }
  ready()
  v.addEventListener('loadeddata', ready, { once: true })
  v.addEventListener('seeked', ready, { once: true })
  function apply(add) {
    if (add && match.events.some((e) => e[4] && Math.abs(e[0] - t) < 0.012)) {
      $('err').textContent = 'В этом кадре уже отмечен удар. Проверь соседний кадр.'
      return
    }
    match.bounces = keep.slice()
    if (add) match.bounces.push([t, ...ground(point), 0.037])
    match.bounces.sort((a, b) => a[0] - b[0])
    reball()
    drawEvents()
    closeDialog()
    if (add) angle('flight')
  }
  if (prior) on('deleteBounce', () => apply(false))
  on('useBounce', () => {
    if (point) apply(true)
  })
}
on('ballReview', markBounce)
