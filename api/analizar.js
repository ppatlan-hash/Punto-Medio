// Función serverless de Vercel: POST /api/analizar
// La API key vive solo aquí, en la variable de entorno ANTHROPIC_API_KEY.

const SYSTEM_PROMPT = `Eres un abogado senior en México. Analiza comentarios de negociación de un contrato.
Devuelve SOLO JSON válido con esta forma:
{
  "resumen": "string",
  "puntos": [{
    "tema": "string",
    "mi_posicion": "string",
    "su_posicion": "string",
    "estado": "aceptado|contrapropuesta|rechazado|pendiente",
    "riesgo": "bajo|medio|alto",
    "motivo_riesgo": "una frase: por qué ese nivel de riesgo",
    "siguiente_accion": "string",
    "evidencia": "cita breve y textual del texto",
    "fuente": "de dónde sale la cita: Postura n · quién · fecha",
    "cercania": 0,
    "redaccion": "texto de la cláusula"
  }],
  "decisiones_pendientes": ["string"],
  "borrador_correo": "string"
}
No inventes acuerdos. Si un punto no tiene respuesta, márcalo pendiente.
Distingue aceptar, contraproponer, rechazar y diferir.

Reglas adicionales:
- "Mi posición" es la de la parte que usa la herramienta (quien pega el texto). Si no es claro quién es, asume que es la parte que redactó el contrato.
- El "estado" refleja la última postura de la contraparte sobre cada tema.
- El texto puede venir dividido en posturas numeradas en orden cronológico ("=== POSTURA n · parte · quién · fecha ==="). "Nuestra parte" es la de quien usa la herramienta. Para cada tema, la postura más reciente prevalece sobre las anteriores.
- Trazabilidad: "evidencia" es una cita textual corta (máximo 25 palabras) de la postura más reciente sobre el tema. "fuente" identifica esa postura con su número, quién la envió y su fecha, por ejemplo "Postura 3 · Rodrigo Garza · 9 dic". Si dentro del texto se identifica el autor de un comentario o un correo, úsalo. Si falta algún dato, omítelo, pero nunca lo inventes.
- Si se proporcionan líneas rojas, evalúa el riesgo contra ellas: cualquier tema donde la postura de la contraparte cruce o presione una línea roja es riesgo alto. "motivo_riesgo" explica en una frase el porqué, mencionando la línea roja o la cifra concreta cuando aplique.
- "cercania" es un número de 0 a 100 que indica qué tan cerca están las dos posturas en ese tema: 100 si ya hay acuerdo, alrededor de 60 si la diferencia es menor o de detalle, alrededor de 40 si sigue abierto sin respuesta, y menos de 20 si las posturas están muy lejos o hubo rechazo.
- "redaccion" es OBLIGATORIA para todos los temas, sin excepción: el texto de la cláusula listo para llevar al contrato, en estilo contractual mexicano, claro y sin rebuscamientos. Si el tema está aceptado, redacta lo acordado tal cual. Si no, redacta una propuesta coherente con la siguiente acción recomendada y con las líneas rojas. Si el texto menciona el número de cláusula, encabeza con su ordinal y título (por ejemplo "QUINTA. PLAZO DE PAGO."). No inventes cifras, tasas, plazos ni nombres que no aparezcan; donde falte un dato escribe [__]. Llama a las partes por su rol (por ejemplo EL PRESTADOR y EL CLIENTE).
- El borrador de correo va dirigido a la contraparte, en tono profesional y natural, sin fórmulas rebuscadas ni la palabra "estimado". Debe cubrir TODOS los temas, no solo los aceptados:
  · confirma brevemente lo aceptado;
  · da la posición recomendada en cada tema con contrapropuesta o rechazado;
  · cierra con una sección titulada "Puntos por confirmar" que liste cada tema pendiente o sin respuesta y cada dato que falte (montos, plazos, tasas);
  · incluye una línea que aclare que los temas abiertos no se consideran aceptados y que el acuerdo queda sujeto a la versión final del contrato.
  Un correo que calla sobre un tema rechazado o sin respuesta puede leerse como aceptación tácita; no lo permitas.
- Si se proporcionan TEMAS DEL ANÁLISIS ANTERIOR, usa exactamente esos mismos nombres para los temas que sigan en la negociación, y agrega temas nuevos solo si aparecen.
- No uses markdown ni bloques de código. Solo el objeto JSON.`

const PROMPT_CLAUSULA = `Eres un abogado senior en México. Redacta UNA cláusula contractual para el tema indicado, lista para llevar al contrato, en estilo contractual mexicano, claro y sin rebuscamientos.
Si el tema está aceptado, redacta lo acordado tal cual. Si no, redacta una propuesta coherente con la siguiente acción recomendada y con las líneas rojas.
No inventes cifras, tasas, plazos ni nombres que no aparezcan; donde falte un dato escribe [__]. Llama a las partes por su rol.
Devuelve solo el texto de la cláusula, sin comentarios, sin markdown.`

