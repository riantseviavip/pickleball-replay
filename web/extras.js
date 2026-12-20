'use strict'

// Same frame as the player. Do not fill a gap with an unrelated example.
function positioning(points, selected) {
  const pair = [selected & 2, (selected & 2) + 1]
  const [a, b] = pair.map((i) => points[i])
  const next = points.map((p) => p && p.slice())
  if (!a || !b)
    return [next, 'Для сравнения нужны позиции обоих партнёров. Перемести ползунок или уточни позицию.']
  const depth = Math.abs(a[1] - b[1])
  let advice = 'Пара держит глубину. На следующем ударе проверьте, кто страхует середину.'
  if (depth > 1.5) {
    const i = Math.abs(a[1]) > Math.abs(b[1]) ? pair[0] : pair[1]
    next[i][1] += sign(i) * Math.min(depth - 0.65, 1, Math.max(0, Math.abs(next[i][1]) - K - 0.25))
    advice =
      'Разница по глубине около ' +
      depth.toFixed(1).replace('.', ',') +
      ' м. Если ответ соперника низкий, ' +
      ids[i] +
      ' может шагнуть вперёд. При подаче или приёме разная глубина бывает полезна.'
  } else if (Math.abs(a[0] - b[0]) < 1.2) {
    const left = a[0] < b[0] ? pair[0] : pair[1]
    next[left][0] = Math.max(-W, next[left][0] - 0.65)
    next[left ^ 1][0] = Math.min(W, next[left ^ 1][0] + 0.65)
    advice =
      'Вы сблизились. Если мяч остаётся в игре, разойдитесь на полшага и договоритесь, кто отвечает за центр.'
  } else if (Math.abs(a[0] - b[0]) > 3.35) {
    pair.forEach((i) => (next[i][0] -= Math.sign(points[i][0]) * 0.48))
    advice =
      'Между партнёрами есть зазор. Если соперник готовит удар в середину, попробуйте сузить его на полшага.'
  } else if (Math.abs((a[0] + b[0]) / 2) > 0.58) {
    pair.forEach((i) => (next[i][0] -= Math.sign(a[0] + b[0]) * 0.48))
    advice = 'Пара смещена к краю. После короткого ответа попробуйте вместе вернуться ближе к центру.'
  }
  return [next, advice]
}
function paintPlan(canvas, points, old, ball) {
  const c = canvas.getContext('2d')
  const xy = ([x, y]) => [400 - 43 * y, 170 + 43 * x]
  const circle = ([x, y], r, col, filled = true) => {
    c.beginPath()
    c.arc(x, y, r, 0, 2 * Math.PI)
    c.fillStyle = c.strokeStyle = col
    filled ? c.fill() : c.stroke()
  }
  c.fillStyle = '#0c1824'
  c.fillRect(0, 0, 800, 340)
  c.fillStyle = '#225b86'
  c.fillRect(112, 39, 576, 262)
  c.fillStyle = '#217782'
  c.fillRect(308, 39, 184, 262)
  c.lineWidth = 2
  c.strokeStyle = '#c0dae8'
  c.strokeRect(112, 39, 576, 262)
  c.beginPath()
  for (const x of [308, 492]) {
    c.moveTo(x, 39)
    c.lineTo(x, 301)
  }
  c.moveTo(112, 170)
  c.lineTo(308, 170)
  c.moveTo(492, 170)
  c.lineTo(688, 170)
  c.stroke()
  c.lineWidth = 4
  c.beginPath()
  c.moveTo(400, 29)
  c.lineTo(400, 311)
  c.stroke()
  c.font = '600 18px system-ui'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillStyle = '#b9ccdd'
  c.fillText('A', 44, 170)
  c.fillText('B', 756, 170)
  points.forEach((p, i) => {
    if (!p) return
    const end = xy(p)
    if (old && dist(old[i], p) > 0.05) {
      const start = xy(old[i])
      c.lineWidth = 2
      circle(start, 16, colors[i], false)
      c.beginPath()
      c.moveTo(...start)
      c.lineTo(...end)
      c.stroke()
    }
    circle(end, 22, '#081523')
    circle(end, 19, colors[i])
    c.fillStyle = '#071526'
    c.fillText(ids[i], end[0], end[1] + 1)
  })
  if (ball) {
    circle(xy(ball), 9, '#17202a')
    circle(xy(ball), 6, '#e6fc4a')
  }
}
function drawPlans() {
  const points = ids.map((_, i) => {
    const p = at(i, pos)
    return p && p[2] !== 0 ? p : null
  })
  const [next, advice] = positioning(points, who)
  const ball = ballAt(pos)
  paintPlan($('observed'), points, null, ball)
  paintPlan($('scenario'), next, points, ball)
  $('moment').textContent = clock(match.offset + pos) + '  ·  Пара ' + ids[who][0]
  $('reason').textContent = advice
}
on('seeFrame', () => {
  stop()
  angle('top')
  $('player').scrollIntoView({ block: 'center' })
})

