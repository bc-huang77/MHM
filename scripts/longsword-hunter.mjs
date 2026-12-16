// Optional art source. Run from the repository root with:
//   node scripts/longsword-hunter.mjs
// Generates:
//   public/assets/hunter/ls-strikes.webp (8x8 grid, 224x176 cells, foot anchor 96,152)
//   public/assets/hunter/ls-poses.png    (8x14 grid, 160x136 cells, foot anchor 84,116)
//   src/combat/ls-blade-points.ts        (64 logical-pixel blade [gripX, gripY, tipX, tipY, theta] entries)
// Optional: --preview <path> writes an annotated contact sheet for visual QA.
import { chromium } from 'playwright-core'
import { readFileSync, writeFileSync } from 'node:fs'
import { transformSync } from 'esbuild'

async function loadSheet() {
  try {
    return (await import('../src/render/sheet.ts')).SHEET
  } catch {
    const src = readFileSync(new URL('../src/render/sheet.ts', import.meta.url), 'utf8')
    const { code } = transformSync(src, { loader: 'ts', format: 'esm' })
    return (await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))).SHEET
  }
}
const SHEET = await loadSheet()

const LS_STRIKES = {
  columns: 8,
  rows: 8,
  width: 224,
  height: 176,
  footX: 96,
  footY: 152,
}

const previewIdx = process.argv.indexOf('--preview')
const previewPath = previewIdx !== -1 ? process.argv[previewIdx + 1] : null

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)

