# Constructor de páginas del CMS

El constructor usa los mismos borradores, versiones, permisos, vistas previas y publicaciones que el editor de Mágico Web. En **Contenido → Constructor de páginas**, elegí una plantilla o una página de referencia. Revisá el resultado en el editor y guardalo como borrador.

## Referencia de la API

Todas las acciones de servicio usan `POST /api/v1/cms/service/{acción}`, `Content-Type: application/json` y la clave editorial del ambiente como `Authorization: Bearer <clave>`. La clave se usa solamente desde el backend. El límite del cuerpo es de 192.000 bytes. Los errores de autenticación, validación y concurrencia son los de la [API editorial](cms-service-api.md).

| Acción | Cuerpo JSON | Respuesta |
| --- | --- | --- |
| `builder-schema` | `{}` o `{"kind":"event"}` o `{"kind":"proposal"}` | `revision`, `templates`, `sources`, `components`, JSON Schema de los borradores en `schemas` y `api` con la referencia de acciones y errores. |
| `builder-compose` | `{kind?, template?, source?, sourceId?, slug?, draft?}` | `{kind, slug?, draft}` normalizado. No crea ni modifica entradas. |

Los JSON Schema documentan campos, tipos, límites y valores del borrador. La validación de publicación comprueba las reglas que dependen de otros campos, como anclajes existentes, portadas, vigencia y la configuración de Reservas. Los detalles de cada tipo están en las referencias de [eventos](cms-event-layout.md) y [presupuestos](cms-proposal-composer.md).

### Componer y duplicar

Usá uno de `template`, `source` o `sourceId`, o indicá `kind` para empezar con tu propio objeto `draft`. Si enviás `kind` junto con una plantilla u origen, debe coincidir.

- `template` acepta un identificador de `templates`. Incluye evento en blanco, retiro, landing sin fechas y cuatro presupuestos: Aula Verde Escuela, Aula Verde Empresa, Retiro Estándar y Retiro Premium. Los presupuestos antiguos conservan su plantilla al abrirlos o copiarlos.
- `proposal-retreat-default` toma el diseño de Jorgelina Asís y es el punto de partida de **Nuevo presupuesto compuesto**. `proposal-retreat-premium` toma el diseño de Jesús Córdoba. Ambas plantillas precargan secciones e imágenes editables y dejan por definir el cliente, las fechas, los precios y el vencimiento. El campo `composer.retreatLayout` se asigna al componer y se conserva al guardar.
- En el nuevo diseño de retiro, se puede publicar una tarifa por persona con cantidad pendiente si no hay seña fijada. El CMS muestra la tarifa por persona y calcula el total cuando se agrega la cantidad. La vigencia comercial y el vencimiento del enlace son independientes.
- `source` acepta el identificador, ruta o URL exacta que devuelve el catálogo. Raíz Sonora usa el contenido editorial disponible en el código del sitio. El resultado adapta su contenido y fotos al diseño del CMS, con las tarifas históricas y sin botones de compra. El constructor solo lee fuentes del catálogo.
- `sourceId` acepta el UUID de una entrada del CMS y copia su último borrador en el mismo ambiente. No expone el enlace de publicación ni modifica la entrada original.
- `slug` es el identificador propuesto para la nueva página, hasta 64 caracteres en minúsculas con guiones. Es opcional al componer y obligatorio al guardar. La disponibilidad se verifica en `create`.
- `draft` sobreescribe los campos de primer nivel del origen. `draft.composer` combina sus campos directos con los del preset u origen. Las listas suministradas reemplazan las listas correspondientes.

Ejemplo para Raíz Sonora

```json
{
  "source": "https://experienciamagico.com/festival-raiz-sonora",
  "slug": "raiz-sonora-copia-cms"
}
```

### Componentes y secciones

Usá una sección `composition` dentro de `draft.sections` o `draft.composer.blocks`. Las secciones predefinidas de precios, equipo, galería y preguntas frecuentes siguen disponibles. `composition` admite hasta 16 bloques en el orden del arreglo. `layout` admite `stack`, `two-columns` o `three-columns`. Las columnas se apilan en pantallas estrechas.

| `type` | Campos |
| --- | --- |
| `heading` | `title` |
| `text` | `text`, Markdown editorial |
| `image` | `image: {src, alt, caption?}` |
| `button` | `action: {label, href}` |
| `card` | `title`, `text?`, `image?`, `actions?` con hasta dos botones e `icon?` del esquema. Omitilo para usar el ícono de la plantilla o usá `none` para ocultarlo. |

Ejemplo de landing con composición libre

```json
{
  "template": "landing-blank",
  "slug": "una-experiencia-en-los-gigantes",
  "draft": {
    "title": "Una experiencia en Los Gigantes",
    "intro": "Un encuentro en la montaña.",
    "sections": [
      {
        "id": "experiencia",
        "type": "composition",
        "title": "La experiencia",
        "layout": "two-columns",
        "blocks": [
          {"type": "card", "title": "Las sierras", "text": "Naturaleza y senderos."},
          {"type": "button", "action": {"label": "Cómo llegar", "href": "/ubicacion"}}
        ]
      }
    ]
  }
}
```

Para botones usá HTTPS, una ruta interna o el anclaje de una sección. Las imágenes de presupuestos privados usan rutas de la biblioteca `/uploads/`. Las páginas con `pageType: "landing"` se publican bajo `/eventos/{slug}`, sin fecha obligatoria ni aparición en la agenda.

### Guardar, revisar y publicar

1. Llamá a `builder-schema` para conocer el catálogo y el esquema del ambiente.
2. Llamá a `builder-compose` para preparar el contenido. Después de la confirmación editorial, enviá la respuesta de composición a `create` con `publish: false`.
3. Para editar una entrada existente, usá `open` y después `save` con su `id` y la `version` leída. En un `409`, volvé a abrir y conciliá los cambios.
4. Para revisar la versión guardada, usá `preview` o `preview-link`. Usá `ttlSeconds: 7200` para una vista previa privada de dos horas y compartí el enlace fuera de los registros.
5. Usá `validate` para detectar campos pendientes y `publish` solo tras confirmar la publicación de esa versión. Los presupuestos conservan el modo de acceso, la vigencia y las condiciones del editor.
