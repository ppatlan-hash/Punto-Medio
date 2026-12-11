import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase, guardarNegociacion, listarNegociaciones } from './supabase.js'
import { extraerTexto, EXTENSIONES } from './archivos.js'
import { sugerirTerminos, crearAnonimizador } from './anonimizar.js'
import { descargarClausulas, descargarReporte } from './exportar.js'
import { POSTURAS_EJEMPLO, LINEAS_ROJAS_EJEMPLO, ANALISIS_EJEMPLO } from './ejemplo.js'

const ESTADOS = {
  aceptado: { etiqueta: 'Aceptado', plural: 'Aceptados', punto: 'bg-emerald-500', chip: 'bg-emerald-50 text-emerald-700' },
  contrapropuesta: { etiqueta: 'Contrapropuesta', plural: 'Contrapropuestas', punto: 'bg-amber-400', chip: 'bg-amber-50 text-amber-700' },
  rechazado: { etiqueta: 'Rechazado', plural: 'Rechazados', punto: 'bg-red-500', chip: 'bg-red-50 text-red-700' },
  pendiente: { etiqueta: 'Pendiente', plural: 'Pendientes', punto: 'bg-slate-400', chip: 'bg-slate-100 text-slate-600' },
}

const CERCANIA_POR_ESTADO = { aceptado: 100, contrapropuesta: 60, pendiente: 35, rechazado: 10 }

const RIESGOS = {
  alto: { etiqueta: 'Alto', clase: 'text-red-600', barras: 3 },
  medio: { etiqueta: 'Medio', clase: 'text-amber-600', barras: 2 },
  bajo: { etiqueta: 'Bajo', clase: 'text-emerald-600', barras: 1 },
}

const PASOS = ['Captura', 'Mapa', 'Correo', 'Cláusulas']

const cercaniaDe = (p) => (typeof p.cercania === 'number' ? p.cercania : CERCANIA_POR_ESTADO[p.estado] ?? 40)

/* ---------------- Piezas ---------------- */

function Logo({ size = 32 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#1e3a5f" />
      <line x1="6" y1="16" x2="12.5" y2="16" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
      <line x1="19.5" y1="16" x2="26" y2="16" stroke="#7d9cc2" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="16" cy="16" r="3.2" fill="#fff" />
    </svg>
  )
}

function Pasos({ actual, puedeAvanzar, irA }) {
  return (
    <ol className="flex items-center gap-1 text-sm">
      {PASOS.map((nombre, i) => {
        const n = i + 1
        const activo = n === actual
        const habilitado = n === 1 || puedeAvanzar
        return (
          <li key={nombre} className="flex items-center gap-1">
            <button
              onClick={() => habilitado && irA(n)}
              disabled={!habilitado}
              className={`rounded-full px-3 py-1.5 transition ${
                activo ? 'bg-marino-50 font-medium text-marino-700' : habilitado ? 'text-slate-500 hover:text-marino-700' : 'text-slate-300'
              }`}
            >
              <span className="tabular-nums opacity-60">{n}</span>
              <span className={activo ? 'ml-1.5' : 'ml-1.5 hidden sm:inline'}>{nombre}</span>
            </button>
            {n < PASOS.length && <span className="h-px w-2 bg-slate-200 sm:w-4" />}
          </li>
        )
      })}
    </ol>
  )
}

