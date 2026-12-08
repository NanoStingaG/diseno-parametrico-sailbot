import { KNOT } from '../core/math'

export type Field =
  /** factor: valor guardado = valor mostrado × factor (p. ej. nudos → m/s); min, max y step van en unidades mostradas */
  | { kind: 'number'; path: string; label: string; unit?: string; min: number; max: number; step: number; help?: string; sweep?: boolean; factor?: number }
  | { kind: 'bool'; path: string; label: string; help?: string }
  | { kind: 'select'; path: string; label: string; options: { value: string; label: string }[]; help?: string }

export interface Group {
  id: string
  title: string
  fields: Field[]
  note?: string
}

const n = (path: string, label: string, unit: string, min: number, max: number, step: number, help?: string): Extract<Field, { kind: 'number' }> => ({
  kind: 'number',
  path,
  label,
  unit,
  min,
  max,
  step,
  help,
  sweep: true,
})

/** Perfil de quilla o timón: familia NACA o perfil .dat cargado. */
const FAMILY = (path: string): Field => ({
  kind: 'select',
  path,
  label: 'Perfil',
  help: 'La serie 63A es la habitual en las orzas del WRSC (NACA 63A010). Un .dat se carga con el botón de abajo',
  options: [
    { value: 'naca00', label: 'NACA 00xx (4 cifras simétrico)' },
    { value: 'naca63a', label: 'NACA 63A-0xx' },
    { value: 'custom', label: 'Perfil cargado (.dat)' },
  ],
})

