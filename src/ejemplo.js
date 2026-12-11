// Caso ficticio inspirado en una negociación real de un broker de transporte.
// Nombres, empresas y cifras son inventados.

export const TEXTO_EJEMPLO = `De: Lic. Rodrigo Garza <rgarza@empaquesnorte.mx>
Para: Lic. Andrea Torres <atorres@tlbajio.mx>
Fecha: 2 de diciembre
Asunto: RE: Contrato marco de servicios de transporte – comentarios

Andrea, buenas tardes. Te comparto nuestros comentarios al contrato marco:

1. Responsabilidad (cláusula 8): proponemos que el transportista responda por cualquier daño o pérdida de la mercancía desde la recolección hasta la entrega, sin necesidad de probar culpa.
2. Tope de responsabilidad (cláusula 9): no aceptamos el límite de 15 UMA por tonelada. La responsabilidad debe cubrir el valor total de la mercancía.
3. Plazo de pago (cláusula 5): nuestra política interna es pagar a 60 días naturales contra factura.
4. Seguro de carga (cláusula 10): de acuerdo con que ustedes contraten el seguro, siempre que nos entreguen la póliza antes del primer embarque.
5. Penas por retraso (cláusula 12): proponemos una pena de 10% del flete por cada día de retraso.
6. Jurisdicción (cláusula 20): preferimos tribunales de Monterrey.

Saludos,
Rodrigo

---

De: Lic. Andrea Torres <atorres@tlbajio.mx>
Para: Lic. Rodrigo Garza
Fecha: 4 de diciembre
Asunto: RE: RE: Contrato marco de servicios de transporte – comentarios

Rodrigo, gracias por los comentarios. Van nuestras respuestas:

1. Responsabilidad: no podemos aceptar responsabilidad objetiva. Respondemos por daños causados por culpa o negligencia del transportista; quedan fuera caso fortuito, fuerza mayor, vicios propios de la mercancía y embalaje deficiente.
2. Tope: el límite de 15 UMA por tonelada es el criterio legal para autotransporte federal. Para cubrir el valor total está el seguro de carga, por eso proponemos mantener el tope.
3. Pago: 60 días nos pega en flujo. Proponemos 45 días naturales, con intereses moratorios a partir del día 46.
4. Seguro: de acuerdo, entregamos la póliza antes del primer embarque.
5. Penas: 10% diario es desproporcionado. Proponemos 2% del flete por día, con tope de 10% por embarque, y excluir retrasos por bloqueos carreteros, cierres de autoridad y caso fortuito.
6. Jurisdicción: proponemos tribunales de Guadalajara, que es donde se ejecuta la mayor parte del servicio.

Quedo atenta.
Andrea

---

De: Lic. Rodrigo Garza
Para: Lic. Andrea Torres
Fecha: 9 de diciembre
Asunto: RE: RE: RE: Contrato marco

Andrea:

- Pago a 45 días con moratorios: aceptado.
- Seguro: aceptado en los términos que comentas.
- Responsabilidad: podemos aceptar responsabilidad por culpa, pero la carga de la prueba debe estar del lado del transportista (que ustedes demuestren que no hubo culpa).
- Tope: lo seguimos sin aceptar. Nuestro comité no aprueba ningún tope por debajo del valor de la mercancía.
- Jurisdicción: proponemos una mediación previa obligatoria de 30 días y, si no hay acuerdo, tribunales de Monterrey.
- Penas: lo estoy revisando con operaciones, te confirmo la próxima semana.

Saludos,
Rodrigo`

export const LINEAS_ROJAS_EJEMPLO = `- No aceptar responsabilidad ilimitada: el tope máximo puede subir hasta el valor declarado de la mercancía solo si está cubierto por el seguro.
- Plazo de pago máximo: 45 días.
- Penas por retraso con tope y con exclusión de bloqueos y caso fortuito.`