function ChipEstado({ estado }) {
  const e = ESTADOS[estado] || ESTADOS.pendiente
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${e.chip}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${e.punto}`} />
      {e.etiqueta}
    </span>
  )
}

function Riesgo({ nivel }) {
  const r = RIESGOS[nivel] || RIESGOS.medio
  return (
    <span className={`inline-flex items-center gap-2 whitespace-nowrap text-xs font-medium ${r.clase}`}>
      <span className="flex items-end gap-0.5" aria-hidden="true">
        {[1, 2, 3].map((b) => (
          <span key={b} className={`w-1 rounded-sm ${b <= r.barras ? 'bg-current' : 'bg-slate-200'}`} style={{ height: 4 + b * 3 }} />
        ))}
      </span>
      Riesgo {r.etiqueta.toLowerCase()}
    </span>
  )
}

// Las dos posturas avanzan desde los extremos hacia el centro; si se tocan, hay acuerdo.
const distanciaTexto = (c) => (c >= 100 ? 'Acuerdo' : c >= 70 ? 'Muy cerca' : c >= 45 ? 'Cerca' : c >= 20 ? 'Lejos' : 'Muy lejos')

function BarraPuntoMedio({ cercania, compacta = false }) {
  const mitad = cercania / 2
  const acuerdo = cercania >= 100
  return (
    <div className={compacta ? 'w-full max-w-[180px]' : 'w-full'}>
      <div className="relative h-3">
        <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-slate-200" />
        <div className="absolute left-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-marino-700 transition-all duration-700" style={{ width: `${mitad}%` }} />
        <div className="absolute right-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-marino-400 transition-all duration-700" style={{ width: `${mitad}%` }} />
        <div
          className={`absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 transition ${
            acuerdo ? 'border-marino-700 bg-marino-700' : 'border-slate-300 bg-white'
          }`}
        />
      </div>
      {!compacta && (
        <div className="mt-1.5 flex justify-between text-[11px] text-slate-500">
          <span>Tú</span>
          <span className="font-medium text-slate-500">{distanciaTexto(cercania)}</span>
          <span>Contraparte</span>
        </div>
      )}
    </div>
  )
}

/* ---------------- Portada + Pantalla 1 ---------------- */

function Portada({ onProbar, onPegar }) {
  return (
    <section className="aparecer border-b border-slate-100 bg-gradient-to-b from-marino-50/60 to-white">
      <div className="mx-auto grid max-w-6xl items-center gap-10 px-6 py-14 md:grid-cols-[1.2fr_1fr] md:py-20">
        <div>
          <h1 className="font-serif text-4xl font-medium leading-[1.08] text-marino-900 md:text-5xl">En qué quedó cada cláusula, sin releer el hilo.</h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600">
            Sube o pega los correos y comentarios de una negociación. Punto Medio ordena las posturas por tema, mide el riesgo contra tus líneas rojas y te deja listo el
            siguiente correo.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <button className="btn-primario px-6 py-3" onClick={onProbar}>
              Probar con un caso de ejemplo
            </button>
            <button className="btn-secundario px-6 py-3" onClick={onPegar}>
              Subir o pegar mi negociación
            </button>
          </div>
        </div>

        <div className="tarjeta p-6 shadow-[0_20px_50px_-20px_rgba(15,31,51,0.25)]" aria-hidden="true">
          <p className="etiqueta">Vista previa</p>
          <div className="mt-4 space-y-5">
            {[
              ['Plazo de pago', 100, 'aceptado'],
              ['Jurisdicción', 60, 'contrapropuesta'],
              ['Tope de responsabilidad', 15, 'rechazado'],
            ].map(([t, c, e]) => (
              <div key={t}>
                <div className="mb-2 flex items-center justify-between gap-3">
                  <span className="text-sm font-medium text-marino-900">{t}</span>
                  <ChipEstado estado={e} />
                </div>
                <BarraPuntoMedio cercania={c} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}

function SubirArchivos({ setTexto }) {
  const [arrastrando, setArrastrando] = useState(false)
  const [archivos, setArchivos] = useState([])
  const input = useRef(null)

  const procesar = async (lista) => {
    for (const archivo of Array.from(lista)) {
      const id = archivo.name + archivo.size + Date.now()
      setArchivos((a) => [...a, { id, nombre: archivo.name, estado: 'leyendo' }])
      try {
        const contenido = (await extraerTexto(archivo)).trim()
        setTexto((t) => (t.trim() ? t.trimEnd() + '\n\n' : '') + `--- Archivo: ${archivo.name} ---\n${contenido}`)
        setArchivos((a) => a.map((x) => (x.id === id ? { ...x, estado: 'ok' } : x)))
      } catch (e) {
        setArchivos((a) => a.map((x) => (x.id === id ? { ...x, estado: 'error', mensaje: e.message } : x)))
      }
    }
  }

  return (
    <div className="mb-4">
      <div
        onDragOver={(e) => {
          e.preventDefault()
          setArrastrando(true)
        }}
        onDragLeave={() => setArrastrando(false)}
        onDrop={(e) => {
          e.preventDefault()
          setArrastrando(false)
          procesar(e.dataTransfer.files)
        }}
        onClick={() => input.current?.click()}
        className={`flex cursor-pointer flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed px-5 py-4 transition ${
          arrastrando ? 'border-marino-700 bg-marino-50' : 'border-slate-300 hover:border-marino-700 hover:bg-slate-50'
        }`}
      >
        <div className="flex items-center gap-3">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1e3a5f" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 16V4M7 9l5-5 5 5M5 20h14" />
          </svg>
          <div>
            <p className="text-sm font-medium text-marino-900">Arrastra archivos o haz clic para elegirlos</p>
            <p className="text-xs text-slate-500">Word con comentarios y control de cambios, PDF, correos de Gmail (.eml) u Outlook (.msg)</p>
          </div>
        </div>
        <input
          ref={input}
          type="file"
          multiple
          accept={EXTENSIONES}
          className="hidden"
          onChange={(e) => {
            procesar(e.target.files)
            e.target.value = ''
          }}
        />
      </div>
      <details className="mt-2 text-xs text-slate-500">
        <summary className="cursor-pointer select-none hover:text-marino-700">¿Cómo subo un hilo de correos?</summary>
        <div className="mt-2 space-y-1.5 rounded-lg bg-slate-50 p-3 leading-relaxed">
          <p>
            <span className="font-medium text-slate-700">Gmail:</span> abre la conversación, menú ⋮ de arriba a la derecha, "Imprimir todo" y guarda como PDF. Así sube el
            hilo completo en un solo archivo.
          </p>
          <p>
            <span className="font-medium text-slate-700">Outlook:</span> arrastra el correo a tu escritorio para crear un archivo .msg y súbelo aquí.
          </p>
        </div>
      </details>
      {archivos.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {archivos.map((a) => (
            <li
              key={a.id}
              title={a.mensaje || ''}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs ${
                a.estado === 'error' ? 'bg-red-50 text-red-700' : a.estado === 'ok' ? 'bg-marino-50 text-marino-700' : 'bg-slate-100 text-slate-500'
              }`}
            >
              {a.estado === 'leyendo' ? '…' : a.estado === 'ok' ? '✓' : '!'} {a.nombre}
              {a.estado === 'error' && <span className="text-red-600">· {a.mensaje}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

const PARTES = { contraparte: 'Contraparte', nosotros: 'Nuestra parte', otro: 'Otro' }

function nuevaPostura(extra = {}) {
  return { id: Math.random().toString(36).slice(2), quien: '', parte: 'contraparte', fecha: '', texto: '', abierta: true, ...extra }
}

function componerPosturas(posturas) {
  return posturas
    .filter((p) => p.texto.trim())
    .map((p, i) => {
      const partes = [`POSTURA ${i + 1}`, PARTES[p.parte] || 'Otro', p.quien.trim(), p.fecha.trim()].filter(Boolean)
      return `=== ${partes.join(' · ')} ===\n${p.texto.trim()}`
    })
    .join('\n\n')
}

function Postura({ postura, numero, ultima, onCambio, onBorrar, puedeBorrar }) {
  const set = (campo) => (valor) => onCambio({ ...postura, [campo]: valor })
  const resumen = postura.texto.trim().split('\n').find((l) => l.trim()) || 'Sin contenido todavía'

  return (
    <li className="relative pl-10">
      <span
        className={`absolute left-0 top-5 grid h-7 w-7 place-items-center rounded-full text-xs font-semibold tabular-nums ${
          postura.parte === 'nosotros' ? 'bg-marino-700 text-white' : postura.parte === 'contraparte' ? 'bg-marino-100 text-marino-800' : 'bg-slate-100 text-slate-600'
        }`}
      >
        {numero}
      </span>
      {!ultima && <span className="absolute bottom-[-20px] left-[13px] top-14 w-px bg-slate-200" aria-hidden="true" />}

      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center gap-2 p-3">
          <input
            className="min-w-0 flex-1 basis-full rounded-lg border border-transparent px-2 py-1.5 text-sm font-medium text-marino-900 sm:basis-auto outline-none placeholder:font-normal placeholder:text-slate-400 hover:border-slate-200 focus:border-marino-700"
            placeholder="¿Quién?"
            value={postura.quien}
            onChange={(e) => set('quien')(e.target.value)}
          />
          <div className="flex rounded-full bg-slate-100 p-0.5 text-xs">
            {Object.entries(PARTES).map(([k, v]) => (
              <button
                key={k}
                onClick={() => set('parte')(k)}
                className={`rounded-full px-2.5 py-1 transition ${postura.parte === k ? 'bg-white font-medium text-marino-800 shadow-sm' : 'text-slate-500 hover:text-marino-700'}`}
              >
                {v}
              </button>
            ))}
          </div>
          <input
            className="w-24 rounded-lg border border-transparent px-2 py-1.5 text-sm text-slate-600 outline-none placeholder:text-slate-400 hover:border-slate-200 focus:border-marino-700"
            placeholder="Fecha"
            value={postura.fecha}
            onChange={(e) => set('fecha')(e.target.value)}
          />
          <button
            className="rounded-full px-2 py-1 text-xs text-slate-500 hover:text-marino-700"
            onClick={() => set('abierta')(!postura.abierta)}
            aria-label={postura.abierta ? 'Contraer' : 'Expandir'}
          >
            {postura.abierta ? 'Contraer' : 'Editar'}
          </button>
          {puedeBorrar && (
            <button className="rounded-full px-2 py-1 text-xs text-slate-400 hover:text-red-600" onClick={onBorrar} aria-label="Quitar postura">
              Quitar
            </button>
          )}
        </div>

        {postura.abierta ? (
          <div className="border-t border-slate-100 p-3">
            <SubirArchivos setTexto={(fn) => onCambio((p) => ({ ...p, texto: typeof fn === 'function' ? fn(p.texto) : fn }))} />
            <textarea
              className="campo h-48 resize-y font-mono text-[13px]"
              placeholder="Pega aquí el correo, los comentarios o las notas de esta postura…"
              value={postura.texto}
              onChange={(e) => set('texto')(e.target.value)}
            />
          </div>
        ) : (
          <button className="block w-full border-t border-slate-100 px-4 py-3 text-left" onClick={() => set('abierta')(true)}>
            <span className="block truncate text-sm text-slate-600">{resumen}</span>
            <span className="text-xs tabular-nums text-slate-400">{postura.texto.length.toLocaleString('es-MX')} caracteres</span>
          </button>
        )}
      </div>
    </li>
  )
}

function PanelAnonimizar({ activo, setActivo, terminos, onQuitar, onAgregar, textoCompleto, onAviso }) {
  const [nuevo, setNuevo] = useState('')
  const [verEnvio, setVerEnvio] = useState(false)
  const [abierto, setAbierto] = useState(false)
  const ocultos = useMemo(() => (activo ? crearAnonimizador(terminos) : null), [activo, terminos])
  const totalOcultos = useMemo(() => {
    if (!ocultos) return 0
    ocultos.anonimizar(textoCompleto)
    return ocultos.sustituciones().length
  }, [ocultos, textoCompleto])

  const vista = useMemo(() => {
    if (!verEnvio) return null
    const a = crearAnonimizador(terminos)
    return { texto: a.anonimizar(textoCompleto), sustituciones: a.sustituciones() }
  }, [verEnvio, terminos, textoCompleto])

  if (!abierto)
    return (
      <section className="tarjeta flex items-center justify-between gap-3 px-5 py-4">
        <div className="flex items-center gap-2.5 text-sm">
          <span className={`h-2 w-2 shrink-0 rounded-full ${activo ? 'bg-emerald-500' : 'bg-amber-500'}`} />
          <span className="text-slate-700">
            {activo ? (
              <>
                Anonimización activa{totalOcultos > 0 && <span className="text-slate-500"> · {totalOcultos} datos ocultos</span>}
              </>
            ) : (
              'Anonimización desactivada'
            )}
          </span>
        </div>
        <button className="text-sm font-medium text-marino-700 hover:underline" onClick={() => setAbierto(true)}>
          Ver y editar
        </button>
      </section>
    )


  return (
    <section className="tarjeta p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <button className="float-right ml-2 text-xs text-slate-500 hover:text-marino-700" onClick={() => setAbierto(false)}>
            Contraer
          </button>
          <h3 className="font-medium text-marino-900">Anonimizar antes de enviar</h3>
          <p className="mt-1 text-sm text-slate-500">
            Nombres, empresas, correos, teléfonos, RFC y cuentas se cambian por marcadores. La IA no los ve y el resultado regresa con los datos reales.
          </p>
        </div>
        <button
          role="switch"
          aria-checked={activo}
          aria-label="Anonimizar"
          onClick={() => setActivo(!activo)}
          className={`relative mt-1 h-6 w-11 shrink-0 rounded-full transition ${activo ? 'bg-marino-700' : 'bg-slate-300'}`}
        >
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${activo ? 'left-[22px]' : 'left-0.5'}`} />
        </button>
      </div>

      {activo && (
        <>
          <p className="etiqueta mt-4">Nombres que se ocultan</p>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {terminos.map((t) => (
              <li key={t} className="inline-flex items-center gap-1 rounded-full bg-marino-50 py-1 pl-3 pr-1.5 text-xs text-marino-800">
                {t}
                <button className="grid h-4 w-4 place-items-center rounded-full text-marino-400 hover:bg-white hover:text-red-600" onClick={() => onQuitar(t)} aria-label={`No ocultar ${t}`}>
                  ×
                </button>
              </li>
            ))}
            {!terminos.length && <li className="text-xs text-slate-400">Se detectan solos al escribir quién envía cada postura o al subir correos.</li>}
          </ul>
          <form
            className="mt-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              if (nuevo.trim()) onAgregar(nuevo.trim())
              setNuevo('')
            }}
          >
            <input
              className="min-w-0 flex-1 rounded-full border border-slate-200 px-3 py-1.5 text-sm outline-none focus:border-marino-700"
              placeholder="Agregar nombre, marca o dato"
              value={nuevo}
              onChange={(e) => setNuevo(e.target.value)}
            />
            <button className="btn-secundario px-3 py-1.5" type="submit">
              Agregar
            </button>
          </form>
          <button className="mt-3 text-xs text-marino-700 hover:underline" onClick={() => setVerEnvio(!verEnvio)}>
            {verEnvio ? 'Ocultar vista previa' : 'Ver lo que se enviará a la IA'}
          </button>
          {vista && (
            <div className="mt-2 rounded-lg bg-slate-50 p-3 text-xs">
              <p className="text-slate-600">
                {vista.sustituciones.length} {vista.sustituciones.length === 1 ? 'dato oculto' : 'datos ocultos'}
              </p>
              <ul className="mt-1.5 max-h-28 space-y-0.5 overflow-auto text-slate-500">
                {vista.sustituciones.map((x) => (
                  <li key={x.marcador}>
                    <span className="font-mono text-marino-700">{x.marcador}</span> ← {x.valor}
                  </li>
                ))}
              </ul>
              <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap border-t border-slate-200 pt-2 font-mono text-[11px] leading-relaxed text-slate-600">
                {vista.texto.slice(0, 3000) || 'Todavía no hay texto.'}
                {vista.texto.length > 3000 && '\n…'}
              </pre>
            </div>
          )}
        </>
      )}
      {!activo && <p className="mt-3 text-xs text-amber-700">Desactivado: el texto se envía tal cual.</p>}
      <button className="mt-3 block text-xs text-slate-500 underline hover:text-marino-700" onClick={onAviso}>
        Aviso de privacidad
      </button>
    </section>
  )
}

function Captura({ refCaptura, posturas, setPosturas, lineasRojas, setLineasRojas, onAnalizar, onEjemplo, cargando, progreso, error, historial, onAbrir, reanalisis, anon }) {
  const total = componerPosturas(posturas).length
  const refFinal = useRef(null)

  const cambiar = (id) => (valor) =>
    setPosturas((lista) => lista.map((p) => (p.id === id ? (typeof valor === 'function' ? valor(p) : valor) : p)))

  const agregar = () => {
    setPosturas((lista) => [...lista.map((p) => ({ ...p, abierta: false })), nuevaPostura()])
    setTimeout(() => refFinal.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50)
  }

  return (
    <div ref={refCaptura} className="grid scroll-mt-24 grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <section className="tarjeta p-6">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-serif text-2xl font-medium text-marino-900">Tu negociación</h2>
            <p className="mt-1 max-w-xl text-sm text-slate-500">
              Agrega cada postura en el orden en que llegó: correos, documentos con comentarios o notas de llamada. La más reciente es la que cuenta.
            </p>
          </div>
          <button className="btn-secundario" onClick={onEjemplo}>
            Usar ejemplo
          </button>
        </div>

        <ol className="flex flex-col gap-5">
          {posturas.map((p, i) => (
            <Postura
              key={p.id}
              postura={p}
              numero={i + 1}
              ultima={i === posturas.length - 1}
              onCambio={cambiar(p.id)}
              onBorrar={() => setPosturas((lista) => lista.filter((x) => x.id !== p.id))}
              puedeBorrar={posturas.length > 1}
            />
          ))}
        </ol>

        <div ref={refFinal} className="mt-5 pl-10">
          <button
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 py-3 text-sm text-slate-600 transition hover:border-marino-700 hover:text-marino-700"
            onClick={agregar}
          >
            <span className="text-lg leading-none">+</span> Agregar otra postura
          </button>
        </div>

        <p className="mt-3 pl-10 text-xs tabular-nums text-slate-400">
          {posturas.length} {posturas.length === 1 ? 'postura' : 'posturas'} · {total.toLocaleString('es-MX')} caracteres
          {total > 60000 && ' · material extenso, el análisis puede tardar un par de minutos'}
        </p>
      </section>

      <aside className="flex flex-col gap-5">
        <section className="tarjeta p-6">
          <h3 className="font-medium text-marino-900">Mis líneas rojas</h3>
          <p className="mt-1 text-sm text-slate-500">Opcional. Lo mínimo que tu cliente acepta; el riesgo se mide contra esto.</p>
          <textarea
            className="campo mt-3 h-44 resize-y"
            placeholder="- Pago máximo a 45 días&#10;- Nada de responsabilidad ilimitada"
            value={lineasRojas}
            onChange={(e) => setLineasRojas(e.target.value)}
          />
        </section>

        <PanelAnonimizar {...anon} textoCompleto={componerPosturas(posturas) + '\n\n' + lineasRojas} />

        {error && <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}

        <button className="btn-primario w-full py-3.5 text-base" onClick={onAnalizar} disabled={cargando || total < 20}>
          {cargando ? (
            <>
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
              {progreso || 'Analizando…'}
            </>
          ) : reanalisis ? (
            'Actualizar análisis'
          ) : (
            'Analizar negociación'
          )}
        </button>
        {cargando && <p className="-mt-2 px-1 text-xs text-slate-500">Las negociaciones largas se analizan por partes, tema por tema. Puede tardar unos minutos; no cierres la página.</p>}

        {historial.length > 0 && (
          <section className="tarjeta p-6">
            <h3 className="font-medium text-marino-900">Historial</h3>
            <ul className="mt-3 divide-y divide-slate-100">
              {historial.map((h) => (
                <li key={h.id}>
                  <button className="w-full py-2.5 text-left text-sm hover:text-marino-700" onClick={() => onAbrir(h.analisis)}>
                    <span className="block font-medium text-slate-700">{h.titulo}</span>
                    <span className="text-xs text-slate-400">
                      {new Date(h.creado_en).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </aside>
    </div>
  )
}

/* ---------------- Pantalla 2 ---------------- */

function Guardar({ onGuardar }) {
  const [titulo, setTitulo] = useState('')
  const [estado, setEstado] = useState('')
  if (!supabase) return null
  const guardar = async () => {
    setEstado('guardando')
    try {
      await onGuardar(titulo.trim() || 'Negociación sin título')
      setEstado('ok')
    } catch {
      setEstado('error')
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        className="w-52 rounded-full border border-slate-200 px-4 py-2 text-sm outline-none focus:border-marino-700"
        placeholder="Nombre de la negociación"
        value={titulo}
        onChange={(e) => {
          setTitulo(e.target.value)
          setEstado('')
        }}
      />
      <button className="btn-secundario" onClick={guardar} disabled={estado === 'guardando' || estado === 'ok'}>
        {estado === 'ok' ? '✓ Guardado' : estado === 'guardando' ? 'Guardando…' : 'Guardar'}
      </button>
      {estado === 'error' && <span className="text-xs text-red-600">No se pudo guardar</span>}
    </div>
  )
}

function Tabla({ puntos, antes = [], fuente }) {
  return (
    <div className="tarjeta overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[980px] text-left text-sm">
          <thead className="border-b border-slate-200 text-xs text-slate-500">
            <tr>
              <th className="px-5 py-3.5 font-medium">Tema</th>
              <th className="px-5 py-3.5 font-medium">Mi posición</th>
              <th className="px-5 py-3.5 font-medium">Su posición</th>
              <th className="px-5 py-3.5 font-medium">Estado</th>
              <th className="px-5 py-3.5 font-medium">Riesgo</th>
              <th className="px-5 py-3.5 font-medium">Siguiente acción</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 align-top">
            {puntos.map((p, i) => (
              <tr key={i} className="aparecer transition hover:bg-slate-50/60" style={{ animationDelay: `${i * 40}ms` }}>
                <td className="px-5 py-4">
                  <p className="font-medium text-marino-900">{p.tema}</p>
                  <div className="mt-3">
                    <BarraPuntoMedio cercania={cercaniaDe(p)} compacta />
                  </div>
                </td>
                <td className="px-5 py-4 text-slate-600">{p.mi_posicion}</td>
                <td className="px-5 py-4 text-slate-600">
                  {p.su_posicion}
                  <Evidencia p={p} fuente={fuente} clase="mt-2 border-l-2 border-slate-200 pl-2" />
                </td>
                <td className="px-5 py-4">
                  <ChipEstado estado={p.estado} />
                  {antes[i] && <p className="mt-1.5 text-[11px] text-slate-400">antes: {ESTADOS[antes[i]]?.etiqueta.toLowerCase()}</p>}
                </td>
                <td className="px-5 py-4">
                  <Riesgo nivel={p.riesgo} />
                  {p.motivo_riesgo && <p className="mt-1.5 max-w-[180px] text-xs leading-snug text-slate-600">{p.motivo_riesgo}</p>}
                </td>
                <td className="px-5 py-4 text-slate-700">{p.siguiente_accion}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function Tarjetas({ puntos, antes = [], fuente }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {puntos.map((p, i) => (
        <article key={i} className="tarjeta aparecer flex flex-col p-6" style={{ animationDelay: `${i * 50}ms` }}>
          <div className="flex items-start justify-between gap-3">
            <h3 className="font-serif text-xl font-medium leading-snug text-marino-900">{p.tema}</h3>
            <div className="flex flex-col items-end gap-1">
              <ChipEstado estado={p.estado} />
              {antes[i] && <span className="text-[11px] text-slate-400">antes: {ESTADOS[antes[i]]?.etiqueta.toLowerCase()}</span>}
            </div>
          </div>
          <div className="mt-5">
            <BarraPuntoMedio cercania={cercaniaDe(p)} />
          </div>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div>
              <p className="etiqueta">Mi posición</p>
              <p className="mt-1 text-sm leading-relaxed text-slate-700">{p.mi_posicion}</p>
            </div>
            <div>
              <p className="etiqueta">Su posición</p>
              <p className="mt-1 text-sm leading-relaxed text-slate-700">{p.su_posicion}</p>
              <Evidencia p={p} fuente={fuente} clase="mt-2" />
            </div>
          </div>
          <div className="mt-auto pt-5">
            <div className="flex flex-col gap-2 rounded-xl bg-slate-50 p-4">
              <Riesgo nivel={p.riesgo} />
              {p.motivo_riesgo && <p className="text-xs leading-snug text-slate-600">{p.motivo_riesgo}</p>}
              <p className="text-sm leading-relaxed text-slate-700">
                <span className="font-medium text-marino-900">Siguiente acción: </span>
                {p.siguiente_accion}
              </p>
            </div>
          </div>
        </article>
      ))}
    </div>
  )
}

// Comprueba que la cita exista textualmente en lo que subió el usuario.
const plano = (t) =>
  String(t || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9$%]+/g, ' ')
    .trim()

function verificarCita(cita, fuente) {
  if (!cita || !fuente) return null
  const texto = ' ' + plano(fuente) + ' '
  const trozos = String(cita)
    .split(/\.\.\.|…|\[\.\.\.\]/)
    .map(plano)
    .filter((t) => t.split(' ').length >= 2)
  if (!trozos.length) return null
  return trozos.every((t) => texto.includes(' ' + t + ' ') || texto.includes(t))
}

function Evidencia({ p, fuente, clase = '' }) {
  if (!p.evidencia) return null
  const ok = verificarCita(p.evidencia, fuente)
  return (
    <div className={`text-xs ${clase}`}>
      <p className="italic text-slate-600">“{p.evidencia.replace(/^["“”]+|["“”]+$/g, '')}”</p>
      {p.fuente && <p className="mt-1 text-slate-500">— {p.fuente}</p>}
      {ok === true && <p className="mt-1 font-medium text-emerald-700">✓ Cita verificada en el texto</p>}
      {ok === false && <p className="mt-1 font-medium text-amber-700">⚠ No aparece textual en lo que subiste: revísala</p>}
    </div>
  )
}

const normalizar = (t) =>
  String(t || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\(.*?\)/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

function compararAnalisis(anterior, actual) {
  if (!anterior) return { cambios: [], previo: {} }
  const previos = anterior.puntos.map((p) => ({ clave: normalizar(p.tema), p }))
  const previo = {}
  const cambios = []
  actual.puntos.forEach((p, i) => {
    const clave = normalizar(p.tema)
    const m = previos.find((x) => x.clave === clave) || previos.find((x) => x.clave && clave && (x.clave.includes(clave) || clave.includes(x.clave)))
    if (!m) cambios.push({ tema: p.tema, tipo: 'nuevo', despues: p.estado })
    else if (m.p.estado !== p.estado) {
      previo[i] = m.p.estado
      cambios.push({ tema: p.tema, tipo: 'estado', antes: m.p.estado, despues: p.estado })
    }
  })
  return { cambios, previo }
}

function Mapa({ analisis, anterior, fuente, onAgregar, filtro, setFiltro, vista, setVista, onCorreo, onEditar, onGuardar }) {
  const { cambios, previo } = useMemo(() => compararAnalisis(anterior, analisis), [anterior, analisis])
  const conteo = useMemo(() => {
    const c = { aceptado: 0, contrapropuesta: 0, rechazado: 0, pendiente: 0 }
    analisis.puntos.forEach((p) => (c[p.estado] = (c[p.estado] || 0) + 1))
    return c
  }, [analisis])

  const total = analisis.puntos.length || 1
  const avance = Math.round((conteo.aceptado / total) * 100)
  const puntos = filtro ? analisis.puntos.filter((p) => p.estado === filtro) : analisis.puntos

  return (
    <div className="flex flex-col gap-6">
      <section className="tarjeta aparecer p-6">
        <div className="grid gap-6 lg:grid-cols-[1fr_auto] lg:items-center">
          <div>
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="font-serif text-2xl font-medium text-marino-900">Estado de la negociación</h2>
              <span className="text-right text-sm tabular-nums text-slate-500">
                <span className="font-serif text-3xl font-medium text-marino-900">
                  {conteo.aceptado} de {analisis.puntos.length}
                </span>{' '}
                temas cerrados
                <span className="block text-xs text-slate-400">{avance}% de la negociación</span>
              </span>
            </div>
            <div className="mt-4 flex h-2 overflow-hidden rounded-full bg-slate-100">
              {Object.keys(ESTADOS).map((k) =>
                conteo[k] ? <div key={k} className={`${ESTADOS[k].punto} transition-all duration-700`} style={{ width: `${(conteo[k] / total) * 100}%` }} /> : null,
              )}
            </div>
            {analisis.resumen && <p className="mt-5 max-w-3xl text-sm leading-relaxed text-slate-600">{analisis.resumen}</p>}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-2">
            {Object.entries(ESTADOS).map(([clave, e]) => {
              const activo = filtro === clave
              return (
                <button
                  key={clave}
                  onClick={() => setFiltro(activo ? null : clave)}
                  className={`min-w-0 rounded-xl border px-3 py-3 sm:min-w-[132px] sm:px-4 text-left transition ${
                    activo ? 'border-marino-700 bg-marino-50' : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <span className="flex items-center gap-1.5 text-xs text-slate-500">
                    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${e.punto}`} />
                    {e.plural}
                  </span>
                  <span className="mt-0.5 block font-serif text-2xl font-medium tabular-nums text-marino-900">{conteo[clave]}</span>
                </button>
              )
            })}
          </div>
        </div>
      </section>

      {anterior && (
        <section className="tarjeta aparecer border-l-4 border-l-marino-700 p-5">
          <p className="text-sm font-medium text-marino-900">Qué cambió con la última postura</p>
          {cambios.length ? (
            <ul className="mt-3 flex flex-col gap-2">
              {cambios.map((c, i) => (
                <li key={i} className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
                  <span className="font-medium">{c.tema}</span>
                  {c.tipo === 'nuevo' ? (
                    <>
                      <span className="text-xs text-slate-400">tema nuevo</span>
                      <ChipEstado estado={c.despues} />
                    </>
                  ) : (
                    <>
                      <ChipEstado estado={c.antes} />
                      <span className="text-slate-400">→</span>
                      <ChipEstado estado={c.despues} />
                    </>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-slate-500">Ningún tema cambió de estado; revisa la tabla por si se movieron los detalles.</p>
          )}
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500">
          {puntos.length} {puntos.length === 1 ? 'tema' : 'temas'}
          {filtro && (
            <>
              {' '}
              · {ESTADOS[filtro].plural.toLowerCase()}{' '}
              <button className="ml-1 text-marino-700 hover:underline" onClick={() => setFiltro(null)}>
                ver todos
              </button>
            </>
          )}
        </p>
        <div className="flex rounded-full border border-slate-200 p-1 text-sm">
          {['tabla', 'tarjetas'].map((v) => (
            <button
              key={v}
              onClick={() => setVista(v)}
              className={`rounded-full px-4 py-1.5 capitalize transition ${vista === v ? 'bg-marino-700 text-white' : 'text-slate-500 hover:text-marino-700'}`}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      {vista === 'tabla' ? (
        <Tabla puntos={puntos} antes={puntos.map((p) => previo[analisis.puntos.indexOf(p)])} fuente={fuente} />
      ) : (
        <Tarjetas puntos={puntos} antes={puntos.map((p) => previo[analisis.puntos.indexOf(p)])} fuente={fuente} />
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <button className="btn-secundario" onClick={onEditar}>
            ← Editar posturas
          </button>
          <button className="btn-secundario" onClick={onAgregar}>
            + Agregar nueva postura
          </button>
          <button className="btn-secundario" onClick={() => descargarReporte(analisis, (c) => verificarCita(c, fuente))}>
            Descargar Word
          </button>
          <button className="btn-secundario" onClick={() => window.print()} title="Abre el diálogo de impresión; elige Guardar como PDF">
            Guardar PDF
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Guardar key={analisis.resumen} onGuardar={onGuardar} />
          <button className="btn-primario" onClick={onCorreo}>
            Preparar correo →
          </button>
        </div>
      </div>
    </div>
  )
}

async function copiarTexto(texto) {
  try {
    await navigator.clipboard.writeText(texto)
  } catch {
    const t = document.createElement('textarea')
    t.value = texto
    document.body.appendChild(t)
    t.select()
    document.execCommand('copy')
    t.remove()
  }
}

function BotonCopiar({ texto, etiqueta = 'Copiar', primario = false }) {
  const [copiado, setCopiado] = useState(false)
  return (
    <button
      className={copiado ? 'btn bg-emerald-600 text-white' : primario ? 'btn-primario' : 'btn-secundario px-4 py-1.5'}
      onClick={async () => {
        await copiarTexto(texto)
        setCopiado(true)
        setTimeout(() => setCopiado(false), 2000)
      }}
    >
      {copiado ? '✓ Copiado' : etiqueta}
    </button>
  )
}

/* ---------------- Pantalla 3 ---------------- */

const PALABRAS_VACIAS = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'por', 'en', 'y', 'o', 'a', 'al', 'con', 'para', 'su', 'sus'])

function temaMencionado(tema, texto) {
  const t = normalizar(texto)
  const palabras = normalizar(tema)
    .split(' ')
    .filter((w) => w.length > 3 && !PALABRAS_VACIAS.has(w))
  if (!palabras.length) return true
  // Basta con que aparezca la raíz de alguna palabra clave del tema.
  return palabras.some((w) => t.includes(w.slice(0, Math.max(5, w.length - 2))))
}

function Correo({ correo, setCorreo, puntos, pendientes, onVolver, onClausulas }) {
  const abiertos = puntos.filter((p) => p.estado !== 'aceptado')
  const omitidos = abiertos.filter((p) => !temaMencionado(p.tema, correo))
  const tieneSalvedad = /no se consideran? acept|sujet[oa] a la versi[oó]n final|nada (se considera|est[aá]) acordado/i.test(correo)

  const agregarSeccion = () => {
    const lista = (omitidos.length ? omitidos : abiertos)
      .map((p) => `- ${p.tema}: ${ESTADOS[p.estado].etiqueta.toLowerCase()}. ${p.siguiente_accion}`)
      .join('\n')
    const salvedad = 'Los temas abiertos no se consideran aceptados mientras no los cerremos por escrito, y el acuerdo queda sujeto a la versión final del contrato.'
    // Si ya existe la sección, se agregan ahí los temas que faltan.
    const lineas = correo.split('\n')
    const iSeccion = lineas.findIndex((l) => /^\s*puntos por confirmar\s*:?\s*$/i.test(l))
    if (iSeccion !== -1) {
      let fin = iSeccion + 1
      while (fin < lineas.length && /^\s*[-•]/.test(lineas[fin])) fin++
      lineas.splice(fin, 0, ...lista.split('\n'))
      let nuevo = lineas.join('\n')
      if (!tieneSalvedad) nuevo = nuevo.replace(/(\n\s*(saludos|un saludo|quedo atent[oa]|gracias)[^\n]*\n?[^\n]*$)/i, '\n\n' + salvedad + '$1')
      setCorreo(nuevo)
      return
    }
    const bloque = `\n\nPuntos por confirmar:\n${lista}${tieneSalvedad ? '' : '\n\n' + salvedad}`
    // Se inserta antes de la despedida si la encuentra.
    const m = correo.match(/\n\s*(saludos|un saludo|quedo atent[oa]|gracias)[^\n]*\n?[^\n]*$/i)
    setCorreo(m ? correo.slice(0, m.index).trimEnd() + bloque + '\n\n' + correo.slice(m.index).trimStart() : correo.trimEnd() + bloque)
  }

  return (
    <div className="aparecer grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <section className="tarjeta p-6 md:p-8">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-serif text-2xl font-medium text-marino-900">Borrador para la contraparte</h2>
            <p className="mt-1 text-sm text-slate-500">Edítalo directamente antes de copiarlo.</p>
          </div>
          <BotonCopiar texto={correo} etiqueta="Copiar correo" primario />
        </div>
        {(omitidos.length > 0 || (abiertos.length > 0 && !tieneSalvedad)) && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <p className="max-w-xl">
              {omitidos.length > 0 ? (
                <>
                  El correo no menciona {omitidos.length === 1 ? 'un tema abierto' : `${omitidos.length} temas abiertos`}:{' '}
                  <span className="font-medium">{omitidos.map((p) => p.tema).join(', ')}</span>. Callar puede leerse como aceptación tácita.
                </>
              ) : (
                'El correo no aclara que los temas abiertos no se consideran aceptados.'
              )}
            </p>
            <button className="btn-secundario border-amber-300 bg-white px-4 py-1.5" onClick={agregarSeccion}>
              Agregar "Puntos por confirmar"
            </button>
          </div>
        )}
        <textarea
          className="w-full resize-y rounded-xl border border-slate-200 bg-white p-6 font-serif text-[17px] leading-8 text-slate-800 outline-none focus:border-marino-700 focus:ring-4 focus:ring-marino-100"
          style={{ minHeight: 480 }}
          value={correo}
          onChange={(e) => setCorreo(e.target.value)}
        />
      </section>

      <aside className="flex flex-col gap-5">
        <section className="tarjeta p-6">
          <h3 className="font-medium text-marino-900">Puntos por confirmar</h3>
          <p className="mt-1 text-sm text-slate-500">Antes de enviar o en la siguiente ronda.</p>
          {pendientes.length ? (
            <ul className="mt-4 space-y-3">
              {pendientes.map((d, i) => (
                <li key={i}>
                  <label className="flex cursor-pointer gap-3 text-sm text-slate-700">
                    <input type="checkbox" className="peer mt-0.5 h-4 w-4 shrink-0 accent-marino-700" />
                    <span className="peer-checked:text-slate-400 peer-checked:line-through">{d}</span>
                  </label>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-sm text-slate-400">No hay decisiones pendientes.</p>
          )}
        </section>
        <button className="btn-primario" onClick={onClausulas}>
          Redactar cláusulas →
        </button>
        <button className="btn-secundario" onClick={onVolver}>
          ← Volver al mapa
        </button>
      </aside>
    </div>
  )
}

/* ---------------- Pantalla 4 ---------------- */

function TextoEditable({ valor, onChange }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    if (el) {
      el.style.height = 'auto'
      el.style.height = el.scrollHeight + 'px'
    }
  }, [valor])
  return (
    <textarea
      ref={ref}
      rows={3}
      className="w-full resize-none overflow-hidden rounded-lg border border-transparent bg-transparent p-0 font-serif text-[16px] leading-7 text-slate-800 outline-none transition hover:border-slate-200 focus:border-marino-700 focus:bg-white focus:p-3"
      value={valor}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}

function Clausulas({ puntos, clausulas, setClausula, lineasRojas, anon, onVolver }) {
  const [redactando, setRedactando] = useState({})
  const [errores, setErrores] = useState({})
  const todos = puntos.map((p, i) => ({ p, i }))
  const conTexto = todos.filter(({ i }) => clausulas[i]?.trim())
  const faltantes = todos.filter(({ i }) => !clausulas[i]?.trim())
  const todas = conTexto.map(({ i }) => clausulas[i]).join('\n\n')
  const acordadas = conTexto.filter(({ p }) => p.estado === 'aceptado').length

  const redactar = async (p, i) => {
    setRedactando((r) => ({ ...r, [i]: true }))
    setErrores((e) => ({ ...e, [i]: '' }))
    try {
      const r = await fetch('/api/analizar', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          modo: 'clausula',
          punto: anon ? Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === 'string' ? anon.anonimizar(v) : v])) : p,
          lineasRojas: anon ? anon.anonimizar(lineasRojas) : lineasRojas,
        }),
      })
      const datos = (r.headers.get('content-type') || '').includes('application/json') ? await r.json() : {}
      if (!r.ok || !datos.redaccion) throw new Error(datos.error === 'sin_api_key' || !datos.error ? 'No hay conexión con el servicio de redacción.' : datos.error)
      setClausula(i, anon ? anon.restaurar(datos.redaccion) : datos.redaccion)
    } catch (e) {
      setErrores((x) => ({ ...x, [i]: e.message || 'No se pudo redactar.' }))
    } finally {
      setRedactando((r) => ({ ...r, [i]: false }))
    }
  }

  // Al entrar, redacta las cláusulas que falten, de tres en tres.
  const pedidas = useRef(new Set())
  useEffect(() => {
    const pendientes = faltantes.filter(({ i }) => !pedidas.current.has(i))
    if (!pendientes.length) return
    pendientes.forEach(({ i }) => pedidas.current.add(i))
    let cancelado = false
    ;(async () => {
      for (let k = 0; k < pendientes.length && !cancelado; k += 3) {
        await Promise.all(pendientes.slice(k, k + 3).map(({ p, i }) => redactar(p, i)))
      }
    })()
    return () => {
      cancelado = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const enCurso = Object.values(redactando).filter(Boolean).length

  return (
    <div className="aparecer flex flex-col gap-6">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-serif text-3xl font-medium text-marino-900">Cláusulas</h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-500">
            {puntos.length} {puntos.length === 1 ? 'tema' : 'temas'} en la negociación: {acordadas} con texto acordado, {conTexto.length - acordadas} como propuesta para la
            siguiente ronda{faltantes.length > 0 && ` y ${faltantes.length} sin redacción todavía`}. Puedes editar cada una antes de copiarla; revísalas antes de
            integrarlas al documento.
          </p>
        </div>
        {conTexto.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <button className="btn-secundario" onClick={() => descargarClausulas(puntos, clausulas)}>
              Descargar Word
            </button>
            <BotonCopiar texto={todas} etiqueta="Copiar todo" primario />
          </div>
        )}
      </section>

      {enCurso > 0 && (
        <div className="flex items-center gap-3 rounded-xl bg-marino-50 px-4 py-3 text-sm text-marino-800">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-marino-200 border-t-marino-700" />
          Redactando {faltantes.length === 1 ? 'la cláusula' : `${faltantes.length} cláusulas`}… aparecerán aquí conforme estén listas.
        </div>
      )}

      {faltantes.length > 0 && enCurso === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p>
            Falta la redacción de: <span className="font-medium">{faltantes.map(({ p }) => p.tema).join(', ')}</span>.
          </p>
          <button
            className="btn-secundario border-amber-300 bg-white px-4 py-1.5"
            onClick={() => faltantes.forEach(({ p, i }) => redactar(p, i))}
            disabled={faltantes.some(({ i }) => redactando[i])}
          >
            Redactar las faltantes
          </button>
        </div>
      )}

      <div className="flex flex-col gap-4">
        {todos.map(({ p, i }, n) => {
          const final = p.estado === 'aceptado'
          const tiene = !!clausulas[i]?.trim()
          return (
            <article key={i} className="tarjeta aparecer p-6 md:p-8" style={{ animationDelay: `${n * 50}ms` }}>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <h3 className="font-medium text-marino-900">{p.tema}</h3>
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                      !tiene ? 'bg-slate-100 text-slate-600' : final ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                    }`}
                  >
                    {!tiene ? 'Sin redacción' : final ? 'Texto acordado' : 'Propuesta'}
                  </span>
                </div>
                {tiene && <BotonCopiar texto={clausulas[i]} />}
              </div>
              {tiene ? (
                <div className={`border-l-2 pl-5 ${final ? 'border-emerald-400' : 'border-amber-300'}`}>
                  <TextoEditable valor={clausulas[i]} onChange={(v) => setClausula(i, v)} />
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-slate-300 p-4">
                  <p className="text-sm text-slate-500">{errores[i] || `Siguiente acción: ${p.siguiente_accion}`}</p>
                  <button className="btn-secundario px-4 py-1.5" onClick={() => redactar(p, i)} disabled={redactando[i]}>
                    {redactando[i] ? 'Redactando…' : 'Redactar esta cláusula'}
                  </button>
                </div>
              )}
            </article>
          )
        })}
      </div>

      <div>
        <button className="btn-secundario" onClick={onVolver}>
          ← Volver al correo
        </button>
      </div>
    </div>
  )
}

