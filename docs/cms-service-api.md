# API editorial v1 — Mágico Web

API servidor a servidor para las páginas editoriales **creadas en el CMS**:
Eventos y Presupuestos. No modifica páginas estáticas anteriores, inventario,
precios de Reservas, disponibilidad, pagos ni configuración de Cloudflare.
El editor web sigue usando sus claves personales y sesiones.

## Autenticación

Cada integración y ambiente recibe una clave de servicio distinta. En una
terminal privada: node cms/key.mjs issue-service "Asistente Staff Panel DEV".
Ejecutar únicamente el INSERT impreso en la base **CMS_DB** del ambiente; el SQL
guarda el hash y una etiqueta para auditoría. Guardar la clave pmcms_api_… como un
secreto del **backend** del Staff Panel, nunca en variables públicas, frontend,
URL, repositorio, registros ni conversación. No usar una clave de producción en DEV.
Para revocar: node cms/key.mjs revoke DIGEST y aplicar el UPDATE en CMS_DB.

Enviar Authorization: Bearer <clave-de-servicio> y Content-Type: application/json
en cada solicitud HTTPS. No reenviar los headers Origin, Sec-Fetch-Site, Cookie ni
Authorization de la solicitud del navegador; el backend construye los suyos.
La API no habilita CORS. No se usa una URL de origen como credencial; los clientes
servidor a servidor la pueden falsificar u omitir. Si hay un requisito de
restricción de red, definirlo por separado cuando se conozca la salida del backend.
Una clave de servicio tiene el alcance editorial completo de su ambiente. El
Staff Panel debe verificar sus propios permisos antes de usarla. La auditoría
identifica la integración que actuó; no identifica al operador individual.

## Acciones

POST /api/v1/cms/service/<acción>, con objeto JSON. Las respuestas son JSON sin
caché. Las acciones de escritura no deben invocarse automáticamente ante un
conflicto de versión: comparar el borrador nuevo con el reabierto.

| Acción | Cuerpo | Resultado |
| --- | --- | --- |
| builder-schema | {kind?} | Catálogo de plantillas y fuentes, componentes, esquemas de borrador y referencia de acciones |
| builder-compose | {kind?, template?, source?, sourceId?, slug?, draft?} | Borrador normalizado sin guardar. Ver [Constructor de páginas](cms-page-builder.md) |
| proposal-schema | {} | Revisión, presets y JSON Schema de Presupuestos compuestos |
| event-layout-schema | {} | Revisión, rutas y opciones de diseño para el equipo, paleta de precios, límites e íconos de preguntas frecuentes |
| check-reservas-link | {bookingUrl} | {offer}, opciones vigentes con código, descripción, precio, checkout y recomendación de Reservas del mismo ambiente |
| list | {} | Hasta 500 entradas recientes y etiqueta del actor |
| open | {id} | Borrador, versión, estado y enlace si está publicado |
| lookup | {kind, slug} | Lo mismo, por tipo e identificador |
| create | {kind, slug, draft, publish?} | 201, nueva entrada; borrador por defecto |
| save | {id, version, draft, slug?} | Guarda solo el borrador |
| preview | {id, version?} | {markup, interactive}, HTML del borrador guardado |
| preview-link | {id, version, ttlSeconds?} | {link, expiresAt}, enlace temporal para la versión del borrador |
| validate | {kind, slug, draft} | Comprueba requisitos de publicación sin guardar nada |
| publish | {id, version, draft?, slug?} | Publica el borrador, o valida y guarda/publica el formulario nuevo en un paso |
| unpublish | {id, version} | Retira la publicación; conserva el borrador |
| rotate-link | {id, version} | Solo presupuesto publicado; revoca el enlace anterior |
| activity | {id} | Hasta 30 acciones con fecha, versión y etiqueta |
| suggest-copy-slug | {kind, slug} | {slug}, sugerencia disponible en ese momento |
| list-media | {query?, offset?, limit?} | Imágenes de la biblioteca, total y próxima posición |
| set-proposal-access | {id, version, mode, username?, password?} | Modifica el acceso a la publicación actual de un presupuesto |

