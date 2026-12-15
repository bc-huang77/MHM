// Optional art source. Run from the repository root with node scripts/hunter.mjs.
// Drawing primitives and palette adapted from the original 06A study.
import { SHEET } from '../src/render/sheet.ts'
import { chromium } from 'playwright-core'
import { writeFileSync } from 'node:fs'
const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage()
  const data = await page.evaluate((atlas) => {
    const pi = Math.PI,
      tau = 2 * pi,
      { sin, cos, atan2, sqrt, hypot, max, min } = Math
    const polar = (a, rad, r) => [a[0] + r * cos(rad), a[1] + r * sin(rad)],
      offset = (a, x, y) => [a[0] + x, a[1] + y],
      ang = (a, b) => atan2(b[1] - a[1], b[0] - a[0])
    function joint(a, b, L, M, sign) {
      let r = hypot(b[0] - a[0], b[1] - a[1]) || 0.01,
        x = (L * L - M * M + r * r) / (2 * r),
        y = sqrt(max(0, L * L - x * x))
      return polar(a, ang(a, b) + sign * atan2(y, x), hypot(x, y))
    }
    let g,
      ink = '#0c0c22',
      ice = '#8ff8ff',
      gold = '#ffbf56',
      steel = '#7e9fb9',
      deep = '#1b2241',
      brown = '#83442f',
      white = '#fff6d8'
    function at(x, y, r, fun, sx = 1, sy = sx) {
      g.save()
      g.translate(x, y)
      g.rotate(r)
      g.scale(sx, sy)
      fun()
      g.restore()
    }
    function seg(a, b, f) {
      at(a[0], a[1], ang(a, b), () => f(hypot(b[0] - a[0], b[1] - a[1])))
    }
    function path(p, fill, stroke = null, w = 2) {
      let a = typeof p == 'string' ? new Path2D(p) : new Path2D('M' + p.join(' ') + 'Z')
      if (fill) {
        g.fillStyle = fill
        g.fill(a)
      }
      if (stroke) {
        g.lineWidth = w
        g.strokeStyle = stroke
        g.stroke(a)
      }
    }
    function shape(p, c, s = ink, w = 2) {
      path(p, c, s, w)
    }
    function line(p, c, w = 2) {
      path('M' + p.join(' '), null, c, w)
    }
    function oval(x, y, w, h, c, s = null, t = 2) {
      g.beginPath()
      g.ellipse(x, y, w, h, 0, 0, tau)
      g.fillStyle = c
      g.fill()
      if (s) {
        g.strokeStyle = s
        g.lineWidth = t
        g.stroke()
      }
    }
    function band(a, b, w, z, c, s = ink, edge = 2) {
      seg(a, b, (L) => {
        shape([0, -w, L, -z, L, z, 0, w], c, s, edge)
        oval(0, 0, w, w, c)
        oval(L, 0, z, z, c)
      })
    }
    function trail(points, widths, col, edge = null, w = 2) {
      let a = [],
        b = []
      points.forEach((p, i) => {
        let u = ang(points[max(i - 1, 0)], points[min(points.length - 1, i + 1)]) + pi / 2
        a.push(polar(p, u, widths[i]))
        b.unshift(polar(p, u, -widths[i]))
      })
      path([...a, ...b], col, edge, w)
    }
    function hLeg(a, b, rot, far) {
      const k = b[3] ?? joint(a, b, 28, 26, -1)
      k[1] = min(k[1], -9)
      let c = far ? '#2a2434' : '#524039',
        highlight = far ? '#514251' : '#ac8254'
      band(a, k, 7.4, 5.8, c, ink, 3)
      band(k, b, 5.4, 4.3, brown, ink, 3)
      seg(a, k, (L) => {
        path([1, -7, L - 4, -5, L - 9, -2, 6, -3], highlight)
        path([6, 5, L - 1, 5, L - 8, 0], deep)
        line([L * 0.8, -5, L * 0.68, 3], ink, 2)
      })
      seg(k, b, (L) => {
        shape([-5, -3, 1, -7, 8, -6, L - 2, -4, L, 3, 4, 5, -1, 4], far ? '#3e475c' : '#596b86')
        path([0, -6, 8, -4, L - 5, -3, 9, 0, 0, 0], far ? '#8693a1' : '#c0d9dd')
        line([0, -6, 6, -5], far ? steel : white, 2)
        line([L - 3, -4, L - 4, 4], far ? brown : gold, 2)
      })
      at(b[0], b[1], rot, () => {
        shape([-5, -3, 4, -3, 7, 0, 13, 3, 13, 6, -5, 6], far ? '#392939' : brown, ink, 2.6)
        line([2, -2, 7, 1, 11, 2], far ? '#6d5152' : '#d9a660', 1.8)
        line([-4, 5, 13, 5], ink, 2.6)
      })
    }
    function sword(a, theta) {
      const tip = polar(a, theta - Math.atan2(8, 53), hypot(53, 8))
      if (tip[0] <= a[0] || tip[1] >= a[1]) throw new Error('Sword silhouette must point up and forward')
      at(...a, theta, () => {
        shape([-9, -2, 10, -2, 10, 2, -9, 2], brown)
        oval(-9, 0, 2.3, 2.3, gold, ink, 1.1)
        shape([6, -5, 14, -4, 38, -4, 53, -8, 43, 1, 32, 5, 7, 5], '#cee9f5', ink, 2.4)
        path([8, -3, 44, -5, 32, -1, 11, 2], '#547195')
        path([8, 2, 32, 0, 50, -6, 40, 1, 30, 5, 8, 5], white)
        shape([10, -10, 11, -4, 9, 1, 12, 9, 7, 7, 4, 0, 6, -7], gold, ink, 1.7)
        oval(8, 0, 2, 2, ice)
      })
    }
    function shield(pt, tilt) {
      at(
        ...pt,
        tilt,
        () => {
          shape([-11, -11, -2, -16, 10, -12, 14, -4, 11, 10, 2, 16, -8, 12, -14, 4], steel, ink, 2.5)
          shape([-8, -10, -1, -13, 8, -10, 11, -3, 8, 8, 2, 13, -6, 10, -11, 3], deep, '#f4c070', 2)
          path([-8, -9, 5, -11, 9, -7, 0, 1, -10, 5], '#476988')
          path([-4, 0, 0, -8, 5, 0, 1, 9], gold)
          path([-2, 0, 1, -4, 3, 0, 0, 4], white)
          line([-11, -10, -1, -15, 8, -12], white, 2.5)
        },
        0.83,
        1,
      )
    }
    function hArm(a, b, near, bend) {
      let k = joint(a, b, 18, 18, bend)
      band(a, k, 5, 4, near ? '#643b32' : deep, ink, 2.6)
      band(k, b, 4.8, 3.6, near ? '#6f859b' : '#394966', ink, 3)
      seg(k, b, (L) => {
        path([0, -4, L - 2, -3, L - 3, -1, 1, 0], near ? white : steel)
        line([L - 4, -3, L - 4, 3], near ? gold : brown, 2)
      })
      oval(...b, 4.3, 4.4, '#673629', ink, 1.7)
    }
    function headHair(head, t, run, lean, kick) {
      const [x, y] = head
      for (let j = 0; j < 4; j++) {
        let pts = [],
          ws = []
        for (let i = 0; i <= 9; i++) {
          let u = i / 9
          pts.push([
            x - 5 - u * (17 + 7 * j + 27 * run + kick * 0.18),
            y -
              6 +
              u * (17 + j * 2 - 23 * run - 5 * lean) +
              sin(5 * u - t + j) * u * 8 +
              sin(u * 9 + j) * u * 2 -
              (u * 15 * kick) / 34,
          ])
          ws.push(6.1 * (1 - u * u) + 0.25)
        }
        trail(pts, ws, ink)
        if (j > 1)
          trail(
            pts.map(([a, b]) => [a, b - 1]),
            ws.map((w) => w * 0.53),
            j == 2 ? '#262449' : '#244059',
          )
      }
      at(x, y, lean * 0.13, () => {
        g.scale(0.88, 0.88)
        shape('M-7 -5 L5 -8 L10 -3 L10 0 L12 2 L10 3 L9 8 L3 9 L-3 6 L-7 4Z', '#ffbd88', ink, 2)
        path([-4, -4, 5, -5, 1, 1, 4, 8, -6, 7], '#c87454')
        line([5, -2, 10, -1], ink, 2.1)
        line([8, 0, 9, 0], ink, 1.7)
        shape(
          'M-6 6 Q-15 3 -11 -6 Q-9 -15 3 -12 L2 -14 Q11 -12 13 -6 L10 -7 L14 -2 L7 -6 L1 -2 L-2 6 L-2 0Z',
          ink,
        )
        path([-11, -6, -7, -10, 4, -12, 8, -9, 1, -10, -4, -6, 1, -7, -6, -3], '#305279')
        line([-9, -9, -3, -12, 3, -12], ice, 1.7)
        oval(-11, -5, 2.5, 3, gold)
      })
    }
    function scarf(x, y, t, run, action) {
      let pts = [],
        w = []
      for (let i = 0; i <= 18; i++) {
        let u = i / 18
        pts.push([
          x - u * (50 + 42 * run + 8 * action),
          y + u * (25 - 28 * run - 35 * action) + sin(u * 8 - t) * u * 7 - 8 * sin(u * 3),
        ])
        w.push(4.8 + 1.6 * sin(4 * u) - 1.4 * u)
      }
      for (let j of [1, 0]) {
        let p = pts.map(([x, y], i) => [x + (j ? i * 0.57 : 0), y + (j ? i * 0.37 : 0)])
        trail(p, w, j ? '#a0102a' : '#fa262c', ink, 1.5)
        if (!j) {
          line(
            p.slice(1, 17).map(([x, y]) => [x, y - 2]),
            '#ff7950',
            2,
          )
          line([...offset(p[14], 0, -2), ...offset(p[15], 0, 2)], '#ffd880', 1.7)
        }
      }
    }

    // Coordinates are relative to the foot contact. Each state has its own line
    // of action. The local forward direction is right. Keep the tip up and
    // ahead of the fist before the game mirrors or rotates the full pose.
    function drawFrame(index) {
      const f = index < 8 ? index / 8 : index < 20 ? (index - 8) / 12 : (index % 4) / 4
      const hanging = (index >= 44 && index < 48) || (index >= 88 && index < 96)
      let q = f * tau
      const wave = sin(q)
      // Idle: weight on a long rear leg, shoulder clear of cheek and shield.
      let body = [-2, -57 + wave],
        tilt = -0.055 + 0.025 * wave,
        hand = [15, 26 + wave],
        theta = -0.68 + 0.055 * cos(q),
        shieldAt = [28, 2 + wave]
      let back = [-23, -7, 0],
        front = [18, -7, 0],
        run = 0,
        force = -0.24,
        lift = -16,
        spineLength = 31
      if (index >= 8 && index < 20) {
        // One planted boot moves 17 × .7 px per drawing, matching the stride clock.
        // The last two drawings lift the trailing heel before the next foot lands.
        const feet = [
          [26, -7, -0.06, [20, -32]],
          [9, -7, 0, [23, -30]],
          [-8, -7, 0, [16, -33]],
          [-25, -10, 0.21, [1, -29]],
          [-46, -22, 0.94, [-17, -34]],
          [-50, -37, 1.33, [-19, -35]],
          [-39, -47, 1.32, [-10, -31]],
          [-23, -46, 1.2, [5, -34]],
          [-3, -42, 1.13, [20, -44]],
          [16, -39, 0.82, [29, -58]],
          [34, -33, 0.51, [33, -57]],
          [41, -20, -0.13, [30, -46]],
        ]
        const step = index - 8,
          beat = step % 6
        front = feet[step]
        back = feet[(step + 6) % 12]
        body = [0, [-54, -48, -51, -57, -61, -59][beat]]
        spineLength = [31, 28, 29, 32, 33, 32][beat]
        tilt = [0.35, 0.46, 0.44, 0.35, 0.29, 0.32][beat]
        const drive = cos(q - 0.32)
        hand = [10 - 15 * drive, 19 + 8 * drive + 4 * sin(q)]
        theta = -0.61 + 0.32 * drive + 0.13 * sin(q)
        shieldAt = [18 + 14 * drive, 6 - 7 * drive]
        run = 1.02
        force = -0.07 + 0.29 * sin(q * 2 - 1.38)
        lift = 16 * sin(q * 2 - 1.6)
      } else if (index === 20 || (index >= 52 && index < 56) || (index >= 72 && index < 76)) {
        // Contact, a short squash, then two different recoveries.
        const moving = index >= 72,
          j = index % 4
        const bend = index === 20 ? 0.32 : [0.5, 1, 0.59, 0.16][j]
        body = [-3, -57 + 21 * bend]
        spineLength = 31 - 5 * bend
        tilt = 0.04 + 0.58 * bend
        hand = [18, 23 - 9 * bend]
        theta = -0.76 + 0.44 * bend
        shieldAt = [28, 7 - 13 * bend]
        front = [18 + 6 * bend, -7, 0]
        back = [-18 - 12 * bend, -7, 0]
        if (moving) {
          body[0] = 0
          tilt += 0.12
          front = [
            [23, -7, 0],
            [15, -7, 0],
            [5, -7, 0],
            [-5, -7, 0],
          ][j]
          back = [
            [-28, -17, 0.74],
            [-34, -22, 0.97],
            [-37, -31, 1.1],
            [-28, -42, 1.17],
          ][j]
        }
        run = moving ? 1 : 0.48
        force = 0.8 * bend
        lift = 35 * bend
      } else if ((index >= 21 && index <= 27) || (index >= 56 && index <= 62)) {
        // A running leap opens along the direction of travel. A standing
        // jump rises through the spine and keeps its feet below the pelvis.
        const vertical = index >= 56,
          j = vertical ? index - 56 : index - 21
        const [hip, lean, rear, lead, wind, spine = 31] = (
          vertical
            ? [
                [-58, -0.06, [-14, -14, 0.6, [-4, -34]], [15, -25, 0.78, [25, -49]], -0.55, 33],
                [-62, -0.12, [-13, -16, 0.93, [-5, -36]], [12, -40, 1.21, [24, -64]], -1, 36],
                [-60, -0.08, [-15, -19, 1, [-5, -32]], [7, -45, 1.28, [24, -65]], -1.14, 35],
                [-54, 0.06, [-20, -28, 1.07, [-1, -29]], [4, -44, 1.2, [26, -59]], -0.55, 31],
                [-53, 0.16, [-25, -35, 1.19, [0, -29]], [13, -32, 0.73, [28, -52]], 0.12, 29],
                [-56, 0.08, [-23, -30, 1.09, [-1, -30]], [17, -16, 0.32, [21, -41]], 0.46, 31],
                [-60, -0.05, [-16, -20, 0.84], [11, -10, 0.19], 0.73, 33],
              ]
            : [
                [-55, 0.46, [-34, -15, 0.68, [-10, -32]], [5, -33, 1.14, [25, -54]], -0.25, 30],
                [-62, 0.28, [-39, -17, 0.85, [-14, -35]], [12, -42, 1.19, [26, -65]], -0.81, 35],
                [-61, 0.34, [-48, -25, 1.1, [-15, -32]], [22, -41, 1.04, [32, -66]], -0.92, 36],
                [-56, 0.51, [-54, -33, 1.26, [-21, -31]], [46, -34, 0.61, [38, -55]], -0.46, 34],
                [-53, 0.42, [-47, -39, 1.32, [-14, -30]], [40, -22, 0.32, [34, -47]], 0.09, 31],
                [-54, 0.26, [-36, -39, 1.2, [-5, -28]], [27, -12, 0.04, [26, -40]], 0.59, 30],
                [-57, 0.1, [-25, -30, 1.04, [1, -31]], [20, -8, -0.06, [16, -33]], 0.82, 32],
              ]
        )[j]
        body = [0, hip]
        tilt = lean
        spineLength = spine
        back = rear
        front = lead
        force = wind
        lift = wind * 49
        run = vertical ? 0.03 : 0.95
        q = j * 0.73
        hand = vertical ? [20, 19 + 6 * cos(j * 0.8)] : [21 + 4 * sin(j * 0.7), 16 + j * 1.5]
        theta = vertical ? -0.99 + 0.074 * j : -0.91 + j * 0.087
        shieldAt = vertical
          ? [26 - 41 * sin(j * 0.52), 9 + 9 * sin(j * 0.56)]
          : [27 - 52 * sin((pi * j) / 6), -6 + 14 * sin((pi * j) / 6)]
      } else if (index >= 28 && index < 32) {
        // Both soles meet the wall; the pelvis hangs away from the hands.
        body = [-12, -53 + wave]
        tilt = 0.12
        hand = [21, 23]
        theta = -1.34
        shieldAt = [18, 1]
        back = [15, -12, -1.21]
        front = [15, -40, -1.28]
        force = 0.14
        lift = 24
        run = 0.36
      } else if (index >= 32 && index < 36) {
        body = [0, -10]
        tilt = -1.1
        hand = [24, 10]
        theta = -0.2
        shieldAt = [34, 1]
        front = [53, -7, -0.06]
        back = [15, -8, 0]
        run = 0.58
        force = 0.09
        lift = -12
      } else if (index >= 36 && index < 40) {
        const j = index - 36
        body = [-12, -24]
        tilt = [1.61, 1.96, 2.05, 1.54][j]
        hand = [-15, 16]
        shieldAt = [9, 10]
        front = [-12, -10, 0]
        back = [7, -13, 0]
        run = 0
      } else if (index >= 80 && index < 88) {
        // The flat tunnel slide stays very low. As the roof clears, lift the
        // chest and balance behind a straight front leg, heel on the incline.
        const j = index - 80
        q = j < 3 ? j * 0.9 : 2.5 + ((j - 3) * tau) / 5
        body = [-5, [-12, -16, -19, -17, -16, -16, -17, -18][j]]
        tilt = [-1.06, -0.84, -0.54, -0.63, -0.7, -0.75, -0.72, -0.66][j]
        spineLength = [28, 30, 33, 32, 30, 29, 30, 31][j]
        hand = [25, 10 + (j % 3)]
        theta = [-0.26, -0.34, -0.47, -0.45, -0.38, -0.3, -0.34, -0.42][j]
        shieldAt = [-19, 2]
        front = [49, -8, -0.19, [23, -15]]
        back = [6, -7, 0, [21, -34]]
        run = 0.68
        force = 0.4 + 0.26 * sin(q)
        lift = 14 * cos(q)
      } else if (atlas.dashHands[index]) {
        // Cast, take the load through the shoulder, extend, then gather.
        const rising = index >= 98
        const j = rising ? index - 98 : [40, 96, 41, 42, 97, 43].indexOf(index)
        q = j * 0.66
        body = rising
          ? [
              [-3, -48],
              [-4, -53],
              [-5, -59],
              [-6, -62],
              [-6, -58],
              [-4, -54],
            ][j]
          : [
              [-10, -45],
              [-14, -42],
              [-15, -41],
              [-14, -42],
              [-12, -41],
              [-8, -44],
            ][j]
        tilt = (rising ? [0.31, 0.15, 0.02, -0.05, 0.02, 0.16] : [0.6, 0.96, 1.26, 1.44, 1.29, 0.86])[j]
        spineLength = [27, 30, 35, 37, 34, 30][j]
        hand = rising
          ? [19, 23]
          : [
              [15, 22],
              [12, 25],
              [7, 27],
              [2, 27],
              [8, 25],
              [18, 20],
            ][j]
        theta = (
          rising ? [-0.66, -0.78, -0.89, -1, -0.9, -0.74] : [-0.45, -0.29, -0.19, -0.11, -0.17, -0.36]
        )[j]
        front = (
          rising
            ? [
                [4, -26, 1.11, [24, -49]],
                [9, -33, 1.15, [24, -55]],
                [7, -40, 1.2, [21, -63]],
                [3, -36, 1.26, [18, -59]],
                [6, -31, 1.18, [22, -53]],
                [14, -27, 0.91, [25, -51]],
              ]
            : [
                [-9, -23, 1.03, [12, -38]],
                [-22, -22, 1.19, [2, -28]],
                [-43, -21, 1.31, [-15, -21]],
                [-58, -22, 1.38, [-31, -20]],
                [-39, -24, 1.23, [-11, -20]],
                [-8, -26, 1.02, [13, -34]],
              ]
        )[j]
        back = (
          rising
            ? [
                [-31, -19, 0.93],
                [-25, -13, 0.88],
                [-18, -14, 1.09, [-7, -35]],
                [-14, -13, 1.19, [-9, -36]],
                [-19, -15, 1.13],
                [-25, -20, 1.07],
              ]
            : [
                [-39, -15, 0.71],
                [-55, -20, 1.03],
                [-71, -33, 1.28, [-43, -34]],
                [-79, -45, 1.52, [-46, -38]],
                [-70, -40, 1.43, [-42, -33]],
                [-52, -27, 1.29, [-22, -25]],
              ]
        )[j]
        run = rising ? 0.18 : 1.14
        force = rising
          ? [-0.23, -0.62, -1.12, -1.58, -1.39, -0.92][j]
          : [-0.42, -0.3, -0.08, 0.16, 0.24, 0.15][j]
        lift = force * 56
      } else if (hanging) {
        // The glove is stationary in atlas space. The pelvis overshoots on
        // contact, then the two legs pass under it at different times.
        const catchBeat = index >= 88 && index < 92
        const j = catchBeat ? index - 88 : index >= 92 ? index - 88 : index - 44
        q = catchBeat ? j * 0.6 - 2.4 : (j * tau) / 8
        const swing = sin(q),
          drag = sin(q - 0.75)
        if (catchBeat) {
          body = [
            [-13, -59],
            [-7, -63],
            [5, -67],
            [3, -63],
          ][j]
          tilt = [0.4, 0.23, -0.12, -0.1][j]
          spineLength = [33, 36, 34, 31][j]
          back = [
            [-53, -31, 1.25],
            [-44, -24, 1.17],
            [-20, -15, 0.93],
            [-11, -15, 0.83],
          ][j]
          front = [
            [-7, -34, 1.23],
            [13, -33, 0.89],
            [38, -34, 0.42],
            [30, -28, 0.52],
          ][j]
          run = [0.89, 0.65, 0.4, 0.27][j]
          force = [-0.04, -0.51, -0.87, -0.71][j]
        } else {
          body = [-1 - 7 * swing, -61 - 2 * swing * swing]
          tilt = 0.035 + 0.16 * swing
          spineLength = 31 + 1.2 * cos(q)
          back = [-17 - 13 * drag, -16 - 6 * drag * drag, 0.89 + 0.2 * drag, [-2 - 10 * swing, -35]]
          front = [13 - 15 * drag, -30 - 8 * swing, 0.78 + 0.39 * drag, [25 - 7 * swing, -54 - 6 * swing]]
          run = 0.18 + 0.09 * cos(q)
          force = -0.72 + 0.15 * sin(q - 0.8)
        }
        lift = force * 49
        hand = [19, 22 + 2 * cos(q)]
        theta = -0.69 + 0.12 * sin(q - 0.5)
      } else if (index >= 48 && index < 52) {
        const drive = [-1, -0.42, 0.46, 1][index % 4]
        body = [-4 - 10 * drive, -59 + 2 * wave]
        tilt = 0.1 + drive * 0.32
        hand = [19, 22 - 7 * drive]
        theta = -0.63 + 0.17 * drive
        back = [-16 - 18 * drive, -14 - 4 * drive, 0.57]
        front = [16 + 18 * drive, -32 + 16 * drive, 0.53]
        force = -0.5
        lift = -34
        run = 0.25
      } else if (index === 63) {
        body = [-1, -60]
        tilt = 0.09
        hand = [14, 26]
        theta = -1.08
        shieldAt = [29, -5]
        back = [-14, -18, 0.8]
        front = [9, -12, 0.52]
        run = 0.26
        force = 1.27
        lift = 86
      } else if (index >= 64 && index < 72) {
        const j = index % 4,
          kick = index < 68
        // A diagonal push away from the wall versus a vertical spring.
        body = [0, (kick ? [-40, -50, -55, -58] : [-41, -58, -62, -59])[j]]
        tilt = (kick ? [0.53, 0.51, 0.32, 0.17] : [0.41, -0.16, -0.21, -0.11])[j]
        back = (
          kick
            ? [
                [-21, -18, 0.68],
                [-45, -23, 0.91],
                [-50, -31, 1.1],
                [-48, -33, 1.13],
              ]
            : [
                [-10, -7, 0],
                [-13, -11, 0.34],
                [-18, -15, 0.55],
                [-31, -20, 0.78],
              ]
        )[j]
        front = [
          [11, -13, 0.24],
          [13, -34, 0.93],
          [22, -43, 0.8],
          [27, -37, 0.66],
        ][j]
        hand = [19, 16]
        theta = kick ? -0.47 : -0.92
        shieldAt = [25, -12]
        run = kick ? 1 : 0.57
        force = [0.32, -0.36, -0.93, -0.67][j]
        lift = force * 48
      } else if (index >= 104) {
        // Release the wrist before the legs catch up. The first three
        // drawings bridge a dash into free flight, the next three spring
        // off the slope, and the final two push away from a hanging line.
        const j = index - 104
        const [hip, lean, len, rear, lead, reach, wind] = [
          [-48, 0.74, 31, [-49, -29, 1.17, [-19, -25]], [10, -31, 1.13, [22, -43]], [28, -4], -0.06],
          [-53, 0.56, 32, [-50, -31, 1.23, [-17, -26]], [30, -33, 0.76, [31, -51]], [6, 12], -0.29],
          [-58, 0.11, 33, [-26, -21, 1.04], [10, -36, 1.18], [25, -9], -0.96],
          [-33, 0.01, 26, [-19, -13, 0.57, [5, -16]], [34, -12, 0.11, [26, -41]], [-22, 6], 0.25],
          [-44, 0.53, 29, [-32, -14, 0.64, [-6, -21]], [23, -30, 0.57, [30, -47]], [-22, 6], -0.04],
          [-56, 0.48, 34, [-44, -17, 0.89, [-17, -31]], [13, -42, 1.13, [28, -59]], [-22, 6], -0.62],
          [-54, -0.14, 27, [-21, -23, 0.96], [22, -33, 0.64], [30, -12], -0.39],
          [-60, 0.25, 34, [-30, -16, 0.95], [8, -40, 1.09], [22, 5], -0.83],
        ][j]
        body = [0, hip]
        tilt = lean
        spineLength = len
        back = rear
        front = lead
        shieldAt = reach
        hand = [21, 18]
        theta = -0.66
        force = wind
        lift = wind * 48
        run = [1.1, 1, 0.39, 0.7, 0.87, 1, 0.29, 0.75][j]
        q = j * 0.6
      } else if (index >= 76) {
        const j = index - 76
        body = [-3, [-50, -46, -48, -54][j]]
        tilt = [-0.38, -0.23, 0.1, 0.32][j]
        back = [-24, -7, 0]
        front = [29 - j * 3, -7, -0.06]
        hand = [20, 17]
        theta = -0.86 + j * 0.09
        shieldAt = [25, 2]
        run = 0.36
        force = 0.3
        lift = 17
      }
      const low = index >= 32 && index < 40
      let shoulder = polar(body, -pi / 2 + tilt, low ? 28 : spineLength),
        head = offset(shoulder, 3 + tilt * 6, -16 + 4 * tilt),
        grip = offset(shoulder, ...hand),
        sp = atlas.dashHands[index]
          ? atlas.dashHands[index].map((v) => v / 0.7)
          : hanging
            ? [atlas.hangX / 0.7, -atlas.hangY / 0.7]
            : index >= 48 && index < 52
              ? [atlas.tetherX / 0.7, -atlas.tetherY / 0.7]
              : offset(shoulder, ...shieldAt)
      hLeg(body, back, back[2], true)
      hArm(offset(shoulder, 4, 0), sp, false, 1)
      if (hanging || atlas.dashHands[index]) {
        // Foreshorten the buckler along the forearm, leaving the glove visible.
        const angle = ang(sp, shoulder)
        const centre = polar(sp, angle, 12)
        at(...centre, angle - pi / 2, () => shield([0, 0], 0), 0.64, 0.77)
      } else shield(sp, 0.18 + tilt * 0.23)
      let cn = offset(shoulder, 0, -5)
      band(shoulder, head, 5, 4, brown)
      headHair(head, q, run, tilt, lift)
      if (index < 32 || (index >= 40 && (index < 80 || index >= 88)))
        at(...shoulder, tilt, () => {
          shape([-6, -4, -19, 12, -32 - 7 * run, 21, -16, 20, -9, 25, 3, 9], '#935529')
          path([-9, 0, -29, 19, -18, 16, -5, 13], gold)
        })
      hLeg(offset(body, -2, 0), front, front[2], false)
      at(...body, tilt, () => {
        g.scale(low ? 1 : Math.sqrt(31 / spineLength), low ? 1 : 1.1 * (spineLength / 31))
        shape('M-10 3 L-9 -17 L-14 -26 L-6 -33 L7 -32 L15 -19 L10 -14 L7 3Z', '#475672', ink, 2.7)
        path([-8, -28, 6, -32, 14, -20, 4, -16, -4, -19], '#91afc8')
        path([5, -29, 14, -20, 6, -21], white)
        for (let j = 0; j < 3; j++)
          line([-8, -5 - j * 4, 1, -3 - j * 4, 9, -5 - j * 4], j == 1 ? steel : deep, 2.3)
        line([-10, -1, 9, 0], ink, 6)
        line([-9, -2, 9, 0], brown, 3)
        if (!low && (index < 80 || index >= 88)) {
          shape([-16, -4, -3, -5, -4, 7, -18, 9], brown)
          line([-15, -2, -4, -3], gold, 1.4)
        }
        oval(3, 2, 3.4, 3.4, gold, ink, 1.2)
      })
      scarf(...cn, q, run, force)
      at(...cn, tilt, () => {
        shape([-11, -5, 5, -2, 12, -5, 10, 3, 3, 7, -10, 3], '#ec2128', ink, 1.6)
        line([-9, -4, 4, 0, 10, -2], '#ff9653', 2)
      })
      if (index < 36 || index >= 40) sword(grip, theta)
      hArm(offset(shoulder, -6, 0), grip, true, 1)
      at(shoulder[0] - 6, shoulder[1], tilt, () => {
        shape([-9, 5, -8, -3, -3, -7, 4, -5, 8, 1, 4, 8, -5, 9], steel)
        path([-8, 3, -1, 2, 6, 0, 5, 6, -7, 8], '#344569')
        line([-8, 0, -4, -5, 4, -5], ice, 2)
        oval(0, 4, 1.6, 1.6, gold)
      })
    }

    const pal = [
      '0d0d20',
      '1b1931',
      '272a42',
      '334863',
      '315865',
      '19766d',
      '3c9985',
      '8bd7ab',
      '355b80',
      '557994',
      '8eb1bc',
      'd5e7da',
      '613142',
      '873e2b',
      'ad5037',
      'dc7634',
      'fdb747',
      'f5dc8c',
      'fff7df',
      'ffe7ac',
      'af1230',
      'ef2824',
      'ff7350',
      '68e9e6',
      '956957',
      '6c524c',
      '352736',
      'f9b381',
      '4d3944',
      'a96c3d',
      '6d8388',
      'fff8cd',
    ].map((v) => v.match(/../g).map((x) => parseInt(x, 16)))
    let lut = new Map()
    function grade(c) {
      let ctx = c.getContext('2d', { willReadFrequently: true }),
        data = ctx.getImageData(0, 0, c.width, c.height),
        d = data.data,
        w = c.width
      let al = new Uint8Array(d.length / 4)
      for (let i = 0; i < d.length; i += 4) al[i / 4] = d[i + 3]
      for (let i = 0; i < d.length; i += 4) {
        let a = al[i / 4],
          j = i / 4
        if (a < 105) {
          d[i + 3] = 0
          continue
        }
        let k = (d[i] >> 3) * 1024 + (d[i + 1] >> 3) * 32 + (d[i + 2] >> 3)
        {
          if (!lut.has(k)) {
            let v = 1e10,
              b = 0
            pal.forEach((c, t) => {
              let s =
                ((d[i] & 248) + 4 - c[0]) ** 2 +
                1.2 * ((d[i + 1] & 248) + 4 - c[1]) ** 2 +
                ((d[i + 2] & 248) + 4 - c[2]) ** 2
              if (s < v) {
                v = s
                b = t
              }
            })
            lut.set(k, b)
          }
          let color = pal[lut.get(k)]
          d[i] = color[0]
          d[i + 1] = color[1]
          d[i + 2] = color[2]
        }
        if (al[j - w] < 85 && a > 128 && d[i] < 100) {
          d[i] = 89
          d[i + 1] = 178
          d[i + 2] = 212
        }
        d[i + 3] = 255
      }
      ctx.putImageData(data, 0, 0)
    }

    const sheet = document.createElement('canvas')
    sheet.width = atlas.columns * atlas.width
    sheet.height = atlas.rows * atlas.height
    g = sheet.getContext('2d', { willReadFrequently: true })
    g.lineJoin = 'round'
    for (let i = 0; i < atlas.columns * atlas.rows; i++) {
      g.save()
      g.translate(
        (i % atlas.columns) * atlas.width + atlas.footX,
        Math.floor(i / atlas.columns) * atlas.height + atlas.footY,
      )
      g.scale(0.7, 0.7)
      drawFrame(i)
      g.restore()
    }
    grade(sheet)
    // One empty pixel round each cell catches clipping and inter-frame bleed.
    const pixels = g.getImageData(0, 0, sheet.width, sheet.height).data
    for (let y = 0; y < sheet.height; y++)
      for (let x = 0; x < sheet.width; x++) {
        const u = x % atlas.width,
          v = y % atlas.height
        if (u && v && u !== atlas.width - 1 && v !== atlas.height - 1) continue
        if (pixels[4 * (y * sheet.width + x) + 3]) throw Error('Atlas edge occupied at ' + x + ', ' + y)
      }
    return sheet.toDataURL()
  }, SHEET)
  writeFileSync('public/assets/hunter/poses.png', Buffer.from(data.split(',')[1], 'base64'))
} finally {
  await browser.close()
}