/* ---------------- Reporte para PDF ---------------- */

function Reporte({ analisis, fuente }) {
  if (!analisis) return null
  const conteo = { aceptado: 0, contrapropuesta: 0, rechazado: 0, pendiente: 0 }
  analisis.puntos.forEach((p) => (conteo[p.estado] = (conteo[p.estado] || 0) + 1))
  const fecha = new Date().toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' })
  return (
    <div className="hidden text-[11pt] leading-snug text-black print:block">
      <div className="flex items-end justify-between border-b-2 border-marino-700 pb-3">
        <div className="flex items-center gap-2">
          <Logo size={24} />
          <span className="font-serif text-xl">Punto Medio</span>
        </div>
        <span className="text-xs text-slate-600">Estado de la negociación · {fecha}</span>
      </div>
      <p className="mt-4 text-sm">
        <strong>
          {conteo.aceptado} de {analisis.puntos.length} temas cerrados.
        </strong>{' '}
        {conteo.contrapropuesta} con contrapropuesta, {conteo.rechazado} rechazados y {conteo.pendiente} pendientes.
      </p>
      {analisis.resumen && <p className="mt-2 text-sm">{analisis.resumen}</p>}
      {analisis.puntos.map((p, i) => {
        const ok = verificarCita(p.evidencia, fuente)
        return (
          <div key={i} className="mt-4 border-t border-slate-300 pt-3" style={{ breakInside: 'avoid' }}>
            <div className="flex items-baseline justify-between gap-3">
              <p className="font-serif text-base font-semibold">{p.tema}</p>
              <p className="text-xs">
                {ESTADOS[p.estado]?.etiqueta} · Riesgo {RIESGOS[p.riesgo]?.etiqueta.toLowerCase()} · {distanciaTexto(cercaniaDe(p))}
              </p>
            </div>
            <table className="mt-1 w-full text-xs">
              <tbody>
                <tr>
                  <td className="w-32 py-0.5 align-top text-slate-600">Nuestra posición</td>
                  <td className="py-0.5">{p.mi_posicion}</td>
                </tr>
                <tr>
                  <td className="py-0.5 align-top text-slate-600">Su posición</td>
                  <td className="py-0.5">{p.su_posicion}</td>
                </tr>
                {p.evidencia && (
                  <tr>
                    <td className="py-0.5 align-top text-slate-600">Cita</td>
                    <td className="py-0.5 italic">
                      “{p.evidencia.replace(/^["“”]+|["“”]+$/g, '')}” {p.fuente && <span className="not-italic">— {p.fuente}</span>}
                      {ok === false && <span className="not-italic"> (no verificada)</span>}
                    </td>
                  </tr>
                )}
                {p.motivo_riesgo && (
                  <tr>
                    <td className="py-0.5 align-top text-slate-600">Por qué el riesgo</td>
                    <td className="py-0.5">{p.motivo_riesgo}</td>
                  </tr>
                )}
                <tr>
                  <td className="py-0.5 align-top text-slate-600">Siguiente acción</td>
                  <td className="py-0.5">{p.siguiente_accion}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )
      })}
      {analisis.decisiones_pendientes?.length > 0 && (
        <div className="mt-5 border-t border-slate-300 pt-3" style={{ breakInside: 'avoid' }}>
          <p className="font-serif text-base font-semibold">Decisiones pendientes</p>
          <ul className="mt-1 list-disc pl-5 text-sm">
            {analisis.decisiones_pendientes.map((d, i) => (
              <li key={i}>{d}</li>
            ))}
          </ul>
        </div>
      )}
      <p className="mt-6 text-[9pt] text-slate-500">Documento de trabajo generado con apoyo de IA. No sustituye la revisión profesional del contrato.</p>
    </div>
  )
}

