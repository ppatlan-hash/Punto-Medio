// Función serverless de Vercel: POST /api/analizar
// La API key vive solo aquí, en la variable de entorno ANTHROPIC_API_KEY.
//
// El análisis se hace por etapas para que una negociación grande nunca se corte:
//   modo "temas"    → lista de temas en negociación (respuesta corta)
//   modo "puntos"   → análisis de un grupo de temas (el navegador manda varios grupos)
//   modo "cierre"   → resumen, decisiones pendientes y borrador de correo
//   modo "clausula" → redacción de una cláusula
// Si una respuesta se corta, el navegador divide el grupo y vuelve a pedirlo.

const BASE = `Eres un abogado senior en México que analiza la negociación de un contrato.
No inventes acuerdos. Distingue aceptar, contraproponer, rechazar y diferir.
"Mi posición" o "nuestra parte" es la de quien usa la herramienta. Si no es claro, asume que es la parte que redactó el contrato.
El texto puede venir dividido en posturas numeradas en orden cronológico ("=== POSTURA n · parte · quién · fecha ==="). Para cada tema, la postura más reciente prevalece.
El texto puede traer marcadores de anonimización como [NOMBRE 1], [EMPRESA 2], [CORREO 1] o [TELÉFONO 1]. Úsalos tal cual, sin cambiarlos ni adivinar a quién corresponden.`

const PROMPT_TEMAS = `${BASE}

Tarea: identifica TODOS los temas que están en negociación (cada cláusula o asunto distinto sobre el que alguna parte propuso, comentó, aceptó o rechazó algo). No analices todavía.
- Nombres cortos y claros (por ejemplo "Plazo de pago", "Tope de responsabilidad"). Si se menciona el número de cláusula, agrégalo entre paréntesis.
- No dupliques temas ni incluyas cláusulas que nadie tocó.
- Si se proporcionan TEMAS DEL ANÁLISIS ANTERIOR, usa exactamente esos nombres para los temas que sigan, y agrega los nuevos.
Entrega el resultado llamando a la herramienta entregar_temas.`

const PROMPT_PUNTOS = `${BASE}

Tarea: analiza ÚNICAMENTE los temas indicados en "TEMAS A ANALIZAR", en ese orden y con esos mismos nombres.
Para cada tema:
- mi_posicion y su_posicion: la postura vigente de cada parte, en una o dos frases.
- estado: la última postura de la contraparte (aceptado, contrapropuesta, rechazado o pendiente si no ha respondido).
- riesgo y motivo_riesgo: si hay líneas rojas, cualquier tema donde la contraparte cruce o presione una línea roja es riesgo alto; el motivo va en una frase, con la cifra o la línea roja concreta.
- siguiente_accion: una o dos frases.
- evidencia: copia EXACTA, palabra por palabra y sin corregir nada, de un fragmento corto (máximo 25 palabras) de la postura más reciente sobre el tema; la app verifica que aparezca tal cual en el texto; fuente: "Postura n · quién · fecha" (omite lo que falte, nunca lo inventes).
- cercania: 0 a 100. 100 si hay acuerdo, ~60 si la diferencia es de detalle, ~40 si sigue sin respuesta, menos de 20 si las posturas están muy lejos o hubo rechazo.
Sé conciso. Entrega el resultado llamando a la herramienta entregar_puntos.`

const PROMPT_CIERRE = `${BASE}

Tarea: con el análisis por tema que se te da, prepara:
- resumen: tres o cuatro frases sobre dónde está la negociación y cuál es el punto crítico.
- decisiones_pendientes: lo que nuestra parte o el cliente tiene que decidir o confirmar.
- borrador_correo: correo a la contraparte, en tono profesional y natural, sin fórmulas rebuscadas ni la palabra "estimado". Debe cubrir TODOS los temas, no solo los aceptados: confirma brevemente lo aceptado; da la posición recomendada en cada tema con contrapropuesta o rechazado; cierra con una sección titulada "Puntos por confirmar" con cada tema pendiente o sin respuesta y cada dato que falte; e incluye una línea que aclare que los temas abiertos no se consideran aceptados y que el acuerdo queda sujeto a la versión final del contrato. Un correo que calla sobre un tema abierto puede leerse como aceptación tácita.
Si hay muchos temas aceptados, puedes agruparlos en una sola línea; los abiertos van uno por uno.
Entrega el resultado llamando a la herramienta entregar_cierre.`

