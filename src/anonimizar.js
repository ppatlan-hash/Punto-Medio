// Anonimización en el navegador: los datos se sustituyen por marcadores antes de
// enviar el texto a la IA y se restauran al recibir el análisis. El mapa de
// sustituciones nunca sale del navegador.

const CORREOS_PUBLICOS = new Set(['gmail', 'hotmail', 'outlook', 'yahoo', 'icloud', 'live', 'prodigy', 'msn', 'me', 'protonmail'])
const TITULOS = /^(lic|licda|ing|arq|dr|dra|mtro|mtra|c\.?p|sr|sra|srita)\.?\s+/i

const PATRONES = [
  { tipo: 'CORREO', re: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g },
  { tipo: 'CURP', re: /\b[A-Z]{4}\d{6}[HM][A-Z]{5}[A-Z0-9]\d\b/g },
  { tipo: 'RFC', re: /\b[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}\b/g },
  { tipo: 'CUENTA', re: /\b\d{16,18}\b/g },
  { tipo: 'TELÉFONO', re: /(?<!\d|\d[,.]|\$\s?)(?:\+?52[\s.-]?)?(?:\(?\d{2,3}\)?[\s.-]?\d{3,4}[\s.-]?\d{4})(?!\d|[,.]\d)/g },
  { tipo: 'EMPRESA', re: /\b[A-ZÁÉÍÓÚÑ][\wÁÉÍÓÚÑáéíóúñ&.-]*(?:\s+[A-ZÁÉÍÓÚÑ][\wÁÉÍÓÚÑáéíóúñ&.-]*){0,4},?\s+S\.?\s?A\.?\s?P?\.?\s?I?\.?\s?(?:de\s+C\.?\s?V\.?)?|\b[A-ZÁÉÍÓÚÑ][\wÁÉÍÓÚÑáéíóúñ&.-]*(?:\s+[A-ZÁÉÍÓÚÑ][\wÁÉÍÓÚÑáéíóúñ&.-]*){0,4},?\s+S\.\s?C\.|\b[A-ZÁÉÍÓÚÑ][\wÁÉÍÓÚÑáéíóúñ&.-]*(?:\s+[A-ZÁÉÍÓÚÑ][\wÁÉÍÓÚÑáéíóúñ&.-]*){0,4},?\s+S\.\s?de\s+R\.?\s?L\.?(?:\s+de\s+C\.?\s?V\.?)?/g },
]

