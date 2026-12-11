import { useEffect, useMemo, useState } from 'react'
import { supabase, guardarNegociacion, listarNegociaciones } from './supabase.js'
import { TEXTO_EJEMPLO, LINEAS_ROJAS_EJEMPLO, ANALISIS_EJEMPLO } from './ejemplo.js'

const ESTADOS = {
  aceptado: { etiqueta: 'Aceptado', plural: 'aceptados', punto: 'bg-emerald-500', chip: 'bg-emerald-50 text-emerald-800 ring-emerald-200', tarjeta: 'border-emerald-200 bg-emerald-50/60' },
  contrapropuesta: { etiqueta: 'Contrapropuesta', plural: 'contrapropuestas', punto: 'bg-amber-400', chip: 'bg-amber-50 text-amber-800 ring-amber-200', tarjeta: 'border-amber-200 bg-amber-50/60' },
  rechazado: { etiqueta: 'Rechazado', plural: 'rechazados', punto: 'bg-red-500', chip: 'bg-red-50 text-red-800 ring-red-200', tarjeta: 'border-red-200 bg-red-50/60' },
  pendiente: { etiqueta: 'Pendiente', plural: 'pendientes', punto: 'bg-slate-400', chip: 'bg-slate-100 text-slate-700 ring-slate-200', tarjeta: 'border-slate-200 bg-slate-50' },
}

const RIESGOS = {
  alto: { etiqueta: 'Alto', clase: 'text-red-700', barras: 3 },
  medio: { etiqueta: 'Medio', clase: 'text-amber-700', barras: 2 },
  bajo: { etiqueta: 'Bajo', clase: 'text-emerald-700', barras: 1 },
}

const PASOS = ['Captura', 'Mapa', 'Correo']

function Logo() {
  return (
    <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true">
      <rect width="34" height="34" rx="9" fill="#1e3a5f" />
      <path d="M9 23 L15 13 L19 19 L25 10" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="9" cy="23" r="2.2" fill="#fff" />
      <circle cx="25" cy="10" r="2.2" fill="#93b4d9" />
    </svg>
  )
}

function Pasos({ actual, puedeAvanzar, irA }) {
  return (
    <ol className="flex items-center gap-2 text-sm">
      {PASOS.map((nombre, i) => {
        const n = i + 1
        const activo = n === actual
        const habilitado = n === 1 || puedeAvanzar
        return (
          <li key={nombre} className="flex items-center gap-2">
            <button
              onClick={() => habilitado && irA(n)}
              disabled={!habilitado}
              className={`flex items-center gap-2 rounded-full px-3 py-1.5 transition ${
                activo ? 'bg-marino-700 text-white' : habilitado ? 'text-slate-600 hover:bg-marino-50' : 'text-slate-300'
              }`}
            >
              <span className={`grid h-5 w-5 place-items-center rounded-full text-xs font-semibold ${activo ? 'bg-white text-marino-700' : 'border border-current'}`}>{n}</span>
              <span className="hidden sm:inline">{nombre}</span>
            </button>
            {n < PASOS.length && <span className="h-px w-5 bg-slate-300" />}
          </li>
        )
      })}
    </ol>
  )
}