Para duplicar: open → suggest-copy-slug → create sin publish. El identificador
no cambia tras la primera publicación. Los objetos draft siguen el mismo modelo
y validación que el editor: EventContent y ProposalContent en ../cms/content.ts.
Consultar el [contrato de la plantilla y secciones de eventos](cms-event-layout.md).
Consultar el [contrato de Presupuestos compuestos](cms-proposal-composer.md) para el nuevo esquema, su vigencia y los totales calculados.
kind admite event o proposal. Los importes de presupuesto van en unidades
menores enteras (65000,50 → 6500050); la moneda es ARS o USD. Las fechas ISO de
evento y de vigencia se interpretan en la zona de Córdoba. Los enlaces
devueltos son relativos al origen del CMS. Los presupuestos incluyen un fragmento
que concede acceso: no registrar ese enlace ni compartirlo salvo con el cliente.

El enlace de vista previa se resuelve en el mismo origen que lo emitió. Usá
`ttlSeconds` como entero positivo para elegir la duración (por ejemplo, `7200`
para dos horas). Si se omite, la duración es de 24 horas. El enlace también
vence cuando cambia la versión de la entrada. Compartir el enlace
completo únicamente con el destinatario y excluirlo de registros y analítica.
La vista compartida carga las imágenes del mismo sitio. Cuando se genera un
enlace para un evento en un entorno con `CMS_PREVIEW_MEDIA`, la API guarda una
copia privada de cada imagen externa del borrador. Puede importar JPEG, PNG,
WebP, GIF y AVIF de direcciones públicas HTTPS, hasta 5 MB por imagen. Si una
imagen no se puede importar, la API devuelve `422 image_import_failed` con los
campos afectados. Las copias se reutilizan al emitir otro enlace para la
misma versión. Los enlaces de las imágenes vencen junto con el enlace que las
mostró. Este proceso no modifica el borrador ni la publicación.

## Ejemplo (solo backend)

    const response = await fetch(new URL('/api/v1/cms/service/list', CMS_BASE_URL), {
      method: 'POST',
      redirect: 'error',
      headers: {
        Authorization: 'Bearer ' + CMS_SERVICE_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    if (!response.ok) throw new Error('CMS status: ' + response.status);
    const { entries, actor } = await response.json();

Ante un timeout de create, recuperar con lookup usando el mismo kind y slug
antes de decidir si se reintenta. Un identificador duplicado responde 409
slug_in_use; una versión anterior responde 409 version_conflict. Ante un timeout
de save, publish, unpublish o rotate-link, reabrir la entrada y consultar el
historial; no repetir a ciegas. Una clave ausente o revocada devuelve 401. Los errores de campos incluyen
`fields`, un objeto que mapea identificadores estables (por ejemplo `ctaUrl`,
`sections.0.image.alt`, `lines.1.amountMinor` o `slug`) a mensajes en español.

La API estará disponible una vez desplegada esta rama. Verificar primero el
arreglo de guardado/publicación del piloto y usar datos ficticios en la primera
prueba contra DEV.
# Acceso a presupuestos

`POST /api/v1/cms/service/set-proposal-access` requiere el ID y la versión actual del presupuesto.

- `{ "id": "...", "version": 4, "mode": "public" }` habilita la URL para quien la tenga. La página sigue con noindex.
- `{ "id": "...", "version": 4, "mode": "token" }` exige un enlace privado y genera un token nuevo si la página ya está publicada. El modo predeterminado de los presupuestos nuevos es privado.
- `{ "id": "...", "version": 4, "mode": "password", "username": "colegio", "password": "<12 a 128 caracteres>" }` solicita esas credenciales al abrir el presupuesto. Enviá la contraseña solo desde un cliente autorizado por HTTPS.

El cambio es auditable y rige sobre la publicación actual sin publicar el borrador. Las respuestas de detalle incluyen `proposalAccess` y `link` sin la contraseña ni su hash. Los modos privados respetan el vencimiento de acceso configurado en la publicación.