// Do not serialize a match for the coach. This is the entire outbound data set.
function teamSummary() {
  return {
    demo: !!match.example,
    duration: Math.max(0.001, +match.dur.toFixed(3)),
    players: ids.map((_, i) => {
      const { cover, pair, near, level, wide, narrow, transition } = metrics(match, i)
      const own = match.events.filter((e) => e[1] === i && e[3])
      const count = (label) => own.filter((e) => e[2].split(' · ')[0] === label).length
      const shots = match.example
        ? match.hits.filter((e) => e[1] === i).length
        : own.filter((e) => e[4]).length
      return {
        cover,
        pair,
        near,
        level,
        wide,
        narrow,
        transition,
        shots,
        winners: count('Выигрышный удар'),
        errors: count('Ошибка'),
      }
    }),
  }
}
const localApp = location.protocol === 'http:' && location.hostname === '127.0.0.1'
function launchHelp(gpt) {
  modal(
    gpt ? 'Подключение GPT' : 'Экспорт в HTML',
    '<p>Открой папку проекта. На Mac запусти Start.command, на Windows — Start.bat. В Linux выполни команду из папки проекта.</p><pre>python3 start.py --gpt</pre>' +
      (gpt
        ? '<p>Вставь свой ключ OpenAI API в терминале. Ввод скрыт. Оплата идёт с твоего счёта OpenAI API, каждый запрос надо подтвердить.</p><a class="btn" target="_blank" rel="noopener noreferrer" href="https://platform.openai.com/api-keys">Ключи OpenAI ↗</a>'
        : '<p>Для экспорта ключ не требуется. Нажми Enter, затем открой разбор в запущенной программе.</p>') +
      '<p class="fine">Для переноса текущего разбора сохрани JSON и открой его через «Мои матчи» в новой вкладке.</p>',
  )
}
on('ask', async () => {
  stop()
  if (!localApp) return launchHelp(true)
  const game = match
  try {
    const state = await (await fetch('/api/status')).json()
    if (!state.enabled) return launchHelp(true)
    if (game !== match) return
    const summary = teamSummary()
    modal(
      'Разбор GPT',
      '<p>Один платный запрос к OpenAI API · ' +
        esc(state.model) +
        '</p>' +
        '<p>Уйдут длительность, доли времени в разных зонах и число отметок для A1, A2, B1 и B2. Видео, имена и комментарии останутся на устройстве.</p>' +
        (summary.demo
          ? '<p class="fine">Сейчас открыт учебный пример. Запрос по нему тоже оплачивается.</p>'
          : '') +
        '<details><summary>Что будет отправлено</summary><pre id="requestData"></pre></details>' +
        '<div class="actions"><button id="decline">Отмена</button><button id="confirmGPT" class="primary">Отправить в OpenAI</button></div>',
    )
    $('requestData').textContent = JSON.stringify(summary, null, 2)
    on('decline', closeDialog)
    on('confirmGPT', async () => {
      closeDialog()
      const btn = $('ask')
      btn.disabled = true
      btn.textContent = 'GPT анализирует…'
      try {
        const result = await fetch('/api/coach', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Replay-Action': 'coach' },
          body: JSON.stringify(summary),
        })
        const data = await result.json()
        if (!result.ok) {
          toast(data.error || 'Проверь данные матча.')
          return
        }
        if (game !== match || JSON.stringify(summary) !== JSON.stringify(teamSummary())) {
          toast('Разбор изменился. Ответ относится к предыдущей сводке.')
          return
        }
        $('reply').textContent = data.text
        $('coachResult').dataset.stats = JSON.stringify(summary)
        $('coachResult').hidden = false
        $('coachResult').scrollIntoView({ block: 'center' })
      } catch {
        toast('Нет связи с приложением. Автоповтор отключён.')
      } finally {
        btn.disabled = false
        btn.textContent = 'Разбор GPT'
      }
    })
  } catch {
    toast('Запусти start.py и открой адрес из терминала.')
  }
})

