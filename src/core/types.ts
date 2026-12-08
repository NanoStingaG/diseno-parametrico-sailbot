// Tipos del modelo de diseño del trimarán.
// Sistema de referencia (cuerpo): x hacia proa desde la popa del casco central,
// y positiva hacia estribor desde crujía, z hacia arriba desde la línea base
// (punto más bajo de la quilla del casco central). Sistema levógiro: los signos
// de escora y momentos se definen explícitamente en cada módulo.

/** Tres estaciones (L/4, L/2, 3L/4). */
export interface Stations {
  q1: number
  q2: number
  q3: number
}

export interface HullShape {
  /** Eslora (m) */
  L: number
  /** Manga en L/4, L/2, 3L/4 (m) */
  B: Stations
  /** Calado de la forma en L/4, L/2, 3L/4 (m), desde la quilla hasta la flotación de diseño */
  T: Stations
  /** Puntal en L/4, L/2, 3L/4 (m), altura de cubierta sobre la quilla */
  D: Stations
  /** Exponente de la superelipse de la sección bajo la flotación de diseño */
  n: number
  /** Simetría proa-popa: si es true, q3 = q1 */
  symmetric: boolean
  /**
   * Forma de la sección: superelipse bajo la flotación de diseño con costados verticales (por defecto) o círculo
   * de diámetro B (cuerpo de revolución de eje recto; T y D no se usan).
   */
  section?: 'superellipse' | 'circle'
  /**
   * Sólo con sección circular: tubo de diámetro constante B en L/2 y puntas de proa y popa de esta longitud (m),
   * en ojiva tangente que acaba en punta.
   */
  tipLength?: number
  /**
   * Forma tomada de un modelo 3D (sólo el casco central): el identificador de un modelo incluido en la
   * herramienta o la tabla de secciones de uno cargado. Si existe, sustituye a B, T, D y n, y fija la eslora.
   */
  model?: HullModel | string | null
}

/**
 * Casco definido por una tabla de secciones sacada de una malla 3D: en cada estación, la altura del fondo y de
 * la cubierta sobre el punto más bajo del casco y la semimanga en niveles repartidos entre ambas.
 */
export interface HullModel {
  name: string
  /** Eslora (m) */
  L: number
  /** Estaciones (m desde la popa) */
  x: number[]
  /** Altura del fondo de cada estación sobre el punto más bajo del casco (m) */
  zBot: number[]
  /** Altura de la cubierta de cada estación sobre el punto más bajo del casco (m) */
  zTop: number[]
  /** Niveles normalizados entre el fondo (0) y la cubierta (1) */
  s: number[]
  /** Semimanga [estación][nivel] (m) */
  hb: number[][]
}

export interface OutriggerParams extends HullShape {
  /** Distancia de crujía al eje del patín (m) */
  y: number
  /** Posición longitudinal del centro del patín respecto a la popa del casco central (m) */
  x: number
  /** Altura de la quilla del patín (punto más bajo) sobre la línea base (m) */
  z: number
  /** Modo de definición: dimensiones o volumen objetivo */
  volumeMode: boolean
  /** Volumen objetivo de cada patín (m³), sólo en volumeMode */
  targetVolume: number
}

/** Familia del perfil de quilla y timón: NACA 4 cifras simétrico, NACA 63A-0xx o perfil .dat cargado. */
export type FoilFamily = 'naca00' | 'naca63a' | 'custom'

export interface FoilAppendage {
  /** Envergadura / calado bajo el casco (m) */
  span: number
  /** Cuerda en la raíz (m) */
  rootChord: number
  /** Cuerda en la punta (m) */
  tipChord: number
  /** Espesor relativo t/c (en un perfil cargado, el suyo) */
  thickness: number
  /** Posición longitudinal del 1/4 de cuerda en la raíz (m) */
  x: number
  /** Flecha del 1/4 de cuerda (grados, positiva hacia popa) */
  sweep: number
  /** Familia del perfil */
  family: FoilFamily
  /** Nombre del perfil */
  profileName: string
  /** Coordenadas del perfil cargado (se conservan aunque se elija una familia NACA), cuerda unidad */
  profile?: { x: number; y: number }[]
  /** Nombre y espesor del perfil cargado */
  customName?: string
  customThickness?: number
  /** Espesor relativo en la punta (t/c). Entre secciones el espesor absoluto varía linealmente. Sólo con perfiles NACA */
  tipThickness?: number
  /**
   * Planta quebrada en dos tramos: el superior baja de la raíz hasta `depth` con la flecha `sweep` de la orza y
   * acaba con la cuerda `chord`; el inferior sigue hasta la punta con la flecha `kink.sweep`.
   */
  kink?: FoilKink
}

export interface FoilKink {
  enabled: boolean
  /** Profundidad del quiebro bajo la raíz (m) */
  depth: number
  /** Cuerda en el quiebro (m) */
  chord: number
  /** Flecha del 1/4 de cuerda del tramo inferior (grados, positiva hacia popa) */
  sweep: number
  /** Espesor relativo en el quiebro (t/c) */
  thickness: number
}