/** Parámetros de diseño (ventana Parámetros). */
export const GROUPS: Group[] = [
  {
    id: 'hull',
    title: 'Casco central',
    note: 'Con un modelo 3D (el casco Micro Ruta incluido o un OBJ / STL cargado abajo) la forma es la de la malla y estas medidas no se usan. Sin modelo, casco esbelto paramétrico simétrico proa-popa: los valores en 3L/4 son iguales a los de L/4 y los extremos acaban en punta.',
    fields: [
      n('hull.L', 'Eslora', 'm', 0.5, 3, 0.01),
      n('hull.B.q1', 'Manga en L/4', 'm', 0.02, 0.6, 0.005),
      n('hull.B.q2', 'Manga en L/2', 'm', 0.02, 0.6, 0.005),
      n('hull.T.q1', 'Calado en L/4', 'm', 0.01, 0.4, 0.005),
      n('hull.T.q2', 'Calado en L/2', 'm', 0.01, 0.4, 0.005),
      n('hull.D.q1', 'Puntal en L/4', 'm', 0.05, 0.6, 0.005),
      n('hull.D.q2', 'Puntal en L/2', 'm', 0.05, 0.6, 0.005),
    ],
  },
  {
    id: 'ama',
    title: 'Patines',
    note: 'Patines de tubo de sección circular constante, con puntas de proa y popa en ojiva (de 30 cm como máximo). Se definen por el diámetro del tubo o, si se marca, por el volumen de cada patín (el diámetro sale de él).',
    fields: [
      n('ama.y', 'Distancia de crujía al patín', 'm', 0.2, 2, 0.01),
      n('ama.x', 'Posición longitudinal del centro', 'm', 0, 3, 0.01),
      n('ama.z', 'Altura del punto más bajo del patín', 'm', -0.2, 0.4, 0.005, 'Sobre la línea base del casco central; controla cuánto tocan el agua en reposo'),
      n('ama.L', 'Eslora', 'm', 0.3, 3, 0.01),
      n('ama.B.q2', 'Diámetro del tubo', 'm', 0.02, 0.4, 0.005),
      n('ama.tipLength', 'Longitud de cada punta (proa y popa)', 'm', 0.02, 0.3, 0.01, 'Transición del tubo a la punta, de 30 cm como máximo'),
      { kind: 'bool', path: 'ama.volumeMode', label: 'Definir por volumen en vez de por diámetro' },
      n('ama.targetVolume', 'Volumen de cada patín', 'm³', 0.001, 0.1, 0.0005),
    ],
  },
  {
    id: 'keel',
    title: 'Quilla y bulbo',
    note: 'El perfil (NACA 00xx, NACA 63A-0xx o un .dat) y su espesor cambian la sustentación, la pérdida, la resistencia y el volumen; la flecha inclina la quilla hacia popa. Con quiebro, la planta tiene dos tramos (el superior con la flecha de arriba). Entre secciones el espesor absoluto varía linealmente; las polares son las del espesor relativo medio. El diámetro del bulbo sale de su masa (plomo) y su longitud.',
    fields: [
      FAMILY('keel.family'),
      n('keel.thickness', 'Espesor relativo en la raíz', 't/c', 0.04, 0.3, 0.005, 'Sólo con perfiles NACA; un perfil .dat cargado fija su propio espesor'),
      n('keel.tipThickness', 'Espesor relativo en la punta', 't/c', 0.04, 0.3, 0.005, 'Sólo con perfiles NACA'),
      n('keel.sweep', 'Flecha del 1/4 de cuerda (hacia popa)', '°', -10, 60, 1, 'Positiva hacia popa: la punta queda detrás de la raíz. Con quiebro, la del tramo superior'),
      n('keel.span', 'Calado de la quilla', 'm', 0.05, 1.2, 0.005),
      n('keel.rootChord', 'Cuerda en la raíz', 'm', 0.02, 0.8, 0.005),
      n('keel.tipChord', 'Cuerda en la punta', 'm', 0.02, 0.6, 0.005),
      n('keel.x', 'Posición del 1/4 de cuerda', 'm', 0, 3, 0.01),
      { kind: 'bool', path: 'keel.kink.enabled', label: 'Planta quebrada en dos tramos', help: 'Como la orza del modelo 3D: un tramo superior ancho que se estrecha y un tramo inferior inclinado hacia popa' },
      n('keel.kink.depth', 'Profundidad del quiebro bajo la raíz', 'm', 0.02, 1.2, 0.005),
      n('keel.kink.chord', 'Cuerda en el quiebro', 'm', 0.02, 0.8, 0.005),
      n('keel.kink.thickness', 'Espesor relativo en el quiebro', 't/c', 0.04, 0.3, 0.005, 'Sólo con perfiles NACA'),
      n('keel.kink.sweep', 'Flecha del 1/4 de cuerda del tramo inferior', '°', -10, 60, 1),
      { kind: 'bool', path: 'bulb.enabled', label: 'Incluir bulbo' },
      n('bulb.mass', 'Masa del bulbo', 'kg', 0, 20, 0.1),
      n('bulb.length', 'Longitud del bulbo', 'm', 0.05, 0.8, 0.01),
    ],
  },
  {
    id: 'rudder',
    title: 'Timón',
    note: 'Pala rectangular. El perfil y la flecha se eligen como en la quilla.',
    fields: [
      FAMILY('rudder.family'),
      n('rudder.thickness', 'Espesor relativo del perfil', 't/c', 0.04, 0.3, 0.005, 'Sólo con perfiles NACA; un perfil .dat cargado fija su propio espesor'),
      n('rudder.sweep', 'Flecha del 1/4 de cuerda (hacia popa)', '°', -10, 45, 1),
      n('rudder.span', 'Envergadura', 'm', 0.05, 0.6, 0.005),
      n('rudder.rootChord', 'Cuerda', 'm', 0.02, 0.3, 0.005),
      n('rudder.x', 'Posición del 1/4 de cuerda', 'm', -0.3, 3, 0.01),
    ],
  },
  {
    id: 'sail',
    title: 'Vela rígida',
    note: 'Sin torsión. Con un perfil NACA 00xx el espesor cambia sus polares (tabla XFOIL del 0012 corregida con el método de paneles); un perfil o unas polares propias se cargan abajo.',
    fields: [
      n('sail.thickness', 'Espesor relativo del perfil (NACA 00xx)', 't/c', 0.06, 0.24, 0.005, 'Sólo con perfiles NACA simétricos; un perfil .dat cargado fija su propio espesor'),
      n('sail.rootChord', 'Cuerda inferior', 'm', 0.05, 1.5, 0.005),
      n('sail.tipChord', 'Cuerda superior', 'm', 0.02, 1.5, 0.005),
      n('sail.height', 'Altura', 'm', 0.2, 4, 0.01),
      n('sail.x', 'Posición del eje', 'm', 0, 3, 0.01),
      n('sail.pivot', 'Eje en la cuerda (fracción desde el borde de ataque)', '', 0, 0.6, 0.01),
    ],
  },
  {
    id: 'tail',
    title: 'Ala de cola',
    note: 'Perfil NACA 0012, centrada a 0,30 m sobre la cubierta. Sus masas y el contrapeso están en la ventana Centro de gravedad.',
    fields: [
      n('tail.chord', 'Cuerda', 'm', 0.02, 0.5, 0.005),
      n('tail.span', 'Envergadura', 'm', 0.05, 1.5, 0.01),
      n('tail.arm', 'Brazo desde el eje', 'm', 0.1, 2, 0.01),
    ],
  },
  {
    id: 'env',
    title: 'Viento y manejo de la vela',
    note: 'Viento real a 10 m con perfil logarítmico de mar abierto, entrando por babor.',
    fields: [
      { ...n('env.tws', 'Viento real (TWS)', 'nudos', 1, 50, 0.1), factor: KNOT },
      n('env.twa', 'Ángulo del viento real (TWA)', '°', 20, 180, 1),
      {
        kind: 'select',
        path: 'control.mode',
        label: 'Manejo de la vela',
        options: [
          { value: 'tail', label: 'Ángulo de cola (la vela busca su equilibrio)' },
          { value: 'alpha', label: 'Ángulo de ataque impuesto' },
          { value: 'optimize', label: 'Optimizar α para la máxima velocidad (0–90°, también en pérdida)' },
        ],
      },
      n('tail.angle', 'Consigna: ángulo de la cola', '°', -30, 30, 0.5),
      n('control.alpha', 'Consigna: ángulo de ataque', '°', -20, 90, 0.5, 'Ángulos grandes (vela en pérdida) pueden ser los más rápidos con el viento abierto'),
    ],
  },
]