// Generate a clean portable copy from source, never from the live DOM.
// Each media chunk is small enough to decode without one giant JS string.
on('portable', () => {
  if (!localApp) return launchHelp(false)
  modal(
    'Интерактивный HTML',
    '<p>В файл войдут 3D, имена, разметка и заметки. Ответ GPT доступен отдельно по кнопке «Скачать разбор».</p>' +
      (asset
        ? '<label><input type="checkbox" id="withVideo"> Добавить весь исходный ролик со звуком</label><p class="fine">Даже если выбран отрезок, в копию попадёт весь файл. Для длинной записи может потребоваться много памяти.</p>'
        : '<p class="fine">Исходное видео не подключено. Копия откроется с 3D.</p>') +
      '<div class="actions"><button id="makeHTML" class="primary">Сохранить HTML</button></div><progress id="buildProgress" max="1" hidden></progress>',
  )
  const btn = $('makeHTML'),
    bar = $('buildProgress')
  on('makeHTML', async () => {
    const withVideo = $('withVideo')?.checked,
      source = asset
    const data = JSON.stringify({ game: match, baseTime, pos }).replace(/</g, '\\u003c')
    btn.disabled = true
    bar.hidden = false
    bar.removeAttribute('value')
    btn.textContent = 'Собираю повтор…'
    try {
      const response = await fetch('/bundle')
      if (!response.ok) throw Error()
      const html = await response.text()
      const marker = '<script type="application/json" id="pack">null</' + 'script>'
      const [before, after] = html.split(marker)
      if (!after) throw Error()
      const parts = [before, marker.replace('null', () => data)]
      if (withVideo) {
        const media = await (await fetch(source)).blob()
        const step = 3 * 256 * 1024
        if (!media.size) throw Error()
        const mime = /^video\/[a-z0-9.+-]+$/i.test(media.type) ? media.type : 'video/mp4'
        parts.push('<span hidden id="packedVideo" data-mime="' + mime + '"></span>')
        for (let i = 0; i < media.size; i += step) {
          if (!btn.isConnected) return
          const url = await new Promise((resolve, reject) => {
            const reader = new FileReader()
            reader.onload = () => resolve(reader.result)
            reader.onerror = reject
            reader.readAsDataURL(media.slice(i, i + step))
          })
          parts.push(
            '<script type="application/octet-stream" class="packedChunk">',
            url.split(',')[1],
            '</' + 'script>',
          )
          bar.value = Math.min(1, (i + step) / media.size)
        }
      }
      if (!btn.isConnected) return
      parts.push(after)
      const link = document.createElement('a')
      link.href = URL.createObjectURL(new Blob(parts, { type: 'text/html;charset=utf-8' }))
      link.download = 'Pickleball-Replay.html'
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 30000)
      closeDialog()
    } catch {
      if (btn.isConnected) {
        btn.disabled = false
        btn.textContent = 'Повторить'
        bar.hidden = true
        toast('Не удалось собрать HTML. Попробуй сохранить без ролика.')
      }
    }
  })
})
