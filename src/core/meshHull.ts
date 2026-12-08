// Lectura de mallas OBJ / STL y paso a la geometría de la herramienta: tabla de secciones del casco
// central y parámetros de la orza (planta en uno o dos tramos, espesor relativo variable).
import type { FoilAppendage, HullModel } from './types'

export interface Mesh {
  /** x, y, z por vértice */
  pos: Float64Array
  /** tres índices por triángulo */
  tri: Uint32Array
}

/** OBJ de texto: vértices «v» y caras «f» (polígonos en abanico). */
export function parseObj(text: string): Mesh {
  const pos: number[] = []
  const tri: number[] = []
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (line.startsWith('v ')) {
      const p = line.split(/\s+/)
      pos.push(Number(p[1]), Number(p[2]), Number(p[3]))
    } else if (line.startsWith('f ')) {
      const nv = pos.length / 3
      const idx = line
        .split(/\s+/)
        .slice(1)
        .map((t) => {
          const i = parseInt(t.split('/')[0], 10)
          return i < 0 ? nv + i : i - 1
        })
      for (let k = 1; k + 1 < idx.length; k++) tri.push(idx[0], idx[k], idx[k + 1])
    }
  }
  return { pos: Float64Array.from(pos), tri: Uint32Array.from(tri) }
}

/** STL binario o de texto. */
export function parseStl(buf: ArrayBuffer): Mesh {
  const dv = new DataView(buf)
  const n = buf.byteLength >= 84 ? dv.getUint32(80, true) : 0
  if (buf.byteLength >= 84 && 84 + n * 50 === buf.byteLength) {
    const pos = new Float64Array(n * 9)
    for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) pos[9 * i + k] = dv.getFloat32(84 + 50 * i + 12 + 4 * k, true)
    return weld(pos)
  }
  const text = new TextDecoder().decode(buf)
  const v: number[] = []
  for (const m of text.matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)) v.push(Number(m[1]), Number(m[2]), Number(m[3]))
  return weld(Float64Array.from(v))
}

/** Une los vértices repetidos de una sopa de triángulos (STL) para poder separar las piezas. */
function weld(soup: Float64Array): Mesh {
  const map = new Map<string, number>()
  const pos: number[] = []
  const tri = new Uint32Array(soup.length / 3)
  for (let i = 0; i < soup.length / 3; i++) {
    const x = soup[3 * i]
    const y = soup[3 * i + 1]
    const z = soup[3 * i + 2]
    const key = `${x.toPrecision(7)},${y.toPrecision(7)},${z.toPrecision(7)}`
    let id = map.get(key)
    if (id === undefined) {
      id = pos.length / 3
      map.set(key, id)
      pos.push(x, y, z)
    }
    tri[i] = id
  }
  return { pos: Float64Array.from(pos), tri }
}

export interface Shell {
  /** triángulos de la pieza, nueve coordenadas cada uno */
  tris: Float64Array
  volume: number
  min: [number, number, number]
  max: [number, number, number]
}

/** Separa la malla en piezas conexas (casco, orza, herrajes...) ordenadas de mayor a menor volumen. */
export function splitShells(m: Mesh): Shell[] {
  const nv = m.pos.length / 3
  // vértices coincidentes (OBJ con vértices repetidos) cuentan como el mismo
  const canon = new Int32Array(nv)
  const seen = new Map<string, number>()
  for (let i = 0; i < nv; i++) {
    const key = `${m.pos[3 * i].toPrecision(7)},${m.pos[3 * i + 1].toPrecision(7)},${m.pos[3 * i + 2].toPrecision(7)}`
    const c = seen.get(key)
    if (c === undefined) {
      seen.set(key, i)
      canon[i] = i
    } else canon[i] = c
  }
  const parent = Int32Array.from({ length: nv }, (_, i) => i)
  const find = (a: number) => {
    while (parent[a] !== a) {
      parent[a] = parent[parent[a]]
      a = parent[a]
    }
    return a
  }
  const nt = m.tri.length / 3
  for (let t = 0; t < nt; t++) {
    const a = find(canon[m.tri[3 * t]])
    for (let k = 1; k < 3; k++) {
      const b = find(canon[m.tri[3 * t + k]])
      if (a !== b) parent[b] = a
    }
  }
  const groups = new Map<number, number[]>()
  for (let t = 0; t < nt; t++) {
    const r = find(canon[m.tri[3 * t]])
    let g = groups.get(r)
    if (!g) groups.set(r, (g = []))
    g.push(t)
  }
  const shells: Shell[] = []
  for (const ts of groups.values()) {
    const tris = new Float64Array(ts.length * 9)
    const min: [number, number, number] = [Infinity, Infinity, Infinity]
    const max: [number, number, number] = [-Infinity, -Infinity, -Infinity]
    let vol = 0
    ts.forEach((t, j) => {
      for (let k = 0; k < 3; k++) {
        const v = m.tri[3 * t + k]
        for (let c = 0; c < 3; c++) {
          const x = m.pos[3 * v + c]
          tris[9 * j + 3 * k + c] = x
          if (x < min[c]) min[c] = x
          if (x > max[c]) max[c] = x
        }
      }
      const o = 9 * j
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = tris.subarray(o, o + 9)
      vol += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6
    })
    shells.push({ tris, volume: Math.abs(vol), min, max })
  }
  return shells.sort((a, b) => b.volume - a.volume)
}