/** Parámetros de resolución de los modelos (ventana Resolución). */
export const RESOLUTION: Group[] = [
  {
    id: 'vlm',
    title: 'Vela y cola (aerodinámica)',
    fields: [
      {
        kind: 'select',
        path: 'numeric.aeroMethod',
        label: 'Método',
        help: 'La línea sustentadora es el método de cálculo; el VLM queda para comprobarla',
        options: [
          { value: 'llt', label: 'Línea sustentadora no lineal (recomendado)' },
          { value: 'vlm', label: 'VLM no lineal (verificación)' },
        ],
      },
      n('numeric.sailSpan', 'Franjas de la vela en altura', '', 4, 40, 1),
      n('numeric.tailSpan', 'Franjas de la cola en envergadura', '', 2, 16, 1),
      n('numeric.sailChord', 'Paneles de la vela en cuerda (sólo VLM)', '', 1, 12, 1),
      n('numeric.tailChord', 'Paneles de la cola en cuerda (sólo VLM)', '', 1, 8, 1),
      n('numeric.vlmIter', 'Iteraciones máximas (Newton de la línea / VLM)', '', 1, 100, 1),
      {
        kind: 'select',
        path: 'numeric.imagePlane',
        label: 'Plano imagen de la vela',
        help: 'Espejo de la vela que impide que el aire atraviese el mar (o la cubierta)',
        options: [
          { value: 'sea', label: 'Superficie del mar (recomendado)' },
          { value: 'deck', label: 'Cubierta (cota optimista)' },
          { value: 'none', label: 'Sin imagen (cota pesimista)' },
        ],
      },
    ],
  },
  {
    id: 'foil',
    title: 'Polares del perfil 2D',
    fields: [
      {
        kind: 'select',
        path: 'numeric.polarSource',
        label: 'Origen de las polares',
        options: [
          { value: 'auto', label: 'Automático: cargadas > XFOIL NACA 0012 (corregida por espesor en otros 00xx) > paneles 2D' },
          { value: 'panel', label: 'Siempre paneles 2D + capa límite (método propio)' },
        ],
      },
      n('numeric.foilPanels', 'Paneles del perfil 2D', '', 40, 300, 10),
      n('numeric.ncrit', 'Criterio de transición Ncrit (eⁿ)', '', 1, 14, 0.5),
      n('numeric.couplingIter', 'Iteraciones del acoplamiento viscoso', '', 0, 30, 1),
    ],
  },
  {
    id: 'hydro',
    title: 'Hidrostática',
    fields: [n('numeric.sections', 'Secciones por casco', '', 20, 160, 2)],
  },
]

export const SWEEP_FIELDS = GROUPS.flatMap((g) =>
  g.fields.filter((f): f is Extract<Field, { kind: 'number' }> => f.kind === 'number' && !!f.sweep).map((f) => ({ ...f, group: g.title })),
)

/** Factor entre el valor guardado y el mostrado de un parámetro (1 salvo el viento, en nudos). */
export function fieldFactor(path: string): number {
  for (const g of [...GROUPS, ...RESOLUTION]) for (const f of g.fields) if (f.path === path && f.kind === 'number') return f.factor ?? 1
  return 1
}