/* ---------------- Aviso de privacidad ---------------- */

const RESPONSABLE = 'Themis Global Consulting, S.C.'
const DOMICILIO = 'Cvl. Medas 1186, Col. Altamira, Zapopan, Jalisco, México'
const CONTACTO = 'p.patlan@constellalegal.com'

function AvisoPrivacidad({ onCerrar }) {
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onCerrar()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onCerrar])
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-marino-900/40 p-4 print:hidden" onClick={onCerrar}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-aviso"
        className="max-h-[85vh] w-full max-w-2xl overflow-auto rounded-2xl bg-white p-6 shadow-xl md:p-8"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <h2 id="titulo-aviso" className="font-serif text-2xl font-medium text-marino-900">
            Aviso de privacidad
          </h2>
          <button className="text-sm text-slate-500 hover:text-marino-700" onClick={onCerrar}>
            Cerrar
          </button>
        </div>
        <div className="mt-4 space-y-3 text-sm leading-relaxed text-slate-700">
          <p>
            <strong>Responsable.</strong> {RESPONSABLE}, con domicilio en {DOMICILIO}, es responsable del tratamiento de los datos personales que se procesen en
            Punto Medio, conforme a la Ley Federal de Protección de Datos Personales en Posesión de los Particulares. Contacto: {CONTACTO}.
          </p>
          <p>
            <strong>Qué datos se tratan.</strong> El contenido que tú pegas o subes: correos, comentarios y documentos de una negociación, que pueden incluir nombres,
            datos de contacto y datos patrimoniales de las partes. No se piden datos sensibles; te pedimos no incluirlos.
          </p>
          <p>
            <strong>Para qué.</strong> Únicamente para analizar la negociación que tú solicitas: ordenar las posturas por tema, evaluar el riesgo, proponer un correo
            y redactar cláusulas. No se usan para publicidad, perfiles ni ninguna otra finalidad.
          </p>
          <p>
            <strong>Cómo se tratan.</strong> Los archivos se leen en tu navegador; no se suben a servidores de Punto Medio. Con la anonimización activada, los nombres,
            empresas, correos, teléfonos, RFC, CURP y cuentas se sustituyen por marcadores antes de salir de tu equipo, y la tabla de equivalencias nunca sale de tu
            navegador. El texto resultante se envía, a través de un servidor intermedio que no lo almacena, al proveedor de inteligencia artificial Anthropic, que lo
            procesa como encargado para devolver el análisis y, conforme a sus términos comerciales, no lo usa para entrenar modelos.
          </p>
          <p>
            <strong>Conservación.</strong> Tu trabajo se guarda solo en este navegador para que no lo pierdas al recargar. Puedes borrarlo en cualquier momento con
            “Nueva negociación”. Si se habilita el historial, se guarda únicamente el análisis, nunca el texto original.
          </p>
          <p>
            <strong>Tu responsabilidad como usuario.</strong> Si incluyes datos de tus clientes o de terceros, eres responsable de contar con la legitimación para
            tratarlos y de cumplir tus deberes de confidencialidad profesional. Recomendamos mantener la anonimización activa.
          </p>
          <p>
            <strong>Derechos ARCO y revocación.</strong> Puedes ejercer tus derechos de acceso, rectificación, cancelación y oposición, o revocar tu consentimiento,
            escribiendo a {CONTACTO}.
          </p>
          <p>
            <strong>Cambios.</strong> Cualquier cambio a este aviso se publicará en esta misma sección. Punto Medio es un prototipo desarrollado para el hackatón de
            Lawgic.
          </p>
        </div>
      </div>
    </div>
  )
}