/** Orientación de la malla respecto al barco. */
export interface MeshFrame {
  /** Metros por unidad del fichero */
  scale: number
  /** Ejes del fichero que son eslora, manga y altura */
  axes: [number, number, number]
  /** Signo del eje de eslora que apunta a proa y del eje vertical que apunta arriba */
  bow: 1 | -1
  up: 1 | -1
}

export const UNIT_OPTIONS = [
  { value: 1, label: 'metros' },
  { value: 0.01, label: 'centímetros' },
  { value: 0.001, label: 'milímetros' },
  { value: 0.0254, label: 'pulgadas' },
]

/**
 * Orientación probable: la eslora es el eje más largo del casco; la manga, el eje en el que el casco es
 * simétrico; la orza cuelga hacia abajo y su borde de ataque es el extremo más grueso del perfil.
 * Las unidades se eligen para que la eslora quede entre 0,4 y 8 m.
 */
export function guessFrame(shells: Shell[]): MeshFrame {
  const hull = shells[0]
  const ext = [0, 1, 2].map((c) => hull.max[c] - hull.min[c])
  const ax = ext.indexOf(Math.max(...ext))
  const others = [0, 1, 2].filter((c) => c !== ax)
  // asimetría de los vértices respecto al centro de la caja en cada eje transversal
  const asym = others.map((c) => {
    const mid = 0.5 * (hull.min[c] + hull.max[c])
    let s = 0
    for (let i = c; i < hull.tris.length; i += 3) s += hull.tris[i] - mid
    return Math.abs(s / (hull.tris.length / 3)) / Math.max(1e-12, ext[c])
  })
  const beam = asym[0] <= asym[1] ? others[0] : others[1]
  const vert = beam === others[0] ? others[1] : others[0]
  const L = ext[ax]
  const scale = [1, 0.01, 0.001].find((s) => L * s >= 0.4 && L * s <= 8) ?? 1
  let up: 1 | -1 = 1
  let bow: 1 | -1 = 1
  const keel = findKeelShell(shells, beam)
  if (keel) {
    const hc = 0.5 * (hull.min[vert] + hull.max[vert])
    const kc = 0.5 * (keel.min[vert] + keel.max[vert])
    up = kc < hc ? 1 : -1
    // el espesor máximo del perfil queda más cerca del borde de ataque
    const zMid = 0.5 * (keel.min[vert] + keel.max[vert])
    const seg = sliceShell(keel.tris, vert, zMid)
    if (seg.length) {
      let lo = Infinity
      let hi = -Infinity
      let tMax = -1
      let xAtT = 0
      const yc = 0.5 * (keel.min[beam] + keel.max[beam])
      for (const p of seg) {
        const xa = p[ax]
        lo = Math.min(lo, xa)
        hi = Math.max(hi, xa)
        const t = Math.abs(p[beam] - yc)
        if (t > tMax) {
          tMax = t
          xAtT = xa
        }
      }
      bow = xAtT - lo > hi - xAtT ? 1 : -1
    }
  }
  return { scale, axes: [ax, beam, vert], bow, up }
}

/** La orza: la mayor pieza estrecha (menos de 1/3 de la manga del casco) que cuelga bajo el casco. */
function findKeelShell(shells: Shell[], beamAxis: number): Shell | null {
  const hull = shells[0]
  const B = hull.max[beamAxis] - hull.min[beamAxis]
  for (const s of shells.slice(1)) {
    const b = s.max[beamAxis] - s.min[beamAxis]
    const ext = [0, 1, 2].map((c) => s.max[c] - s.min[c])
    if (b < B / 3 && Math.max(...ext) > B * 0.8) return s
  }
  return null
}