export interface BulbParams {
  enabled: boolean
  mass: number
  length: number
  diameter: number
  /** Posición longitudinal del centro del bulbo respecto al 1/4 de cuerda de la punta de la quilla (m) */
  dx: number
}

export interface SailParams {
  /** Cuerda inferior (m) */
  rootChord: number
  /** Cuerda superior (m) */
  tipChord: number
  /** Altura (m) */
  height: number
  /** Holgura entre el pie de la vela y la cubierta (m) */
  gap: number
  /** Posición longitudinal del eje de giro (m) */
  x: number
  /** Posición del eje en la cuerda (fracción, 0 = borde de ataque) */
  pivot: number
  /** Flecha del borde de ataque (grados) */
  sweep: number
  /** Torsión de punta (grados, positiva reduce el ángulo de ataque en la punta) */
  twist: number
  /** Espesor relativo del perfil t/c */
  thickness: number
  /** Nombre del perfil */
  profileName: string
  /** Masa de la vela (kg) */
  mass: number
  /** Altura del CG de la vela sobre la cubierta (m) */
  cgHeight: number
  /** CL máximo 2D sin polar */
  clMax: number
}

export interface TailParams {
  chord: number
  span: number
  /** Distancia del eje de giro al 1/4 de cuerda de la cola (m) */
  arm: number
  /** Altura de la parte inferior de la cola sobre la cubierta (m) */
  height: number
  /** Espesor relativo del perfil t/c */
  thickness: number
  /** Ángulo de la cola respecto a la vela (grados) */
  angle: number
  /** Masa de la cola (kg) */
  mass: number
  /** Masa del contrapeso (kg) */
  counterweight: number
  /** Distancia del contrapeso por delante del eje (m) */
  counterweightArm: number
  /** CL máximo conservador de la cola */
  clMax: number
}

export interface MassItem {
  name: string
  mass: number
  x: number
  y: number
  z: number
}

export interface MassParams {
  /** Modo simple: masa total + CG */
  simple: boolean
  total: number
  cg: { x: number; y: number; z: number }
  items: MassItem[]
}

export type ImagePlane = 'sea' | 'deck' | 'none'
export type SailControl = 'tail' | 'alpha' | 'optimize'

export interface EnvParams {
  /** Velocidad del viento real a la altura de referencia (m/s) */
  tws: number
  /** Ángulo del viento real respecto a la proa (grados); viento por babor */
  twa: number
  zRef: number
  z0: number
  gradient: boolean
  rhoAir: number
  rhoWater: number
  nuAir: number
  nuWater: number
}

export interface ControlParams {
  mode: SailControl
  /** Ángulo de ataque impuesto (grados), modo 'alpha' */
  alpha: number
  /** Escora máxima admisible para optimizar (grados) */
  maxHeel: number
  /** Inmersión máxima del patín de sotavento para optimizar (fracción del volumen) */
  maxAmaImmersion: number
}

export type PolarSource = 'auto' | 'panel'
export type AeroMethod = 'llt' | 'vlm'

export interface NumericParams {
  sailSpan: number
  sailChord: number
  tailSpan: number
  tailChord: number
  sections: number
  imagePlane: ImagePlane
  /** Origen de las polares 2D: automático (cargadas > tabla XFOIL > paneles) o siempre paneles 2D */
  polarSource: PolarSource
  /** Paneles del perfil 2D */
  foilPanels: number
  /** Criterio de transición eⁿ */
  ncrit: number
  /** Iteraciones del acoplamiento viscoso del perfil 2D */
  couplingIter: number
  /** Iteraciones máximas del cálculo aerodinámico no lineal (línea sustentadora o VLM) */
  vlmIter: number
  /** Método aerodinámico de la vela y la cola: línea sustentadora (por defecto) o VLM (verificación) */
  aeroMethod: AeroMethod
}

export interface Polar2D {
  /** Puntos (alpha grados, cl, cd, cm) */
  points: { alpha: number; cl: number; cd: number; cm?: number }[]
  reynolds?: number
  name?: string
}

export interface LimitParams {
  /** Umbral de aviso de reserva de flotabilidad del patín (% del desplazamiento) */
  amaReserveMin: number
  maxHeelWarn: number
}

export interface Design {
  name: string
  hull: HullShape
  ama: OutriggerParams
  keel: FoilAppendage
  bulb: BulbParams
  rudder: FoilAppendage
  sail: SailParams
  tail: TailParams
  mass: MassParams
  env: EnvParams
  control: ControlParams
  numeric: NumericParams
  limits: LimitParams
  /** Coeficiente de calibración de la resistencia */
  resistanceFactor: number
  /** CdA de cascos, brazos y equipos expuestos al viento (m²) */
  windageCdA: number
  /** Altura del centro de la resistencia aerodinámica de cascos sobre la línea base (m) */
  windageZ: number
  /** Polares 2D cargadas de la vela (una por Reynolds) */
  sailPolars?: Polar2D[]
  /** Coordenadas del perfil cargado (para dibujarlo) */
  sailProfile?: { x: number; y: number }[]
}
