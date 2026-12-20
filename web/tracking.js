'use strict'
let poseTask
async function poseLoad() {
  if (!poseTask)
    poseTask = (async () => {
      let baseURL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21'
      let { PoseLandmarker, FilesetResolver } = await import(baseURL + '/vision_bundle.mjs')
      let env = await FilesetResolver.forVisionTasks(baseURL + '/wasm')
      return PoseLandmarker.createFromOptions(env, {
        baseOptions: {
          modelAssetPath:
            'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
        },
        runningMode: 'IMAGE',
        numPoses: 7,
        minPoseDetectionConfidence: 0.29,
        minPosePresenceConfidence: 0.32,
      })
    })().catch((err) => {
      poseTask = null
      throw err
    })
  return poseTask
}
function rgb(im, x, y, r = 2) {
  let v = [0, 0, 0],
    n = 0
  x = Math.round(x)
  y = Math.round(y)
  for (let j = y - r; j <= y + r; j++)
    for (let i = x - r; i <= x + r; i++)
      if (i >= 0 && j >= 0 && i < im.width && j < im.height) {
        let k = (j * im.width + i) * 4
        for (let a = 0; a < 3; a++) v[a] += im.data[k + a]
        n++
      }
  return v.map((t) => t / (n || 1))
}
function cd(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}
// A wide shot makes the far team very small. Reframe each half from calibration.
// Reproject detections into the source frame before measuring distance or shirt colour.
function halfViews(source, project) {
  return [1, -1].map((side) => {
    const pts = [-W, W].flatMap((x) => [0, side * L].map((y) => project([x, y])))
    const xs = pts.map((p) => p[0]),
      ys = pts.map((p) => p[1])
    const width = Math.max(...xs) - Math.min(...xs)
    const x = Math.max(0, Math.floor((Math.min(...xs) - 0.28 * width) * source.width))
    const y = Math.max(0, Math.floor(Math.min(...ys) * source.height - width * source.width * 0.38))
    const w = Math.min(source.width, Math.ceil((Math.max(...xs) + 0.28 * width) * source.width)) - x
    const h =
      Math.min(source.height, Math.ceil(Math.max(...ys) * source.height + width * source.width * 0.16)) - y
    const crop = document.createElement('canvas')
    crop.width = w
    crop.height = h
    return {
      side,
      frame() {
        crop.getContext('2d').drawImage(source, x, y, w, h, 0, 0, w, h)
        return crop
      },
      map(u, v) {
        return [(x + w * u) / source.width, (y + h * v) / source.height]
      },
    }
  })
}
async function visionLandmarks(frame) {
  const jpeg = await new Promise((resolve) => frame.toBlob(resolve, 'image/jpeg', 0.92))
  if (!jpeg) throw Error('Не удалось подготовить кадр.')
  const response = await fetch('/api/vision', {
    method: 'POST',
    headers: { 'Content-Type': 'image/jpeg', 'X-Replay-Action': 'vision' },
    body: jpeg,
  })
  const data = await response.json()
  if (!response.ok) throw Error(data.error || 'Apple Vision недоступен.')
  return {
    landmarks: data.poses.map((points) => {
      const l = []
      points.forEach(([x, y, visibility], i) => (l[[0, 11, 12, 23, 24, 27, 28][i]] = { x, y, visibility }))
      return l
    }),
  }
}
async function detectPlayers(model, views, im, world) {
  const out = []
  for (const view of views) {
    const frame = view.frame()
    const results = model ? model.detect(frame) : await visionLandmarks(frame)
    for (const [index, local] of results.landmarks.entries()) {
      const l = local.map((j) => {
        const [x, y] = view.map(j.x, j.y)
        return { x, y, visibility: j.visibility }
      })
      if (!model && (l[0].visibility < 0.1 || Math.min(l[11].visibility, l[12].visibility) < 0.1)) continue
      let mid = (js) => js.reduce((a, j) => [a[0] + l[j].x / js.length, a[1] + l[j].y / js.length], [0, 0]),
        shoe = [27, 28, 29, 30, 31, 32].filter((j) => l[j] && (l[j].visibility ?? 1) > 0.25)
      if (!shoe.length) continue
      let foot = mid(shoe),
        shirt = mid([11, 12, 11, 12, 23, 24]),
        height = foot[1] - l[0].y
      if (!model) foot[1] += height * 0.045
      let p = world(foot)
      if (view.side * p[1] <= 0) continue
      if (
        !Number.isFinite(p[0] + p[1]) ||
        Math.abs(p[0]) > 5.1 ||
        Math.abs(p[1]) > 9.85 ||
        height < 0.036 ||
        height > 0.86 ||
        Math.abs(p[1]) < 0.1
      )
        continue
      let color = rgb(
        im,
        shirt[0] * im.width,
        shirt[1] * im.height,
        Math.max(1, Math.round(height * im.height * 0.05)),
      )
      let conf = shoe.reduce((s, j) => s + (l[j].visibility ?? 1), 0) / shoe.length
      if (!out.some((o) => dist(o.p, p) < 0.31))
        out.push({
          p,
          color,
          conf,
          soles: projectShoes(l, p, world),
          joints: bodyPoints(results.worldLandmarks?.[index], foot, world),
        })
    }
  }
  return out
}
function projectShoes(l, center, world) {
  return [0, 1].map((k) => {
    let a = l[29 + k],
      b = l[31 + k]
    if (!a || !b || Math.min(a.visibility ?? 0, b.visibility ?? 0) < 0.63) return null
    let heel = world([a.x, a.y]),
      toe = world([b.x, b.y]),
      d = dist(heel, toe)
    if (!Number.isFinite(d) || d < 0.07 || d > 0.48 || dist(center, heel) > 0.84) return null
    return [
      mix(heel[0], toe[0], 0.28),
      mix(heel[1], toe[1], 0.28),
      (toe[0] - heel[0]) / d,
      (toe[1] - heel[1]) / d,
    ].map((x) => +x.toFixed(4))
  })
}
function associate(dets, tracks, t) {
  let next = [null, null, null, null]
  for (let start of [0, 2]) {
    let arr = dets.filter((a) => a.p[1] * (start ? -1 : 1) > 0).sort((a, b) => a.p[0] - b.p[0])
    let best = 1e9
    function cost(i, obj) {
      let old = tracks[i]
      if (!obj) return 2.5
      let { p, color, conf } = obj,
        val =
          (1 - conf) * 0.7 +
          Math.max(0, Math.abs(p[0]) - W) * 0.6 +
          Math.max(0, Math.abs(p[1]) - L - 1) * 0.45
      if (!old) return val + (i % 2 === 0 ? 1 : -1) * p[0] * 0.12
      let dt = t - old.t,
        pred = old.p.map((u, j) => u + old.v[j] * Math.min(dt, 0.26))
      if (dist(p, old.p) > dt * 8.7 + 1.05) return 99
      return val + (dist(p, pred) * 0.9) / Math.max(0.88, dt * 3.5) + cd(old.color, color) / 116
    }
    for (let a of [...arr, null])
      for (let b of [...arr, null]) {
        if (a && b && a === b) continue
        let v = cost(start, a) + cost(start + 1, b)
        if (v < best) {
          best = v
          next[start] = a
          next[start + 1] = b
        }
      }
  }
  return next.map((o, i) => {
    if (!o) return null
    let old = tracks[i],
      dt = old ? t - old.t : 10
    let { p, color } = o,
      v = [0, 0]
    if (old) {
      color = color.map((a, j) => mix(old.color[j], a, 0.15))
      if (dt < 0.6) {
        p = p.map((a, j) => mix(old.p[j], a, 0.76))
        v = p.map((a, j) => mix(old.v[j], (a - old.p[j]) / dt, 0.56))
      }
    }
    tracks[i] = { p, v, color, t, joints: o.joints, soles: o.soles }
    return p
  })
}
// Offline tracking: follow a textured patch on the shirt. Scale the shirt-to-feet offset by local court width.
const offsets = Array.from({ length: 25 }, (_, i) => [(i % 5) - 2, Math.floor(i / 5) - 2])
function pattern(im, x, y, r) {
  return offsets.flatMap(([a, b]) => rgb(im, x + a * r, y + b * r, 1))
}
function makePatch(im, foot, chest, world, project) {
  let x = chest[0] * im.width,
    y = chest[1] * im.height,
    h = Math.max(8, (foot[1] - chest[1]) * im.height),
    r = clamp(h * 0.079, 1.7, 13),
    template = pattern(im, x, y, r),
    p = world(foot),
    scale = (q) => dist(project([q[0] - 0.4, q[1]]), project([q[0] + 0.4, q[1]]))
  return {
    x,
    y,
    dx: 0,
    dy: 0,
    h,
    r,
    template,
    first: template.slice(),
    miss: 0,
    scale,
    initial: scale(p),
    off: [foot[0] * im.width - x, foot[1] * im.height - y],
    p,
    zoom: 1,
  }
}
function followPatch(im, s, world, prior) {
  let radius = clamp(s.h * s.zoom * (0.55 + 0.18 * Math.min(3, s.miss)), 14, 100),
    step = Math.max(2, Math.round(radius / 10)),
    x0 = s.x + s.dx * 0.8,
    y0 = s.y + s.dy * 0.8,
    min = 1e6,
    best = null
  function test(x, y) {
    if (x < 2 || y < 2 || x >= im.width - 2 || y >= im.height - 2) return
    let p = world([(x + s.off[0] * s.zoom) / im.width, (y + s.off[1] * s.zoom) / im.height])
    if (
      !Number.isFinite(p[0] + p[1]) ||
      Math.abs(p[0]) > 5.45 ||
      Math.abs(p[1]) > 10 ||
      p[1] * s.p[1] < 0 ||
      prior.some((q) => q && dist(p, q) < 0.42)
    )
      return
    let penalty = (9 * Math.hypot(x - x0, y - y0)) / radius
    let diff = 0
    for (let n = 0; n < 25; n++) {
      let [a, b] = offsets[n],
        i = Math.round(x + a * s.r * s.zoom),
        j = Math.round(y + b * s.r * s.zoom)
      if (i < 0 || i >= im.width || j < 0 || j >= im.height) return
      let k = (j * im.width + i) * 4
      for (let l = 0; l < 3; l++) {
        let z = im.data[k + l],
          ix = n * 3 + l
        diff += 0.55 * Math.abs(s.template[ix] - z) + 0.45 * Math.abs(s.first[ix] - z)
      }
      if (diff / 75 + penalty >= min) return
    }
    let cost = penalty + diff / 75
    if (cost < min) {
      min = cost
      best = { x, y, p }
    }
  }
  for (let j = -radius; j <= radius; j += step)
    for (let i = -radius; i <= radius; i += step) test(x0 + i, y0 + j)
  if (best) {
    let { x, y } = best
    for (let j = -step; j <= step; j++) for (let i = -step; i <= step; i++) test(x + i, y + j)
  }
  if (!best || min > 48) {
    s.miss++
    s.dx = s.dy = 0
    return null
  }
  s.miss = 0
  s.dx = mix(s.dx, best.x - s.x, 0.72)
  s.dy = mix(s.dy, best.y - s.y, 0.72)
  s.x = best.x
  s.y = best.y
  s.zoom = clamp(mix(s.zoom, s.scale(best.p) / s.initial, 0.36), 0.35, 2.8)
  let now = pattern(im, s.x, s.y, s.r * s.zoom)
  if (min < 26) s.template = s.template.map((x, i) => mix(x, now[i], 0.15))
  s.p = world([(s.x + s.off[0] * s.zoom) / im.width, (s.y + s.off[1] * s.zoom) / im.height])
  return s.p
}
function seek(v, t) {
  return new Promise((ok, no) => {
    if (Math.abs(v.currentTime - t) < 0.002 && v.readyState >= 2 && !v.seeking) return ok()
    let cleanup = () => {
        clearTimeout(timer)
        v.removeEventListener('seeked', done)
      },
      done = () => {
        cleanup()
        ok()
      },
      timer = setTimeout(() => {
        cleanup()
        no(Error('Не читается кадр. Попробуй MP4 с кодеком H.264.'))
      }, 9000)
    v.addEventListener('seeked', done)
    v.currentTime = t
  })
}
function filtered(a) {
  return a.map((r, k) => {
    let l = a[k - 1],
      h = a[k + 1]
    if (!l || !h || h[0] - l[0] > 0.55) return r
    return [r[0], 1, 2].map((v, j) => (j === 0 ? v : 0.2 * (l[j] + h[j]) + 0.6 * r[j]))
  })
}
async function analyse(v, from, to, corners, marks, report, abort, frequency = 6, native = false) {
  let can = document.createElement('canvas'),
    g = can.getContext('2d', { willReadFrequently: true })
  can.width = Math.min(native ? 1920 : 1152, v.videoWidth, Math.floor((1920 * v.videoWidth) / v.videoHeight))
  can.height = Math.round((v.videoHeight * can.width) / v.videoWidth)
  const world = matrix(corners, base),
    project = matrix(base, corners),
    tracker = [],
    tracks = ids.map(() => []),
    manual = marks.length === 8
  const views = manual ? null : halfViews(can, project)
  let model =
    manual || native
      ? null
      : await Promise.race([
          poseLoad(),
          new Promise((_, bad) =>
            setTimeout(() => bad(Error('Загрузка модели заняла слишком много времени.')), 35000),
          ),
        ])
  let spotFrames = [],
    previousImage = null,
    count = Math.ceil((to - from) * frequency),
    patches,
    poses = ids.map(() => []),
    soles = ids.map(() => [[], []])
  for (let n = 0; n <= count; n++) {
    if (abort()) throw Error('Остановлено')
    let t = Math.min(n / frequency, to - from)
    await seek(v, Math.max(0, Math.min(v.duration - 0.01, from + t)))
    g.drawImage(v, 0, 0, can.width, can.height)
    let im = g.getImageData(0, 0, can.width, can.height),
      points = []
    spotFrames.push([t, findBallSpots(im, previousImage)])
    previousImage = im.data
    if (!manual) points = associate(await detectPlayers(model, views, im, world), tracker, t)
    else {
      if (!patches) patches = ids.map((_, i) => makePatch(im, marks[i * 2], marks[i * 2 + 1], world, project))
      for (let s of patches) points.push(n ? followPatch(im, s, world, points) : s.p)
    }
    points.forEach((p, i) => {
      if (p && Number.isFinite(p[0] + p[1]))
        tracks[i].push([+t.toFixed(3), +p[0].toFixed(3), +p[1].toFixed(3)])
    })
    if (!manual)
      points.forEach((p, i) => {
        if (p && tracker[i]?.joints) {
          poses[i].push([+t.toFixed(3), ...tracker[i].joints])
          tracker[i].soles.forEach((a, k) => {
            if (a) soles[i][k].push([+t.toFixed(3), ...a])
          })
        }
      })
    report(n / count, points, project)
    if (n % 2 === 0) await new Promise((resolve) => setTimeout(resolve, 0))
  }
  let res = tracks.map(filtered)
  res.spots = linkBallSpots(spotFrames, can.width / can.height)
  if (!manual) {
    res.poses = poses.map((p) =>
      p.map((q, i) => {
        let prev = p[i - 1],
          next = p[i + 1]
        if (!prev || !next || next[0] - prev[0] > 0.201) return q
        return q.map((x, j) => {
          if (!j) return x
          let drift = Math.abs(x - 0.5 * (prev[j] + next[j]))
          if (drift > 16) return x
          return Math.round(mix(x, 0.5 * (prev[j] + next[j]), j >= 16 && j <= 21 ? 0.14 : 0.36))
        })
      }),
    )
    // Only lock small position changes. Leave distinct steps and real crossings intact.
    res.soles = soles.map((legs) =>
      legs.map((rows) => {
        let out = []
        for (let a = 0; a < rows.length;) {
          let b = a + 1
          while (
            b < rows.length &&
            rows[b][0] - rows[b - 1][0] < 0.14 &&
            dist(rows[b].slice(1), rows[a].slice(1)) < 0.044 &&
            rows[b][3] * rows[a][3] + rows[b][4] * rows[a][4] > 0.955
          )
            b++
          let mean = rows[a]
            .slice(1)
            .map((_, i) => rows.slice(a, b).reduce((z, q) => z + q[i + 1], 0) / (b - a))
          for (let j = a; j < b; j++) out.push([rows[j][0], ...mean])
          a = b
        }
        return out
      }),
    )
  }
  return res
}