/** Puntos de corte de los triángulos con el plano coord[axis] = v. */
function sliceShell(tris: Float64Array, axis: number, v: number): number[][] {
  const out: number[][] = []
  for (let o = 0; o < tris.length; o += 9) {
    for (let k = 0; k < 3; k++) {
      const a = o + 3 * k
      const b = o + 3 * ((k + 1) % 3)
      const sa = tris[a + axis] - v
      const sb = tris[b + axis] - v
      if (sa < 0 !== sb < 0) {
        const u = sa / (sa - sb)
        out.push([0, 1, 2].map((c) => tris[a + c] + u * (tris[b + c] - tris[a + c])))
      }
    }
  }
  return out
}

/** Pasa los triángulos al sistema del barco: x a proa desde la popa del casco, y a estribor, z arriba. */
function toBoat(sh: Shell, f: MeshFrame, origin: { x: number; y: number; z: number }): Float64Array {
  const [ax, bm, vt] = f.axes
  const out = new Float64Array(sh.tris.length)
  for (let i = 0; i < sh.tris.length; i += 3) {
    out[i] = f.bow * sh.tris[i + ax] * f.scale - origin.x
    out[i + 1] = sh.tris[i + bm] * f.scale - origin.y
    out[i + 2] = f.up * sh.tris[i + vt] * f.scale - origin.z
  }
  return out
}

export interface MeshImport {
  hull: HullModel
  /** Parámetros de la orza si la malla la trae como pieza aparte */
  keel: Partial<FoilAppendage> | null
  /** Resumen para mostrar */
  info: { L: number; B: number; D: number; volume: number; shells: number }
}

const NX = 60
const NS = 24

/** Tabla de secciones del casco central y orza (si la hay) a partir de las piezas de la malla. */
export function importMesh(shells: Shell[], f: MeshFrame, name: string): MeshImport {
  const hullSh = shells[0]
  const [ax, bm, vt] = f.axes
  const xs = [hullSh.min[ax], hullSh.max[ax]].map((v) => f.bow * v * f.scale)
  const zs = [hullSh.min[vt], hullSh.max[vt]].map((v) => f.up * v * f.scale)
  const origin = { x: Math.min(...xs), y: 0.5 * (hullSh.min[bm] + hullSh.max[bm]) * f.scale, z: Math.min(...zs) }
  const T = toBoat(hullSh, f, origin)
  const L = Math.max(...xs) - Math.min(...xs)
  const s = Array.from({ length: NS + 1 }, (_, k) => 0.5 - 0.5 * Math.cos((Math.PI * k) / NS))
  const stX: number[] = []
  const zBot: number[] = []
  const zTop: number[] = []
  const hb: number[][] = []
  // extremos: el punto más a popa y más a proa del casco
  const endZ = (sign: number) => {
    let best = Infinity
    let z = 0
    for (let i = 0; i < T.length; i += 3) {
      const d = sign > 0 ? L - T[i] : T[i]
      if (d < best) {
        best = d
        z = T[i + 2]
      }
    }
    return z
  }
  for (let i = 0; i <= NX; i++) {
    const x = (L * i) / NX
    stX.push(x)
    if (i === 0 || i === NX) {
      const z = endZ(i === 0 ? -1 : 1)
      zBot.push(z)
      zTop.push(z)
      hb.push(s.map(() => 0))
      continue
    }
    const seg = segments(T, x)
    let lo = Infinity
    let hi = -Infinity
    for (const g of seg) {
      lo = Math.min(lo, g[1], g[3])
      hi = Math.max(hi, g[1], g[3])
    }
    if (!Number.isFinite(lo)) {
      zBot.push(0)
      zTop.push(0)
      hb.push(s.map(() => 0))
      continue
    }
    zBot.push(lo)
    zTop.push(hi)
    hb.push(
      s.map((sk) => {
        const z = lo + Math.min(Math.max(sk, 1e-4), 1 - 1e-4) * (hi - lo)
        let b = 0
        for (const g of seg) {
          const [y1, z1, y2, z2] = g
          if (z1 < z !== z2 < z) b = Math.max(b, Math.abs(y1 + ((z - z1) / (z2 - z1)) * (y2 - y1)))
        }
        return b
      }),
    )
  }
  const r4 = (v: number) => Math.round(v * 1e4) / 1e4
  const hull: HullModel = {
    name,
    L: r4(L),
    x: stX.map(r4),
    zBot: zBot.map(r4),
    zTop: zTop.map(r4),
    s: s.map((v) => Math.round(v * 1e5) / 1e5),
    hb: hb.map((row) => row.map(r4)),
  }
  let B = 0
  for (const row of hb) B = Math.max(B, 2 * Math.max(...row))
  const keelSh = findKeelShell(shells, bm)
  const keel = keelSh ? keelFromShell(toBoat(keelSh, f, origin), hull) : null
  return {
    hull,
    keel,
    info: { L, B, D: Math.max(...zTop), volume: hullSh.volume * f.scale ** 3, shells: shells.length },
  }
}