const escapar = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Nombres que vale la pena ocultar, sacados de lo que ya escribió el usuario.
export function sugerirTerminos(posturas) {
  const encontrados = new Set()
  const agregar = (t) => {
    const limpio = String(t || '')
      .replace(TITULOS, '')
      .replace(/^(hola|querid[oa])\s+/i, '')
      .replace(/["'<>]/g, '')
      .trim()
    if (limpio.length >= 3 && !/^(nuestra parte|contraparte|otro|cliente|proveedor|asunto|fecha|para|de|respecto|comentarios|re|fw|nota|anexo|cl[aá]usula|hola|saludos|gracias|atentamente|buenas|buenos|querido|querida)$/i.test(limpio))
      encontrados.add(limpio)
  }
  for (const p of posturas) {
    agregar(p.quien)
    const texto = p.texto || ''
    // Nombres en encabezados de correo: "De: Lic. Rodrigo Garza <...>"
    for (const m of texto.matchAll(/^(?:De|Para|CC|From|To)\s*:\s*([^<\n,]+?)(?:\s*<|\s*$)/gim)) agregar(m[1])
    // Dominios de correo corporativo: franco@cofran.com.mx -> COFRAN
    for (const m of texto.matchAll(/@([\w-]+)\./g)) if (!CORREOS_PUBLICOS.has(m[1].toLowerCase())) agregar(m[1].toUpperCase())
    // Saludos y firmas: "Hola Rodrigo:", "Perla, buenas tardes", "Saludos,\nAndrea"
    const NOMBRE = '([A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\\s[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+)?)'
    for (const m of texto.matchAll(new RegExp(`^(?:Hola|Buen[oa]s?\\s+(?:días|tardes|noches)|Querid[oa])\\s*,?\\s+${NOMBRE}\\s*[,:]`, 'gm'))) agregar(m[1])
    for (const m of texto.matchAll(new RegExp(`^${NOMBRE}\\s*[,:]\\s*(?:[Bb]uen[oa]s|[Hh]ola|[Gg]racias|[Tt]e comparto|[Ll]e comparto)`, 'gm'))) agregar(m[1])
    for (const m of texto.matchAll(new RegExp(`(?:Saludos|Atentamente|Un saludo|Gracias|Quedo atent[oa])[.,!]?\\s*\\n+\\s*${NOMBRE}\\s*$`, 'gm'))) agregar(m[1])
    // Autores de comentarios de Word: "- Rodrigo Garza (sobre: ...)"
    for (const m of texto.matchAll(/^- ([^(:\n]{3,40}?) (?:\(sobre|insertó|eliminó)/gm)) agregar(m[1])
  }
  // "Rodrigo" sobra si ya está "Rodrigo Garza": el nombre completo cubre sus partes.
  const lista = [...encontrados]
  const compuestos = lista.filter((t) => t.includes(' ')).map((t) => t.toLowerCase().split(/\s+/))
  return lista.filter((t) => t.includes(' ') || !compuestos.some((ws) => ws.includes(t.toLowerCase())))
}

export function crearAnonimizador(terminos = []) {
  const valorAMarcador = new Map()
  const marcadorAValor = new Map()
  const contadores = {}

  const marcador = (tipo, valor) => {
    const clave = tipo + '|' + valor.toLowerCase()
    if (!valorAMarcador.has(clave)) {
      contadores[tipo] = (contadores[tipo] || 0) + 1
      const m = `[${tipo} ${contadores[tipo]}]`
      valorAMarcador.set(clave, m)
      marcadorAValor.set(m, valor)
    }
    return valorAMarcador.get(clave)
  }

  // Cada nombre completo también cubre su nombre y apellido sueltos ("Rodrigo", "Garza"),
  // con el mismo marcador que el nombre completo.
  const alias = new Map()
  for (const t of terminos.map((x) => x.trim()).filter((x) => x.length >= 2)) {
    alias.set(t.toLowerCase(), t)
    const palabras = t.split(/\s+/)
    if (palabras.length > 1)
      for (const w of palabras) if (w.length >= 4 && /^\p{Lu}/u.test(w) && !alias.has(w.toLowerCase())) alias.set(w.toLowerCase(), t)
  }
  const lista = [...alias.keys()].sort((a, b) => b.length - a.length)
  const reTerminos = lista.length ? new RegExp(`(?<![\\p{L}\\d])(?:${lista.map(escapar).join('|')})(?![\\p{L}\\d])`, 'giu') : null

  const anonimizar = (texto) => {
    let t = String(texto || '')
    for (const { tipo, re } of PATRONES) t = t.replace(re, (v) => marcador(tipo, v.trim()))
    if (reTerminos) {
      t = t.replace(reTerminos, (v) => {
        // Mismo marcador para "Franco", "FRANCO" o "franco".
        return marcador('NOMBRE', alias.get(v.toLowerCase()) || v)
      })
    }
    return t
  }

  const restaurarTexto = (t) => String(t).replace(/\[(CORREO|CURP|RFC|CUENTA|TELÉFONO|EMPRESA|NOMBRE) (\d+)\]/g, (m) => marcadorAValor.get(m) ?? m)

  const restaurar = (valor) => {
    if (typeof valor === 'string') return restaurarTexto(valor)
    if (Array.isArray(valor)) return valor.map(restaurar)
    if (valor && typeof valor === 'object') return Object.fromEntries(Object.entries(valor).map(([k, v]) => [k, restaurar(v)]))
    return valor
  }

  const sustituciones = () => [...marcadorAValor.entries()].map(([m, v]) => ({ marcador: m, valor: v }))

  return { anonimizar, restaurar, sustituciones }
}
