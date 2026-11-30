# CMS editorial de Pueblo Mágico

Panel: **/admin/contenido**. Eventos y presupuestos nuevos, sin modificar código ni
desplegar el sitio cada vez. Los que ya existen siguen en su implementación anterior;
este panel no los edita ni los migra automáticamente. Cualquier elemento creado acá
se puede reabrir, duplicar, corregir o retirar.

Para integraciones backend con claves propias, ver la [API editorial v1](cms-service-api.md).

- **Evento:** portada, fechas, lugar, botón de WhatsApp/inscripción HTTPS y hasta
  diez secciones de texto e imagen reordenables. Vista previa del borrador antes de
  publicar en /eventos/<slug>. La agenda solo muestra eventos publicados, marcados
  para aparecer y vigentes en hora de Córdoba. Las páginas pasadas siguen
  accesibles si no se retiran, pero salen de la agenda.
- **Evento solo en agenda:** elegí **Nuevo evento solo en agenda** y cargá el título,
  fechas, foto y su descripción alternativa, texto breve, etiquetas y un botón con
  enlace HTTPS, por ejemplo WhatsApp. Al publicar aparece una tarjeta en la agenda
  con el enlace directo. La vista previa muestra la tarjeta. No se genera una página
  en /eventos/<slug>.
- **Presupuesto:** cliente/grupo, fechas, personas, vigencia, ARS o USD por
  propuesta, ítems y total, inclusiones, condiciones y secciones. Se comparte
  por enlace no listado, revocable y vigente hasta el final de la fecha indicada
  en Córdoba. Quien tenga el enlace completo puede abrirlo: no es autenticación de
  cliente. No usar para DNI, datos de pago ni otra información sensible.
- Los cambios guardados en borrador no alteran la versión publicada. La acción
  Publicar valida el formulario antes de guardar y publica los cambios juntos.
  El identificador puede editarse hasta la primera publicación y luego queda fijo,
  incluso si retirás y volvés a publicar la página. Al duplicar una página el editor
  sugiere un identificador que no esté en uso. Historial de acciones por persona o integración.
- Si falta un dato o tiene un formato inválido, el editor muestra cómo corregirlo
  junto al campo o ítem correspondiente y conserva los valores ingresados. La
  validación previa a publicar no guarda ni publica nada.
- Las imágenes se ingresan como URL: los eventos admiten HTTPS; los presupuestos
  solo imágenes del sitio ya disponibles en /uploads/. No hay biblioteca de subida ni
  editor HTML. El contenido es español en v1. Los formularios/inscripciones son
  enlaces; no se capturan reservas, pagos ni disponibilidad.

## Provisionamiento — no ejecutar sin el gate de despliegue

1. Usar bases D1 separadas para el CMS de DEV y producción. Para el proyecto
   pueblo-magico-web de la cuenta DEV dedicada (4977e18aff26c2f99ee6cd88132d38c2),
   CMS_DB apunta a la base nueva magico-editorial-dev, declarada en el
   [fragmento Wrangler DEV](../config/cloudflare/wrangler.cms-dev.binding.toml).
   El binding DB activo en DEV apunta a magico-web-dev
   (c9a07e19-1586-42a9-94b9-364d7765f359); dejarlo exactamente como está.
   No usarlo como CMS_DB ni aplicar ahí la migración editorial.
2. Para cada ambiente, verificar el nombre y UUID de la base CMS antes de aplicar
   exclusivamente cms/migrations/0001_editorial.sql. Con Wrangler instalado:
   npx wrangler d1 execute <NOMBRE-NUEVO-DEL-CMS> --remote --file cms/migrations/0001_editorial.sql.
   Aplicar primero a preview; verificar el arnés local descrito abajo.
   Para el piloto DEV, apuntar explícitamente a magico-editorial-dev y verificar
   que su UUID sea aadd8269-590a-4c26-9a14-06c6ece1f72e.
3. Agregar solo el binding CMS_DB con el UUID CMS correspondiente. Revisar la
   fuente activa de configuración de Cloudflare Pages antes de añadirlo. Si es el
   archivo Wrangler de este repo, agregar el binding a la lista D1 existente sin
   sustituirla ni cambiar valores de DB; previsualizar la configuración resuelta de
   ambos ambientes y comprobar que la configuración de Reservas queda idéntica.
   Si rige el dashboard, agregarlo allí por ambiente. No mezclar bases o credenciales.
   El fragmento DEV no es una configuración autónoma: incorporar solo su entrada
   CMS_DB a la lista activa del proyecto dedicado. Si ahí se usa env.preview,
   añadirla como env.preview.d1_databases, reteniendo todos los bindings existentes.
   No añadir ese UUID al wrangler.toml principal ni a la vista previa compartida
   de la cuenta de producción. El workflow estable actual de la rama dev omite
   wrangler.toml y despliega en la cuenta de producción: no activa este fragmento.
   Las tablas cucuru_revisiones_aporte y cucuru_webhook_eventos siguen en DB;
   cualquier migración de datos activos queda fuera de este cambio.
