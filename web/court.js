'use strict'
// Local 3D model. World axes in metres, height up. R points to the athlete's right.
const V = (p, d, s = 1) => [p[0] + d[0] * s, p[1] + d[1] * s, p[2] + d[2] * s],
  sub3 = (a, b) => V(a, b, -1),
  mul3 = (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  len3 = (p) => Math.hypot(...p),
  dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  unit3 = (a) => mul3(a, 1 / (len3(a) || 1)),
  mix3 = (p, q, t = 0.5) => V(p, sub3(q, p), t),
  Z3 = [0, 0, 1],
  sine = Math.sin,
  cosine = Math.cos
function outside(r, d) {
  let b = V(r, d, -dot3(r, d))
  return len3(b) > 0.01 ? unit3(b) : unit3(cross3(d, Math.abs(d[2]) > 0.86 ? [0, 1, 0] : Z3))
}
function hinge(a, b, len1, len2, pole) {
  const ab = sub3(b, a),
    l = Math.max(0.001, len3(ab)),
    d = unit3(ab),
    s = clamp((l * l + len1 * len1 - len2 * len2) / (2 * l), 0, len1)
  return V(V(a, d, s), outside(pole, d), Math.sqrt(Math.max(0, len1 * len1 - s * s)))
}
function bodyRig(i, t, m) {
  let p = at(i, t, m)
  if (!p) return
  let [x, y] = p,
    dir = sign(i),
    R0 = [-dir, 0, 0],
    F0 = [0, dir, 0],
    root = [x, y, 0],
    prev = at(i, t - 0.12, m) || p,
    next = at(i, t + 0.12, m) || p,
    vel = [(next[0] - prev[0]) / 0.24, (next[1] - prev[1]) / 0.24, 0],
    speed = len3(vel),
    stride = clamp(speed / 3, 0, 1),
    hand = m.hands?.[i] === -1 ? -1 : 1,
    pose = showPoses && m.poses && interpolate(m.poses[i], t, 0.19),
    measured = pose?.length === 39 && pose.every(Number.isFinite),
    hits = m.example ? m.hits : m.events.filter((e) => e[4]).map((e) => [e[0], e[1], e[5] || 1]),
    hit = hits?.filter((a) => a[1] === i).sort((a, b) => Math.abs(a[0] - t) - Math.abs(b[0] - t))[0],
    delta = hit ? t - hit[0] : 5,
    side = (hit?.[2] || 1) * hand,
    u = clamp(delta / 0.32, -1, 1),
    impact = cosine((Math.PI * u) / 2) ** 2,
    wind = Math.sin(Math.PI * u),
    turn = side * (wind * 0.56 - 0.19 * impact),
    reach = impact * (hit?.[3] || 0),
    theta = turn + clamp(dot3(vel, R0) * 0.085, -0.38, 0.38)
  let R = V(mul3(R0, cosine(theta)), F0, sine(theta)),
    F = cross3(R, Z3),
    sc = [1.01, 0.984, 1.02, 1][i],
    local = (a, l, f, h) => V(V(V(a, R0, l), F0, f), Z3, h)
  // Sample a complete footprint at the middle of each support phase.
  // Each contact holds both the position and the heading constant until toe-off.
  let cycle = 0.34,
    phase = (t - [0.17, 0.1, 0.04, 0.23][i]) / cycle,
    feet = [-1, 1].map((s, k) => {
      const tick = phase - k * 0.5,
        j = Math.floor(tick),
        f = tick - j
      function plant(n) {
        let time = clamp([0.17, 0.1, 0.04, 0.23][i] + (j + k * 0.5 + n) * cycle, 0, m.dur),
          pos = at(i, time, m) || p,
          l = at(i, Math.max(0, time - 0.095), m) || pos,
          r = at(i, Math.min(m.dur, time + 0.095), m) || pos,
          v = [(r[0] - l[0]) / 0.19, (r[1] - l[1]) / 0.19, 0],
          run = clamp(len3(v) / 3.8, 0, 1),
          lateral = clamp(dot3(v, R0) / 4, -1, 1),
          wide = 0.329 - 0.184 * run + 0.174 * Math.abs(lateral),
          lunge = m.example && i === 0 ? Math.exp(-((time - 5.1) ** 2) / 0.018) : 0,
          a = local(
            [pos[0], pos[1], 0],
            s * wide + lunge * (s > 0 ? 0.123 : 0.046),
            s * (i % 2 ? 0.061 : -0.047) * (1 - run) + 0.026 * run,
            0.087,
          ),
          toe = unit3(V(V(F0, R0, s * (0.29 - 0.1 * run)), R0, lateral * 0.78))
        // Only the manually staged example has these footfall constraints.
        if (m.example) a[1] = -dir * Math.max(K + 0.025 + 0.219 + 0.022, Math.abs(a[1]))
        return { a, toe }
      }
      let A = plant(0),
        B = plant(1),
        span = dist(A.a, B.a),
        hold = mix(0.257, 0.138, clamp(span / 1.38, 0, 1)),
        v = clamp((f - hold) / (1 - 2 * hold), 0, 1),
        u = v * v * (3 - 2 * v),
        lift = sine(Math.PI * v) ** 2 * clamp(span * 0.32, 0, 0.183)
      let ankle = V(mix3(A.a, B.a, u), Z3, lift),
        toe = unit3(mix3(A.toe, B.toe, u))
      return { ankle, toe, lift, v }
    })
  // A deeper split before the opponent's contact, then a push off the loaded leg.
  let split =
      hits?.reduce(
        (v, h) => Math.max(v, sign(h[1]) !== dir ? Math.exp(-((t - h[0] - 0.037) ** 2) / 0.014) : 0),
        0,
      ) || 0,
    compression = 0.042 * split + 0.024 * stride * cosine(phase * 4 * Math.PI),
    hip = local(
      root,
      reach * 0.132 * side + dot3(vel, R0) * 0.009,
      0,
      (0.855 - 0.048 * stride - 0.105 * reach - 0.042 * impact - compression) * sc,
    )
  for (let { ankle } of feet) {
    let dx = Math.max(0, Math.abs(ankle[0] - hip[0]) - 0.07),
      dy = ankle[1] - hip[1]
    hip[2] = Math.min(
      hip[2],
      Math.max(0.56, ankle[2] + Math.sqrt(Math.max(0, (0.883 * sc) ** 2 - dx * dx - dy * dy))),
    )
  }
  let lean = clamp(dot3(vel, R0) * 0.033, -0.126, 0.126)
  let shoulders = local(
      hip,
      lean + 0.105 * reach * side,
      0.151 + 0.096 * impact + 0.037 * stride,
      (0.535 - 0.04 * impact - 0.04 * reach - 0.022 * stride) * sc,
    ),
    head = local(shoulders, 0.017 * side * impact, 0.081, 0.209 * sc),
    arms = [],
    legs = [],
    forward = unit3(V(F0, R0, theta * 0.5)),
    pitch = 0
  let ball = ballAt(t, m) || ballAt(t - 0.08, m)
  if (m.example && t > 5.6) ball = ballAt(5.6, m)
  if (ball) {
    let ahead = ballAt(t + 0.053, m) || ball,
      behind = ballAt(t - 0.053, m) || ball
    ball = mix3(ball, mix3(behind, ahead), 0.45)
  }
  if (ball) {
    let vec = sub3(ball, head),
      yaw = clamp(Math.atan2(dot3(vec, R0), Math.max(0.67, dot3(vec, F0))), -0.92, 0.92)
    pitch = clamp(Math.atan2(vec[2], Math.max(0.7, dist(head, ball))), -0.39, 0.2)
    forward = V(mul3(F0, cosine(yaw)), R0, sine(yaw))
  }
  if (measured) {
    let pts = Array.from({ length: 13 }, (_, n) => [
      x + pose[n * 3] / 100,
      y + pose[n * 3 + 1] / 100,
      pose[n * 3 + 2] / 100,
    ])
    hip = mix3(pts[7], pts[8])
    shoulders = mix3(pts[1], pts[2])
    head = V(pts[0], F0, -0.057)
    R = unit3(sub3(pts[2], pts[1]))
    F = unit3(cross3(R, sub3(shoulders, hip)))
    forward = F
    for (let k = 0; k < 2; k++) {
      let sole = m.soles && interpolate(m.soles[i][k], t, 0.136),
        ankle = pts[11 + k].slice(),
        toe = F0
      ankle[2] = Math.max(0.087, ankle[2])
      let anchor =
        !!sole && dist(sole, ankle) < 0.44 && ankle[2] < 0.18 && Math.hypot(sole[2], sole[3]) > 0.15
      if (anchor) {
        ankle[0] = sole[0]
        ankle[1] = sole[1]
        toe = unit3([sole[2], sole[3], 0])
      }
      legs.push([pts[7 + k], pts[9 + k], ankle, toe, anchor])
      arms.push([pts[1 + k], pts[3 + k], pts[5 + k]])
    }
  } else {
    for (let k = 0; k < 2; k++) {
      let s = k * 2 - 1,
        { ankle, toe, lift, v } = feet[k],
        socket = local(hip, s * 0.101, 0, 0),
        knee = hinge(socket, ankle, 0.458 * sc, 0.449 * sc, V(toe, R0, s * 0.14))
      legs.push([socket, knee, ankle, toe, false, lift * cosine(Math.PI * v) * 2.6])
      let sh = V(shoulders, R, s * 0.194),
        active = s === hand,
        balance = active ? 0 : 1,
        wr = local(
          sh,
          s * (-0.046 + 0.052 * stride),
          0.447 - 0.089 * balance - 0.16 * stride * s * sine(2 * Math.PI * phase),
          0.05 * balance - 0.24 + 0.054 * stride * cosine(2 * Math.PI * phase) * s,
        )
      if (active && hit && Math.abs(delta) < 0.32) {
        let target = ballAt(hit[0], m) || local(root, side * 0.65, 0.57, 1.06)
        let aim = unit3([
          target[0] - sh[0] + 0.32 * side,
          (target[1] - sh[1]) * 0.56,
          (target[2] - sh[2]) * 0.32 + 0.049,
        ])
        let dest = V(target, aim, -0.24)
        dest = local(dest, -wind * 0.267 * side, 0.192 * wind, 0.292 * wind)
        wr = mix3(wr, dest, Math.sqrt(impact))
      } else if (!active)
        wr = local(
          wr,
          s * (0.3 * impact + 0.13 * reach),
          -0.24 * impact + 0.15 * wind,
          0.065 * impact - 0.115 * wind,
        )
      let arm = sub3(wr, sh),
        max = 0.654 * sc
      if (len3(arm) > max) wr = V(sh, unit3(arm), max)
      let elbow = hinge(sh, wr, 0.338 * sc, 0.322 * sc, local([0, 0, 0], s * 0.61, -0.49, -1))
      arms.push([sh, elbow, wr])
    }
  }
  let [, e, w] = arms[hand > 0 ? 1 : 0],
    racket = unit3(V(unit3(sub3(w, e)), V(F0, Z3, 0.65), 0.52))
  if (!measured) {
    let target = hit && Math.abs(delta) < 0.32 ? ballAt(hit[0], m) : null
    let rest = unit3(local([0, 0, 0], -0.48 * hand, 0.6, 0.82))
    racket = target
      ? unit3(
          mix3(
            rest,
            unit3(local(sub3(target, w), -0.22 * wind * side, 0.28 * wind, 0.41 * wind)),
            Math.sqrt(impact),
          ),
        )
      : rest
  }
  return { i, root, hip, shoulders, head, R, F, forward, pitch, arms, legs, hand, racket, measured }
}
// Smooth shaded triangle rasterizer with a local depth buffer. Works offline without a WebGL dependency.
let meshLayer
function renderBody(c, body, proj, eye, w, h, dpr) {
  let { i, hip, shoulders, head, R, F, forward, pitch, arms, legs, hand, racket } = body
  let points = [
      hip,
      head,
      ...arms.flat(),
      ...legs.flatMap((a) => a.slice(0, 3)),
      V(arms[hand > 0 ? 1 : 0][2], racket, 0.37),
    ].map(proj),
    k = points[0][2],
    margin = 0.36 * k + 3,
    x0 = Math.max(0, Math.floor(Math.min(...points.map((p) => p[0])) - margin)),
    y0 = Math.max(0, Math.floor(Math.min(...points.map((p) => p[1])) - margin)),
    x1 = Math.min(w, Math.ceil(Math.max(...points.map((p) => p[0])) + margin)),
    y1 = Math.min(h, Math.ceil(Math.max(...points.map((p) => p[1])) + margin))
  if (x0 >= x1 || y0 >= y1) return
  let aa = Math.min(k < 115 ? 2.5 : 2, Math.max(1.35, dpr * 1.4), 980 / Math.max(x1 - x0, y1 - y0)),
    nx = Math.ceil((x1 - x0) * aa),
    ny = Math.ceil((y1 - y0) * aa),
    size = nx * ny,
    detail = k > 95,
    N = detail ? 14 : 8
  if (!meshLayer || meshLayer.width < nx || meshLayer.height < ny) {
    let el = document.createElement('canvas')
    el.width = Math.max(meshLayer?.width || 0, Math.ceil(nx / 128) * 128)
    el.height = Math.max(meshLayer?.height || 0, Math.ceil(ny / 128) * 128)
    let g = el.getContext('2d')
    meshLayer = {
      el,
      g,
      width: el.width,
      height: el.height,
      depth: new Float32Array(el.width * el.height),
      pixels: g.createImageData(el.width, el.height),
    }
  }
  let { el, g, width: stride, depth, pixels } = meshLayer,
    pix = pixels.data
  depth.fill(-1e5, 0, ny * stride)
  pix.fill(0, 0, ny * stride * 4)
  let sun = unit3([-0.42, -0.56, 0.81]),
    half = unit3(V(eye, sun))
  function vertex(p, n, col) {
    let q = proj(p),
      d = dot3(p, eye),
      l = dot3(n, sun),
      light = 0.64 + 0.39 * Math.max(-0.45, l) + 0.08 * n[2],
      edge = 1 - Math.abs(dot3(n, eye)),
      spec = 18 * edge ** 3 + 38 * Math.max(0, dot3(n, half)) ** 20
    return [
      (q[0] - x0) * aa,
      (q[1] - y0) * aa,
      d,
      light * (col >> 16) + spec,
      light * ((col >> 8) & 255) + spec + 4,
      light * (col & 255) + spec + 10,
    ]
  }
  function tri(a, b, d) {
    let x = a[0],
      y = a[1],
      u = b[0] - x,
      v = b[1] - y,
      l = d[0] - x,
      m = d[1] - y,
      det = u * m - v * l
    if (Math.abs(det) < 0.005) return
    let xmin = Math.max(0, Math.ceil(Math.min(x, b[0], d[0]))),
      xmax = Math.min(nx - 1, Math.floor(Math.max(x, b[0], d[0]))),
      ymin = Math.max(0, Math.ceil(Math.min(y, b[1], d[1]))),
      ymax = Math.min(ny - 1, Math.floor(Math.max(y, b[1], d[1])))
    for (let j = ymin; j <= ymax; j++)
      for (let h = xmin; h <= xmax; h++) {
        let B = ((h - x) * m - (j - y) * l) / det
        if (B < -0.0001 || B > 1.0001) continue
        let C = ((j - y) * u - (h - x) * v) / det
        if (C < -0.0001 || C + B > 1.0001) continue
        let A = 1 - B - C,
          t = j * stride + h,
          z = A * a[2] + B * b[2] + C * d[2]
        if (z <= depth[t]) continue
        depth[t] = z
        let f = t * 4
        pix[f] = A * a[3] + B * b[3] + C * d[3]
        pix[f + 1] = A * a[4] + B * b[4] + C * d[4]
        pix[f + 2] = A * a[5] + B * b[5] + C * d[5]
        pix[f + 3] = 255
      }
  }
  function tube(a, b, ref, rings, col, n = N) {
    let up = unit3(sub3(b, a)),
      right = outside(ref, up),
      front = cross3(right, up),
      prev,
      len = len3(sub3(b, a))
    if (len < 0.0001) return
    for (let h = 0; h < rings.length; h++) {
      let [u, rx, ry = rx, offset = 0] = rings[h],
        mid = V(mix3(a, b, u), front, offset),
        row = [],
        before = rings[Math.max(0, h - 1)],
        after = rings[Math.min(rings.length - 1, h + 1)],
        dx = (after[1] - before[1]) / Math.max(0.0001, (after[0] - before[0]) * len),
        dy =
          ((after[2] ?? after[1]) - (before[2] ?? before[1])) / Math.max(0.0001, (after[0] - before[0]) * len)
      for (let j = 0; j < n; j++) {
        let an = (2 * Math.PI * j) / n,
          cs = cosine(an),
          sn = sine(an),
          p = V(V(mid, right, rx * cs), front, ry * sn),
          norm = unit3(
            V(
              V(mul3(right, cs), front, (sn * rx) / Math.max(0.0001, ry)),
              up,
              -(dx * cs * cs + dy * sn * sn),
            ),
          )
        row.push(vertex(p, norm, typeof col === 'function' ? col(u, cs, sn) : col))
      }
      if (prev)
        for (let j = 0; j < n; j++) {
          let q = (j + 1) % n
          tri(prev[j], row[j], row[q])
          tri(prev[j], row[q], prev[q])
        }
      prev = row
    }
  }
  function egg(mid, x, y, z, col, r = R, up = Z3) {
    let a = V(mid, up, -z),
      b = V(mid, up, z)
    tube(
      a,
      b,
      r,
      [
        [0, 0.001],
        [0.09, x * 0.58, y * 0.58],
        [0.28, x * 0.9, y * 0.9],
        [0.5, x, y],
        [0.72, x * 0.9, y * 0.9],
        [0.91, x * 0.58, y * 0.58],
        [1, 0.001],
      ],
      col,
    )
  }
  function rod(a, b, th, col, ref = R, n = 8) {
    tube(
      a,
      b,
      ref,
      [
        [0, 0.001],
        [0.035, th],
        [0.965, th],
        [1, 0.001],
      ],
      col,
      n,
    )
  }
  let skin = [0xe6a077, 0xb86d49, 0x99523a, 0xf0b58c][i],
    tan = [0xb66a46, 0x8e482e, 0x783722, 0xcd8156][i],
    shirt = [0x0fd2d7, 0x348dff, 0xff683c, 0xffb538][i],
    accent = [0xc8ff49, 0xb3f6ff, 0xffda92, 0xfff3da][i],
    dark = [0x10233c, 0x152647, 0x401e30, 0x29253a][i],
    white = 0xf7f8fc,
    black = 0x10101a,
    hair = [0x473025, 0x211719, 0x211215, 0x643820][i],
    torso = unit3(sub3(shoulders, hip)),
    r = outside(R, torso),
    f = cross3(r, torso)
  for (let j = 0; j < 2; j++) {
    let [h, k, a, toe, _, roll = 0] = legs[j],
      s = j * 2 - 1
    tube(
      h,
      k,
      R,
      [
        [0.25, 0.08],
        [0.44, 0.103, 0.105],
        [0.65, 0.09, 0.094],
        [0.9, 0.062, 0.071],
        [1, 0.061],
        [1.1, 0.02],
      ],
      skin,
    )
    tube(
      h,
      k,
      R,
      [
        [-0.16, 0.04],
        [-0.07, 0.101],
        [0.15, 0.121, 0.131],
        [0.39, 0.12, 0.128],
        [0.52, 0.117, 0.118],
        [0.56, 0.117, 0.119],
        [0.57, 0.075],
      ],
      (u, cs) => (cs * s > 0.86 ? shirt : u > 0.53 ? accent : dark),
    )
    egg(k, 0.062, 0.065, 0.062, skin, R)
    tube(
      k,
      a,
      R,
      [
        [-0.1, 0.026],
        [0.02, 0.064],
        [0.12, 0.063, 0.066],
        [0.22, 0.067, 0.074, -0.011],
        [0.39, 0.062, 0.068, -0.012],
        [0.62, 0.043, 0.045],
        [0.92, 0.033],
        [1, 0.035],
      ],
      skin,
    )
    tube(
      k,
      a,
      R,
      [
        [0.602, 0.04],
        [0.61, 0.051],
        [0.657, 0.049],
        [0.67, 0.049],
        [0.695, 0.047],
        [0.73, 0.047],
        [0.87, 0.039],
        [1.05, 0.04],
      ],
      (u) => (u >= 0.66 && u < 0.71 ? dark : white),
    )
    let sr = unit3(cross3(Z3, toe)),
      shoeUp = V(mul3(Z3, cosine(roll)), toe, sine(roll)),
      shoeToe = cross3(sr, shoeUp),
      shoe = (l, z, t) => V(V(V(a, sr, l), shoeUp, z - 0.087), shoeToe, t)
    egg(shoe(0, 0.114, -0.007), 0.043, 0.05, 0.047, white, sr, shoeUp)
    tube(
      shoe(0, 0, 0.064),
      shoe(0, 0.043, 0.064),
      sr,
      [
        [0, 0.001],
        [0.06, 0.057, 0.146],
        [0.42, 0.061, 0.155],
        [0.68, 0.064, 0.154],
        [1, 0.062, 0.15],
      ],
      (u) => (u < 0.4 ? dark : white),
    )
    tube(
      shoe(0, 0.035, 0.066),
      shoe(0, 0.139, 0.066),
      sr,
      [
        [0, 0.063, 0.15],
        [0.25, 0.063, 0.146],
        [0.47, 0.056, 0.124, -0.013],
        [0.73, 0.051, 0.082, -0.046],
        [1, 0.05, 0.064, -0.066],
        [1.01, 0.026, 0.034, -0.066],
      ],
      (u) => (u > 0.89 ? dark : u < 0.31 ? white : 0xd5deee),
    )
    if (detail) {
      for (let b of [-1, 1]) {
        rod(shoe(b * 0.056, 0.046, 0.11), shoe(b * 0.051, 0.105, -0.022), 0.012, shirt)
        rod(shoe(b * 0.055, 0.046, 0.077), shoe(b * 0.052, 0.091, -0.04), 0.008, dark)
      }
      rod(shoe(0, 0.12, 0.041), shoe(0, 0.092, 0.115), 0.021, 0xafbdd2, sr)
      for (let t = 0; t < 4; t++) {
        rod(
          shoe(-0.032, 0.144 - t * 0.009, 0.04 + t * 0.02),
          shoe(0.032, 0.139 - t * 0.009, 0.05 + t * 0.02),
          0.004,
          white,
        )
        rod(
          shoe(-0.032, 0.139 - t * 0.009, 0.05 + t * 0.02),
          shoe(0.032, 0.144 - t * 0.009, 0.04 + t * 0.02),
          0.004,
          white,
        )
      }
    }
  }
  tube(
    hip,
    shoulders,
    r,
    [
      [-0.19, 0.06],
      [-0.117, 0.189, 0.141],
      [0.05, 0.196, 0.15],
      [0.147, 0.16, 0.124],
    ],
    dark,
  )
  tube(
    hip,
    shoulders,
    r,
    [
      [-0.026, 0.172, 0.135],
      [0.003, 0.208, 0.156],
      [0.08, 0.204, 0.148],
      [0.135, 0.18, 0.13],
      [0.36, 0.174, 0.124],
      [0.56, 0.191, 0.14],
      [0.73, 0.215, 0.143],
      [0.84, 0.221, 0.132],
      [0.98, 0.197, 0.114],
      [1.07, 0.133, 0.093],
      [1.1, 0.079, 0.071],
    ],
    (u, cs, sn) =>
      u < 0.06 ? dark : u > 0.95 ? (u > 1.08 ? dark : accent) : Math.abs(cs) > 0.9 ? dark : shirt,
    detail ? 20 : 12,
  )
  let neck = V(head, Z3, -0.08),
    faceR = unit3(cross3(Z3, forward)),
    look = V(mul3(cross3(faceR, Z3), cosine(pitch)), Z3, sine(pitch)),
    upFace = cross3(look, faceR),
    face = (l, t, z) => V(V(V(head, faceR, l), look, t), upFace, z)
  rod(V(shoulders, torso, -0.02), neck, 0.071, tan)
  tube(
    face(0, 0, -0.132),
    face(0, 0, 0.127),
    faceR,
    [
      [0, 0.018, 0.026, 0.039],
      [0.07, 0.05, 0.073, 0.029],
      [0.19, 0.077, 0.086, 0.017],
      [0.38, 0.087, 0.101, 0.009],
      [0.65, 0.089, 0.106],
      [0.86, 0.079, 0.086],
      [1, 0.025],
    ],
    skin,
  )
  for (let j of [-1, 1]) egg(face(0.087 * j, 0, -0.012), 0.018, 0.019, 0.032, skin, faceR, upFace)
  egg(face(0, -0.033, 0.037), 0.096, 0.092, 0.102, hair, faceR, upFace)
  if (detail) {
    egg(face(0, 0.104, -0.029), 0.017, 0.023, 0.025, skin, faceR, upFace)
    rod(face(-0.014, 0.103, -0.083), face(0.014, 0.103, -0.083), 0.003, tan)
    for (let a of [-1, 1]) {
      rod(face(0.082 * a, 0.037, 0.02), face(0.085 * a, 0.01, -0.036), 0.012, hair)
      egg(face(0.094 * a, 0.001, -0.009), 0.008, 0.011, 0.019, tan, faceR, upFace)
    }
    rod(face(-0.022, 0.103, -0.072), face(0.022, 0.103, -0.072), 0.0038, 0x753831)
    for (let j of [-1, 1]) {
      egg(face(0.046 * j, 0.093, 0.001), 0.047, 0.019, 0.025, i === 2 ? 0x19232a : 0x0b354f, faceR, upFace)
      rod(face(0.088 * j, 0.093, 0.012), face(0.093 * j, -0.019, 0.006), 0.006, dark)
      rod(face(0.008 * j, 0.111, 0.011), face(0.064 * j, 0.108, 0.014), 0.003, 0x68cef2)
    }
    rod(face(-0.025, 0.109, 0.009), face(0.025, 0.109, 0.009), 0.007, black)
    let chest = V(mix3(hip, shoulders, 0.763), f, 0.143)
    let back = (x, t) =>
      V(
        V(
          mix3(hip, shoulders, t),
          f,
          -(0.152 - 0.014 * Math.max(0, 0.67 - t)) * Math.sqrt(1 - (x / 0.213) ** 2),
        ),
        r,
        x,
      )
    // Athletic jersey back panel and two individually stitched bars.
    for (let side of [-1, 1]) {
      rod(back(0.172 * side, 0.79), back(0.067 * side, 0.71), 0.0075, accent)
      rod(back(0.156 * side, 0.75), back(0.069 * side, 0.683), 0.004, white)
    }
    if (i % 2 === 0) {
      rod(back(-0.028, 0.598), back(0.008, 0.649), 0.015, white)
      rod(back(0.008, 0.66), back(0.008, 0.45), 0.016, white)
    } else {
      let path = [
        [-0.047, 0.607],
        [-0.026, 0.65],
        [0.028, 0.65],
        [0.051, 0.605],
        [0.035, 0.568],
        [-0.046, 0.474],
        [-0.049, 0.453],
        [0.055, 0.453],
      ]
      for (let k = 1; k < path.length; k++) rod(back(...path[k - 1]), back(...path[k]), 0.013, white)
    }
    for (let j = 0; j < 3; j++)
      rod(V(chest, r, -0.092 + 0.015 * j), V(V(chest, r, -0.067 + 0.015 * j), torso, 0.032), 0.005, white)
  }
  if (i === 1 || i === 3) {
    tube(
      face(0, 0, 0.028),
      face(0, 0, 0.164),
      faceR,
      [
        [0, 0.102, 0.123],
        [0.07, 0.106, 0.131],
        [0.31, 0.104, 0.128],
        [0.65, 0.093, 0.107],
        [0.89, 0.063, 0.083],
        [1, 0.01],
      ],
      (u) => (u < 0.12 ? accent : i === 1 ? white : dark),
    )
    egg(face(0, 0.111, 0.04), 0.104, 0.104, 0.012, i === 1 ? white : dark, faceR, upFace)
    if (detail) rod(face(-0.02, 0.127, 0.066), face(0.01, 0.119, 0.094), 0.008, i === 1 ? dark : white)
  } else {
    tube(
      face(0, 0, 0.023),
      face(0, 0, 0.062),
      faceR,
      [
        [0, 0.097, 0.123],
        [0.13, 0.104, 0.126],
        [0.9, 0.106, 0.126],
        [1, 0.098, 0.122],
      ],
      white,
    )
    egg(face(0, -0.008, 0.097), 0.106, 0.122, 0.082, hair, faceR)
    if (detail)
      for (let j = -2; j <= 2; j++)
        egg(face(j * 0.034, 0.049, 0.121 - 0.005 * j * j), 0.043, 0.075, 0.056, hair, faceR)
  }
  for (let j = 0; j < 2; j++) {
    let [sh, e, w] = arms[j],
      s = j * 2 - 1
    tube(
      sh,
      e,
      r,
      [
        [0.23, 0.063],
        [0.4, 0.073],
        [0.55, 0.071],
        [0.72, 0.06],
        [0.9, 0.047],
        [1, 0.049],
        [1.1, 0.024],
      ],
      skin,
    )
    tube(
      sh,
      e,
      r,
      [
        [-0.2, 0.02],
        [-0.14, 0.069],
        [-0.012, 0.095],
        [0.17, 0.096],
        [0.32, 0.09],
        [0.435, 0.087],
        [0.47, 0.084],
        [0.49, 0.06],
      ],
      (u) => (u > 0.424 ? dark : u < 0.03 ? accent : shirt),
    )
    egg(e, 0.05, 0.05, 0.049, skin, r)
    tube(
      e,
      w,
      r,
      [
        [-0.13, 0.013],
        [0, 0.051],
        [0.21, 0.057],
        [0.38, 0.052],
        [0.73, 0.036],
        [1, 0.029],
      ],
      skin,
    )
    tube(
      e,
      w,
      r,
      [
        [0.696, 0.038],
        [0.715, 0.046],
        [0.79, 0.045],
        [0.863, 0.043],
        [0.886, 0.035],
      ],
      (u) => (u > 0.75 && u < 0.83 ? shirt : white),
    )
    let fingers = unit3(sub3(w, e)),
      palm = V(w, fingers, 0.039)
    egg(palm, 0.042, 0.034, 0.065, skin, r, fingers)
    if (s !== hand) {
      if (detail) {
        let fingerR = outside(r, fingers),
          inward = mul3(fingerR, -s)
        rod(V(palm, inward, 0.027), V(V(palm, inward, 0.059), fingers, 0.043), 0.014, skin)
        for (let a = 0; a < 4; a++) {
          let l = (a - 1.5) * 0.018,
            q = V(V(palm, fingerR, l), fingers, 0.03),
            end = V(V(palm, fingerR, 1.25 * l), fingers, 0.088 - 0.006 * (a - 1.42) ** 2)
          rod(q, end, 0.0102, skin)
          rod(end, V(V(end, fingers, 0.021), Z3, -0.012), 0.009, skin)
        }
      }
      continue
    }
    let blade = (t) => V(w, racket, t),
      axis = outside(cross3(racket, F), racket)
    rod(blade(-0.078), blade(0.139), 0.02, dark)
    rod(blade(-0.084), blade(-0.06), 0.024, accent)
    egg(V(w, racket, 0.018), 0.046, 0.046, 0.052, skin, r, racket)
    if (detail)
      for (let a = 0; a < 4; a++)
        egg(V(blade((a - 1.5) * 0.019), F, 0.032), 0.031, 0.014, 0.012, skin, axis, racket)
    tube(
      blade(0.075),
      blade(0.335),
      axis,
      [
        [0, 0.024, 0.009],
        [0.09, 0.052, 0.014],
        [0.19, 0.089, 0.014],
        [0.27, 0.097, 0.014],
        [0.87, 0.097, 0.014],
        [0.955, 0.089, 0.014],
        [0.996, 0.067, 0.014],
        [1, 0.002, 0.004],
      ],
      (u, cs, sn) => (Math.abs(sn) < 0.29 || u > 0.99 || u < 0.11 ? accent : black),
      detail ? 24 : 12,
    )
    let normal = cross3(axis, racket)
    if (detail)
      for (let b of [-1, 1])
        for (let j = 0; j < 3; j++) {
          let q = V(blade(0.18 + j * 0.027), normal, b * 0.016)
          rod(V(q, axis, -0.042), V(V(q, axis, 0.042), racket, 0.055), 0.006, j === 1 ? white : shirt)
        }
  }
  g.putImageData(pixels, 0, 0, 0, 0, nx, ny)
  c.drawImage(el, 0, 0, nx, ny, x0, y0, x1 - x0, y1 - y0)
}

const court = $('court'),
  ctx = court.getContext('2d'),
  pi = Math.PI,
  TAU = pi * 2
let showPoses = true,
  camera = 'orbit',
  yaw = 0.99,
  el = 0.68,
  zoom = 1,
  heat = false,
  trails = false,
  dirty = true,
  hot = [],
  fingers = new Map(),
  dragging = false
function angle(mode) {
  camera = mode
  ;[yaw, el] = {
    focus: [2.37, 0.235],
    flight: [1.448, 0.245],
    feet: [3.04, 0.79],
    orbit: [0.99, 0.68],
    top: [pi / 2, pi / 2 - 0.0005],
    side: [pi / 2, 0.32],
    back: [0, 0.36],
  }[mode]
  zoom = 1
  dirty = true
  camButtons()
}
function camButtons() {
  all('[data-camera]').forEach((b) => b.classList.toggle('on', b.dataset.camera === camera))
}
function flightFocus(t, m) {
  let keys = m.ball
  if (!keys?.length) return null
  let points = [],
    norm = 0,
    q = [0, 0, 0]
  for (let j = -5; j <= 5; j++) {
    let v = clamp(t + 0.031 * j, keys[0][0], keys.at(-1)[0]),
      b = ballAt(v, m),
      wt = 6 - Math.abs(j)
    if (!b || Math.abs(v - t) > 0.46) continue
    q = V(q, b, wt)
    norm += wt
  }
  return norm ? mul3(q, 1 / norm) : null
}
function view() {
  const w = court.clientWidth,
    h = court.clientHeight
  if (w < 5 || h < 5) return
  const dpr = Math.min(2, devicePixelRatio || 1)
  if (court.width !== Math.round(w * dpr) || court.height !== Math.round(h * dpr)) {
    court.width = Math.round(w * dpr)
    court.height = Math.round(h * dpr)
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  const c = ctx,
    tracks = ids.map((_, i) => at(i, pos)),
    eye = tracks[who],
    fly = camera === 'flight' && flightFocus(pos, match),
    back = camera === 'back',
    boots = camera === 'feet',
    near = (boots || camera === 'focus') && !!eye,
    a = yaw + ((back || near) && who > 1 ? pi : 0),
    ca = Math.cos(a),
    sa = Math.sin(a),
    ce = Math.cos(el),
    se = Math.sin(el),
    D = near ? 5 : fly ? 16 : back ? 11 : 26,
    ox = fly ? fly[0] * 0.66 : near ? eye[0] : back && eye ? eye[0] * 0.62 : 0,
    oy = fly ? fly[1] * 0.86 : near ? eye[1] : back && eye ? eye[1] * 0.32 : 0,
    oz = fly ? 0.45 + fly[2] * 0.49 : near ? (boots ? 0.13 : 0.86) : 0
  function raw(p) {
    let x = p[0] - ox,
      y = p[1] - oy,
      z = (p[2] || 0) - oz,
      front = x * sa + y * ca,
      k = D / Math.max(0.85, D - front * ce - z * se)
    return [(x * ca - y * sa) * k, (front * se - z * ce) * k, k, front]
  }
  let pts = base.map(raw),
    xmin = Math.min(...pts.map((p) => p[0])),
    xmax = Math.max(...pts.map((p) => p[0])),
    ymin = Math.min(...pts.map((p) => p[1])),
    ymax = Math.max(...pts.map((p) => p[1])),
    scale =
      (fly
        ? Math.min(w / 7.8, h / 4.34)
        : near
          ? boots
            ? Math.min(w / 2.2, h / 1.4)
            : Math.min(w / 2.7, h / 2.54)
          : back
            ? Math.min(w / 11, h / 6.8)
            : Math.min((w - 32) / (xmax - xmin + 1.7), (h - 90) / (ymax - ymin + 1.1))) * zoom,
    cx = w / 2 - (fly || near || back ? 0 : (xmin + xmax) / 2) * scale,
    cy = h * 0.5 - (fly ? 0 : near ? 0.02 : back ? -0.28 : (ymin + ymax) / 2) * scale
  function proj(p) {
    let [x, y, k, f] = raw(p)
    return [cx + scale * x, cy + scale * y, k * scale, f]
  }
  function line(ps, col, lw, fill = false) {
    c.beginPath()
    ps.forEach((p, i) => {
      let [x, y] = proj(p)
      if (i) c.lineTo(x, y)
      else c.moveTo(x, y)
    })
    if (fill) {
      c.closePath()
      c.fillStyle = col
      c.fill()
    } else {
      c.lineWidth = lw
      c.strokeStyle = col
      c.stroke()
    }
  }
  const slab = (x, y, X, Y, col, z = 0) =>
    line(
      [
        [x, y, z],
        [x, Y, z],
        [X, Y, z],
        [X, y, z],
      ],
      col,
      0,
      true,
    )
  function patch(p, r, col, fill = true, lw = 1, ry = r) {
    let a = []
    for (let j = 0; j <= 36; j++)
      a.push([p[0] + r * Math.cos((TAU * j) / 36), p[1] + ry * Math.sin((TAU * j) / 36), p[2] || 0.008])
    line(a, col, lw, fill)
  }
  function circle(x, y, r, col) {
    c.beginPath()
    c.arc(x, y, r, 0, TAU)
    c.fillStyle = col
    c.fill()
  }
  let g = c.createRadialGradient(w * 0.53, h * 0.45, 0, w * 0.5, h * 0.5, w * 0.73)
  g.addColorStop(0, '#20374a')
  g.addColorStop(0.78, '#111d2b')
  g.addColorStop(1, '#0d141c')
  c.fillStyle = g
  c.fillRect(0, 0, w, h)
  c.save()
  c.globalAlpha = 0.16
  for (let j = -20; j <= 20; j++) {
    line(
      [
        [j, -16],
        [j, 16],
      ],
      '#66819b',
      0.65,
    )
    line(
      [
        [-16, j],
        [16, j],
      ],
      '#66819b',
      0.65,
    )
  }
  c.restore()
  c.save()
  c.shadowColor = '#040a17e0'
  c.shadowBlur = 30
  c.shadowOffsetY = 17
  slab(-W - 0.86, -L - 0.97, W + 0.86, L + 0.97, '#152b39', -0.16)
  c.restore()
  slab(-W - 0.84, -L - 0.96, W + 0.84, L + 0.96, '#2b5062', -0.08)
  slab(-W - 0.84, -L - 0.96, W + 0.84, L + 0.96, '#234559')
  g = c.createLinearGradient(0, 0, w, h)
  g.addColorStop(0, '#307fc0')
  g.addColorStop(1, '#155896')
  slab(-W, -L, W, L, g)
  slab(-W, -K, W, K, '#227f8c')
  for (let j = -16; j < 17; j++) {
    slab(-W, j * 0.4, W, j * 0.4 + 0.2, '#ffffff03')
  }
  let paint = '#def5ff'
  for (let x of [-W, W]) slab(x - 0.025, -L, x + 0.025, L, paint)
  for (let y of [-L, -K, K, L]) slab(-W, y - 0.025, W, y + 0.025, paint)
  for (let s of [-1, 1]) slab(-0.024, K * s, 0.024, L * s, paint)
  for (let s of [-1, 1]) {
    let [x, y, k] = proj([0, s * (L + 0.49)])
    c.save()
    c.translate(x, y)
    let [x2, y2] = proj([1, s * (L + 0.49)])
    c.rotate(Math.atan2(y2 - y, x2 - x) + (s === -1 ? pi : 0))
    c.scale(1, Math.max(0.25, se))
    c.font = 'italic 900 ' + clamp(k * 0.32, 8, 25) + 'px Arial'
    c.textAlign = 'center'
    c.fillStyle = '#ffffff66'
    c.fillText('PICKLEBALL REPLAY', 0, 0)
    c.restore()
  }
  if (heat) {
    c.save()
    c.globalCompositeOperation = 'lighter'
    let track = match.tracks[who],
      step = Math.max(1, Math.floor(track.length / 120))
    for (let j = 0; j < track.length; j += step) {
      let p = track[j]
      if (p[3] === 0) continue
      let [x, y, k] = proj(p.slice(1, 3)),
        r = k * 0.77,
        gr = c.createRadialGradient(x, y, 0, x, y, r)
      gr.addColorStop(0, '#ffc0343a')
      gr.addColorStop(1, '#ff9e2200')
      circle(x, y, r, gr)
    }
    c.restore()
  }
  let objects = [],
    labels = []
  hot = []
  c.lineCap = 'round'
  c.lineJoin = 'round'
  function net() {
    let p = W + 0.29
    line(
      [
        [-p, 0, 0],
        [p, 0, 0],
        [p, 0, 0.914],
        [0, 0, 0.864],
        [-p, 0, 0.914],
      ],
      '#06152599',
      0,
      true,
    )
    for (let j = -27; j <= 27; j++) {
      let x = (p * j) / 27
      line(
        [
          [x, 0, 0],
          [x, 0, 0.864 + 0.05 * Math.abs(j / 27)],
        ],
        '#162a38bb',
        0.7,
      )
    }
    for (let j = 0; j < 8; j++)
      line(
        [
          [-p, 0, j * 0.115],
          [0, 0, j * 0.108],
          [p, 0, j * 0.115],
        ],
        '#172936ba',
        0.7,
      )
    line(
      [
        [-p, 0, 0.914],
        [0, 0, 0.864],
        [p, 0, 0.914],
      ],
      '#f0fafc',
      Math.max(1.6, 0.064 * scale),
    )
    for (let x of [-p, p]) {
      patch([x, 0], 0.143, '#0d202c')
      line(
        [
          [x, 0],
          [x, 0, 0.99],
        ],
        '#0f1d2c',
        Math.max(3, 0.115 * scale),
      )
      line(
        [
          [x, 0, 0.88],
          [x, 0, 0.97],
        ],
        '#c2d9e9',
        Math.max(3, 0.117 * scale),
      )
    }
  }
  if (!near || (!boots && Math.abs(oy * ca) < D * 0.85 && Math.abs(oy) < 4.2))
    objects.push([raw([0, 0, 0])[3], net])
  tracks.forEach((p, i) => {
    if (!p || (near && boots && i !== who)) return
    let [x, y, q] = p,
      col = colors[i],
      sel = i === who,
      team = i < 2
    if (trails && !boots) {
      for (let j = 15; j > 0; j--) {
        let b = at(i, pos - j * 0.09),
          e = at(i, pos - j * 0.09 + 0.09)
        if (!b || !e || dist(b, e) > 0.9) continue
        c.globalAlpha = 0.8 * (1 - j / 16)
        line([b.slice(0, 2), e.slice(0, 2)], col, Math.max(1.6, scale * 0.062))
      }
      c.globalAlpha = 1
    }
    let rig = bodyRig(i, pos, match),
      [u, v, k, f] = proj(rig.head)
    if (near && !sel && (f > -0.4 || Math.abs(f) > 5 || Math.abs(u - w / 2) > w / 2 + k)) return
    if (fly && Math.abs(u - w / 2) > w / 2 + 1.55 * k) return
    let floor = (p) => [p[0] + 0.46 * p[2], p[1] + 0.34 * p[2], 0.009]
    {
      patch([x + 0.04, y + 0.05], 0.39, '#02173022', true, 1, 0.2)
      c.beginPath()
      let shadow = (a, b, r) => {
        let [x, y] = proj(floor(a)),
          [u, v] = proj(floor(b)),
          yaw = Math.atan2(v - y, u - x),
          rad = r * scale * 0.5
        c.moveTo(x + rad * Math.sin(yaw), y - rad * Math.cos(yaw))
        c.arc(u, v, rad, yaw - pi / 2, yaw + pi / 2)
        c.arc(x, y, rad, yaw + pi / 2, yaw + (3 * pi) / 2)
        c.closePath()
      }
      shadow(rig.hip, rig.shoulders, 0.35)
      shadow(rig.shoulders, rig.head, 0.195)
      for (let [a, b, c] of rig.arms) {
        shadow(a, b, 0.102)
        shadow(b, c, 0.083)
      }
      for (let [a, b, d] of rig.legs) {
        shadow(a, b, 0.14)
        shadow(b, d, 0.083)
      }
      c.fillStyle = '#0219324b'
      c.fill()
      for (let [a, b, d, toe, source] of rig.legs) {
        let foot = V(d, toe, 0.06)
        foot[2] = 0.003
        let right = cross3(Z3, toe),
          air = d[2] > 0.105
        const outline = (l, r) =>
          Array.from({ length: 41 }, (_, j) =>
            V(V(foot, right, l * cosine((TAU * j) / 40)), toe, r * sine((TAU * j) / 40)),
          )
        line(outline(0.073, 0.164), air ? '#02132f37' : '#02132f8f', 0, true)
        if (sel && boots) {
          c.save()
          if (air) c.setLineDash([4, 5])
          line(outline(0.083, 0.17), source ? '#cefa58' : air ? '#eaf7ffc9' : '#fff39a', 2.15)
          c.restore()
        }
      }
    }
    if (sel && !near && !fly) {
      // Highlight the selected athlete on the back side of the feet, away from the line.
      let side = -sign(i),
        x0 = x,
        y0 = y + 0.025 * side
      line(
        Array.from({ length: 25 }, (_, j) => [
          x0 + 0.56 * cosine((pi * j) / 24),
          y0 + side * 0.37 * sine((pi * j) / 24),
        ]),
        col,
        2,
      )
    }
    if (near && sel && boots) {
      let anchors = rig.legs.map((a) => proj([a[2][0], a[2][1], 0])),
        close = Math.abs(anchors[0][0] - anchors[1][0]) < 69
      rig.legs.forEach((a, j) => {
        let [x, y] = anchors[j]
        x = clamp(x, 33, w - 33)
        y = h - 62 - (close && j ? 23 : 0)
        c.font = 'bold 11px Arial'
        c.textAlign = 'center'
        c.fillStyle = '#112632'
        c.beginPath()
        c.roundRect(x - 30, y - 14, 60, 21, 5)
        c.fill()
        c.fillStyle = '#f4fcff'
        c.fillText(j ? 'ПРАВАЯ' : 'ЛЕВАЯ', x, y)
      })
    }
    objects.push([
      near && sel ? 90 : f,
      () => {
        c.save()
        if (q === 0) c.globalAlpha = 0.65
        renderBody(c, rig, proj, [sa * ce, ca * ce, se], w, h, dpr)
        c.restore()
        hot.push([...proj(rig.shoulders).slice(0, 2), i])
        if (!near && !fly) labels.push([u, v, i, q, Math.max(0.15 * k, 5)])
      },
    ])
  })
  let ball = boots ? null : ballAt(pos)
  if (near && ball && dist(eye, ball) > 2.4) ball = null
  if (!near)
    for (let q of match.ball) {
      let dt = pos - q[0]
      if (dt < 0 || dt > 0.38 || q[3] > 0.045) continue
      c.save()
      c.globalAlpha = 1 - dt / 0.38
      patch(q.slice(1, 3), 0.095 + dt * 0.72, '#efff7c', false, 2.4)
      c.restore()
    }
  if (ball) {
    let pad = [ball[0], ball[1], 0.009],
      k = proj(ball)[2]
    patch(pad, 0.069 + ball[2] * 0.017, '#04172d94')
    if (!near) {
      patch(pad, 0.112, '#f1ff97b3', false, 1.15)
      c.save()
      c.setLineDash([2, 4])
      line([pad, ball], '#f3ffbf94', 1.3)
      let next = match.ball.find((q) => q[0] > pos + 1e-5)
      if (next) {
        let path = [ball]
        for (let j = 1; j <= 28; j++) {
          let q = ballAt(mix(pos, next[0], j / 28))
          if (!q) break
          path.push(q)
        }
        if (path.length > 1) {
          c.setLineDash([4, 6])
          line(path, '#ffffffb5', fly ? 2 : 1.42)
          if (fly && next[3] < 0.05) patch(next.slice(1, 3), 0.15, '#ffffffbd', false, 1.5)
        }
      }
      c.restore()
    }
    let span = fly ? 0.425 : near ? 0.16 : 0.28
    c.save()
    for (let j = 26; j > 0; j--) {
      let b = ballAt(pos - (j * span) / 26),
        e = ballAt(pos - ((j - 1) * span) / 26)
      if (!b || !e) continue
      c.globalAlpha = 0.94 * (1 - j / 27) ** 0.73
      line([b, e], '#e4ff64', clamp(k * 0.032, 2.9, 5.3) * (1 - j / 33))
    }
    c.restore()
  }
  objects.sort((a, b) => a[0] - b[0]).forEach((o) => o[1]())
  if (ball) {
    let [x, y, k] = proj(ball)
    c.save()
    c.shadowColor = '#e3ff5b'
    c.shadowBlur = 10
    let r = clamp(k * 0.037, fly ? 5.4 : 3.65, 22),
      bg = c.createRadialGradient(x - r * 0.32, y - r * 0.45, r * 0.16, x, y, r)
    bg.addColorStop(0, '#feffb5')
    bg.addColorStop(0.5, '#efff36')
    bg.addColorStop(1, '#a2be0f')
    circle(x, y, r, bg)
    c.restore()
    if (r > 6)
      for (let j = 0; j < 5; j++)
        circle(x + r * 0.57 * cosine((j * TAU) / 5), y + r * 0.57 * sine((j * TAU) / 5), r * 0.112, '#829824')
  }
  if (match.example && pos >= 5.59 && !near) {
    let [x, y] = proj([-0.34, -6.57, 0.037])
    c.save()
    c.setLineDash([5, 4])
    patch([-0.34, -6.57], 0.57, '#fffde7e8', false, 1.6, 0.41)
    c.setLineDash([])
    let tx = clamp(x + (fly ? 0 : 29), 53, w - 53),
      ty = clamp(y + (y < h / 2 ? 39 : -39), 40, h - 53)
    c.beginPath()
    c.moveTo(x, y + (ty > y ? 9 : -9))
    c.lineTo(tx, ty)
    c.lineWidth = 1.35
    c.strokeStyle = '#fffde7ce'
    c.stroke()
    c.translate(tx, ty)
    c.fillStyle = '#0c192af2'
    c.beginPath()
    c.roundRect(-51, -12, 102, 24, 6)
    c.fill()
    c.fillStyle = match.call === 'IN' ? '#cefa58' : '#f3faff'
    c.font = 'bold 12px Arial'
    c.textAlign = 'center'
    c.fillText(match.call === '?' ? 'Спорно' : match.call + ' · вручную', 0, 4)
    c.restore()
  }
  let used = []
  for (let [px, py, i, q, r] of labels) {
    let sel = who === i,
      col = colors[i],
      txt = (q === 0 ? '≈ ' : '') + ids[i]
    c.font = 'bold ' + (w < 440 ? 11 : 13) + 'px Arial'
    let tw = c.measureText(txt).width + 17,
      gap = tw / 2 + r + 6,
      extra = r + 16
    let choices = [
      [px, py - extra],
      [px, py + extra + 6],
      [px - gap, py],
      [px + gap, py],
      [px - gap, py - extra],
      [px + gap, py - extra],
      [px, py - extra - 26],
      [px, py + extra + 32],
    ]
    let [u, v] = choices.find(
      ([u, v]) =>
        u > tw / 2 + 3 &&
        u < w - tw / 2 - 3 &&
        v > 13 &&
        v < h - 14 &&
        !labels.some(
          ([x, y, j, _, radius]) =>
            j !== i && Math.abs(x - u) < tw / 2 + radius + 1 && Math.abs(y - v) < radius + 11,
        ) &&
        !used.some((t) => Math.abs(u - t[0]) < (tw + t[2]) / 2 + 3 && Math.abs(v - t[1]) < 25),
    ) || [clamp(px, tw / 2 + 4, w - tw / 2 - 4), clamp(py - extra, 16, h - 16)]
    used.push([u, v, tw])
    hot.push([u, v, i, tw / 2])
    c.beginPath()
    c.roundRect(u - tw / 2, v - 11, tw, 23, 6)
    c.fillStyle = sel ? col : '#101b29ed'
    c.fill()
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillStyle = sel ? '#0b1a27' : col
    c.fillText(txt, u, v + 1)
  }
}
court.onpointerdown = (e) => {
  court.setPointerCapture(e.pointerId)
  fingers.set(e.pointerId, [e.clientX, e.clientY])
  dragging = fingers.size > 1
}
court.onpointermove = (e) => {
  let last = fingers.get(e.pointerId)
  if (!last) return
  let next = [e.clientX, e.clientY],
    dx = next[0] - last[0],
    dy = next[1] - last[1]
  if (!dragging && Math.hypot(dx, dy) < 3) return
  dragging = true
  if (fingers.size === 2) {
    let other = [...fingers.values()].find((p) => p !== last)
    zoom = clamp((zoom * dist(next, other)) / Math.max(2, dist(last, other)), 0.48, 3)
  } else {
    if (!['back', 'focus', 'feet', 'flight'].includes(camera)) camera = 'orbit'
    yaw -= dx * 0.009
    el = clamp(el + dy * 0.007, 0.135, pi / 2 - 0.001)
    camButtons()
  }
  fingers.set(e.pointerId, next)
  dirty = true
}
court.onpointerup = (e) => {
  if (!dragging) {
    let r = court.getBoundingClientRect(),
      h = hot.find(
        (p) => Math.abs(e.clientX - r.left - p[0]) < (p[3] || 18) && Math.abs(e.clientY - r.top - p[1]) < 18,
      )
    if (h) pick(h[2])
  }
  fingers.delete(e.pointerId)
}
court.onpointercancel = (e) => fingers.delete(e.pointerId)
court.onwheel = (e) => {
  e.preventDefault()
  zoom = clamp(zoom * Math.exp(-e.deltaY * 0.0015), 0.48, 3)
  dirty = true
}
new ResizeObserver(() => (dirty = true)).observe(court)