const PROMPT_CLAUSULA = `Eres un abogado senior en México. Redacta UNA cláusula contractual para el tema indicado, lista para llevar al contrato, en estilo contractual mexicano, claro y sin rebuscamientos.
Si el tema está aceptado, redacta lo acordado tal cual. Si no, redacta una propuesta coherente con la siguiente acción recomendada y con las líneas rojas.
No inventes cifras, tasas, plazos ni nombres que no aparezcan; donde falte un dato escribe [__]. Llama a las partes por su rol.
Si el texto trae marcadores como [NOMBRE 1] o [EMPRESA 2], consérvalos tal cual.
Devuelve solo el texto de la cláusula, sin comentarios, sin markdown.`

const TEXTO = { type: 'string' }
const herramienta = (name, properties) => ({
  name,
  description: 'Entrega el resultado estructurado.',
  input_schema: { type: 'object', properties, required: Object.keys(properties) },
})

const H_TEMAS = herramienta('entregar_temas', { temas: { type: 'array', items: TEXTO } })
const H_PUNTOS = herramienta('entregar_puntos', {
  puntos: {
    type: 'array',
    items: {
      type: 'object',
      properties: {
        tema: TEXTO,
        mi_posicion: TEXTO,
        su_posicion: TEXTO,
        estado: { type: 'string', enum: ['aceptado', 'contrapropuesta', 'rechazado', 'pendiente'] },
        riesgo: { type: 'string', enum: ['bajo', 'medio', 'alto'] },
        motivo_riesgo: TEXTO,
        siguiente_accion: TEXTO,
        evidencia: TEXTO,
        fuente: TEXTO,
        cercania: { type: 'number' },
      },
      required: ['tema', 'mi_posicion', 'su_posicion', 'estado', 'riesgo', 'motivo_riesgo', 'siguiente_accion', 'evidencia', 'fuente', 'cercania'],
    },
  },
})
const H_CIERRE = herramienta('entregar_cierre', {
  resumen: TEXTO,
  decisiones_pendientes: { type: 'array', items: TEXTO },
  borrador_correo: TEXTO,
})

const ESTADOS = ['aceptado', 'contrapropuesta', 'rechazado', 'pendiente']
const RIESGOS = ['bajo', 'medio', 'alto']

function extraerJSON(texto) {
  const limpio = texto.replace(/```json|```/g, '').trim()
  const inicio = limpio.indexOf('{')
  const fin = limpio.lastIndexOf('}')
  if (inicio === -1 || fin === -1) throw new Error('La respuesta no contiene JSON')
  return JSON.parse(limpio.slice(inicio, fin + 1))
}

const limpiarPunto = (p) => ({
  tema: String(p.tema || 'Sin tema'),
  mi_posicion: String(p.mi_posicion || '—'),
  su_posicion: String(p.su_posicion || '—'),
  estado: ESTADOS.includes(String(p.estado).toLowerCase()) ? String(p.estado).toLowerCase() : 'pendiente',
  riesgo: RIESGOS.includes(String(p.riesgo).toLowerCase()) ? String(p.riesgo).toLowerCase() : 'medio',
  motivo_riesgo: String(p.motivo_riesgo || ''),
  siguiente_accion: String(p.siguiente_accion || '—'),
  evidencia: String(p.evidencia || ''),
  fuente: String(p.fuente || ''),
  redaccion: '',
  cercania: Number.isFinite(Number(p.cercania)) ? Math.max(0, Math.min(100, Math.round(Number(p.cercania)))) : null,
})

class Cortada extends Error {}

async function llamarClaude(apiKey, system, contenido, maxTokens, h) {
  const cuerpo = {
    model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5',
    max_tokens: maxTokens,
    system,
    messages: [{ role: 'user', content: contenido }],
  }
  if (h) {
    cuerpo.tools = [h]
    cuerpo.tool_choice = { type: 'auto' }
  }
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify(cuerpo),
  })
  if (!r.ok) {
    const detalle = await r.text()
    console.error('Error de la API de Anthropic', r.status, detalle)
    const e = new Error('api')
    e.status = 502
    try {
      e.detalle = `${r.status}: ${JSON.parse(detalle).error?.message || ''}`.slice(0, 300)
    } catch {
      e.detalle = String(r.status)
    }
    throw e
  }
  return r.json()
}

