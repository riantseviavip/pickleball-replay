'use strict'

const $ = (id) => document.getElementById(id),
  all = (q) => [...document.querySelectorAll(q)],
  clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
  mix = (a, b, u) => a + (b - a) * u,
  dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]),
  esc = (t) =>
    String(t).replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    ),
  sec = (s) =>
    String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(Math.floor(s % 60)).padStart(2, '0'),
  clock = (s) => sec(s) + '.' + (Math.floor((s % 1) * 10 + 1e-6) % 10)
const W = 3.048,
  L = 6.7056,
  K = 2.1336,
  ids = ['A1', 'A2', 'B1', 'B2'],
  colors = ['#60e0ee', '#e7f2ff', '#ffa573', '#a8de84'],
  base = [
    [-W, L],
    [W, L],
    [W, -L],
    [-W, -L],
  ],
  sign = (i) => (i < 2 ? -1 : 1)
function matrix(src, dst) {
  let a = src.flatMap(([x, y], i) => {
    let [u, v] = dst[i]
    return [
      [x, y, 1, 0, 0, 0, -x * u, -y * u, u],
      [0, 0, 0, x, y, 1, -x * v, -y * v, v],
    ]
  })
  for (let k = 0; k < 8; k++) {
    let j = k
    for (let n = k + 1; n < 8; n++) if (Math.abs(a[n][k]) > Math.abs(a[j][k])) j = n
    ;[a[j], a[k]] = [a[k], a[j]]
    let d = a[k][k]
    if (Math.abs(d) < 1e-10) throw Error('Проверь углы корта')
    a[k] = a[k].map((x) => x / d)
    a.forEach((r, i) => {
      if (i !== k) {
        let v = r[k]
        a[i] = r.map((z, j) => z - v * a[k][j])
      }
    })
  }
  let [b, c, d, e, f, g, h, j] = a.map((r) => r[8])
  return ([x, y]) => [(b * x + c * y + d) / (h * x + j * y + 1), (e * x + f * y + g) / (h * x + j * y + 1)]
}
function interpolate(arr, t, limit = 1.05) {
  if (!arr?.length) return null
  let l = 0,
    h = arr.length - 1
  while (l < h) {
    let m = (l + h) >> 1
    if (arr[m][0] < t) l = m + 1
    else h = m
  }
  let b = arr[l],
    a = arr[Math.max(0, l - 1)]
  if (Math.abs(b[0] - t) < 1e-5) return b.slice(1)
  if (t < a[0] || t > b[0] || b[0] - a[0] > limit)
    return Math.abs(b[0] - t) < 0.115 ? b.slice(1) : Math.abs(a[0] - t) < 0.115 ? a.slice(1) : null
  let u = clamp((t - a[0]) / (b[0] - a[0] || 1), 0, 1)
  return a.slice(1).map((s, i) => mix(s, b[i + 1], u))
}
// Compact cubic interpolation: no overshoot through a stop or a change of direction.
function at(i, t, m = match) {
  const track = m.tracks[i],
    p = interpolate(track, t, m.example ? 2 : 0.81)
  if (!p) return null
  if (p.length === 3 && p[2] < 1) p[2] = 0
  if (!m.example) return p
  const j = track.findIndex((v) => v[0] >= t)
  if (j <= 0) return p
  const a = track[j - 1],
    b = track[j],
    dt = b[0] - a[0],
    u = (t - a[0]) / dt
  for (let k = 1; k < 3; k++) {
    const slope = (a, b) => (b[k] - a[k]) / (b[0] - a[0]),
      v = slope(a, b),
      harm = (w) => (w * v > 0 ? (2 * w * v) / (w + v) : 0)
    let left = j > 1 ? harm(slope(track[j - 2], a)) : v,
      right = j + 1 < track.length ? harm(slope(b, track[j + 1])) : v
    p[k - 1] += u * (1 - u) * dt * ((left - v) * (1 - u) - (right - v) * u)
  }
  return p
}
function airborne(a, b, m) {
  if (!a || !b || b[0] - a[0] > 2.5 || b[0] - a[0] < 0.008) return false
  const bounce = (k) => k[3] <= 0.045
  return m.example || ((a[2] * b[2] < 0 || bounce(a) || bounce(b)) && !(bounce(a) && bounce(b)))
}
function ballAt(t, m = match) {
  const p = m.ball
  if (!p?.length || t < p[0][0]) return null
  let n = p.findIndex((r) => r[0] >= t)
  if (n < 0) return null
  if (Math.abs(p[n][0] - t) < 1e-7) return p[n].slice(1, 4)
  if (!airborne(p[n - 1], p[n], m)) return null
  let [a, x, y, z] = p[n - 1],
    [b, X, Y, Z] = p[n],
    dt = b - a,
    u = (t - a) / dt
  // Linear drag between measured or annotated endpoints. The example allows separate arc fits.
  let d = m.drag?.[n - 1] ?? clamp(0.043 * Math.hypot(X - x, Y - y), 0.05, 0.69),
    q = Math.expm1(-d * u) / Math.expm1(-d)
  let g = m.flight?.[n - 1] ?? 9.81
  return [mix(x, X, q), mix(y, Y, q), mix(z, Z, q) + (g * dt * dt * (q - u)) / d]
}
function metrics(m, i) {
  let t = 0,
    near = 0,
    level = 0,
    both = 0,
    len = 0,
    old,
    prev,
    wide = 0,
    when = null,
    maxGap = -1,
    cnt = 0,
    entered = null,
    transition = 0,
    behind = 0,
    ahead = 0,
    narrow = 0,
    tight = null
  // Skip untracked gaps without iterating over the entire duration of a sparse import.
  const track = m.tracks[i]
  for (let k = 0, j = 0; k <= Math.floor(m.dur * 10); k++) {
    t = k / 10
    while (j < track.length && track[j][0] < t - 2) j++
    if (j === track.length) break
    if (track[j][0] > t + 2) {
      old = null
      k = Math.max(k, Math.floor((track[j][0] - 2) * 10) - 1)
      continue
    }
    let p = at(i, t, m),
      q = at(i ^ 1, t, m)
    if (p && p[2] !== 0) {
      cnt++
      let y = Math.abs(p[1])
      if (y >= K - 0.12 && y < K + 1 && Math.abs(p[0]) <= W + 0.18) {
        near++
        if (entered == null) entered = t
      } else if (y > K + 1 && y < L - 0.6) transition++
      if (q && q[2] !== 0) {
        both++
        let d = Math.abs(q[1] - p[1])
        if (d <= 1) level++
        if (d > 1.5) {
          wide++
          if (y > Math.abs(q[1])) behind++
          else ahead++
        }
        if (Math.abs(p[0] - q[0]) < 0.93 && d < 1.35) {
          if (tight === null) tight = t
          narrow++
        }
        if (d > maxGap) {
          maxGap = d
          when = t
        }
      }
      if (k % 3 === 0) {
        if (old && k - prev === 3) {
          let s = dist(old, p)
          if (s > 0.115 && s < 3) len += s
        }
        old = p
        prev = k
      }
    } else old = null
  }
  const pct = (a, b) => (b ? Math.round((100 * a) / b) : null)
  return {
    near: pct(near, cnt),
    level: pct(level, both),
    cover: pct(cnt, Math.floor(m.dur * 10) + 1),
    pair: pct(both, Math.floor(m.dur * 10) + 1),
    transition: pct(transition, cnt),
    len,
    entered,
    when,
    maxGap,
    wide: pct(wide, both),
    behind: pct(behind, both),
    ahead: pct(ahead, both),
    narrow: pct(narrow, both),
    tight,
  }
}
function lesson(m, i, s) {
  if (m.example) return m.coach[i]
  if (s.cover < 55 || m.dur < 2)
    return [
      'Мало наблюдений',
      'На части записи игрок скрыт или потерян. Сверь метки на видео. Оценку по такому фрагменту лучше пропустить.',
      0,
    ]
  if (s.pair >= 55 && s.narrow > 14)
    return [
      'Сближение партнёров',
      'В ' +
        s.narrow +
        '% совместных наблюдений оба близко друг к другу. Посмотри, кто берёт середину и кто в этот момент прикрывает свободную сторону.',
      s.tight,
    ]
  if (s.pair >= 55 && s.behind > 24)
    return [
      'Чаще остаётся сзади',
      'В ' +
        s.behind +
        '% совместных наблюдений игрок был глубже партнёра больше чем на 1,5 м. На приёме это ожидаемо. Проверь, был ли шанс сократить разрыв после возврата.',
      s.when,
    ]
  if (s.pair >= 55 && s.ahead > 24)
    return [
      'Выдвигается вперёд',
      'В ' +
        s.ahead +
        '% совместных наблюдений игрок был ближе к сетке больше чем на 1,5 м. Посмотри, успевает ли он прикрыть центр, пока партнёр идёт вперёд.',
      s.when,
    ]
  if (s.transition > 32)
    return [
      'Много времени в переходе',
      'В переходной зоне прошло ' +
        s.transition +
        '% видимого времени. Посмотри, был ли шанс после мягкого ответа подойти ближе и остановиться до удара соперника.',
      s.entered ?? s.when ?? 0,
    ]
  if (s.near >= 50)
    return [
      'Игра у кухни',
      'Чаще держится у линии кухни. Проверь на видео, успевает ли занять устойчивую стойку к моменту удара соперника.' +
        (s.pair > 54 ? ' Доля времени на одной глубине с партнёром — ' + s.level + '%.' : ''),
      s.entered ?? 0,
    ]
  return [
    'Позиция в глубине',
    'У линии кухни прошло ' +
      s.near +
      '% видимого времени. Проверь, когда появилась возможность продвинуться. Если ты подавал, сначала дождись отскока приёма.',
    s.entered ?? s.when ?? 0,
  ]
}
function genEvents(m) {
  let events = []
  for (let i = 0; i < 4; i++) {
    let s = metrics(m, i)
    if (s.entered != null && s.entered > 0.4) events.push([s.entered, i, 'Выход к кухне'])
    if (!(i % 2) && s.pair >= 40 && s.maxGap > 1.5) events.push([s.when, i, 'Разрыв по глубине'])
  }
  return events.sort((a, b) => a[0] - b[0])
}