/** Segmentos (y1, z1, y2, z2) del corte de los triángulos con el plano x. */
function segments(T: Float64Array, x: number): number[][] {
  const out: number[][] = []
  for (let o = 0; o < T.length; o += 9) {
    const p: number[] = []
    for (let k = 0; k < 3; k++) {
      const a = o + 3 * k
      const b = o + 3 * ((k + 1) % 3)
      const sa = T[a] - x
      const sb = T[b] - x
      if (sa < 0 !== sb < 0) {
        const u = sa / (sa - sb)
        p.push(T[a + 1] + u * (T[b + 1] - T[a + 1]), T[a + 2] + u * (T[b + 2] - T[a + 2]))
      }
    }
    if (p.length === 4) out.push(p)
  }
  return out
}

/** Fondo del casco (z) en la estación x por interpolación de la tabla. */
export function modelBottom(m: HullModel, x: number): number {
  const i = Math.min(m.x.length - 2, Math.max(0, Math.floor((x / m.L) * (m.x.length - 1))))
  const w = Math.min(1, Math.max(0, (x - m.x[i]) / (m.x[i + 1] - m.x[i])))
  return (1 - w) * m.zBot[i] + w * m.zBot[i + 1]
}

/** Ajuste por mínimos cuadrados de una recta y = a + b·t; devuelve también la suma de residuos². */
function lineFit(t: number[], y: number[]) {
  const n = t.length
  const mt = t.reduce((a, b) => a + b, 0) / n
  const my = y.reduce((a, b) => a + b, 0) / n
  let sxy = 0
  let sxx = 0
  for (let i = 0; i < n; i++) {
    sxy += (t[i] - mt) * (y[i] - my)
    sxx += (t[i] - mt) ** 2
  }
  const b = sxx > 0 ? sxy / sxx : 0
  const a = my - b * mt
  let sse = 0
  for (let i = 0; i < n; i++) sse += (y[i] - a - b * t[i]) ** 2
  return { a, b, sse }
}

/**
 * Parámetros de la orza a partir de su pieza (en ejes del barco): cortes horizontales entre la raíz y la punta,
 * rectas del borde de ataque y de salida en uno o dos tramos (con el quiebro donde mejor ajustan), espesor absoluto
 * lineal en cada tramo (una superficie reglada entre secciones) y familia del perfil por la posición del espesor
 * máximo.
 */