function ChipEstado({ estado }) {
  const e = ESTADOS[estado] || ESTADOS.pendiente
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ring-1 ${e.chip}`}>
      <span className={`h-2 w-2 rounded-full ${e.punto}`} />
      {e.etiqueta}
    </span>
  )
}

function Riesgo({ nivel }) {
  const r = RIESGOS[nivel] || RIESGOS.medio
  return (
    <span className={`inline-flex items-center gap-2 text-xs font-semibold ${r.clase}`}>
      <span className="flex items-end gap-0.5" aria-hidden="true">
        {[1, 2, 3].map((b) => (
          <span key={b} className={`w-1 rounded-sm ${b <= r.barras ? 'bg-current' : 'bg-slate-200'}`} style={{ height: 4 + b * 3 }} />
        ))}
      </span>
      {r.etiqueta}
    </span>
  )
}

/* ---------------- Pantalla 1 ---------------- */
function Captura({ texto, setTexto, lineasRojas, setLineasRojas, onAnalizar, cargando, error, historial, onAbrir }) {
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <section className="tarjeta p-6">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-serif text-xl font-semibold text-marino-900">Pega la negociación</h2>
            <p className="mt-1 text-sm text-slate-500">Correos, comentarios del documento o notas de llamada. Mientras más completo el hilo, mejor el mapa.</p>
          </div>
          <button
            className="btn-secundario"
            onClick={() => {
              setTexto(TEXTO_EJEMPLO)
              setLineasRojas(LINEAS_ROJAS_EJEMPLO)
            }}
          >
            Usar ejemplo
          </button>
        </div>
        <textarea
          className="campo h-[380px] resize-y font-mono text-[13px]"
          placeholder="De: ...&#10;Asunto: RE: Contrato marco – comentarios&#10;&#10;1. Responsabilidad: no aceptamos..."
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
        <div className="mt-2 flex items-center justify-between text-xs text-slate-400">
          <span>{texto.length.toLocaleString('es-MX')} caracteres</span>
          {texto && (
            <button className="hover:text-marino-700" onClick={() => setTexto('')}>
              Limpiar
            </button>
          )}
        </div>
      </section>

      <aside className="flex flex-col gap-6">
        <section className="tarjeta p-6">
          <h3 className="font-semibold text-marino-900">Mis líneas rojas</h3>
          <p className="mt-1 text-sm text-slate-500">Opcional. Lo mínimo que tu cliente acepta; el riesgo se mide contra esto.</p>
          <textarea
            className="campo mt-3 h-52 resize-y"
            placeholder="- Pago máximo a 45 días&#10;- Nada de responsabilidad ilimitada"
            value={lineasRojas}
            onChange={(e) => setLineasRojas(e.target.value)}
          />
        </section>

        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-medium">Cuida la confidencialidad</p>
          <p className="mt-1 text-amber-800">No pegues nombres, RFC ni datos que identifiquen a tu cliente. Sustitúyelos por referencias genéricas.</p>
        </div>

        {error && <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div>}

        <button className="btn-primario w-full py-3.5 text-base" onClick={onAnalizar} disabled={cargando || texto.trim().length < 20}>
          {cargando ? (
            <>
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
              Analizando…
            </>
          ) : (
            'Analizar negociación'
          )}
        </button>

        {historial.length > 0 && (
          <section className="tarjeta p-6">
            <h3 className="font-semibold text-marino-900">Historial</h3>
            <ul className="mt-3 divide-y divide-slate-100">
              {historial.map((h) => (
                <li key={h.id}>
                  <button className="w-full py-2.5 text-left text-sm hover:text-marino-700" onClick={() => onAbrir(h.analisis)}>
                    <span className="block font-medium text-slate-700">{h.titulo}</span>
                    <span className="text-xs text-slate-400">{new Date(h.creado_en).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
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
        className="w-56 rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-marino-600"
        placeholder="Nombre de la negociación"
        value={titulo}
        onChange={(e) => {
          setTitulo(e.target.value)
          setEstado('')
        }}
      />
      <button className="btn-secundario" onClick={guardar} disabled={estado === 'guardando' || estado === 'ok'}>
        {estado === 'ok' ? '✓ Guardado' : estado === 'guardando' ? 'Guardando…' : 'Guardar en historial'}
      </button>
      {estado === 'error' && <span className="text-xs text-red-700">No se pudo guardar</span>}
    </div>
  )
}

function Mapa({ analisis, filtro, setFiltro, onCorreo, onEditar, onGuardar }) {
  const conteo = useMemo(() => {
    const c = { aceptado: 0, contrapropuesta: 0, rechazado: 0, pendiente: 0 }
    analisis.puntos.forEach((p) => (c[p.estado] = (c[p.estado] || 0) + 1))
    return c
  }, [analisis])

  const puntos = filtro ? analisis.puntos.filter((p) => p.estado === filtro) : analisis.puntos

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {Object.entries(ESTADOS).map(([clave, e]) => {
          const activo = filtro === clave
          return (
            <button
              key={clave}
              onClick={() => setFiltro(activo ? null : clave)}
              className={`rounded-2xl border p-4 text-left transition hover:shadow-md ${e.tarjeta} ${activo ? 'ring-2 ring-marino-700' : ''}`}
            >
              <div className="flex items-center gap-2 text-sm text-slate-600">
                <span className={`h-2.5 w-2.5 rounded-full ${e.punto}`} />
                {e.plural.charAt(0).toUpperCase() + e.plural.slice(1)}
              </div>
              <div className="mt-1 font-serif text-3xl font-semibold text-marino-900">{conteo[clave]}</div>
            </button>
          )
        })}
      </div>

      {analisis.resumen && (
        <section className="tarjeta border-l-4 border-l-marino-700 p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-marino-600">Lectura general</p>
          <p className="mt-2 text-sm leading-relaxed text-slate-700">{analisis.resumen}</p>
        </section>
      )}

      <section className="tarjeta overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
          <h2 className="font-semibold text-marino-900">
            Temas en negociación {filtro && <span className="font-normal text-slate-500">· solo {ESTADOS[filtro].plural}</span>}
          </h2>
          {filtro && (
            <button className="text-sm text-marino-700 hover:underline" onClick={() => setFiltro(null)}>
              Ver todos
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-left text-sm">
            <thead className="bg-marino-50 text-xs uppercase tracking-wide text-marino-700">
              <tr>
                <th className="px-5 py-3 font-semibold">Tema</th>
                <th className="px-5 py-3 font-semibold">Mi posición</th>
                <th className="px-5 py-3 font-semibold">Su posición</th>
                <th className="px-5 py-3 font-semibold">Estado</th>
                <th className="px-5 py-3 font-semibold">Riesgo</th>
                <th className="px-5 py-3 font-semibold">Siguiente acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 align-top">
              {puntos.map((p, i) => (
                <tr key={i} className="hover:bg-slate-50/70">
                  <td className="px-5 py-4 font-medium text-marino-900">{p.tema}</td>
                  <td className="px-5 py-4 text-slate-600">{p.mi_posicion}</td>
                  <td className="px-5 py-4 text-slate-600">
                    {p.su_posicion}
                    {p.evidencia && <p className="mt-2 border-l-2 border-slate-200 pl-2 text-xs italic text-slate-400">{p.evidencia}</p>}
                  </td>
                  <td className="px-5 py-4">
                    <ChipEstado estado={p.estado} />
                  </td>
                  <td className="px-5 py-4">
                    <Riesgo nivel={p.riesgo} />
                  </td>
                  <td className="px-5 py-4 text-slate-700">{p.siguiente_accion}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="flex flex-wrap justify-between gap-3">
        <button className="btn-secundario" onClick={onEditar}>
          ← Editar texto
        </button>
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

/* ---------------- Pantalla 3 ---------------- */
function Correo({ correo, setCorreo, pendientes, onVolver }) {
  const [copiado, setCopiado] = useState(false)

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(correo)
    } catch {
      const t = document.createElement('textarea')
      t.value = correo
      document.body.appendChild(t)
      t.select()
      document.execCommand('copy')
      t.remove()
    }
    setCopiado(true)
    setTimeout(() => setCopiado(false), 2000)
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <section className="tarjeta p-6">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-serif text-xl font-semibold text-marino-900">Borrador para la contraparte</h2>
            <p className="mt-1 text-sm text-slate-500">Edítalo directamente antes de copiarlo.</p>
          </div>
          <button className={copiado ? 'btn bg-emerald-600 text-white' : 'btn-primario'} onClick={copiar}>
            {copiado ? '✓ Copiado' : 'Copiar'}
          </button>
        </div>
        <textarea className="campo h-[460px] resize-y text-[15px] leading-7" value={correo} onChange={(e) => setCorreo(e.target.value)} />
      </section>

      <aside className="flex flex-col gap-6">
        <section className="tarjeta p-6">
          <h3 className="font-semibold text-marino-900">Puntos por confirmar</h3>
          <p className="mt-1 text-sm text-slate-500">Decisiones que necesitas antes de enviar o en la siguiente ronda.</p>
          {pendientes.length ? (
            <ul className="mt-4 space-y-3">
              {pendientes.map((d, i) => (
                <li key={i} className="flex gap-3 text-sm text-slate-700">
                  <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-marino-700" />
                  <span>{d}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-sm text-slate-400">No hay decisiones pendientes.</p>
          )}
        </section>
        <button className="btn-secundario" onClick={onVolver}>
          ← Volver al mapa
        </button>
      </aside>
    </div>
  )
}

/* ---------------- App ---------------- */
export default function App() {
  const [pantalla, setPantalla] = useState(1)
  const [texto, setTexto] = useState('')
  const [lineasRojas, setLineasRojas] = useState('')
  const [analisis, setAnalisis] = useState(null)
  const [correo, setCorreo] = useState('')
  const [filtro, setFiltro] = useState(null)
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')
  const [modoDemo, setModoDemo] = useState(false)
  const [historial, setHistorial] = useState([])

  const recargarHistorial = () => listarNegociaciones().then(setHistorial).catch(() => setHistorial([]))
  useEffect(() => {
    recargarHistorial()
  }, [])

  const guardar = async (titulo) => {
    await guardarNegociacion(titulo, { ...analisis, borrador_correo: correo })
    recargarHistorial()
  }

  const cargar = (datos, demo) => {
    setAnalisis(datos)
    setCorreo(datos.borrador_correo)
    setFiltro(null)
    setModoDemo(demo)
    setPantalla(2)
  }

  const analizar = async () => {
    setError('')
    setCargando(true)
    try {
      const r = await fetch('/api/analizar', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ texto, lineasRojas }),
      })
      const tipo = r.headers.get('content-type') || ''
      if (!tipo.includes('application/json')) throw new Error('sin_api')
      const datos = await r.json()
      if (r.status === 503 && datos.error === 'sin_api_key') throw new Error('sin_api')
      if (!r.ok) {
        setError(datos.error || 'Algo falló al analizar. Intenta de nuevo.')
        return
      }
      cargar(datos, false)
    } catch {
      // Sin backend o sin API key: modo demostración con el caso de ejemplo.
      await new Promise((res) => setTimeout(res, 900))
      cargar(ANALISIS_EJEMPLO, true)
    } finally {
      setCargando(false)
    }
  }

  const textoEsEjemplo = texto.trim() === TEXTO_EJEMPLO.trim()

  return (
    <div className="min-h-screen bg-white">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <Logo />
            <div>
              <h1 className="font-serif text-lg font-semibold leading-tight text-marino-900">Punto Medio</h1>
              <p className="text-xs text-slate-500">En qué quedó cada cláusula, en una sola vista</p>
            </div>
          </div>
          <Pasos actual={pantalla} puedeAvanzar={!!analisis} irA={setPantalla} />
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-8">
        {modoDemo && pantalla > 1 && (
          <div className="mb-6 rounded-xl border border-marino-200 bg-marino-50 px-4 py-3 text-sm text-marino-800">
            <span className="font-medium">Modo demostración.</span>{' '}
            {textoEsEjemplo
              ? 'Se muestra el análisis precargado del caso de ejemplo.'
              : 'No hay conexión con el servicio de análisis, así que se muestra el caso de ejemplo en lugar de tu texto.'}
          </div>
        )}

        {pantalla === 1 && (
          <Captura texto={texto} setTexto={setTexto} lineasRojas={lineasRojas} setLineasRojas={setLineasRojas} onAnalizar={analizar} cargando={cargando} error={error} historial={historial} onAbrir={(a) => cargar(a, false)} />
        )}
        {pantalla === 2 && analisis && <Mapa analisis={analisis} filtro={filtro} setFiltro={setFiltro} onCorreo={() => setPantalla(3)} onEditar={() => setPantalla(1)} onGuardar={guardar} />}
        {pantalla === 3 && analisis && <Correo correo={correo} setCorreo={setCorreo} pendientes={analisis.decisiones_pendientes || []} onVolver={() => setPantalla(2)} />}
      </main>

      <footer className="mx-auto max-w-7xl px-6 pb-10 text-xs text-slate-400">
        Herramienta de apoyo para el abogado. El análisis no sustituye la revisión profesional del contrato.
      </footer>
    </div>
  )
}