4. Guardar un secreto CMS_LINK_SECRET distinto por ambiente en Cloudflare Pages,
   generado con node cms/key.mjs signing-secret, y nunca en Git o en el frontend.
   En producción definir CMS_PUBLIC_ORIGIN con el origen HTTPS canónico, sin
   barra final. Solo ese origen emitirá metadatos indexables de evento.
   Sin CMS_DB y CMS_LINK_SECRET el panel y las escrituras fallan cerrados.
5. Generar una clave por persona con node cms/key.mjs issue "Nombre". Ejecutar
   únicamente el INSERT impreso en la base CMS de su ambiente. Entregar la clave por
   un canal privado. La base conserva el hash, no la clave. En el navegador, la
   clave se canjea por una sesión de ocho horas; nunca se guarda en localStorage.
   Para deshabilitar la clave y sus sesiones, obtener su digest de cms_keys y generar
   el UPDATE con node cms/key.mjs revoke DIGEST. Aplicarlo en esa misma base.
   Planear una regla de rate limit de Cloudflare para /api/v1/cms/login además del
   contador de la app.
6. Probar en preview con datos ficticios. No abrir PR si dispara un despliegue sin
   aprobación, ni publicar producción ni ejecutar migraciones sin sus respectivos
   gates. Rotar CMS_LINK_SECRET revoca **todos** los enlaces vigentes de ese ambiente.
   Para deshabilitar el CMS, retirar su binding (según el procedimiento de despliegue)
   conservando su base; no tocar DB.

## Ingreso con Mágico Auth

El editor usa el cliente web OIDC de Pueblo Mágico y su sesión del mismo
origen. En el ambiente habilitado, la API del navegador exige esa sesión y un
permiso editorial activo. El permiso se verifica por emisor e identificador
estable `sub` en cada solicitud. Las claves de servicio siguen en
`/api/v1/cms/service/`.

Registrar `<origen>/api/v1/auth/callback` como URI exacta de un cliente web
Authorization Code con PKCE. Configurar `WEBSITE_BASE_URL`,
`MAGICO_AUTH_ISSUER`, `MAGICO_AUTH_CLIENT_ID` y el secreto propio
`WEBSITE_SESSION_SECRET`. Activar `CMS_AUTH_ORIGIN` con el mismo origen HTTPS
de `WEBSITE_BASE_URL`, sin barra final.

Antes de activar, otorgar acceso a los editores del ambiente. Verificar el
emisor y el `sub` de cada cuenta y generar el SQL con
`node cms/key.mjs grant-oidc ISSUER SUB "Nombre"`. Aplicar el INSERT en
`CMS_DB`. El historial usa el nombre del permiso. Para revocarlo, usar
`node cms/key.mjs revoke DIGEST` con el identificador `oidc:…` impreso por
el comando de alta.

## Verificación local

- Node 24: node --test tests/cms-editorial.test.mjs (SQLite en memoria; no recursos remotos).
- Con Chromium de Playwright instalado: node --test tests/cms-browser.test.mjs.
  Usa peticiones interceptadas y la misma API, sin escuchar en un puerto o usar Cloudflare.
- Componentes nuevos en Pages Functions, sin dependencias adicionales. Para prueba
  en Wrangler Pages local, usar la configuración aislada de prueba y .dev.vars
  existentes solo en un checkout limpio; incluir CMS_DB de desarrollo local, nunca
  IDs o secretos de producción. Ejecutar el SQL y el INSERT de env local con
  --local. Iniciar pages dev con la salida dist del build.
- En el panel: crear un evento de trekking ficticio, previsualizarlo, publicar,
  verificar la agenda, editar en borrador y retirar; crear un presupuesto de
  retiro ficticio, verificar total y acceso por enlace en ventana privada, renovar
  el enlace y verificar que URL anterior da una página no disponible.
- La ruta de propuesta comparte solo el fragmento del navegador; la ruta GET es
  pública pero no contiene la cotización. El contenido se entrega por POST tras
  validar el enlace y se envía sin caché. No habilitar analítica ni captura del
  cuerpo de solicitudes en esas rutas.