export function keelFromShell(T: Float64Array, hull: HullModel): Partial<FoilAppendage> | null {
  let zMin = Infinity
  let xLo = Infinity
  let xHi = -Infinity
  for (let i = 0; i < T.length; i += 3) {
    zMin = Math.min(zMin, T[i + 2])
    xLo = Math.min(xLo, T[i])
    xHi = Math.max(xHi, T[i])
  }
  // la raíz: el fondo del casco sobre la orza
  const xm = 0.5 * (xLo + xHi)
  const rootZ = modelBottom(hull, xm)
  const span = rootZ - zMin
  if (!(span > 0.02)) return null
  const d: number[] = []
  const le: number[] = []
  const te: number[] = []
  const th: number[] = []
  const xt: number[] = []
  const N = 40
  for (let j = 0; j <= N; j++) {
    // de 2 % a 96 % de la envergadura: fuera quedan el encuentro con el casco y el redondeo de la punta
    const depth = span * (0.02 + (0.94 * j) / N)
    const z = rootZ - depth
    const pts = sliceShell(T, 2, z)
    if (pts.length < 4) continue
    let lo = Infinity
    let hi = -Infinity
    let tMax = 0
    let xAt = 0
    for (const p of pts) {
      lo = Math.min(lo, p[0])
      hi = Math.max(hi, p[0])
      if (Math.abs(p[1]) > tMax) {
        tMax = Math.abs(p[1])
        xAt = p[0]
      }
    }
    const c = hi - lo
    if (c <= 1e-4) continue
    d.push(depth)
    le.push(hi)
    te.push(lo)
    th.push(2 * tMax)
    xt.push((hi - xAt) / c)
  }
  if (d.length < 6) return null
  const one = { le: lineFit(d, le), te: lineFit(d, te) }
  let best: { k: number; sse: number } | null = null
  for (let k = 3; k < d.length - 3; k++) {
    const a1 = lineFit(d.slice(0, k + 1), le.slice(0, k + 1))
    const a2 = lineFit(d.slice(k), le.slice(k))
    const b1 = lineFit(d.slice(0, k + 1), te.slice(0, k + 1))
    const b2 = lineFit(d.slice(k), te.slice(k))
    const sse = a1.sse + a2.sse + b1.sse + b2.sse
    if (!best || sse < best.sse) best = { k, sse }
  }
  const xtMean = xt.reduce((a, b) => a + b, 0) / xt.length
  const family = xtMean < 0.34 ? 'naca00' : 'naca63a'
  const r3 = (v: number) => Math.round(v * 1000) / 1000
  const deg = (v: number) => Math.round((Math.atan(v) * 180) / Math.PI * 10) / 10
  const tcOf = (t: number, c: number) => r3(Math.min(0.3, Math.max(0.04, t / Math.max(c, 1e-6))))
  const base: Partial<FoilAppendage> = { span: r3(span), family }
  // quiebro sólo si una recta deja residuos de más de 1 mm de media y dos tramos los reducen a menos de la quinta parte
  const kinked = best && one.le.sse + one.te.sse > 2 * d.length * 1e-6 && best.sse < 0.2 * (one.le.sse + one.te.sse) && d[best.k] > 0.1 * span && d[best.k] < 0.9 * span
  if (!kinked || !best) {
    const cr = one.le.a - one.te.a
    const ct = one.le.a + one.le.b * span - (one.te.a + one.te.b * span)
    const qcR = one.le.a - 0.25 * cr
    const qcT = one.le.a + one.le.b * span - 0.25 * ct
    const t = lineFit(d, th)
    return {
      ...base,
      rootChord: r3(cr),
      tipChord: r3(ct),
      x: r3(qcR),
      sweep: deg((qcR - qcT) / span),
      thickness: tcOf(t.a, cr),
      tipThickness: tcOf(t.a + t.b * span, ct),
      kink: { enabled: false, depth: r3(span / 2), chord: r3((cr + ct) / 2), sweep: 0, thickness: tcOf(t.a + (t.b * span) / 2, (cr + ct) / 2) },
    }
  }
  const k = best.k
  const a1 = lineFit(d.slice(0, k + 1), le.slice(0, k + 1))
  const a2 = lineFit(d.slice(k), le.slice(k))
  const b1 = lineFit(d.slice(0, k + 1), te.slice(0, k + 1))
  const b2 = lineFit(d.slice(k), te.slice(k))
  // quiebro: donde se cortan las rectas del borde de ataque de los dos tramos
  const dk = Math.abs(a1.b - a2.b) > 1e-6 ? (a2.a - a1.a) / (a1.b - a2.b) : d[k]
  const depthK = Math.min(0.9 * span, Math.max(0.1 * span, dk))
  const LE = (t: number) => (t <= depthK ? a1.a + a1.b * t : a2.a + a2.b * t)
  const TE = (t: number) => (t <= depthK ? b1.a + b1.b * t : b2.a + b2.b * t)
  const cr = LE(0) - TE(0)
  const ck = LE(depthK) - TE(depthK)
  const ct = LE(span) - TE(span)
  const qc = (t: number, c: number) => LE(t) - 0.25 * c
  const t1 = lineFit(d.slice(0, k + 1), th.slice(0, k + 1))
  const t2 = lineFit(d.slice(k), th.slice(k))
  return {
    ...base,
    thickness: tcOf(t1.a, cr),
    tipThickness: tcOf(t2.a + t2.b * span, ct),
    rootChord: r3(cr),
    tipChord: r3(ct),
    x: r3(qc(0, cr)),
    sweep: deg((qc(0, cr) - qc(depthK, ck)) / depthK),
    kink: { enabled: true, depth: r3(depthK), chord: r3(ck), sweep: deg((qc(depthK, ck) - qc(span, ct)) / (span - depthK)), thickness: tcOf(t1.a + t1.b * depthK, ck) },
  }
}