const textoDe = (data) => (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('')

// Pide un resultado estructurado; reintenta una vez si el formato falla.
async function pedir(apiKey, system, contenido, h, maxTokens) {
  for (let intento = 0; intento < 2; intento++) {
    const data = await llamarClaude(apiKey, system, contenido, maxTokens, h)
    if (data.stop_reason === 'max_tokens') throw new Cortada('cortada')
    try {
      const uso = (data.content || []).find((b) => b.type === 'tool_use')
      return uso ? uso.input : extraerJSON(textoDe(data))
    } catch (e) {
      console.error('Formato inesperado, reintento', e)
    }
  }
  throw new Error('formato')
}

// El texto de la negociación va en un bloque con caché: los grupos de temas lo reutilizan.
const bloqueNegociacion = (texto, lineasRojas) => ({
  type: 'text',
  text: `TEXTO DE LA NEGOCIACIÓN:\n${texto}\n\nMIS LÍNEAS ROJAS:\n${lineasRojas?.trim() || '(no se proporcionaron)'}`,
  cache_control: { type: 'ephemeral' },
})

export const config = { maxDuration: 300 }

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Método no permitido' })
    return
  }
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) {
    res.status(503).json({ error: 'sin_api_key' })
    return
  }

  const { modo, texto, lineasRojas, temasPrevios, temas, puntos, participantes, punto } = req.body || {}
  const rojas = lineasRojas?.trim() || '(no se proporcionaron)'

  try {
    if (modo === 'clausula') {
      if (!punto?.tema) return res.status(400).json({ error: 'Falta el tema.' })
      const mensaje = `TEMA: ${punto.tema}\nESTADO: ${punto.estado}\nMI POSICIÓN: ${punto.mi_posicion}\nSU POSICIÓN: ${punto.su_posicion}\nSIGUIENTE ACCIÓN RECOMENDADA: ${punto.siguiente_accion}\nMIS LÍNEAS ROJAS: ${rojas}`
      const data = await llamarClaude(apiKey, PROMPT_CLAUSULA, mensaje, 3000)
      return res.status(200).json({ redaccion: textoDe(data).trim() })
    }

    if (modo === 'cierre') {
      const resumenPuntos = (puntos || [])
        .map((p, i) => `${i + 1}. ${p.tema} — ${p.estado}, riesgo ${p.riesgo}. Nosotros: ${p.mi_posicion} Ellos: ${p.su_posicion} Siguiente acción: ${p.siguiente_accion}`)
        .join('\n')
      const mensaje = `PARTICIPANTES Y POSTURAS:\n${participantes || '(sin datos)'}\n\nANÁLISIS POR TEMA:\n${resumenPuntos}\n\nMIS LÍNEAS ROJAS:\n${rojas}`
      const r = await pedir(apiKey, PROMPT_CIERRE, mensaje, H_CIERRE, 12000)
      return res.status(200).json({
        resumen: String(r.resumen || ''),
        decisiones_pendientes: Array.isArray(r.decisiones_pendientes) ? r.decisiones_pendientes.map(String) : [],
        borrador_correo: String(r.borrador_correo || ''),
      })
    }

    if (!texto || String(texto).trim().length < 20) return res.status(400).json({ error: 'El texto es demasiado corto para analizar.' })
    if (String(texto).length > 600000)
      return res.status(400).json({ error: 'El material es demasiado extenso para analizarlo de una vez. Quita anexos que no estén a discusión.' })

    if (modo === 'temas') {
      const previos = Array.isArray(temasPrevios) && temasPrevios.length ? `TEMAS DEL ANÁLISIS ANTERIOR:\n${temasPrevios.map((t) => '- ' + t).join('\n')}` : 'Identifica los temas.'
      const r = await pedir(apiKey, PROMPT_TEMAS, [bloqueNegociacion(texto, lineasRojas), { type: 'text', text: previos }], H_TEMAS, 6000)
      const lista = [...new Set((r.temas || []).map((t) => String(t).trim()).filter(Boolean))]
      return res.status(200).json({ temas: lista })
    }

    if (modo === 'puntos') {
      if (!Array.isArray(temas) || !temas.length) return res.status(400).json({ error: 'Faltan los temas.' })
      const r = await pedir(
        apiKey,
        PROMPT_PUNTOS,
        [bloqueNegociacion(texto, lineasRojas), { type: 'text', text: `TEMAS A ANALIZAR:\n${temas.map((t, i) => `${i + 1}. ${t}`).join('\n')}` }],
        H_PUNTOS,
        16000,
      )
      return res.status(200).json({ puntos: (r.puntos || []).map(limpiarPunto) })
    }

    return res.status(400).json({ error: 'Modo no válido.' })
  } catch (e) {
    if (e instanceof Cortada) return res.status(413).json({ error: 'cortada' })
    console.error(e)
    return res.status(e.status || 500).json({
      error: e.status === 502 ? 'El servicio de análisis no respondió correctamente. Intenta de nuevo.' : 'No se pudo interpretar el análisis. Intenta de nuevo.',
      detalle: e.detalle,
    })
  }
}