/* ---------------- App ---------------- */

export default function App() {
  const [pantalla, setPantalla] = useState(1)
  const [posturas, setPosturas] = useState(() => [nuevaPostura()])
  const [analisisAnterior, setAnalisisAnterior] = useState(null)
  const [lineasRojas, setLineasRojas] = useState('')
  const [analisis, setAnalisis] = useState(null)
  const [correo, setCorreo] = useState('')
  const [clausulas, setClausulas] = useState([])
  const [filtro, setFiltro] = useState(null)
  const [vista, setVista] = useState(() => (typeof window !== 'undefined' && window.innerWidth < 768 ? 'tarjetas' : 'tabla'))
  const [cargando, setCargando] = useState(false)
  const [progreso, setProgreso] = useState('')
  const [error, setError] = useState('')
  const [modoDemo, setModoDemo] = useState(false)
  const [historial, setHistorial] = useState([])
  const [verAviso, setVerAviso] = useState(false)
  const refCaptura = useRef(null)
  const anonRef = useRef(null)
  const [anonActivo, setAnonActivo] = useState(true)
  const [terminosExtra, setTerminosExtra] = useState([])
  const [terminosQuitados, setTerminosQuitados] = useState([])
  const sugeridos = useMemo(() => sugerirTerminos(posturas), [posturas])
  const terminos = useMemo(() => {
    const quitados = new Set(terminosQuitados.map((t) => t.toLowerCase()))
    return [...new Set([...sugeridos, ...terminosExtra])].filter((t) => !quitados.has(t.toLowerCase()))
  }, [sugeridos, terminosExtra, terminosQuitados])

  const recargarHistorial = () => listarNegociaciones().then(setHistorial).catch(() => setHistorial([]))
  // Guarda el trabajo en este navegador para no perderlo al recargar.
  const CLAVE = 'punto-medio:sesion:v1'
  const [restaurado, setRestaurado] = useState(false)
  useEffect(() => {
    try {
      const g = JSON.parse(localStorage.getItem(CLAVE) || 'null')
      if (g?.posturas?.length) {
        setPosturas(g.posturas)
        setLineasRojas(g.lineasRojas || '')
        setTerminosExtra(g.terminosExtra || [])
        setTerminosQuitados(g.terminosQuitados || [])
        setAnonActivo(g.anonActivo !== false)
        if (g.analisis) {
          setAnalisis(g.analisis)
          setCorreo(g.correo || '')
          setClausulas(g.clausulas || [])
          setModoDemo(!!g.modoDemo)
          setPantalla(g.pantalla || 2)
        }
      }
    } catch {
      /* sin almacenamiento disponible */
    }
    setRestaurado(true)
  }, [])
  useEffect(() => {
    if (!restaurado) return
    try {
      const hayAlgo = posturas.some((p) => p.texto.trim()) || analisis
      if (!hayAlgo) return localStorage.removeItem(CLAVE)
      localStorage.setItem(
        CLAVE,
        JSON.stringify({ posturas, lineasRojas, terminosExtra, terminosQuitados, anonActivo, analisis, correo, clausulas, modoDemo, pantalla }),
      )
    } catch {
      /* sin almacenamiento disponible */
    }
  }, [restaurado, posturas, lineasRojas, terminosExtra, terminosQuitados, anonActivo, analisis, correo, clausulas, modoDemo, pantalla])

  const nuevaNegociacion = () => {
    setPosturas([nuevaPostura()])
    setLineasRojas('')
    setTerminosExtra([])
    setTerminosQuitados([])
    setAnalisis(null)
    setAnalisisAnterior(null)
    setCorreo('')
    setClausulas([])
    setModoDemo(false)
    setError('')
    anonRef.current = null
    setPantalla(1)
    try {
      localStorage.removeItem(CLAVE)
    } catch {
      /* nada */
    }
  }

  // Anonimizador para pedir cláusulas: el del último análisis o uno nuevo si se recargó la página.
  const obtenerAnon = () => anonRef.current || (anonActivo ? crearAnonimizador(terminos) : null)

  useEffect(() => {
    recargarHistorial()
  }, [])

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [pantalla])

  const cargar = (datos, demo) => {
    setAnalisis(datos)
    setCorreo(datos.borrador_correo)
    setClausulas((datos.puntos || []).map((p) => p.redaccion || ''))
    setFiltro(null)
    setModoDemo(demo)
    setPantalla(2)
  }

  const guardar = async (titulo) => {
    await guardarNegociacion(titulo, {
      ...analisis,
      borrador_correo: correo,
      puntos: analisis.puntos.map((p, i) => ({ ...p, redaccion: clausulas[i] ?? p.redaccion })),
    })
    recargarHistorial()
  }

  const analizar = async (posturasAUsar = posturas, lineasAUsar = lineasRojas, previo = analisis) => {
    setError('')
    setCargando(true)
    setAnalisisAnterior(previo)
    const textoAUsar = componerPosturas(posturasAUsar)
    const anon = anonActivo ? crearAnonimizador(terminos) : null
    // El caso de ejemplo usa su análisis precargado: responde al instante en la demo.
    if (textoAUsar === componerPosturas(POSTURAS_EJEMPLO.map((p) => nuevaPostura(p)))) {
      await new Promise((res) => setTimeout(res, 900))
      anonRef.current = null
      cargar(ANALISIS_EJEMPLO, true)
      setCargando(false)
      return
    }
    const env = (t) => (anon ? anon.anonimizar(t) : t)
    const texto = env(textoAUsar)
    const rojas = env(lineasAUsar)

    const llamar = async (cuerpo) => {
      const r = await fetch('/api/analizar', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(cuerpo) })
      if (!(r.headers.get('content-type') || '').includes('application/json')) throw Object.assign(new Error('sin_api'), { sinApi: true })
      const datos = await r.json()
      if (r.status === 503 && datos.error === 'sin_api_key') throw Object.assign(new Error('sin_api'), { sinApi: true })
      if (r.status === 413) throw Object.assign(new Error('cortada'), { cortada: true })
      if (!r.ok) throw Object.assign(new Error(datos.error || 'Algo falló al analizar. Intenta de nuevo.'), { status: r.status })
      return datos
    }
    // Un reintento ante fallas pasajeras del servicio.
    const conReintento = async (cuerpo) => {
      try {
        return await llamar(cuerpo)
      } catch (e) {
        if (e.sinApi || e.cortada || e.status === 400) throw e
        await new Promise((res) => setTimeout(res, 1500))
        return llamar(cuerpo)
      }
    }

    try {
      // 1. Qué temas están en negociación.
      setProgreso('Identificando los temas…')
      const { temas } = await conReintento({
        modo: 'temas',
        texto,
        lineasRojas: rojas,
        temasPrevios: previo ? previo.puntos.map((p) => env(p.tema)) : [],
      })
      if (!temas?.length) throw new Error('No encontré temas en negociación en el texto. Revisa que las posturas tengan contenido.')

      // 2. Análisis por grupos de temas. Si un grupo no cabe en una respuesta, se divide.
      let hechos = 0
      setProgreso(`Analizando ${temas.length} temas…`)
      const analizarGrupo = async (grupo) => {
        try {
          const { puntos } = await conReintento({ modo: 'puntos', texto, lineasRojas: rojas, temas: grupo })
          hechos += grupo.length
          setProgreso(`Analizando temas: ${Math.min(hechos, temas.length)} de ${temas.length}…`)
          return puntos
        } catch (e) {
          if (!e.cortada) throw e
          if (grupo.length > 1) {
            const m = Math.ceil(grupo.length / 2)
            return [...(await analizarGrupo(grupo.slice(0, m))), ...(await analizarGrupo(grupo.slice(m)))]
          }
          hechos += 1
          return [
            {
              tema: grupo[0],
              mi_posicion: '—',
              su_posicion: '—',
              estado: 'pendiente',
              riesgo: 'medio',
              motivo_riesgo: 'Este tema no se pudo analizar automáticamente; revísalo a mano.',
              siguiente_accion: 'Revisar el tema directamente en el documento.',
              evidencia: '',
              fuente: '',
              redaccion: '',
              cercania: null,
            },
          ]
        }
      }
      const TAM = 5
      const grupos = []
      for (let i = 0; i < temas.length; i += TAM) grupos.push(temas.slice(i, i + TAM))
      const resultados = new Array(grupos.length)
      // El primer grupo va solo para que el texto quede en caché; luego, de tres en tres.
      resultados[0] = await analizarGrupo(grupos[0])
      for (let i = 1; i < grupos.length; i += 3) {
        const lote = grupos.slice(i, i + 3)
        const res = await Promise.all(lote.map(analizarGrupo))
        res.forEach((r, k) => (resultados[i + k] = r))
      }
      const puntos = resultados.flat()

      // 3. Resumen, decisiones y correo.
      setProgreso('Preparando el correo…')
      const participantes = posturasAUsar
        .filter((p) => p.texto.trim())
        .map((p, i) => env([`Postura ${i + 1}`, p.parte === 'nosotros' ? 'Nuestra parte' : p.parte === 'contraparte' ? 'Contraparte' : 'Otro', p.quien, p.fecha].filter(Boolean).join(' · ')))
        .join('\n')
      const cierre = await conReintento({ modo: 'cierre', puntos, participantes, lineasRojas: rojas })

      const datos = { ...cierre, puntos }
      anonRef.current = anon
      cargar(anon ? anon.restaurar(datos) : datos, false)
    } catch (e) {
      if (e.sinApi) {
        // Sin backend o sin API key: modo demostración con el caso de ejemplo.
        await new Promise((res) => setTimeout(res, 900))
        cargar(ANALISIS_EJEMPLO, true)
      } else {
        setError(e.message || 'Algo falló al analizar. Intenta de nuevo.')
      }
    } finally {
      setCargando(false)
      setProgreso('')
    }
  }

  const posturasEjemplo = () => POSTURAS_EJEMPLO.map((p, i) => nuevaPostura({ ...p, abierta: i === POSTURAS_EJEMPLO.length - 1 }))

  const usarEjemplo = () => {
    setPosturas(posturasEjemplo())
    setLineasRojas(LINEAS_ROJAS_EJEMPLO)
  }

  const probarEjemplo = () => {
    const ej = posturasEjemplo()
    setPosturas(ej)
    setLineasRojas(LINEAS_ROJAS_EJEMPLO)
    refCaptura.current?.scrollIntoView({ behavior: 'smooth' })
    analizar(ej, LINEAS_ROJAS_EJEMPLO, null)
  }

  const agregarPostura = () => {
    setPosturas((lista) => [...lista.map((p) => ({ ...p, abierta: false })), nuevaPostura()])
    setPantalla(1)
    setTimeout(() => refCaptura.current?.scrollIntoView({ behavior: 'smooth' }), 100)
  }

  const textoEsEjemplo = componerPosturas(posturas) === componerPosturas(POSTURAS_EJEMPLO.map((p) => nuevaPostura(p)))

  return (
    <div className="min-h-screen bg-white">
      <header className="sticky top-0 z-10 border-b border-slate-100 bg-white/85 backdrop-blur print:hidden">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-3.5">
          <button className="flex items-center gap-2.5" onClick={() => setPantalla(1)}>
            <Logo />
            <span className="font-serif text-xl font-medium text-marino-900">Punto Medio</span>
          </button>
          <div className="flex items-center gap-3">
            <Pasos actual={pantalla} puedeAvanzar={!!analisis} irA={setPantalla} />
            {(analisis || posturas.some((p) => p.texto.trim())) && (
              <button
                className="hidden rounded-full border border-slate-200 px-3 py-1.5 text-xs text-slate-500 hover:border-marino-700 hover:text-marino-700 sm:block"
                onClick={() => {
                  if (window.confirm('¿Empezar una negociación nueva? Se borrará el trabajo actual de este navegador.')) nuevaNegociacion()
                }}
              >
                Nueva negociación
              </button>
            )}
          </div>
        </div>
      </header>

      {pantalla === 1 && !analisis && <Portada onProbar={probarEjemplo} onPegar={() => refCaptura.current?.scrollIntoView({ behavior: 'smooth' })} />}

      <main className="mx-auto max-w-6xl px-6 py-10 print:hidden">
        {modoDemo && pantalla > 1 && (
          <div className="mb-6 rounded-xl bg-marino-50 px-4 py-3 text-sm text-marino-800">
            <span className="font-medium">Modo demostración.</span>{' '}
            {textoEsEjemplo
              ? 'Se muestra el análisis precargado del caso de ejemplo.'
              : 'No hay conexión con el servicio de análisis, así que se muestra el caso de ejemplo en lugar de tu texto.'}
          </div>
        )}

        {pantalla === 1 && (
          <Captura
            refCaptura={refCaptura}
            posturas={posturas}
            setPosturas={setPosturas}
            reanalisis={!!analisis}
            anon={{
              activo: anonActivo,
              setActivo: setAnonActivo,
              terminos,
              onQuitar: (t) => setTerminosQuitados((q) => [...q, t]),
              onAviso: () => setVerAviso(true),
              onAgregar: (t) => {
                setTerminosQuitados((q) => q.filter((x) => x.toLowerCase() !== t.toLowerCase()))
                setTerminosExtra((x) => [...x, t])
              },
            }}
            lineasRojas={lineasRojas}
            setLineasRojas={setLineasRojas}
            onAnalizar={() => analizar()}
            onEjemplo={usarEjemplo}
            cargando={cargando}
            progreso={progreso}
            error={error}
            historial={historial}
            onAbrir={(a) => { setAnalisisAnterior(null); anonRef.current = null; cargar(a, false) }}
          />
        )}
        {pantalla === 2 && analisis && (
          <Mapa
            analisis={analisis}
            anterior={analisisAnterior}
            fuente={componerPosturas(posturas)}
            onAgregar={agregarPostura}
            filtro={filtro}
            setFiltro={setFiltro}
            vista={vista}
            setVista={setVista}
            onCorreo={() => setPantalla(3)}
            onEditar={() => setPantalla(1)}
            onGuardar={guardar}
          />
        )}
        {pantalla === 3 && analisis && (
          <Correo
            correo={correo}
            setCorreo={setCorreo}
            puntos={analisis.puntos}
            pendientes={analisis.decisiones_pendientes || []}
            onVolver={() => setPantalla(2)}
            onClausulas={() => setPantalla(4)}
          />
        )}
        {pantalla === 4 && analisis && (
          <Clausulas
            puntos={analisis.puntos}
            clausulas={clausulas}
            setClausula={(i, v) => setClausulas((c) => analisis.puntos.map((_, j) => (j === i ? v : c[j] || '')))}
            lineasRojas={lineasRojas}
            anon={obtenerAnon()}
            onVolver={() => setPantalla(3)}
          />
        )}
      </main>

      <footer className="border-t border-slate-100 print:hidden">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-6 text-xs text-slate-500">
          <span className="flex items-center gap-2">
            <Logo size={18} /> Punto Medio
          </span>
          <span className="flex flex-wrap items-center gap-4">
            <button className="underline hover:text-marino-700" onClick={() => setVerAviso(true)}>
              Aviso de privacidad
            </button>
            <span>Herramienta de apoyo para el abogado. El análisis no sustituye la revisión profesional del contrato.</span>
          </span>
        </div>
      </footer>

      <Reporte analisis={analisis} fuente={componerPosturas(posturas)} />
      {verAviso && <AvisoPrivacidad onCerrar={() => setVerAviso(false)} />}
    </div>
  )
}