export const ANALISIS_EJEMPLO = {
  resumen:
    'De seis temas, dos están cerrados (pago y seguro), dos tienen contrapropuesta de la contraparte (responsabilidad y jurisdicción), uno está rechazado (tope de responsabilidad) y uno sigue pendiente (penas por retraso). El tope es el punto crítico: la contraparte exige cubrir el valor total de la mercancía y eso choca con la línea roja de no aceptar responsabilidad ilimitada.',
  puntos: [
    {
      tema: 'Responsabilidad por daño o pérdida',
      mi_posicion: 'Responder solo por culpa o negligencia; excluir caso fortuito, fuerza mayor, vicios propios y embalaje deficiente.',
      su_posicion: 'Aceptan responsabilidad por culpa, pero con la carga de la prueba a cargo del transportista.',
      estado: 'contrapropuesta',
      riesgo: 'medio',
      siguiente_accion: 'Aceptar la inversión de la carga de la prueba solo si se mantienen expresamente las excluyentes (caso fortuito, vicios propios, embalaje).',
      evidencia: '“la carga de la prueba debe estar del lado del transportista”',
      cercania: 70,
    },
    {
      tema: 'Tope de responsabilidad',
      mi_posicion: 'Mantener el límite de 15 UMA por tonelada; el valor total se cubre con el seguro de carga.',
      su_posicion: 'No aceptan ningún tope por debajo del valor de la mercancía.',
      estado: 'rechazado',
      riesgo: 'alto',
      siguiente_accion: 'Proponer como tope el valor declarado de la mercancía, condicionado a que esté amparado por la póliza y a que el cliente declare el valor por escrito en cada embarque.',
      evidencia: '“Nuestro comité no aprueba ningún tope por debajo del valor de la mercancía.”',
      cercania: 15,
    },
    {
      tema: 'Plazo de pago',
      mi_posicion: '45 días naturales con intereses moratorios a partir del día 46.',
      su_posicion: 'Aceptan 45 días con moratorios.',
      estado: 'aceptado',
      riesgo: 'bajo',
      siguiente_accion: 'Reflejar en la cláusula 5 y fijar la tasa de interés moratorio.',
      evidencia: '“Pago a 45 días con moratorios: aceptado.”',
      cercania: 100,
    },
    {
      tema: 'Seguro de carga',
      mi_posicion: 'El transportista contrata el seguro y entrega la póliza antes del primer embarque.',
      su_posicion: 'De acuerdo en esos términos.',
      estado: 'aceptado',
      riesgo: 'bajo',
      siguiente_accion: 'Confirmar con la aseguradora que la suma asegurada cubre el valor declarado que se negocie en el tope.',
      evidencia: '“Seguro: aceptado en los términos que comentas.”',
      cercania: 100,
    },
    {
      tema: 'Penas por retraso',
      mi_posicion: '2% del flete por día, tope de 10% por embarque, excluyendo bloqueos, cierres de autoridad y caso fortuito.',
      su_posicion: 'Propusieron 10% diario; están revisando la contrapropuesta con operaciones.',
      estado: 'pendiente',
      riesgo: 'medio',
      siguiente_accion: 'Dar seguimiento la próxima semana; no ceder en el tope ni en las exclusiones.',
      evidencia: '“lo estoy revisando con operaciones, te confirmo la próxima semana”',
      cercania: 40,
    },
    {
      tema: 'Jurisdicción',
      mi_posicion: 'Tribunales de Guadalajara.',
      su_posicion: 'Mediación previa obligatoria de 30 días y después tribunales de Monterrey.',
      estado: 'contrapropuesta',
      riesgo: 'bajo',
      siguiente_accion: 'Aceptar la mediación previa y proponer Guadalajara o, como alternativa, la Ciudad de México como sede neutral.',
      evidencia: '“mediación previa obligatoria de 30 días y, si no hay acuerdo, tribunales de Monterrey”',
      cercania: 60,
    },
  ],
  decisiones_pendientes: [
    'Que el cliente autorice subir el tope hasta el valor declarado de la mercancía, ligado al seguro.',
    'Fijar la tasa de interés moratorio para la cláusula de pago.',
    'Definir si se acepta Ciudad de México como sede alterna.',
    'Respuesta de la contraparte sobre penas por retraso.',
  ],
  borrador_correo: `Hola Rodrigo:

Gracias por la respuesta. Con pago y seguro ya cerrados, te comparto nuestra postura sobre lo que queda abierto:

Responsabilidad. Podemos aceptar que la carga de la prueba quede de nuestro lado, siempre que el contrato conserve expresamente las excluyentes: caso fortuito, fuerza mayor, vicios propios de la mercancía y embalaje deficiente.

Tope de responsabilidad. Entendemos la posición de su comité. Proponemos que el tope sea el valor declarado de la mercancía, con dos condiciones: que ustedes declaren por escrito el valor en cada embarque y que ese valor esté amparado por la póliza de seguro que vamos a contratar. Así el riesgo queda cubierto sin dejar una responsabilidad abierta.

Jurisdicción. Aceptamos la mediación previa de 30 días. Para el caso de que no haya acuerdo, proponemos tribunales de Guadalajara o, si les acomoda mejor, Ciudad de México como sede neutral.

Penas por retraso. Quedamos pendientes de lo que te confirme operaciones sobre nuestra propuesta de 2% diario con tope de 10% por embarque.

Si te parece, con esto preparo la versión actualizada del contrato.

Saludos,
Andrea`,
}