// Rotate the landmark model's local axes into court coordinates and anchor at the feet.
// Values are stored in centimetres. Relative joint depth is an estimate from a single frame.
function bodyPoints(j, foot, world) {
  if (!j || j.length < 33) return null
  let mid = (a, b, key) => (j[a][key] + j[b][key]) * 0.5,
    ox = mid(27, 28, 'x'),
    oz = mid(27, 28, 'z'),
    oy = Math.max(j[27].y, j[28].y) + 0.055
  let a = world(foot),
    b = world([foot[0] + 0.005, foot[1]]),
    r = Math.atan2(b[1] - a[1], b[0] - a[0])
  let pts = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28].flatMap((i) => {
    let x = j[i].x - ox,
      y = oz - j[i].z,
      z = oy - j[i].y
    return [x * Math.cos(r) - y * Math.sin(r), x * Math.sin(r) + y * Math.cos(r), Math.max(0.035, z)].map(
      (v) => Math.round(v * 100),
    )
  })
  return pts.every((v) => Number.isFinite(v) && Math.abs(v) < 240) && pts[2] > 52 ? pts : null
}

// Colour + interframe motion. These stay in the image plane until enough information
// is available to test a 3D segment. No inferred line decisions.
function findBallSpots(im, old) {
  const { width: w, height: h, data: d } = im
  if (!old) return []
  const mask = new Uint8Array(w * h),
    candidates = [],
    limit = Math.max(8, w * 0.026)
  for (let i = w * 2; i < w * (h - 2); i++) {
    let k = i * 4,
      r = d[k],
      g = d[k + 1],
      b = d[k + 2]
    if (
      (g > 143 && r > 85 && r - b > 42 && g - b > 65 && r < g * 1.32) ||
      (r > 196 && g > 85 && g < 179 && r - g > 53 && g - b > 52)
    )
      mask[i] = 1
  }
  const queue = []
  for (let j = w * 2; j < w * (h - 2); j++) {
    if (!mask[j]) continue
    let x1 = w,
      y1 = h,
      x2 = 0,
      y2 = 0,
      sx = 0,
      sy = 0,
      moving = 0,
      strength = 0
    queue.length = 0
    queue.push(j)
    mask[j] = 0
    for (let n = 0; n < queue.length; n++) {
      let a = queue[n],
        x = a % w,
        y = Math.floor(a / w),
        k = 4 * a
      sx += x
      sy += y
      x1 = Math.min(x, x1)
      x2 = Math.max(x, x2)
      y1 = Math.min(y, y1)
      y2 = Math.max(y, y2)
      if (Math.abs(d[k] - old[k]) + Math.abs(d[k + 1] - old[k + 1]) + Math.abs(d[k + 2] - old[k + 2]) > 89)
        moving++
      strength += Math.max(d[k], d[k + 1]) - d[k + 2]
      for (let i of [a - w, a + w, a - 1, a + 1])
        if (mask[i] && Math.abs((i % w) - x) < 2) {
          mask[i] = 0
          queue.push(i)
        }
    }
    let dx = x2 - x1 + 1,
      dy = y2 - y1 + 1,
      n = queue.length,
      aspect = Math.min(dx, dy) / Math.max(dx, dy)
    if (dx > limit || dy > limit || n < 3 || moving / n < 0.32 || aspect < 0.31 || n / (dx * dy) < 0.36)
      continue
    const score =
      0.4 * aspect + (0.32 * moving) / n + (0.22 * strength) / (255 * n) + 0.06 * Math.min(1, n / 9)
    if (score > 0.56) candidates.push([(sx / n + 0.5) / w, (sy / n + 0.5) / h, score, Math.sqrt(n)])
  }
  return candidates.sort((a, b) => b[2] - a[2]).slice(0, 12)
}
function linkBallSpots(frames, aspect) {
  // Keep a detection only if it belongs to a coherent run of at least three frames.
  let path = new Map()
  for (let j = 1; j < frames.length - 1; j++) {
    let [t, points] = frames[j],
      [a, A] = frames[j - 1],
      [b, B] = frames[j + 1],
      best = null,
      bestScore = 0
    if (t - a < 0.004 || b - t < 0.004) continue
    for (let p of points)
      for (let l of A)
        for (let r of B) {
          const speed = (p, q, dt) => Math.hypot(q[0] - p[0], (q[1] - p[1]) / aspect) / dt
          let u = speed(l, p, t - a),
            v = speed(p, r, b - t)
          if (
            Math.max(u, v) > 2.3 ||
            Math.min(u, v) < 0.019 ||
            Math.max(l[3], r[3], p[3]) > 3.1 * Math.min(l[3], r[3], p[3])
          )
            continue
          let miss = Math.hypot(
            p[0] - mix(l[0], r[0], (t - a) / (b - a)),
            (p[1] - mix(l[1], r[1], (t - a) / (b - a))) / aspect,
          )
          let tol = 0.004 + (0.22 * (u + v) * (b - a)) / 2
          if (miss > tol) continue
          let score = (p[2] + l[2] + r[2]) / 3 - (0.19 * miss) / tol
          if (score > Math.max(bestScore, 0.59)) {
            best = [l, p, r]
            bestScore = score
          }
        }
    if (best)
      best.forEach((v, k) => {
        let u = frames[j + k - 1][0],
          last = path.get(u)
        if (!last || last[2] < bestScore) path.set(u, [v[0], v[1], bestScore])
      })
  }
  return [...path]
    .sort((a, b) => a[0] - b[0])
    .map(([t, v]) => [+t.toFixed(4), ...v.slice(0, 2).map((x) => +x.toFixed(6))])
}
function observedBall(m, t) {
  let a = m.spots
  if (!a?.length) return null
  let l = 0,
    h = a.length
  while (l < h) {
    let j = (l + h) >> 1
    if (a[j][0] < t) l = j + 1
    else h = j
  }
  let q = [a[l - 1], a[l]].filter(Boolean).sort((u, v) => Math.abs(u[0] - t) - Math.abs(v[0] - t))[0]
  return Math.abs(t - q[0]) <= 0.51 / (m.fps || 12) ? q.slice(1) : null
}
function cameraFromCourt(corners, aspect) {
  // Fixed square-pixel camera, principal point near frame centre, level playing surface.
  if (!corners || !(aspect > 0)) return
  const pr = matrix(base, corners),
    P = (x, y) => {
      let [u, v] = pr([x, y])
      return [u - 0.5, (v - 0.5) / aspect]
    },
    o = P(0, 0)
  function axis(p, q) {
    let i = Math.abs(p[0] - q[0]) > Math.abs(p[1] - q[1]) ? 0 : 1,
      g = (2 * o[i] - p[i] - q[i]) / (p[i] - q[i])
    return [p[0] * (1 + g) - o[0], p[1] * (1 + g) - o[1], g]
  }
  let x = axis(P(1, 0), P(-1, 0)),
    y = axis(P(0, 1), P(0, -1))
  let a = x[2] ** 2 - y[2] ** 2,
    b = 2 * x[2] * y[2],
    c = y[0] ** 2 + y[1] ** 2 - x[0] ** 2 - x[1] ** 2,
    d = -2 * (x[0] * y[0] + x[1] * y[1])
  let focal = Math.sqrt((a * c + b * d) / (a * a + b * b))
  if (!(focal > 0.29 && focal < 4.8)) return
  let X = [x[0], x[1], x[2] * focal],
    Y = [y[0], y[1], y[2] * focal],
    len = len3(X)
  if (Math.abs(dot3(X, Y)) > 0.08 * len ** 2 || Math.abs(len3(Y) / len - 1) > 0.09) return
  let z = mul3(unit3(cross3(X, Y)), len)
  z[2] /= focal
  if (z[1] - o[1] * z[2] > 0) z = mul3(z, -1)
  return ([u, v, h]) => {
    const f = 1 + u * x[2] + v * y[2] + h * z[2]
    return [
      0.5 + (o[0] + u * x[0] + v * y[0] + h * z[0]) / f,
      0.5 + (aspect * (o[1] + u * x[1] + v * y[1] + h * z[1])) / f,
    ]
  }
}
function refineArcs(m) {
  m.flight = []
  m.drag = []
  m.fits = 0
  if (!m.spots?.length) return
  let pr = cameraFromCourt(m.corners, m.aspect)
  if (!pr) return
  for (let i = 1; i < m.ball.length; i++) {
    let a = m.ball[i - 1],
      b = m.ball[i]
    if (!airborne(a, b, m)) continue
    let points = m.spots.filter((r) => r[0] > a[0] + 0.015 && r[0] < b[0] - 0.015)
    if (points.length < 4 || points.at(-1)[0] - points[0][0] < (b[0] - a[0]) * 0.35) continue
    const test = { ball: [a, b] },
      loss = () => {
        let v = points
          .map(([t, x, y]) => {
            let [u, w] = pr(ballAt(t, test))
            return Math.hypot(x - u, (y - w) / m.aspect)
          })
          .sort((x, y) => x - y)
        return v[Math.floor(v.length * 0.6)]
      }
    let original = loss(),
      quality = original,
      fit = null
    for (let g of [6.5, 7.5, 8.5, 9.81, 10.8, 11.8, 12.8])
      for (let drag of [0.055, 0.115, 0.21, 0.32, 0.44, 0.56, 0.67]) {
        test.flight = [g]
        test.drag = [drag]
        let err = loss()
        if (err < quality) {
          quality = err
          fit = [g, drag]
        }
      }
    if (fit && quality < 0.015 && quality < original * 0.86) {
      m.flight[i - 1] = fit[0]
      m.drag[i - 1] = fit[1]
      m.fits++
    }
  }
}
