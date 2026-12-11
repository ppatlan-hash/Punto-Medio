// Descargas en Word (.docx), generadas en el navegador.

const ESTADO = { aceptado: 'Aceptado', contrapropuesta: 'Contrapropuesta', rechazado: 'Rechazado', pendiente: 'Pendiente' }
const RIESGO = { alto: 'alto', medio: 'medio', bajo: 'bajo' }
const MARINO = '1E3A5F'
const GRIS = '64748B'

const fechaHoy = () => new Date().toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' })
const fechaArchivo = () => new Date().toISOString().slice(0, 10)

async function guardar(doc, nombre, Packer) {
  const blob = await Packer.toBlob(doc)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

function base(d, titulo, subtitulo, hijos) {
  const { Document, Paragraph, TextRun, Footer, AlignmentType, PageNumber, BorderStyle } = d
  return new Document({
    styles: { default: { document: { run: { font: 'Arial', size: 22 } } } },
    sections: [
      {
        properties: { page: { margin: { top: 1134, bottom: 1134, left: 1247, right: 1247 } } },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({ text: 'Punto Medio · página ', size: 16, color: GRIS }),
                  new TextRun({ children: [PageNumber.CURRENT], size: 16, color: GRIS }),
                ],
              }),
            ],
          }),
        },
        children: [
          new Paragraph({
            border: { bottom: { style: BorderStyle.SINGLE, size: 12, color: MARINO, space: 6 } },
            spacing: { after: 120 },
            children: [new TextRun({ text: titulo, bold: true, size: 36, color: MARINO, font: 'Georgia' })],
          }),
          new Paragraph({ spacing: { after: 280 }, children: [new TextRun({ text: subtitulo, size: 18, color: GRIS })] }),
          ...hijos,
          new Paragraph({
            spacing: { before: 400 },
            children: [
              new TextRun({
                text: 'Documento de trabajo generado con apoyo de IA. No sustituye la revisión profesional del contrato.',
                italics: true,
                size: 16,
                color: GRIS,
              }),
            ],
          }),
        ],
      },
    ],
  })
}

export async function descargarClausulas(puntos, clausulas) {
  const d = await import('docx')
  const { Paragraph, TextRun, AlignmentType } = d
  const hijos = []
  puntos.forEach((p, i) => {
    const texto = (clausulas[i] || '').trim()
    if (!texto) return
    const acordada = p.estado === 'aceptado'
    hijos.push(
      new Paragraph({
        spacing: { before: 280, after: 80 },
        keepNext: true,
        children: [
          new TextRun({ text: p.tema, bold: true, size: 24, color: MARINO }),
          new TextRun({ text: acordada ? '   Texto acordado' : '   Propuesta para la siguiente ronda', size: 18, color: acordada ? '047857' : 'B45309' }),
        ],
      }),
    )
    texto.split(/\n+/).forEach((parrafo) =>
      hijos.push(new Paragraph({ alignment: AlignmentType.JUSTIFIED, spacing: { after: 120, line: 300 }, children: [new TextRun({ text: parrafo })] })),
    )
  })
  if (!hijos.length) hijos.push(new Paragraph({ children: [new TextRun('No hay cláusulas redactadas todavía.')] }))
  const doc = base(d, 'Cláusulas', `Redacción sugerida para el contrato · ${fechaHoy()}`, hijos)
  await guardar(doc, `Clausulas Punto Medio ${fechaArchivo()}.docx`, d.Packer)
}

export async function descargarReporte(analisis, verificar) {
  const d = await import('docx')
  const { Paragraph, TextRun, Table, TableRow, TableCell, WidthType, BorderStyle, ShadingType } = d
  const conteo = { aceptado: 0, contrapropuesta: 0, rechazado: 0, pendiente: 0 }
  analisis.puntos.forEach((p) => (conteo[p.estado] = (conteo[p.estado] || 0) + 1))

  const sinBordes = { top: { style: BorderStyle.NONE }, bottom: { style: BorderStyle.NONE }, left: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE } }
  const fila = (etiqueta, valor, cursiva = false) =>
    new TableRow({
      children: [
        new TableCell({
          width: { size: 26, type: WidthType.PERCENTAGE },
          borders: sinBordes,
          children: [new Paragraph({ spacing: { after: 60 }, children: [new TextRun({ text: etiqueta, size: 18, color: GRIS })] })],
        }),
        new TableCell({
          width: { size: 74, type: WidthType.PERCENTAGE },
          borders: sinBordes,
          children: [new Paragraph({ spacing: { after: 60 }, children: [new TextRun({ text: valor, size: 20, italics: cursiva })] })],
        }),
      ],
    })

  const hijos = [
    new Paragraph({
      spacing: { after: 120 },
      shading: { type: ShadingType.CLEAR, fill: 'F2F5F9' },
      children: [
        new TextRun({ text: `${conteo.aceptado} de ${analisis.puntos.length} temas cerrados. `, bold: true }),
        new TextRun(`${conteo.contrapropuesta} con contrapropuesta, ${conteo.rechazado} rechazados y ${conteo.pendiente} pendientes.`),
      ],
    }),
  ]
  if (analisis.resumen) hijos.push(new Paragraph({ spacing: { after: 240 }, children: [new TextRun(analisis.resumen)] }))

  analisis.puntos.forEach((p) => {
    hijos.push(
      new Paragraph({
        spacing: { before: 240, after: 80 },
        keepNext: true,
        border: { top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1', space: 8 } },
        children: [
          new TextRun({ text: p.tema, bold: true, size: 24, color: MARINO }),
          new TextRun({ text: `   ${ESTADO[p.estado] || p.estado} · riesgo ${RIESGO[p.riesgo] || p.riesgo}`, size: 18, color: GRIS }),
        ],
      }),
    )
    const filas = [fila('Nuestra posición', p.mi_posicion), fila('Su posición', p.su_posicion)]
    if (p.evidencia) {
      const ok = verificar ? verificar(p.evidencia) : null
      filas.push(fila('Cita', `“${p.evidencia.replace(/^["“”]+|["“”]+$/g, '')}”${p.fuente ? ` — ${p.fuente}` : ''}${ok === false ? ' (no verificada)' : ''}`, true))
    }
    if (p.motivo_riesgo) filas.push(fila('Por qué el riesgo', p.motivo_riesgo))
    filas.push(fila('Siguiente acción', p.siguiente_accion))
    hijos.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: filas }))
  })

  if (analisis.decisiones_pendientes?.length) {
    hijos.push(
      new Paragraph({ spacing: { before: 320, after: 100 }, children: [new TextRun({ text: 'Decisiones pendientes', bold: true, size: 24, color: MARINO })] }),
    )
    analisis.decisiones_pendientes.forEach((x) => hijos.push(new Paragraph({ bullet: { level: 0 }, children: [new TextRun(x)] })))
  }

  const doc = base(d, 'Estado de la negociación', `Reporte de Punto Medio · ${fechaHoy()}`, hijos)
  await guardar(doc, `Reporte Punto Medio ${fechaArchivo()}.docx`, d.Packer)
}
