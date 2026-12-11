// Extrae texto de los archivos que sube el usuario. Todo ocurre en el navegador:
// el archivo no se envía a ningún servidor, solo el texto que termina en el cuadro.

export const EXTENSIONES = '.txt,.md,.eml,.msg,.docx,.pdf'

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'

function attr(el, nombre) {
  return el.getAttributeNS(W, nombre) || el.getAttribute('w:' + nombre) || ''
}

// Recorre document.xml en orden: texto del cuerpo, rangos comentados y cambios controlados.
function leerDocumento(xml) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  const cuerpo = doc.getElementsByTagNameNS(W, 'body')[0]
  const parrafos = []
  const rangos = {} // id de comentario -> texto comentado
  const abiertos = new Set()
  const cambios = []
  let actual = ''

  const agregar = (texto) => {
    actual += texto
    abiertos.forEach((id) => (rangos[id] = (rangos[id] || '') + texto))
  }

  const recorrer = (nodo, cambio) => {
    for (const n of Array.from(nodo.childNodes)) {
      if (n.nodeType !== 1) continue
      const tag = n.localName
      if (tag === 'p') {
        recorrer(n, cambio)
        if (actual.trim()) parrafos.push(actual.trim())
        actual = ''
      } else if (tag === 'commentRangeStart') {
        abiertos.add(attr(n, 'id'))
      } else if (tag === 'commentRangeEnd') {
        abiertos.delete(attr(n, 'id'))
      } else if (tag === 'ins' || tag === 'del') {
        const info = { tipo: tag === 'ins' ? 'insertó' : 'eliminó', autor: attr(n, 'author') || 'Sin autor', texto: '' }
        recorrer(n, info)
        if (info.texto.trim()) cambios.push(info)
      } else if (tag === 't' || tag === 'delText') {
        const texto = n.textContent
        if (cambio) cambio.texto += texto
        if (tag === 't') agregar(texto)
      } else if (tag === 'tab') {
        agregar(' ')
      } else {
        recorrer(n, cambio)
      }
    }
  }

  if (cuerpo) recorrer(cuerpo, null)
  return { parrafos, rangos, cambios }
}

function leerComentarios(xml) {
  if (!xml) return []
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  return Array.from(doc.getElementsByTagNameNS(W, 'comment')).map((c) => ({
    id: attr(c, 'id'),
    autor: attr(c, 'author') || 'Sin autor',
    texto: Array.from(c.getElementsByTagNameNS(W, 't'))
      .map((t) => t.textContent)
      .join('')
      .trim(),
  }))
}

async function leerDocx(archivo) {
  const { default: JSZip } = await import('jszip')
  const zip = await JSZip.loadAsync(archivo)
  const docXml = await zip.file('word/document.xml')?.async('string')
  if (!docXml) throw new Error('No parece un documento de Word válido.')
  const comXml = await zip.file('word/comments.xml')?.async('string')

  const { parrafos, rangos, cambios } = leerDocumento(docXml)
  const comentarios = leerComentarios(comXml)

  let salida = ''
  if (comentarios.length) {
    salida += 'COMENTARIOS DEL DOCUMENTO:\n'
    salida += comentarios
      .map((c) => {
        const sobre = (rangos[c.id] || '').trim()
        return `- ${c.autor}${sobre ? ` (sobre: "${sobre.slice(0, 200)}")` : ''}: ${c.texto}`
      })
      .join('\n')
    salida += '\n\n'
  }
  if (cambios.length) {
    salida += 'CAMBIOS CONTROLADOS:\n'
    salida += cambios.map((c) => `- ${c.autor} ${c.tipo}: "${c.texto.trim().slice(0, 400)}"`).join('\n')
    salida += '\n\n'
  }
  salida += 'TEXTO DEL DOCUMENTO:\n' + parrafos.join('\n')
  return salida
}

async function leerPdf(archivo) {
  const pdfjs = await import('pdfjs-dist')
  const { default: worker } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = worker
  const pdf = await pdfjs.getDocument({ data: await archivo.arrayBuffer() }).promise
  const paginas = []
  for (let i = 1; i <= pdf.numPages; i++) {
    const pagina = await pdf.getPage(i)
    const contenido = await pagina.getTextContent()
    paginas.push(contenido.items.map((it) => it.str + (it.hasEOL ? '\n' : '')).join(''))
  }
  const texto = paginas.join('\n\n').trim()
  if (!texto) throw new Error('El PDF no tiene texto seleccionable (parece escaneado).')
  return texto
}

// Correo .eml: encabezados útiles y la parte de texto plano.
async function leerEml(archivo) {
  const crudo = await archivo.text()
  const [encabezado, ...resto] = crudo.split(/\r?\n\r?\n/)
  const util = encabezado
    .split(/\r?\n/)
    .filter((l) => /^(From|To|Date|Subject|De|Para|Fecha|Asunto):/i.test(l))
    .join('\n')
  let cuerpo = resto.join('\n\n')
  const partes = cuerpo.split(/\r?\n--[^\r\n]+/)
  const plano = partes.find((p) => /content-type:\s*text\/plain/i.test(p))
  if (plano) cuerpo = plano.split(/\r?\n\r?\n/).slice(1).join('\n\n')
  if (/quoted-printable/i.test(plano || encabezado)) {
    cuerpo = cuerpo.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    try {
      cuerpo = decodeURIComponent(escape(cuerpo))
    } catch {
      /* se deja como está */
    }
  }
  cuerpo = cuerpo.replace(/<[^>]+>/g, ' ')
  return `${util}\n\n${cuerpo.trim()}`
}

// Correo de Outlook (.msg)
async function leerMsg(archivo) {
  const mod = await import('@kenjiuno/msgreader')
  const MsgReader = mod.default?.default || mod.default || mod.MsgReader
  const datos = new MsgReader(await archivo.arrayBuffer()).getFileData()
  if (datos.error) throw new Error('No se pudo leer el correo de Outlook.')
  const para = (datos.recipients || []).map((r) => r.name || r.email).filter(Boolean).join(', ')
  return [
    datos.senderName || datos.senderEmail ? `De: ${datos.senderName || ''} ${datos.senderEmail ? `<${datos.senderEmail}>` : ''}`.trim() : '',
    para ? `Para: ${para}` : '',
    datos.messageDeliveryTime || datos.clientSubmitTime ? `Fecha: ${datos.messageDeliveryTime || datos.clientSubmitTime}` : '',
    datos.subject ? `Asunto: ${datos.subject}` : '',
    '',
    (datos.body || '').trim(),
  ]
    .filter((l, i) => l || i === 4)
    .join('\n')
}

export async function extraerTexto(archivo) {
  const nombre = archivo.name.toLowerCase()
  if (nombre.endsWith('.docx')) return leerDocx(archivo)
  if (nombre.endsWith('.pdf')) return leerPdf(archivo)
  if (nombre.endsWith('.eml')) return leerEml(archivo)
  if (nombre.endsWith('.msg')) return leerMsg(archivo)
  if (nombre.endsWith('.txt') || nombre.endsWith('.md')) return archivo.text()
  if (nombre.endsWith('.doc')) throw new Error('Los .doc antiguos no se pueden leer; guárdalo como .docx.')
  throw new Error('Formato no compatible. Usa Word (.docx), PDF, correos (.eml o .msg) o texto (.txt).')
}