const ESTADOS = ['aceptado', 'contrapropuesta', 'rechazado', 'pendiente']
const RIESGOS = ['bajo', 'medio', 'alto']

function extraerJSON(texto) {
  const limpio = texto.replace(/```json|```/g, '').trim()
  const inicio = limpio.indexOf('{')
  const fin = limpio.lastIndexOf('}')
  if (inicio === -1 || fin === -1) throw new Error('La respuesta no contiene JSON')
  return JSON.parse(limpio.slice(inicio, fin + 1))
}

function validar(datos) {
  if (!datos || !Array.isArray(datos.puntos)) throw new Error('Falta la lista de puntos')
  datos.puntos = datos.puntos.map((p) => ({
    tema: String(p.tema || 'Sin tema'),
    mi_posicion: String(p.mi_posicion || '—'),
    su_posicion: String(p.su_posicion || '—'),
    estado: ESTADOS.includes(String(p.estado).toLowerCase()) ? String(p.estado).toLowerCase() : 'pendiente',
    riesgo: RIESGOS.includes(String(p.riesgo).toLowerCase()) ? String(p.riesgo).toLowerCase() : 'medio',
    motivo_riesgo: String(p.motivo_riesgo || ''),
    siguiente_accion: String(p.siguiente_accion || '—'),
    evidencia: String(p.evidencia || ''),
    fuente: String(p.fuente || ''),
    redaccion: String(p.redaccion || ''),
    cercania: Number.isFinite(Number(p.cercania)) ? Math.max(0, Math.min(100, Math.round(Number(p.cercania)))) : null,
  }))
  datos.resumen = String(datos.resumen || '')
  datos.decisiones_pendientes = Array.isArray(datos.decisiones_pendientes) ? datos.decisiones_pendientes.map(String) : []
  datos.borrador_correo = String(datos.borrador_correo || '')
  return datos
}

async function llamarClaude(apiKey, system, mensaje, maxTokens) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5',
      max_tokens: maxTokens,
      system,
      messages: [{ role: 'user', content: mensaje }],
    }),
  })
  if (!r.ok) {
    console.error('Error de la API de Anthropic', r.status, await r.text())
    const e = new Error('api')
    e.status = 502
    throw e
  }
  const data = await r.json()
  return (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('')
}

// Tiempo máximo de la función: con documentos largos el análisis puede tardar un par de minutos.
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

  const { modo, texto, lineasRojas, temasPrevios, punto } = req.body || {}
  const rojas = lineasRojas?.trim() || '(no se proporcionaron)'

  // Redactar una sola cláusula que faltó en el análisis.
  if (modo === 'clausula') {
    if (!punto?.tema) {
      res.status(400).json({ error: 'Falta el tema.' })
      return
    }
    const mensaje = `TEMA: ${punto.tema}
ESTADO: ${punto.estado}
MI POSICIÓN: ${punto.mi_posicion}
SU POSICIÓN: ${punto.su_posicion}
SIGUIENTE ACCIÓN RECOMENDADA: ${punto.siguiente_accion}
MIS LÍNEAS ROJAS: ${rojas}`
    try {
      const redaccion = (await llamarClaude(apiKey, PROMPT_CLAUSULA, mensaje, 1500)).trim()
      res.status(200).json({ redaccion })
    } catch (e) {
      console.error(e)
      res.status(e.status || 500).json({ error: 'No se pudo redactar la cláusula. Intenta de nuevo.' })
    }
    return
  }

  if (!texto || String(texto).trim().length < 20) {
    res.status(400).json({ error: 'El texto es demasiado corto para analizar.' })
    return
  }
  // Límite de seguridad muy alto (aprox. 150 páginas); en la práctica no se alcanza.
  if (String(texto).length > 500000) {
    res.status(400).json({ error: 'El material es demasiado extenso para analizarlo de una vez. Divide la negociación o quita anexos que no estén a discusión.' })
    return
  }

  const previos = Array.isArray(temasPrevios) && temasPrevios.length ? `\n\nTEMAS DEL ANÁLISIS ANTERIOR:\n${temasPrevios.map((t) => '- ' + String(t)).join('\n')}` : ''
  const mensaje = `TEXTO DE LA NEGOCIACIÓN:\n${texto}\n\nMIS LÍNEAS ROJAS:\n${rojas}${previos}`

  try {
    const respuesta = await llamarClaude(apiKey, SYSTEM_PROMPT, mensaje, 16000)
    res.status(200).json(validar(extraerJSON(respuesta)))
  } catch (e) {
    console.error(e)
    res
      .status(e.status || 500)
      .json({ error: e.status === 502 ? 'El servicio de análisis no respondió correctamente. Intenta de nuevo.' : 'No se pudo interpretar el análisis. Intenta de nuevo.' })
  }
}