try {
  const page = await browser.newPage()
  const result = await page.evaluate(
    ({ posesAtlas, strikesAtlas, makePreview }) => {
      const pi = Math.PI,
        tau = 2 * pi,
        { sin, cos, atan2, sqrt, hypot, max, min, abs } = Math

      const polar = (a, rad, r) => [a[0] + r * cos(rad), a[1] + r * sin(rad)]
      const offset = (a, x, y) => [a[0] + x, a[1] + y]
      const ang = (a, b) => atan2(b[1] - a[1], b[0] - a[0])

      function joint(a, b, L, M, sign) {
        const dx = b[0] - a[0],
          dy = b[1] - a[1]
        const r = hypot(dx, dy) || 0.01
        if (r >= L + M - 0.15) {
          const u = L / (L + M)
          return [a[0] + dx * u, a[1] + dy * u]
        }
        if (r <= abs(L - M) + 0.15) {
          return polar(a, ang(a, b) + sign * 1.4, L)
        }
        const x = (L * L - M * M + r * r) / (2 * r)
        const y = sqrt(max(0, L * L - x * x))
        return polar(a, ang(a, b) + sign * atan2(y, x), hypot(x, y))
      }

      let g
      const ink = '#0c0c22',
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
        const a = typeof p == 'string' ? new Path2D(p) : new Path2D('M' + p.join(' ') + 'Z')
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
        const a = [],
          b = []
        points.forEach((p, i) => {
          const u = ang(points[max(i - 1, 0)], points[min(points.length - 1, i + 1)]) + pi / 2
          a.push(polar(p, u, widths[i]))
          b.unshift(polar(p, u, -widths[i]))
        })
        path([...a, ...b], col, edge, w)
      }

      // --- 06A Anatomy Primitives (shared with scripts/hunter.mjs) ---
      function hLeg(a, b, rot, far, clampKnee = true) {
        const k = b[3] ? [...b[3]] : joint(a, b, 28, 26, -1)
        if (clampKnee) k[1] = min(k[1], -8)
        const c = far ? '#2a2434' : '#524039',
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

      function hArm(a, b, near, bend) {
        const k = joint(a, b, 18, 18, bend)
        band(a, k, 5, 4, near ? '#643b32' : deep, ink, 2.6)
        band(k, b, 4.8, 3.6, near ? '#6f859b' : '#394966', ink, 3)
        seg(k, b, (L) => {
          path([0, -4, L - 2, -3, L - 3, -1, 1, 0], near ? white : steel)
          line([L - 4, -3, L - 4, 3], near ? gold : brown, 2)
        })
        oval(...b, 4.3, 4.4, '#673629', ink, 1.7)
      }

      // --- Long Sword: Curved Tachi (太刀) & Hip Scabbard (鞘) ---
      // Local blade coords: grip (right hand) at (0,0), pommel (left hand) at (-14,0),
      // kashira cap at (-20,0), tsuba guard at (+6,0), curved steel blade (+6..+len).
      // edgeFlip = +1: dark spine on -y (concave), gleaming convex edge on +y, tip curves to (len, -sori).
      // edgeFlip = -1: mirrored across blade axis for upward scoops / rising cuts.
      function tachiPoints(grip, theta, len = 96, edgeFlip = 1) {
        const sori = 6.8 * (len / 96)
        const base = polar(grip, theta, 7)
        const lx = len,
          ly = -sori * edgeFlip
        const tip = [
          grip[0] + lx * cos(theta) - ly * sin(theta),
          grip[1] + lx * sin(theta) + ly * cos(theta),
        ]
        return { base, tip }
      }

      function drawTachi(grip, theta, len = 96, edgeFlip = 1) {
        const sori = 6.8 * (len / 96)
        const bladeLen = len - 6
        const x1 = 6 + bladeLen * 0.28,
          x2 = 6 + bladeLen * 0.6,
          x3 = 6 + bladeLen * 0.84,
          x4 = len
        const c1 = -sori * 0.08,
          c2 = -sori * 0.36,
          c3 = -sori * 0.72,
          c4 = -sori

        at(
          grip[0],
          grip[1],
          theta,
          () => {
            // Long wrapped tsuka hilt (-20 .. +5)
            shape([-20, -2.5, 5, -2.5, 5, 2.5, -20, 2.5], '#352736', ink, 2.1)
            // Crimson diamond tsuka-ito wrapping echoes 06A scarf
            for (let hx = -17; hx <= 1; hx += 4.5) {
              path([hx, -2.1, hx + 2.2, 0, hx, 2.1, hx - 1.5, 0], '#a0102a')
            }
            line([-18, -1.6, 3, -1.6], '#8eb1bc', 1.0)
            // Gold kashira pommel & fuchi collar
            oval(-20.2, 0, 2.6, 2.8, gold, ink, 1.3)
            shape([2.5, -2.9, 5.5, -2.9, 5.5, 2.9, 2.5, 2.9], gold, ink, 1.1)

            // Curved tachi blade: concave spine (-y) & gleaming convex cutting edge (+y)
            shape(
              [
                6,
                -2.6,
                x1,
                c1 - 2.4,
                x2,
                c2 - 2.2,
                x3,
                c3 - 1.8,
                x4,
                c4,
                x3 + 3,
                c3 + 2.3,
                x2,
                c2 + 3.0,
                x1,
                c1 + 3.2,
                6,
                3.2,
              ],
              '#cee9f5',
              ink,
              2.2,
            )
            // Dark steel spine (mune / shinogi-ji)
            path(
              [
                7,
                -2.1,
                x1,
                c1 - 2.0,
                x2,
                c2 - 1.8,
                x3,
                c3 - 1.4,
                x4 - 3,
                c4 - 0.2,
                x3,
                c3 + 0.1,
                x2,
                c2 + 0.2,
                x1,
                c1 + 0.3,
                7,
                0.2,
              ],
              '#334863',
            )
            // Mid metallic facet
            path(
              [
                7,
                -0.2,
                x1,
                c1 + 0.1,
                x2,
                c2 + 0.2,
                x3,
                c3 + 0.2,
                x4 - 2,
                c4 + 0.1,
                x3,
                c3 + 1.1,
                x2,
                c2 + 1.4,
                x1,
                c1 + 1.4,
                7,
                1.3,
              ],
              '#8eb1bc',
            )
            // Bright razor cutting edge (ha) + kissaki tip sheen
            path(
              [
                7,
                1.2,
                x1,
                c1 + 1.4,
                x2,
                c2 + 1.3,
                x3,
                c3 + 1.0,
                x4 - 0.5,
                c4 + 0.2,
                x3 + 2.5,
                c3 + 2.1,
                x2,
                c2 + 2.8,
                x1,
                c1 + 3.0,
                7,
                3.0,
              ],
              white,
            )
            line([x2, c2 + 2.2, x3 + 2, c3 + 1.6, x4 - 1, c4 + 0.1], ice, 1.3)

            // Ornate tsuba handguard
            shape([4.8, -7.2, 7.6, -6.2, 8.2, 0, 7.6, 6.2, 4.8, 7.2, 3.8, 0], gold, ink, 1.6)
            path([5.4, -4.5, 7.0, 0, 5.4, 4.5, 4.8, 0], deep)
            oval(6.1, 0, 1.4, 1.8, ice)
          },
          1,
          edgeFlip,
        )
      }

      // Hip scabbard (saya): anchored at left waist behind torso, curving gracefully back-down
      function drawScabbard(body, tilt, angle = 2.68, len = 62) {
        const anchor = offset(body, -7 * cos(tilt) - 4 * sin(tilt), -5 * cos(tilt) + 3 * sin(tilt))
        at(anchor[0], anchor[1], angle, () => {
          shape(
            [-2, -2.8, len * 0.45, -3.4, len, -5.6, len + 2, -2.0, len * 0.45, 1.6, -2, 2.6],
            '#1b2241',
            ink,
            2.1,
          )
          // Cold cyan edge highlight on scabbard ridge
          line([2, -2.1, len * 0.48, -2.8, len - 3, -4.8], '#557994', 1.4)
          // Gold koiguchi mouth & kojiri end-cap
          shape([-2, -3.1, 3, -3.1, 3, 2.9, -2, 2.9], gold, ink, 1.2)
          shape([len - 5, -5.3, len + 1.5, -5.5, len + 2.2, -1.9, len - 4.5, -1.5], gold, ink, 1.1)
          // Crimson sageo cord wrap near upper third
          shape([11, -3.4, 19, -3.6, 19, 2.2, 11, 2.3], '#a0102a', ink, 1.1)
          line([13, -2.5, 17, -2.6], '#ef2824', 1.3)
        })
      }

      // Upgraded headHair with optional whipVec [vx, vy] for dynamic combat momentum (e.g. backward fade slash)
      function headHair(head, t, run, lean, kick, whip = null) {
        const [x, y] = head
        for (let j = 0; j < 4; j++) {
          const pts = [],
            ws = []
          for (let i = 0; i <= 9; i++) {
            const u = i / 9
            if (whip) {
              const [wx, wy] = whip
              const lenScale = 0.72 + j * 0.14
              pts.push([
                x - 4 + u * wx * lenScale + sin(u * 6 - t + j) * u * 4,
                y - 5 + u * (wy * lenScale + j * 2.5) + cos(u * 5 - t + j) * u * 5,
              ])
            } else {
              pts.push([
                x - 5 - u * (17 + 7 * j + 27 * run + kick * 0.18),
                y -
                  6 +
                  u * (17 + j * 2 - 23 * run - 5 * lean) +
                  sin(5 * u - t + j) * u * 8 +
                  sin(u * 9 + j) * u * 2 -
                  (u * 15 * kick) / 34,
              ])
            }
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

      // Upgraded scarf with optional whip [dx, dy, curl] for high-tension combat motion
      // (whips FORWARD during backward fade slash, UP during plunge, STRAIGHT BACK on lunge)
      function scarf(x, y, t, run, action, whip = null) {
        const pts = [],
          w = []
        for (let i = 0; i <= 18; i++) {
          const u = i / 18
          if (whip) {
            const [wx, wy, curl = 1] = whip
            const dir = wx >= 0 ? 1 : -1
            pts.push([
              x + u * wx + sin(u * 7 - t) * u * 5 * curl,
              y + u * wy + sin(u * 8 - t) * u * 7 * curl - 7 * sin(u * 3) * (abs(wx) > 25 ? 1 : 0.4),
            ])
            w.push(4.8 + 1.6 * sin(4 * u) - 1.4 * u)
            void dir
          } else {
            pts.push([
              x - u * (50 + 42 * run + 8 * action),
              y + u * (25 - 28 * run - 35 * action) + sin(u * 8 - t) * u * 7 - 8 * sin(u * 3),
            ])
            w.push(4.8 + 1.6 * sin(4 * u) - 1.4 * u)
          }
        }
        const sx = whip && whip[0] > 0 ? -0.48 : 0.57
        for (const j of [1, 0]) {
          const p = pts.map(([px, py], i) => [px + (j ? i * sx : 0), py + (j ? i * 0.37 : 0)])
          trail(p, w, j ? '#a0102a' : '#fa262c', ink, 1.5)
          if (!j) {
            line(
              p.slice(1, 17).map(([px, py]) => [px, py - 2]),
              '#ff7950',
              2,
            )
            line([...offset(p[14], 0, -2), ...offset(p[15], 0, 2)], '#ffd880', 1.7)
          }
        }
      }

      function drawTorso(body, tilt, spineLength, low = false, showPouch = true) {
        at(...body, tilt, () => {
          g.scale(low ? 1 : Math.sqrt(31 / spineLength), low ? 1 : 1.1 * (spineLength / 31))
          shape('M-10 3 L-9 -17 L-14 -26 L-6 -33 L7 -32 L15 -19 L10 -14 L7 3Z', '#475672', ink, 2.7)
          path([-8, -28, 6, -32, 14, -20, 4, -16, -4, -19], '#91afc8')
          path([5, -29, 14, -20, 6, -21], white)
          for (let j = 0; j < 3; j++)
            line([-8, -5 - j * 4, 1, -3 - j * 4, 9, -5 - j * 4], j == 1 ? steel : deep, 2.3)
          line([-10, -1, 9, 0], ink, 6)
          line([-9, -2, 9, 0], brown, 3)
          if (showPouch) {
            shape([-16, -4, -3, -5, -4, 7, -18, 9], brown)
            line([-15, -2, -4, -3], gold, 1.4)
          }
          oval(3, 2, 3.4, 3.4, gold, ink, 1.2)
        })
      }

      function drawNeckScarf(cn, tilt) {
        at(...cn, tilt, () => {
          shape([-11, -5, 5, -2, 12, -5, 10, 3, 3, 7, -10, 3], '#ec2128', ink, 1.6)
          line([-9, -4, 4, 0, 10, -2], '#ff9653', 2)
        })
      }

      function drawPauldron(shoulder, tilt) {
        at(shoulder[0] - 6, shoulder[1], tilt, () => {
          shape([-9, 5, -8, -3, -3, -7, 4, -5, 8, 1, 4, 8, -5, 9], steel)
          path([-8, 3, -1, 2, 6, 0, 5, 6, -7, 8], '#344569')
          line([-8, 0, -4, -5, 4, -5], ice, 2)
          oval(0, 4, 1.6, 1.6, gold)
        })
      }

      // =========================================================================
      // PART 1: 64-FRAME LONG SWORD COMBAT ATLAS (ls-strikes.webp)
      // 8x8 grid, cell 224x176, foot anchor (96, 152), rig scale 0.7 (1:1 logical px)
      // =========================================================================
      // Pose spec fields:
      //   body: [x, y], tilt, spine (default 31)
      //   front, back: [fx, fy, footRot, optionalKnee?]
      //   grip: [gx, gy] relative to shoulder (or absolute if absGrip: true)
      //   theta: tachi angle (rad, 0 = right, -PI/2 = up, +PI/2 = down)
      //   edgeFlip: +1 (edge on +y/down-fwd) or -1 (edge on -y/up-fwd)
      //   armMode: 'twoHand' | 'twoHandBack' | 'oneHand'
      //   offHand: [ox, oy] relative to shoulder when armMode === 'oneHand'
      //   bendF, bendB: elbow bend sign (+1 or -1) for front/back arm
      //   scarf: [dx, dy, curl] whip vector; hair: [dx, dy] whip vector
      //   q: wave phase; scabbard: [angle, len] or false; low: bool; clampKnee: bool
      const COMBAT_LABELS = [
        // 0-6: overhead 纵斩
        '00 ovh-ant1',
        '01 ovh-ant2',
        '02 ovh-act1',
        '03 ovh-act2',
        '04 ovh-set1',
        '05 ovh-set2',
        '06 ovh-set3',
        // 7-12: thrust 突刺
        '07 thr-ant1',
        '08 thr-ant2',
        '09 thr-act1',
        '10 thr-act2',
        '11 thr-rec1',
        '12 thr-rec2',
        // 13-19: rising 上挑
        '13 ris-ant1',
        '14 ris-ant2',
        '15 ris-act1',
        '16 ris-act2',
        '17 ris-fin1',
        '18 ris-fin2',
        '19 ris-fin3',
        // 20-26: fade 袈裟斩
        '20 fad-ant1',
        '21 fad-ant2',
        '22 fad-act1',
        '23 fad-act2',
        '24 fad-act3',
        '25 fad-set1',
        '26 fad-set2',
        // 27-34: spiritGP 刚气刃斩
        '27 gp-st1',
        '28 gp-st2',
        '29 gp-st3',
        '30 gp-CLANG',
        '31 gp-act1',
        '32 gp-act2',
        '33 gp-rec1',
        '34 gp-rec2',
        // 35-42: gpCounter 强化反击斩
        '35 cnt-ant1',
        '36 cnt-ant2',
        '37 cnt-act1',
        '38 cnt-act2',
        '39 cnt-act3',
        '40 cnt-fin1',
        '41 cnt-fin2',
        '42 cnt-fin3',
        // 43-48: airSlash 跳跃纵斩
        '43 air-ant1',
        '44 air-ant2',
        '45 air-act1',
        '46 air-act2',
        '47 air-set1',
        '48 air-set2',
        // 49-56: airPlunge 下坠重劈
        '49 plg-ant1',
        '50 plg-ant2',
        '51 plg-fall1',
        '52 plg-fall2',
        '53 plg-land1',
        '54 plg-land2',
        '55 plg-rec1',
        '56 plg-rec2',
        // 57-63: hurt / down / ready
        '57 hurt1',
        '58 hurt2',
        '59 down1',
        '60 down2',
        '61 down3',
        '62 ready1',
        '63 ready2',
      ]

      const COMBAT_FRAMES = [
        // --- 0–6: overhead 纵斩 (MHR ID 101/102) ---
        {
          // 0: Tall overhead spire anticipation 1
          body: [-6, -58],
          tilt: -0.18,
          spine: 32,
          front: [20, -7, 0],
          back: [-24, -7, 0],
          grip: [2, -18],
          theta: -1.78,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: -1,
          bendB: -1,
          scarf: [-56, 20, 0.9],
          hair: [-28, 16],
          q: 0.3,
          scabbard: [2.72, 60],
        },
        {
          // 1: Peak overhead catapult coil (anticipation 2)
          body: [-10, -55],
          tilt: -0.28,
          spine: 33,
          front: [24, -12, -0.18, [26, -34]],
          back: [-26, -7, 0],
          grip: [-8, -22],
          theta: -2.22,
          edgeFlip: 1,
          armMode: 'twoHandBack',
          bendF: -1,
          bendB: -1,
          scarf: [-66, 4, 1.1],
          hair: [-36, 8],
          q: 1.0,
          scabbard: [2.78, 58],
        },
        {
          // 2: Active 1 — explosive 11->2 o'clock downward cleave
          body: [8, -48],
          tilt: 0.44,
          spine: 33,
          front: [36, -7, 0, [34, -30]],
          back: [-34, -7, 0.14],
          grip: [30, -4],
          theta: -0.44,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-78, -26, 1.2],
          hair: [-44, -14],
          q: 1.9,
          scabbard: [2.42, 60],
        },
        {
          // 3: Active 2 — deep wide lunge 3->4 o'clock cleave
          body: [15, -39],
          tilt: 0.64,
          spine: 32,
          front: [42, -7, 0, [36, -24]],
          back: [-40, -7, 0.28],
          grip: [33, 18],
          theta: 0.32,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-84, -34, 1.0],
          hair: [-48, -18],
          q: 2.6,
          scabbard: [2.35, 58],
        },
        {
          // 4: Settle 1 — lowest heavy grounded compression
          body: [13, -35],
          tilt: 0.68,
          spine: 29,
          front: [40, -7, 0, [36, -22]],
          back: [-38, -7, 0.24],
          grip: [28, 22],
          theta: 0.4,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-64, -14, 0.9],
          hair: [-38, -6],
          q: 3.3,
          scabbard: [2.45, 58],
        },
        {
          // 5: Settle 2 — rising recovery
          body: [8, -44],
          tilt: 0.42,
          spine: 30,
          front: [34, -7, 0],
          back: [-32, -7, 0.08],
          grip: [24, 18],
          theta: 0.16,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-56, 8, 0.8],
          hair: [-30, 8],
          q: 4.0,
          scabbard: [2.56, 60],
        },
        {
          // 6: Settle 3 — poised low ready
          body: [2, -52],
          tilt: 0.16,
          spine: 31,
          front: [26, -7, 0],
          back: [-26, -7, 0],
          grip: [20, 18],
          theta: -0.18,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-50, 18, 0.7],
          hair: [-24, 14],
          q: 4.7,
          scabbard: [2.64, 60],
        },

        // --- 7–12: thrust 突刺 (MHR ID 104) ---
        {
          // 7: Compact hip-coil 1
          body: [-8, -47],
          tilt: 0.2,
          spine: 30,
          front: [22, -7, 0],
          back: [-26, -7, 0],
          grip: [8, 22],
          theta: 0.04,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-50, 14, 0.8],
          hair: [-26, 10],
          q: 0.4,
          scabbard: [2.7, 58],
        },
        {
          // 8: Tightest chamber coil (anticipation 2)
          body: [-15, -43],
          tilt: 0.3,
          spine: 28,
          front: [20, -7, 0, [24, -27]],
          back: [-30, -7, 0.14],
          grip: [4, 22],
          theta: 0.01,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-44, 6, 0.7],
          hair: [-24, 4],
          q: 1.1,
          scabbard: [2.76, 56],
        },
        {
          // 9: Active 1 — explosive laser-straight horizontal needle thrust
          body: [12, -44],
          tilt: 0.56,
          spine: 33,
          front: [40, -7, 0, [34, -27]],
          back: [-38, -7, 0.25],
          grip: [34, 8],
          theta: 0.0,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-86, -8, 0.9],
          hair: [-52, -4],
          q: 2.0,
          scabbard: [2.52, 58],
        },
        {
          // 10: Active 2 — peak full-extension needle lunge
          body: [19, -42],
          tilt: 0.64,
          spine: 34,
          front: [44, -7, 0, [38, -25]],
          back: [-44, -9, 0.38],
          grip: [36, 8],
          theta: -0.02,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-92, -12, 0.8],
          hair: [-54, -6],
          q: 2.7,
          scabbard: [2.48, 58],
        },
        {
          // 11: Recover 1 — drawing blade back
          body: [9, -48],
          tilt: 0.34,
          spine: 31,
          front: [34, -7, 0],
          back: [-32, -7, 0.12],
          grip: [24, 14],
          theta: -0.14,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-62, 6, 0.8],
          hair: [-34, 6],
          q: 3.4,
          scabbard: [2.58, 60],
        },
        {
          // 12: Recover 2 — ready to chain into rising
          body: [1, -54],
          tilt: 0.12,
          spine: 31,
          front: [24, -7, 0],
          back: [-24, -7, 0],
          grip: [18, 18],
          theta: -0.34,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-50, 18, 0.7],
          hair: [-24, 14],
          q: 4.1,
          scabbard: [2.66, 60],
        },

        // --- 13–19: rising 上挑 (MHR ID 105) ---
        {
          // 13: Ant 1 — blade tip dropped low behind knees
          body: [-6, -39],
          tilt: 0.56,
          spine: 29,
          front: [26, -7, 0, [26, -24]],
          back: [-26, -7, 0],
          grip: [4, 24],
          theta: 2.68,
          edgeFlip: -1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-54, -12, 0.9],
          hair: [-30, -4],
          q: 0.5,
          scabbard: [2.42, 56],
        },
        {
          // 14: Ant 2 — deepest scoop coil under knees (tip skimming just above floor)
          body: [0, -36],
          tilt: 0.62,
          spine: 28,
          front: [30, -7, 0, [30, -22]],
          back: [-28, -7, 0.1],
          grip: [16, 20],
          theta: 0.3,
          edgeFlip: -1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-62, -18, 1.0],
          hair: [-36, -8],
          q: 1.2,
          scabbard: [2.36, 56],
        },
        {
          // 15: Active 1 — sweeping upward diagonal scoop
          body: [8, -50],
          tilt: 0.08,
          spine: 32,
          front: [32, -7, 0],
          back: [-28, -7, 0.12],
          grip: [32, 6],
          theta: -0.34,
          edgeFlip: -1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-68, 22, 1.1],
          hair: [-36, 18],
          q: 2.0,
          scabbard: [2.66, 60],
        },
        {
          // 16: Active 2 — peak skyward 1 o'clock scoop (anti-air!)
          body: [10, -61],
          tilt: -0.24,
          spine: 34,
          front: [30, -7, -0.14],
          back: [-24, -7, 0],
          grip: [24, -22],
          theta: -1.08,
          edgeFlip: -1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-56, 38, 1.2],
          hair: [-28, 30],
          q: 2.8,
          scabbard: [2.78, 60],
        },
        {
          // 17: Finish 1 — open-chest high finish
          body: [8, -58],
          tilt: -0.26,
          spine: 32,
          front: [28, -7, 0],
          back: [-24, -7, 0],
          grip: [14, -20],
          theta: -1.46,
          edgeFlip: -1,
          armMode: 'twoHand',
          bendF: -1,
          bendB: 1,
          scarf: [-52, 34, 1.0],
          hair: [-26, 26],
          q: 3.5,
          scabbard: [2.8, 60],
        },
        {
          // 18: Finish 2 — heroic open-chest settle (one-handed trail)
          body: [4, -56],
          tilt: -0.14,
          spine: 31,
          front: [24, -7, 0],
          back: [-24, -7, 0],
          grip: [10, -16],
          theta: -1.74,
          edgeFlip: -1,
          armMode: 'oneHand',
          offHand: [26, 14],
          bendF: -1,
          bendB: 1,
          scarf: [-54, 24, 0.9],
          hair: [-26, 18],
          q: 4.2,
          scabbard: [2.72, 60],
        },
        {
          // 19: Finish 3 — lowering smoothly to ready
          body: [0, -56],
          tilt: -0.02,
          spine: 31,
          front: [22, -7, 0],
          back: [-22, -7, 0],
          grip: [16, 4],
          theta: -1.06,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-50, 18, 0.7],
          hair: [-24, 14],
          q: 4.9,
          scabbard: [2.68, 60],
        },

        // --- 20–26: fade 袈裟斩 (MHR ID 103) ---
        // Signature: high over-shoulder cock -> sweeping horizontal cut while vaulting BACKWARD
        // (front leg stretched straight as pivot, RED SCARF WHIPPING FORWARD!) -> retreat settle
        {
          // 20: Ant 1 — high over-shoulder cock
          body: [6, -54],
          tilt: 0.14,
          spine: 31,
          front: [26, -7, 0],
          back: [-20, -7, 0],
          grip: [-4, -18],
          theta: -2.28,
          edgeFlip: 1,
          armMode: 'twoHandBack',
          bendF: -1,
          bendB: -1,
          scarf: [-52, 16, 0.8],
          hair: [-26, 12],
          q: 0.4,
          scabbard: [2.62, 60],
        },
        {
          // 21: Ant 2 — loaded front-foot pivot ready to vault back
          body: [2, -48],
          tilt: 0.24,
          spine: 30,
          front: [30, -7, 0, [26, -28]],
          back: [-20, -7, 0],
          grip: [8, -20],
          theta: -1.72,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: -1,
          bendB: -1,
          scarf: [-36, 12, 0.9],
          hair: [-18, 10],
          q: 1.1,
          scabbard: [2.56, 58],
        },
        {
          // 22: Active 1 — launching backward! Front leg straight pivot, scarf whipping FORWARD!
          body: [-8, -56],
          tilt: -0.2,
          spine: 33,
          front: [32, -9, -0.28, [12, -33]],
          back: [-30, -24, 0.72],
          grip: [32, 6],
          theta: -0.1,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [76, -12, 1.1],
          hair: [38, -6],
          q: 1.9,
          scabbard: [2.85, 58],
        },
        {
          // 23: Active 2 — PEAK mid-retreat horizontal cleave! Front leg stretched straight, scarf billowing FORWARD!
          body: [-17, -56],
          tilt: -0.34,
          spine: 34,
          front: [38, -11, -0.24, [12, -33]],
          back: [-38, -16, 0.56],
          grip: [34, 12],
          theta: 0.14,
          edgeFlip: 1,
          armMode: 'oneHand',
          offHand: [-26, 14],
          bendF: 1,
          bendB: -1,
          scarf: [90, -18, 1.2],
          hair: [44, -10],
          q: 2.7,
          scabbard: [2.95, 56],
        },
        {
          // 24: Active 3 — wide follow-through sweeping low while rear boot catches floor
          body: [-14, -50],
          tilt: -0.26,
          spine: 32,
          front: [30, -9, -0.22, [10, -30]],
          back: [-32, -7, 0.12],
          grip: [26, 20],
          theta: 0.42,
          edgeFlip: 1,
          armMode: 'oneHand',
          offHand: [-28, 10],
          bendF: 1,
          bendB: -1,
          scarf: [74, -4, 1.0],
          hair: [34, 2],
          q: 3.4,
          scabbard: [2.88, 56],
        },
        {
          // 25: Settle 1 — retreat landing absorption
          body: [-10, -44],
          tilt: 0.08,
          spine: 29,
          front: [24, -7, 0],
          back: [-28, -7, 0],
          grip: [20, 22],
          theta: 0.24,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [42, 16, 0.8],
          hair: [16, 14],
          q: 4.1,
          scabbard: [2.74, 58],
        },
        {
          // 26: Settle 2 — poised recovery
          body: [-4, -53],
          tilt: -0.02,
          spine: 31,
          front: [22, -7, 0],
          back: [-24, -7, 0],
          grip: [18, 16],
          theta: -0.44,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-36, 20, 0.7],
          hair: [-18, 14],
          q: 4.8,
          scabbard: [2.68, 60],
        },

        // --- 27–34: spiritGP 刚气刃斩 (MHR ID 159 Tempered Spirit Blade) ---
        // Authentic 4-beat choreography from MHR plw_LongSword_100_159:
        //   27–28: horizontal brow-level GP guard brace
        //   29:    hands lifted overhead, blade tip dipping back-downward before cleave
        //   30:    impact-braced horizontal GP clang (held during parry hitstop)
        //   31–32: explosive downward cleave into ultra-low ground-skimming crouch sweep
        //   33–34: low one-handed samurai zanshin crouch -> smooth rise back to guard
        {
          // 27: GP Stance 1 — lifting blade horizontally up toward brow guard (MHR F004)
          body: [-4, -54],
          tilt: 0.04,
          spine: 31,
          front: [26, -7, 0],
          back: [-26, -7, 0],
          grip: [14, -4],
          theta: -0.22,
          edgeFlip: -1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-58, 12, 0.9],
          hair: [-28, 10],
          q: 0.3,
          scabbard: [2.7, 60],
        },
        {
          // 28: GP Stance 2 — iconic MHR 159 horizontal brow-level guard hold (MHR F008–F016)
          body: [-6, -52],
          tilt: -0.06,
          spine: 31,
          front: [28, -7, 0],
          back: [-28, -7, 0],
          grip: [12, -16],
          theta: 0.02,
          edgeFlip: -1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-64, 4, 1.0],
          hair: [-32, 6],
          q: 1.0,
          scabbard: [2.74, 60],
        },
        {
          // 29: GP Stance 3 / Pre-slash coil — hands raised overhead, blade tip dipping back-down (MHR F020–F028)
          body: [-8, -53],
          tilt: -0.12,
          spine: 32,
          front: [28, -7, 0],
          back: [-28, -7, 0],
          grip: [2, -24],
          theta: 2.68,
          edgeFlip: 1,
          armMode: 'twoHandBack',
          bendF: -1,
          bendB: -1,
          scarf: [-64, -24, 1.1],
          hair: [-34, -14],
          q: 1.7,
          scabbard: [2.78, 60],
        },
        {
          // 30: CRISP HORIZONTAL GP PARRY CLANG! (braced deflection held during parry hitstop!)
          body: [-11, -46],
          tilt: -0.18,
          spine: 31,
          front: [30, -7, -0.06],
          back: [-36, -7, 0.18],
          grip: [18, -10],
          theta: 0.24,
          edgeFlip: -1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-94, -18, 1.2],
          hair: [-54, -10],
          q: 2.5,
          scabbard: [2.82, 58],
        },
        {
          // 31: Active 1 — explosive overhead-to-forward downward cleave lunge (MHR F039–F040)
          body: [10, -40],
          tilt: 0.62,
          spine: 33,
          front: [38, -7, 0, [35, -24]],
          back: [-40, -8, 0.3],
          grip: [32, 6],
          theta: 0.22,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-88, -28, 1.15],
          hair: [-50, -14],
          q: 3.3,
          scabbard: [2.42, 58],
        },
        {
          // 32: Active 2 — ultra-low crouched lunge ground-skimming sweep cleave (MHR F041–F045)
          body: [16, -29],
          tilt: 0.88,
          spine: 31,
          front: [42, -7, 0, [36, -20]],
          back: [-46, -9, 0.42],
          grip: [20, 18],
          theta: 0.28,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-92, -16, 1.05],
          hair: [-52, -8],
          q: 4.0,
          scabbard: [2.38, 56],
        },
        {
          // 33: Low one-handed samurai zanshin crouch hold — tip pointing forward-down (MHR F048–F080)
          body: [12, -34],
          tilt: 0.46,
          spine: 30,
          front: [38, -7, 0, [34, -22]],
          back: [-38, -7, 0.28],
          grip: [18, 22],
          theta: 0.38,
          edgeFlip: 1,
          armMode: 'oneHand',
          offHand: [-20, 14],
          bendF: 1,
          bendB: 1,
          scarf: [-64, 12, 0.9],
          hair: [-34, 8],
          q: 4.7,
          scabbard: [2.52, 58],
        },
        {
          // 34: Recovery rise 2 — lifting back into poised two-hand guard (MHR F120–F140)
          body: [4, -48],
          tilt: 0.16,
          spine: 31,
          front: [28, -7, 0],
          back: [-28, -7, 0.06],
          grip: [20, 18],
          theta: -0.26,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-54, 18, 0.8],
          hair: [-28, 14],
          q: 5.4,
          scabbard: [2.64, 60],
        },

        // --- 35–42: gpCounter 刚气刃强化反击斩 (MHR ID 155/109/112) ---
        {
          // 35: Ant 1 — deep iai crouch-coil entry
          body: [-10, -34],
          tilt: 0.54,
          spine: 28,
          front: [24, -7, 0, [24, -22]],
          back: [-28, -7, 0.12],
          grip: [-6, 22],
          theta: 2.94,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-48, -6, 0.8],
          hair: [-26, -2],
          q: 0.4,
          scabbard: [2.78, 56],
        },
        {
          // 36: Ant 2 — peak compressed iai coil (coiled to explode!)
          body: [-16, -30],
          tilt: 0.68,
          spine: 27,
          front: [22, -7, 0, [24, -20]],
          back: [-32, -8, 0.28],
          grip: [-10, 22],
          theta: 3.06,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-42, -14, 0.7],
          hair: [-22, -8],
          q: 1.1,
          scabbard: [2.84, 54],
        },
        {
          // 37: Active 1 — EXPLOSIVE low horizontal lunge cleave (torso nearly horizontal, legs split wide!)
          body: [4, -36],
          tilt: 0.98,
          spine: 35,
          front: [40, -7, 0, [33, -23]],
          back: [-48, -12, 0.48],
          grip: [34, 4],
          theta: 0.05,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-92, -14, 1.0],
          hair: [-54, -8],
          q: 2.0,
          scabbard: [2.46, 56],
        },
        {
          // 38: Active 2 — PEAK full-reach horizontal lunge cleave!
          body: [10, -35],
          tilt: 1.06,
          spine: 35,
          front: [44, -7, 0, [37, -22]],
          back: [-52, -16, 0.64],
          grip: [33, 2],
          theta: -0.04,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-96, -18, 0.9],
          hair: [-56, -10],
          q: 2.7,
          scabbard: [2.44, 56],
        },
        {
          // 39: Active 3 — sweeping wide follow-through cut
          body: [15, -40],
          tilt: 0.78,
          spine: 33,
          front: [40, -7, 0, [34, -24]],
          back: [-44, -7, 0.3],
          grip: [32, -8],
          theta: -0.44,
          edgeFlip: -1,
          armMode: 'oneHand',
          offHand: [-22, 16],
          bendF: 1,
          bendB: -1,
          scarf: [-90, -10, 1.0],
          hair: [-52, -4],
          q: 3.4,
          scabbard: [2.52, 58],
        },
        {
          // 40: Finish 1 — sweeping wide over-shoulder samurai finish
          body: [14, -52],
          tilt: 0.14,
          spine: 31,
          front: [34, -7, 0],
          back: [-32, -7, 0.1],
          grip: [10, -19],
          theta: -1.66,
          edgeFlip: 1,
          armMode: 'oneHand',
          offHand: [-24, 18],
          bendF: -1,
          bendB: 1,
          scarf: [-74, 12, 1.1],
          hair: [-40, 10],
          q: 4.1,
          scabbard: [2.68, 60],
        },
        {
          // 41: Finish 2 — proud over-shoulder settle
          body: [8, -56],
          tilt: -0.08,
          spine: 32,
          front: [28, -7, 0],
          back: [-26, -7, 0],
          grip: [4, -18],
          theta: -2.18,
          edgeFlip: 1,
          armMode: 'oneHand',
          offHand: [24, 18],
          bendF: -1,
          bendB: 1,
          scarf: [-62, 18, 1.0],
          hair: [-32, 14],
          q: 4.8,
          scabbard: [2.72, 60],
        },
        {
          // 42: Finish 3 — smooth return to guard
          body: [2, -56],
          tilt: -0.02,
          spine: 31,
          front: [24, -7, 0],
          back: [-24, -7, 0],
          grip: [18, 10],
          theta: -1.04,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-50, 18, 0.8],
          hair: [-24, 14],
          q: 5.5,
          scabbard: [2.68, 60],
        },

        // --- 43–48: airSlash 跳跃纵斩 (MHR ID 115) ---
        {
          // 43: Ant 1 — tucked midair overhead cock
          body: [-6, -57],
          tilt: -0.14,
          spine: 31,
          front: [10, -30, 0.9, [24, -52]],
          back: [-18, -24, 0.95],
          grip: [2, -18],
          theta: -1.9,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: -1,
          bendB: -1,
          scarf: [-60, 26, 1.0],
          hair: [-30, 20],
          q: 0.4,
          scabbard: [2.76, 56],
        },
        {
          // 44: Ant 2 — peak midair overhead coil
          body: [-8, -60],
          tilt: -0.26,
          spine: 32,
          front: [8, -34, 1.05, [24, -56]],
          back: [-22, -28, 1.1],
          grip: [-6, -22],
          theta: -2.26,
          edgeFlip: 1,
          armMode: 'twoHandBack',
          bendF: -1,
          bendB: -1,
          scarf: [-66, 18, 1.1],
          hair: [-34, 14],
          q: 1.1,
          scabbard: [2.82, 56],
        },
        {
          // 45: Active 1 — 12->3 o'clock forward downward arc slice with split legs
          body: [4, -56],
          tilt: 0.36,
          spine: 33,
          front: [28, -24, 0.32, [28, -46]],
          back: [-34, -22, 1.05],
          grip: [30, -2],
          theta: -0.24,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-80, -28, 1.2],
          hair: [-44, -14],
          q: 2.0,
          scabbard: [2.42, 56],
        },
        {
          // 46: Active 2 — peak 4->5 o'clock downward arc slice with wide aerial split
          body: [10, -52],
          tilt: 0.56,
          spine: 32,
          front: [34, -18, 0.14, [28, -38]],
          back: [-42, -32, 1.24],
          grip: [30, 18],
          theta: 0.58,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-82, -38, 1.1],
          hair: [-46, -20],
          q: 2.7,
          scabbard: [2.32, 56],
        },
        {
          // 47: Settle 1 — midair follow-through
          body: [4, -54],
          tilt: 0.34,
          spine: 31,
          front: [22, -12, 0.2],
          back: [-26, -22, 0.96],
          grip: [24, 20],
          theta: 0.42,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-64, -22, 0.9],
          hair: [-36, -12],
          q: 3.4,
          scabbard: [2.46, 56],
        },
        {
          // 48: Settle 2 — midair landing prep
          body: [0, -56],
          tilt: 0.14,
          spine: 31,
          front: [16, -10, 0.15],
          back: [-18, -16, 0.78],
          grip: [20, 16],
          theta: -0.22,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-54, -10, 0.8],
          hair: [-28, -4],
          q: 4.1,
          scabbard: [2.6, 58],
        },

        // --- 49–56: airPlunge 下坠重劈 (MHR ID 117/133/135) ---
        {
          // 49: Ant 1 — midair vertical two-handed overhead guillotine coil 1
          body: [-2, -57],
          tilt: -0.18,
          spine: 31,
          front: [12, -24, 0.75, [22, -46]],
          back: [-16, -20, 0.9],
          grip: [6, -19],
          theta: -1.68,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: -1,
          bendB: -1,
          scarf: [-38, -44, 1.0],
          hair: [-20, -26],
          q: 0.4,
          scabbard: [2.56, 56],
        },
        {
          // 50: Ant 2 — peak vertical overhead guillotine coil
          body: [-4, -59],
          tilt: -0.28,
          spine: 32,
          front: [10, -28, 0.92, [22, -50]],
          back: [-20, -24, 1.05],
          grip: [0, -20],
          theta: -1.96,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: -1,
          bendB: -1,
          scarf: [-28, -56, 1.1],
          hair: [-14, -34],
          q: 1.1,
          scabbard: [2.52, 56],
        },
        {
          // 51: Air Active 1 — fast vertical downward plunge hold 1 (scarf straight UP!)
          body: [4, -54],
          tilt: 0.48,
          spine: 33,
          front: [14, -24, 0.56, [24, -44]],
          back: [-24, -36, 1.22],
          grip: [30, 12],
          theta: 0.55,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-26, -74, 0.9],
          hair: [-16, -42],
          q: 2.0,
          scabbard: [2.22, 56],
        },
        {
          // 52: Air Active 2 — peak vertical downward guillotine plunge hold 2
          body: [6, -50],
          tilt: 0.58,
          spine: 33,
          front: [18, -14, 0.34, [24, -36]],
          back: [-28, -36, 1.28],
          grip: [30, 16],
          theta: 0.76,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-22, -80, 0.8],
          hair: [-14, -46],
          q: 2.8,
          scabbard: [2.14, 56],
        },
        {
          // 53: Land Active 1 — SLAMMED blade-tip ground cleave impact with DEEP knee compression!
          body: [10, -29],
          tilt: 0.78,
          spine: 27,
          front: [36, -7, 0, [34, -18]],
          back: [-34, -7, 0.28],
          grip: [28, 18],
          theta: 0.36,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-74, -46, 1.2],
          hair: [-42, -26],
          q: 3.5,
          scabbard: [2.28, 56],
        },
        {
          // 54: Land Active 2 — heavy ground cleave hold / shockwave
          body: [12, -31],
          tilt: 0.72,
          spine: 28,
          front: [38, -7, 0, [34, -19]],
          back: [-36, -7, 0.24],
          grip: [30, 18],
          theta: 0.26,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-76, -24, 1.0],
          hair: [-42, -12],
          q: 4.2,
          scabbard: [2.36, 56],
        },
        {
          // 55: Recover 1 — ground pull-up recovery
          body: [6, -42],
          tilt: 0.44,
          spine: 30,
          front: [30, -7, 0],
          back: [-30, -7, 0.1],
          grip: [24, 16],
          theta: 0.06,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-58, 6, 0.8],
          hair: [-30, 8],
          q: 4.9,
          scabbard: [2.52, 58],
        },
        {
          // 56: Recover 2 — upright stance reset
          body: [0, -52],
          tilt: 0.14,
          spine: 31,
          front: [24, -7, 0],
          back: [-24, -7, 0],
          grip: [18, 16],
          theta: -0.46,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-50, 18, 0.7],
          hair: [-24, 14],
          q: 5.6,
          scabbard: [2.66, 60],
        },

        // --- 57–63: Combat States (hurt, down, ready) ---
        {
          // 57: hurt 1 — sharp knockback recoil holding tachi
          body: [-12, -52],
          tilt: -0.44,
          spine: 30,
          front: [12, -14, -0.35],
          back: [-26, -7, 0],
          grip: [12, 6],
          theta: -2.06,
          edgeFlip: 1,
          armMode: 'oneHand',
          offHand: [26, -6],
          bendF: 1,
          bendB: -1,
          scarf: [-74, -6, 1.1],
          hair: [-40, -2],
          q: 0.8,
          scabbard: [2.88, 56],
        },
        {
          // 58: hurt 2 — stagger catch
          body: [-8, -48],
          tilt: -0.22,
          spine: 30,
          front: [20, -7, 0],
          back: [-26, -7, 0],
          grip: [16, 14],
          theta: -1.42,
          edgeFlip: 1,
          armMode: 'oneHand',
          offHand: [24, 6],
          bendF: 1,
          bendB: 1,
          scarf: [-62, 10, 0.9],
          hair: [-32, 8],
          q: 1.6,
          scabbard: [2.78, 58],
        },
        {
          // 59: down 1 — collapsing backward
          body: [-16, -34],
          tilt: -0.94,
          spine: 29,
          front: [22, -10, -0.28, [10, -26]],
          back: [-4, -9, -0.1, [-6, -24]],
          grip: [18, 16],
          theta: -0.22,
          edgeFlip: 1,
          armMode: 'oneHand',
          offHand: [-16, 20],
          bendF: 1,
          bendB: 1,
          scarf: [-54, 16, 0.8],
          hair: [-28, 14],
          q: 2.3,
          scabbard: [2.98, 52],
          low: true,
        },
        {
          // 60: down 2 — hitting ground
          body: [-18, -19],
          tilt: -1.28,
          spine: 28,
          front: [32, -7, -0.35, [8, -16]],
          back: [12, -7, -0.15, [-4, -15]],
          grip: [22, 10],
          theta: 0.02,
          edgeFlip: 1,
          armMode: 'oneHand',
          offHand: [-10, 14],
          bendF: 1,
          bendB: 1,
          scarf: [-46, 12, 0.6],
          hair: [-24, 10],
          q: 3.1,
          scabbard: [3.08, 48],
          low: true,
        },
        {
          // 61: down 3 — fallen flat on ground
          body: [-20, -15],
          tilt: -1.42,
          spine: 28,
          front: [34, -7, -0.45, [8, -14]],
          back: [14, -7, -0.2, [-4, -13]],
          grip: [24, 8],
          theta: -0.02,
          edgeFlip: 1,
          armMode: 'oneHand',
          offHand: [-8, 12],
          bendF: 1,
          bendB: 1,
          scarf: [-44, 6, 0.5],
          hair: [-22, 6],
          q: 3.8,
          scabbard: [3.12, 46],
          low: true,
        },
        {
          // 62: ready 1 — lethal Long Sword combat stance idle A
          body: [-2, -54],
          tilt: 0.08,
          spine: 31,
          front: [24, -7, 0],
          back: [-24, -7, 0],
          grip: [20, 18],
          theta: -0.58,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-54, 18, 0.85],
          hair: [-26, 14],
          q: 0.0,
          scabbard: [2.66, 60],
        },
        {
          // 63: ready 2 — lethal Long Sword combat stance idle B (subtle breathing beat)
          body: [-2, -52.5],
          tilt: 0.1,
          spine: 30.5,
          front: [24, -7, 0],
          back: [-24, -7, 0],
          grip: [20, 19.5],
          theta: -0.53,
          edgeFlip: 1,
          armMode: 'twoHand',
          bendF: 1,
          bendB: 1,
          scarf: [-58, 16, 0.9],
          hair: [-28, 13],
          q: pi,
          scabbard: [2.66, 60],
        },
      ]

      function drawCombatFrame(index) {
        const p = COMBAT_FRAMES[index]
        const spine = p.spine ?? 31
        const low = !!p.low
        const shoulder = polar(p.body, -pi / 2 + p.tilt, low ? 26 : spine)
        const head = offset(shoulder, 3 + p.tilt * 6, -16 + 4 * p.tilt)
        const cn = offset(shoulder, 0, -5)
        const grip = p.absGrip ? p.grip : offset(shoulder, ...p.grip)
        const pommel = polar(grip, p.theta + pi, 14)
        const offTarget = p.armMode === 'oneHand' ? offset(shoulder, ...(p.offHand ?? [-16, 18])) : pommel
        const farShoulder = offset(shoulder, 4, 0)
        const nearShoulder = offset(shoulder, -6, 0)
        const bladeLen = 96

        // 1. Back leg
        hLeg(p.body, p.back, p.back[2], true, !low)

        // 2. Hip scabbard (behind torso)
        if (p.scabbard !== false) {
          const [scAng, scLen] = p.scabbard ?? [2.68, 60]
          drawScabbard(p.body, p.tilt, scAng, scLen)
        }

        // 3. Back-layer weapon & far arm (when coiled behind head/back)
        if (p.armMode === 'twoHandBack') {
          hArm(farShoulder, pommel, false, p.bendB ?? 1)
          drawTachi(grip, p.theta, bladeLen, p.edgeFlip ?? 1)
        } else if (p.armMode === 'oneHand') {
          hArm(farShoulder, offTarget, false, p.bendB ?? 1)
        }

        // 4. Neck, head & flowing raven hair
        band(shoulder, head, 5, 4, brown)
        headHair(head, p.q ?? 0, 0.3, p.tilt, 0, p.hair ?? null)

        // 5. Cape flap behind torso (skip on fallen poses)
        if (!low) {
          at(...shoulder, p.tilt, () => {
            shape([-6, -4, -19, 12, -34, 21, -16, 20, -9, 25, 3, 9], '#935529')
            path([-9, 0, -29, 19, -18, 16, -5, 13], gold)
          })
        }

        // 6. Front leg & B2 light armor torso
        hLeg(offset(p.body, -2, 0), p.front, p.front[2], false, !low)
        drawTorso(p.body, p.tilt, spine, low, !low)

        // 7. Flowing crimson scarf & collar
        scarf(...cn, p.q ?? 0, 0.4, 0, p.scarf ?? null)
        drawNeckScarf(cn, p.tilt)

        // 8. Front-layer two-handed grip & curved tachi
        if (p.armMode === 'twoHand') {
          hArm(farShoulder, pommel, false, p.bendB ?? 1)
          drawTachi(grip, p.theta, bladeLen, p.edgeFlip ?? 1)
        } else if (p.armMode === 'oneHand') {
          drawTachi(grip, p.theta, bladeLen, p.edgeFlip ?? 1)
        }

        // 9. Near arm gripping hilt & cold-steel shoulder pauldron
        hArm(nearShoulder, grip, true, p.bendF ?? 1)
        drawPauldron(shoulder, p.tilt)

        // Compute exact blade telemetry in logical pixels (rig * 0.7) relative to foot anchor
        const { base, tip } = tachiPoints(grip, p.theta, bladeLen, p.edgeFlip ?? 1)
        const gripX = +(base[0] * 0.7).toFixed(1)
        const gripY = +(base[1] * 0.7).toFixed(1)
        const tipX = +(tip[0] * 0.7).toFixed(1)
        const tipY = +(tip[1] * 0.7).toFixed(1)
        const theta = +atan2(tipY - gripY, tipX - gripX).toFixed(4)
        return [gripX, gripY, tipX, tipY, theta]
      }

      // =========================================================================
      // PART 2: 112-FRAME SHIELD-FREE MOVEMENT ATLAS (ls-poses.png)
      // 8x14 grid, cell 160x136, foot anchor (84, 116) — exact SHEET layout!
      // NO shield! Curved tachi + hip scabbard matching 06A cold-light style.
      // =========================================================================
      function drawPoseFrame(index) {
        const f = index < 8 ? index / 8 : index < 20 ? (index - 8) / 12 : (index % 4) / 4
        const hanging = (index >= 44 && index < 48) || (index >= 88 && index < 96)
        let q = f * tau
        const wave = sin(q)

        // Idle: weight on rear leg, tachi held poised forward-up, left hand relaxed near hip/scabbard.
        let body = [-2, -57 + wave],
          tilt = -0.055 + 0.025 * wave,
          hand = [14, 24 + wave],
          theta = -0.94 + 0.045 * cos(q),
          offHand = [-4, 26 + wave],
          bladeLen = 84,
          scabbard = [2.66, 52]
        let back = [-23, -7, 0],
          front = [18, -7, 0],
          run = 0,
          force = -0.24,
          lift = -16,
          spineLength = 31

        if (index >= 8 && index < 20) {
          // Drawn Long Sword sprint: tachi trailed diagonally back-up behind hip (iconic MH sprint!)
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
          hand = [-6 - 6 * drive, 24 + 4 * drive]
          theta = -2.42 + 0.1 * drive + 0.05 * sin(q)
          offHand = [18 + 12 * drive, 12 - 6 * drive]
          bladeLen = 84
          run = 1.02
          force = -0.07 + 0.29 * sin(q * 2 - 1.38)
          lift = 16 * sin(q * 2 - 1.6)
          scabbard = [2.56, 48]
        } else if (index === 20 || (index >= 52 && index < 56) || (index >= 72 && index < 76)) {
          const moving = index >= 72,
            j = index % 4
          const bend = index === 20 ? 0.32 : [0.5, 1, 0.59, 0.16][j]
          body = [-3, -57 + 21 * bend]
          spineLength = 31 - 5 * bend
          tilt = 0.04 + 0.58 * bend
          hand = [10 - 8 * bend, 24 - 4 * bend]
          theta = moving ? -2.38 + 0.18 * bend : -1.04 - 0.18 * bend
          offHand = [22, 14 - 8 * bend]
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
          scabbard = [2.52, 48]
        } else if ((index >= 21 && index <= 27) || (index >= 56 && index <= 62)) {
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
          hand = vertical ? [12, 22 + 4 * cos(j * 0.8)] : [-4 + 4 * sin(j * 0.7), 22 + j * 1.2]
          theta = vertical ? -1.16 + 0.06 * j : -2.38 + j * 0.07
          offHand = vertical
            ? [22 - 28 * sin(j * 0.52), 10 + 8 * sin(j * 0.56)]
            : [24 - 36 * sin((pi * j) / 6), 0 + 12 * sin((pi * j) / 6)]
          bladeLen = 80
          scabbard = [2.62, 46]
        } else if (index >= 28 && index < 32) {
          body = [-12, -53 + wave]
          tilt = 0.12
          hand = [18, 22]
          theta = -1.48
          offHand = [18, 1]
          back = [15, -12, -1.21]
          front = [15, -40, -1.28]
          force = 0.14
          lift = 24
          run = 0.36
          bladeLen = 78
          scabbard = [2.68, 46]
        } else if (index >= 32 && index < 36) {
          body = [0, -10]
          tilt = -1.1
          hand = [16, 12]
          theta = -2.85
          offHand = [26, 2]
          front = [53, -7, -0.06]
          back = [15, -8, 0]
          run = 0.58
          force = 0.09
          lift = -12
          bladeLen = 74
          scabbard = false
        } else if (index >= 36 && index < 40) {
          const j = index - 36
          body = [-12, -24]
          tilt = [1.61, 1.96, 2.05, 1.54][j]
          hand = [-15, 16]
          offHand = [9, 10]
          front = [-12, -10, 0]
          back = [7, -13, 0]
          run = 0
          scabbard = false
        } else if (index >= 80 && index < 88) {
          const j = index - 80
          q = j < 3 ? j * 0.9 : 2.5 + ((j - 3) * tau) / 5
          body = [-5, [-12, -16, -19, -17, -16, -16, -17, -18][j]]
          tilt = [-1.06, -0.84, -0.54, -0.63, -0.7, -0.75, -0.72, -0.66][j]
          spineLength = [28, 30, 33, 32, 30, 29, 30, 31][j]
          hand = [16, 12 + (j % 3)]
          theta = [-2.78, -2.72, -2.62, -2.64, -2.68, -2.74, -2.7, -2.66][j]
          offHand = [-18, 4]
          front = [49, -8, -0.19, [23, -15]]
          back = [6, -7, 0, [21, -34]]
          run = 0.68
          force = 0.4 + 0.26 * sin(q)
          lift = 14 * cos(q)
          bladeLen = 74
          scabbard = false
        } else if (posesAtlas.dashHands[index]) {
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
            ? [12, 24]
            : [
                [10, 22],
                [6, 24],
                [2, 24],
                [-2, 24],
                [4, 24],
                [12, 20],
              ][j]
          theta = (
            rising ? [-2.22, -2.18, -2.12, -2.08, -2.12, -2.2] : [-2.54, -2.66, -2.76, -2.82, -2.76, -2.6]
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
          bladeLen = 72
          scabbard = false
        } else if (hanging) {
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
            front = [
              13 - 15 * drag,
              -30 - 8 * swing,
              0.78 + 0.39 * drag,
              [25 - 7 * swing, -54 - 6 * swing],
            ]
            run = 0.18 + 0.09 * cos(q)
            force = -0.72 + 0.15 * sin(q - 0.8)
          }
          lift = force * 49
          hand = [12, 24 + 2 * cos(q)]
          theta = -0.96 + 0.1 * sin(q - 0.5)
          bladeLen = 76
          scabbard = [2.66, 46]
        } else if (index >= 48 && index < 52) {
          const drive = [-1, -0.42, 0.46, 1][index % 4]
          body = [-4 - 10 * drive, -59 + 2 * wave]
          tilt = 0.1 + drive * 0.32
          hand = [12, 24 - 6 * drive]
          theta = -0.96 + 0.14 * drive
          back = [-16 - 18 * drive, -14 - 4 * drive, 0.57]
          front = [16 + 18 * drive, -32 + 16 * drive, 0.53]
          force = -0.5
          lift = -34
          run = 0.25
          bladeLen = 76
          scabbard = [2.66, 46]
        } else if (index === 63) {
          body = [-1, -60]
          tilt = 0.09
          hand = [10, 26]
          theta = -1.24
          offHand = [26, -4]
          back = [-14, -18, 0.8]
          front = [9, -12, 0.52]
          run = 0.26
          force = 1.27
          lift = 86
          bladeLen = 78
          scabbard = [2.56, 46]
        } else if (index >= 64 && index < 72) {
          const j = index % 4,
            kick = index < 68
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
          hand = [6, 22]
          theta = kick ? -2.32 : -1.16
          offHand = [24, -10]
          run = kick ? 1 : 0.57
          force = [0.32, -0.36, -0.93, -0.67][j]
          lift = force * 48
          bladeLen = 78
          scabbard = [2.62, 46]
        } else if (index >= 104) {
          const j = index - 104
          const [hip, lean, len, rear, lead, reach, wind] = [
            [-48, 0.74, 31, [-49, -29, 1.17, [-19, -25]], [10, -31, 1.13, [22, -43]], [26, -4], -0.06],
            [-53, 0.56, 32, [-50, -31, 1.23, [-17, -26]], [30, -33, 0.76, [31, -51]], [6, 12], -0.29],
            [-58, 0.11, 33, [-26, -21, 1.04], [10, -36, 1.18], [24, -8], -0.96],
            [-33, 0.01, 26, [-19, -13, 0.57, [5, -16]], [34, -12, 0.11, [26, -41]], [-20, 6], 0.25],
            [-44, 0.53, 29, [-32, -14, 0.64, [-6, -21]], [23, -30, 0.57, [30, -47]], [-20, 6], -0.04],
            [-56, 0.48, 34, [-44, -17, 0.89, [-17, -31]], [13, -42, 1.13, [28, -59]], [-20, 6], -0.62],
            [-54, -0.14, 27, [-21, -23, 0.96], [22, -33, 0.64], [26, -10], -0.39],
            [-60, 0.25, 34, [-30, -16, 0.95], [8, -40, 1.09], [20, 5], -0.83],
          ][j]
          body = [0, hip]
          tilt = lean
          spineLength = len
          back = rear
          front = lead
          offHand = reach
          hand = [10, 22]
          theta = j < 2 || (j >= 4 && j <= 5) ? -2.38 : -1.04
          force = wind
          lift = wind * 48
          run = [1.1, 1, 0.39, 0.7, 0.87, 1, 0.29, 0.75][j]
          q = j * 0.6
          bladeLen = 76
          scabbard = [2.62, 46]
        } else if (index >= 76) {
          const j = index - 76
          body = [-3, [-50, -46, -48, -54][j]]
          tilt = [-0.38, -0.23, 0.1, 0.32][j]
          back = [-24, -7, 0]
          front = [29 - j * 3, -7, -0.06]
          hand = [10, 20]
          theta = -1.16 - j * 0.08
          offHand = [22, 6]
          run = 0.36
          force = 0.3
          lift = 17
          bladeLen = 80
          scabbard = [2.64, 48]
        }

        const low = index >= 32 && index < 40
        const shoulder = polar(body, -pi / 2 + tilt, low ? 28 : spineLength),
          head = offset(shoulder, 3 + tilt * 6, -16 + 4 * tilt),
          grip = offset(shoulder, ...hand),
          sp = posesAtlas.dashHands[index]
            ? posesAtlas.dashHands[index].map((v) => v / 0.7)
            : hanging
              ? [posesAtlas.hangX / 0.7, -posesAtlas.hangY / 0.7]
              : index >= 48 && index < 52
                ? [posesAtlas.tetherX / 0.7, -posesAtlas.tetherY / 0.7]
                : offset(shoulder, ...offHand)

        hLeg(body, back, back[2], true)
        if (scabbard) drawScabbard(body, tilt, scabbard[0], scabbard[1])
        // Far arm (NO SHIELD!)
        hArm(offset(shoulder, 4, 0), sp, false, 1)

        const cn = offset(shoulder, 0, -5)
        band(shoulder, head, 5, 4, brown)
        headHair(head, q, run, tilt, lift)
        if (index < 32 || (index >= 40 && (index < 80 || index >= 88)))
          at(...shoulder, tilt, () => {
            shape([-6, -4, -19, 12, -32 - 7 * run, 21, -16, 20, -9, 25, 3, 9], '#935529')
            path([-9, 0, -29, 19, -18, 16, -5, 13], gold)
          })
        hLeg(offset(body, -2, 0), front, front[2], false)
        drawTorso(body, tilt, spineLength, low, !low && (index < 80 || index >= 88))
        scarf(...cn, q, run, force)
        drawNeckScarf(cn, tilt)
        // Curved tachi (hidden on tuck roll frames 36-39 just like poses.png)
        if (index < 36 || index >= 40) drawTachi(grip, theta, bladeLen, 1)
        hArm(offset(shoulder, -6, 0), grip, true, 1)
        drawPauldron(shoulder, tilt)
      }

      // --- 06A 32-Color Cold-Light Quantization & Cyan Top-Edge Rim Grade ---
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

      const lut = new Map()
      function grade(c) {
        const ctx = c.getContext('2d', { willReadFrequently: true }),
          data = ctx.getImageData(0, 0, c.width, c.height),
          d = data.data,
          w = c.width
        const al = new Uint8Array(d.length / 4)
        for (let i = 0; i < d.length; i += 4) al[i / 4] = d[i + 3]
        for (let i = 0; i < d.length; i += 4) {
          const a = al[i / 4],
            j = i / 4
          if (a < 105) {
            d[i + 3] = 0
            continue
          }
          const k = (d[i] >> 3) * 1024 + (d[i + 1] >> 3) * 32 + (d[i + 2] >> 3)
          if (!lut.has(k)) {
            let v = 1e10,
              b = 0
            pal.forEach((col, t) => {
              const s =
                ((d[i] & 248) + 4 - col[0]) ** 2 +
                1.2 * ((d[i + 1] & 248) + 4 - col[1]) ** 2 +
                ((d[i + 2] & 248) + 4 - col[2]) ** 2
              if (s < v) {
                v = s
                b = t
              }
            })
            lut.set(k, b)
          }
          const color = pal[lut.get(k)]
          d[i] = color[0]
          d[i + 1] = color[1]
          d[i + 2] = color[2]
          if (al[j - w] < 85 && a > 128 && d[i] < 100) {
            d[i] = 89
            d[i + 1] = 178
            d[i + 2] = 212
          }
          d[i + 3] = 255
        }
        ctx.putImageData(data, 0, 0)
      }

      function verifyCellBorders(canvas, atlas, label) {
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data
        const issues = []
        for (let row = 0; row < atlas.rows; row++) {
          for (let col = 0; col < atlas.columns; col++) {
            const idx = row * atlas.columns + col
            const x0 = col * atlas.width,
              y0 = row * atlas.height
            let hit = null
            for (let u = 0; u < atlas.width && !hit; u++) {
              if (pixels[4 * (y0 * canvas.width + (x0 + u)) + 3]) hit = `top u=${u}`
              if (pixels[4 * ((y0 + atlas.height - 1) * canvas.width + (x0 + u)) + 3])
                hit = `bottom u=${u}`
            }
            for (let v = 0; v < atlas.height && !hit; v++) {
              if (pixels[4 * ((y0 + v) * canvas.width + x0) + 3]) hit = `left v=${v}`
              if (pixels[4 * ((y0 + v) * canvas.width + (x0 + atlas.width - 1)) + 3]) hit = `right v=${v}`
            }
            if (hit) issues.push(`${label} frame ${idx} (${hit})`)
          }
        }
        return issues
      }

      // Render ls-strikes.webp
      const strikes = document.createElement('canvas')
      strikes.width = strikesAtlas.columns * strikesAtlas.width
      strikes.height = strikesAtlas.rows * strikesAtlas.height
      g = strikes.getContext('2d', { willReadFrequently: true })
      g.lineJoin = 'round'
      const bladePoints = []
      for (let i = 0; i < strikesAtlas.columns * strikesAtlas.rows; i++) {
        g.save()
        g.translate(
          (i % strikesAtlas.columns) * strikesAtlas.width + strikesAtlas.footX,
          Math.floor(i / strikesAtlas.columns) * strikesAtlas.height + strikesAtlas.footY,
        )
        g.scale(0.7, 0.7)
        bladePoints.push(drawCombatFrame(i))
        g.restore()
      }
      grade(strikes)
      const strikesIssues = verifyCellBorders(strikes, strikesAtlas, 'ls-strikes')

      // Render ls-poses.png
      const poses = document.createElement('canvas')
      poses.width = posesAtlas.columns * posesAtlas.width
      poses.height = posesAtlas.rows * posesAtlas.height
      g = poses.getContext('2d', { willReadFrequently: true })
      g.lineJoin = 'round'
      for (let i = 0; i < posesAtlas.columns * posesAtlas.rows; i++) {
        g.save()
        g.translate(
          (i % posesAtlas.columns) * posesAtlas.width + posesAtlas.footX,
          Math.floor(i / posesAtlas.columns) * posesAtlas.height + posesAtlas.footY,
        )
        g.scale(0.7, 0.7)
        drawPoseFrame(i)
        g.restore()
      }
      grade(poses)
      const posesIssues = verifyCellBorders(poses, posesAtlas, 'ls-poses')

      // Optional annotated contact sheet for visual inspection
      let previewUrl = null
      if (makePreview) {
        const pv = document.createElement('canvas')
        pv.width = strikes.width
        pv.height = strikes.height
        const pg = pv.getContext('2d')
        pg.fillStyle = '#182436'
        pg.fillRect(0, 0, pv.width, pv.height)
        for (let i = 0; i < 64; i++) {
          const col = i % 8,
            row = Math.floor(i / 8)
          const x0 = col * strikesAtlas.width,
            y0 = row * strikesAtlas.height
          pg.fillStyle = (col + row) % 2 ? '#1c2a3e' : '#162233'
          pg.fillRect(x0, y0, strikesAtlas.width, strikesAtlas.height)
          // Ground floor line & foot anchor crosshair
          const fx = x0 + strikesAtlas.footX,
            fy = y0 + strikesAtlas.footY
          pg.strokeStyle = '#335577'
          pg.lineWidth = 1
          pg.beginPath()
          pg.moveTo(x0, fy)
          pg.lineTo(x0 + strikesAtlas.width, fy)
          pg.moveTo(fx, y0 + 16)
          pg.lineTo(fx, y0 + strikesAtlas.height)
          pg.stroke()
          pg.strokeStyle = '#26384f'
          pg.strokeRect(x0 + 0.5, y0 + 0.5, strikesAtlas.width - 1, strikesAtlas.height - 1)
        }
        pg.drawImage(strikes, 0, 0)
        // Overlay blade telemetry vector (subtle cyan line + gold grip dot + red tip dot) & labels
        pg.font = 'bold 12px monospace'
        for (let i = 0; i < 64; i++) {
          const col = i % 8,
            row = Math.floor(i / 8)
          const x0 = col * strikesAtlas.width,
            y0 = row * strikesAtlas.height
          const fx = x0 + strikesAtlas.footX,
            fy = y0 + strikesAtlas.footY
          const [gx, gy, tx, ty] = bladePoints[i]
          pg.strokeStyle = 'rgba(126, 232, 255, 0.45)'
          pg.lineWidth = 1.5
          pg.beginPath()
          pg.moveTo(fx + gx, fy + gy)
          pg.lineTo(fx + tx, fy + ty)
          pg.stroke()
          pg.fillStyle = '#ffbf56'
          pg.fillRect(fx + gx - 1.5, fy + gy - 1.5, 3, 3)
          pg.fillStyle = '#ff4a2e'
          pg.fillRect(fx + tx - 1.5, fy + ty - 1.5, 3, 3)
          pg.fillStyle = '#d5e7da'
          pg.fillText(COMBAT_LABELS[i], x0 + 5, y0 + 14)
        }
        previewUrl = pv.toDataURL('image/png')
      }

      return {
        strikesUrl: strikes.toDataURL('image/webp', 1),
        strikesSize: [strikes.width, strikes.height],
        posesUrl: poses.toDataURL('image/png'),
        posesSize: [poses.width, poses.height],
        bladePoints,
        strikesIssues,
        posesIssues,
        previewUrl,
      }
    },
    { posesAtlas: SHEET, strikesAtlas: LS_STRIKES, makePreview: !!previewPath },
  )

  if (result.strikesIssues.length || result.posesIssues.length) {
    console.error('Cell edge clipping detected:')
    for (const msg of [...result.strikesIssues, ...result.posesIssues]) console.error('  -', msg)
    if (previewPath && result.previewUrl) {
      writeFileSync(previewPath, Buffer.from(result.previewUrl.split(',')[1], 'base64'))
    }
    process.exitCode = 1
  } else {
    const strikesBuf = Buffer.from(result.strikesUrl.split(',')[1], 'base64')
    const posesBuf = Buffer.from(result.posesUrl.split(',')[1], 'base64')
    writeFileSync('public/assets/hunter/ls-strikes.webp', strikesBuf)
    writeFileSync('public/assets/hunter/ls-poses.png', posesBuf)

    const tsLines = [
      '// Generated by scripts/longsword-hunter.mjs — DO NOT EDIT BY HAND.',
      '// Blade telemetry per frame of public/assets/hunter/ls-strikes.webp (8x8 grid, 224x176 cells).',
      '// Coordinates are logical pixels relative to foot anchor (96, 152), facing right (+X right, +Y down).',
      '// Format: [gripX, gripY, tipX, tipY, theta] where grip is the tsuba blade-base and theta = atan2(tipY - gripY, tipX - gripX).',
      'export const LS_STRIKES = {',
      `  columns: ${LS_STRIKES.columns},`,
      `  rows: ${LS_STRIKES.rows},`,
      `  width: ${LS_STRIKES.width},`,
      `  height: ${LS_STRIKES.height},`,
      `  footX: ${LS_STRIKES.footX},`,
      `  footY: ${LS_STRIKES.footY},`,
      '} as const',
      '',
      'export type LsBladePoint = readonly [gripX: number, gripY: number, tipX: number, tipY: number, theta: number]',
      '',
      'export const lsBladePoints: readonly LsBladePoint[] = [',
      ...result.bladePoints.map(
        (pt, idx) =>
          `  [${pt[0]}, ${pt[1]}, ${pt[2]}, ${pt[3]}, ${pt[4]}], // ${idx.toString().padStart(2, '0')}`,
      ),
      '] as const',
      '',
    ]
    writeFileSync('src/combat/ls-blade-points.ts', tsLines.join('\n'))

    if (previewPath && result.previewUrl) {
      writeFileSync(previewPath, Buffer.from(result.previewUrl.split(',')[1], 'base64'))
    }

    console.log(
      `Generated public/assets/hunter/ls-strikes.webp (${result.strikesSize.join('x')}, ${strikesBuf.length} bytes)`,
    )
    console.log(
      `Generated public/assets/hunter/ls-poses.png (${result.posesSize.join('x')}, ${posesBuf.length} bytes)`,
    )
    console.log(`Generated src/combat/ls-blade-points.ts (${result.bladePoints.length} entries)`)
  }
} finally {
  await browser.close()
}