function sample() {
  // Illustrative rally. Floor estimates in metres, relative to the net, rightwards and towards the camera.
  const keys = [
    [0, 0.81, 2.4, -2.4, 8.25, -1.18, -7.15, 1.54, -7.42],
    [0.47, 0.51, 2.33, -2.5, 8.23, -1.14, -7.18, 1.48, -7.25],
    [0.93, 0.46, 2.4, -2.55, 8.03, -1.13, -7.14, 1.31, -7.1],
    [1.24, 0.19, 2.36, -2.48, 7.8, -1.13, -7.02, 1.27, -7.06],
    [1.68, -0.33, 2.3, -1.97, 6.74, -1.07, -6.88, 1.18, -7],
    [1.88, -0.61, 2.31, -1.32, 6.06, -1.04, -6.71, 1.03, -6.92],
    [2.2, -0.77, 2.31, -0.23, 4.8, -1.1, -6.72, 0.89, -6.85],
    [2.52, -0.78, 2.37, 0.71, 3.97, -0.94, -6.2, 0.88, -5.9],
    [2.72, -0.72, 2.29, 1.1, 3.19, -0.91, -5.55, 0.91, -5.2],
    [3.05, -0.53, 2.39, 1.5, 2.63, -0.85, -4, 0.89, -3.74],
    [3.46, -0.73, 2.34, 1.51, 2.58, -1.04, -2.63, 0.72, -2.78],
    [3.77, -1.04, 2.35, 1.43, 2.59, -1.18, -2.44, 0.54, -2.51],
    [4.07, -1.24, 2.49, 1.16, 2.84, -1.14, -2.47, 0.46, -2.37],
    [4.36, -1.18, 2.48, 0.35, 3.28, -1.18, -2.43, 0.58, -2.35],
    [4.52, -1.06, 2.43, -0.12, 3.48, -1.26, -2.36, 0.63, -2.35],
    [4.77, -0.6, 2.48, -0.12, 3.8, -1.32, -2.33, 0.74, -2.37],
    [5.06, 0.51, 2.47, 0.59, 3.82, -1.14, -2.36, 1.04, -2.43],
    [5.37, 1.87, 2.51, 1.21, 3.91, -0.94, -2.39, 0.92, -2.37],
    [5.72, 3.03, 2.5, 1.24, 4.03, -0.97, -2.46, 1.04, -2.39],
    [6, 3.65, 2.75, 1.07, 3.88, -1.04, -2.54, 1.09, -2.48],
  ]
  return {
    example: true,
    title: 'Учебный розыгрыш',
    offset: 0,
    dur: 6,
    created: 0,
    names: ['Алекс', 'Саша', 'Макс', 'Женя'],
    notes: ['ближняя пара', 'ближняя пара', 'дальняя пара', 'дальняя пара'],
    tracks: ids.map((_, i) =>
      keys.map((k) => [
        k[0],
        k[1 + i * 2],
        -sign(i) * Math.max(2.46, Math.abs(k[2 + i * 2])),
        +(i !== 1 || k[0] >= 1.68),
      ]),
    ),
    // Time, across-court coordinate, depth and height. Final point is a near-line estimate.
    ball: [
      [0.07, 1.06, -6.96, 0.71],
      [0.79, -2.05, 5.78, 0.037],
      [1.05, -2.77, 7.55, 0.77],
      [1.92, -1.79, -5.63, 0.037],
      [2.25, -1.55, -6.17, 0.47],
      [3.14, 1.16, 1.89, 1.03],
      [3.65, -1.48, -1.94, 0.86],
      [4.03, -0.45, 1.77, 1.13],
      [4.48, 1.14, -1.91, 0.87],
      [5.1, 1.65, 1.85, 0.98],
      [5.6, -0.34, -6.57, 0.055],
    ],
    flight: [10.3, 9.81, 9.81, 9.81, 6.6, 9.3, 9.81, 9.81, 8.5, 11.7],
    call: 'IN',
    hits: [
      [0.07, 3, 1],
      [1.05, 1, -1],
      [2.25, 2, 1, 0.67],
      [3.14, 1, -1],
      [3.65, 2, 1],
      [4.03, 0, 1],
      [4.48, 3, -1],
      [5.1, 0, 1, 1],
    ],
    events: [
      [0.07, 3, 'Глубокая подача'],
      [1.67, 1, 'Смена мест'],
      [2.25, 2, 'Третий удар'],
      [3.14, 1, 'Приём у кухни'],
      [4.03, 0, 'Оба идут в центр'],
      [4.48, 3, 'Смена направления'],
      [5.1, 0, 'Удар в выпаде'],
      [5.6, 0, 'Дальняя линия'],
    ],
    coach: [
      [
        'Рывок через центр',
        'Сначала освободил правую сторону партнёру. Когда оба потянулись за мячом в центре, пришлось резко закрывать правый край. Дотянулся в выпаде. Посмотри на последний шаг в 00:05,1.',
        4.05,
      ],
      [
        'Быстрый выход после приёма',
        'После приёма слева успел пройти за спиной партнёра к правой половине кухни. Позже шагнул к центру одновременно с ним. Проверь, кто должен был остаться справа.',
        1.65,
      ],
      [
        'Третий удар из глубины',
        'Встретил глубокий возврат низко у задней линии и сразу начал движение вперёд. К следующему обмену уже прикрыл левую часть кухни. Посмотри, как мало времени осталось на остановку.',
        2.2,
      ],
      [
        'Смена направления',
        'Глубоко подал и пошёл вперёд вместе с партнёром после отскока. Когда оба соперника сместились к центру, направил мяч в свободную правую зону на экране. Игроку A1 пришлось тянуться.',
        4.34,
      ],
    ],
  }
}
