# Plantilla editorial de eventos

Los eventos nuevos del CMS usan la cabecera, subnavegación de secciones y pie de Pueblo Mágico. El orden de `draft.sections` es el orden en pantalla. Las páginas existentes escritas en código, los presupuestos y el sistema de Reservas no cambian.

## Contrato para el Staff Panel

Usar la [API editorial v1](cms-service-api.md) autenticada desde el backend. Las acciones son las mismas: `create`, `save`, `validate`, `preview`, `publish`, etc. Para probar el contenido antes de publicar, guardar con la versión actual, consultar `preview` y validar el borrador. El botón que publica puede enviar la última versión del formulario. `preview` devuelve `{ markup, interactive }`: `interactive: true` indica que la vista del evento utiliza los recursos del mismo sitio.

`draft.title`, `intro`, `start`, `end`, `location`, `image`, `alt` y `showInAgenda` continúan en el nivel superior. `intro` se usa en listados y metadatos; si no hay `hero.description` también es el texto visible del hero. `start` y `end` se expresan como `AAAA-MM-DD`. El nuevo objeto `hero` acepta `subtitle`, `description`, `tagsAbove`, `tagsBelow` y `actions` (uno o dos botones con `label` y `href` al publicar). Los botones admiten URL HTTPS, rutas internas o destinos `#id`. No guardar HTML en estos campos.

Cada sección tipada tiene `id` único y estable, `type`, `title`, `subtitle`, `body`, `navLabel` y `showInNav` (true por defecto). Los títulos, los identificadores y el contenido que exige cada tipo se comprueban al publicar; se pueden guardar borradores incompletos. Los rótulos de la subnavegación toman `navLabel` cuando existe, o `title` si no.

| Tipo | Contenido propio |
| --- | --- |
| `text` | `image` opcional y `imagePosition` (`left`, `right`, `stacked`); texto o imagen |
| `list` | `layout` (`numbered`, `cards`, `icons`, `logos`); `items` con `title`, `text`, `icon` e `image` |
| `pricing` | Tarjetas manuales en `items`, o una sección con `source: "reservas"` y `bookingUrl` para consultar una oferta de Reservas. |
| `team` | `layout` opcional e `items` con `name`, `role`, `text`, `image`, `link` y `background` opcional |
| `testimonials` | `items` con `name`, `text`, `image` y/o `videoId` para enlazar a YouTube |
| `faq` | `items` con `question`, `answer` e `icon` opcional; se muestran en el acordeón del sitio |
| `gallery` | `layout`: `grid` o `rail`; las imágenes van en `items` |
| `cta` | `image` opcional y uno o dos botones en `actions` |

### Tarjetas del equipo

En **Equipo**, elegí **Centradas · 1/3 en escritorio** o **Centradas · 2/3 en escritorio** en **Distribución de las tarjetas del equipo**. En **Fondo de la tarjeta del equipo**, cada tarjeta puede usar **Blanco**, un color de la paleta de marca o el fondo predeterminado. En pantallas pequeñas, las tarjetas se apilan y se mantienen centradas.

Por API, enviá `layout: "centered-third"` o `layout: "centered-two-thirds"` en la sección `team` y `background: "white"` en cada tarjeta que deba verse blanca. También podés usar paper, sand, cream, clay o sage. Omití estos campos para usar la distribución y el fondo predeterminados. El catálogo `event-layout-schema` publica los valores de `team.layouts` y `team.backgrounds`.

### Diseño de precios y preguntas

Para vincular un evento, elegí **Precios → Desde Reservas** y pegá el enlace
de inscripción del evento o retiro. **Comprobar enlace** muestra el evento,
las fechas, los precios por persona y los destinos de checkout. El evento
vinculado usa una sola sección de precios. El servidor valida el enlace con
el origen HTTPS configurado en `RESERVAS_PUBLIC_ORIGIN` para ese ambiente.
Editar un borrador admite un enlace vacío. Publicar un enlace nuevo requiere
una oferta pública activa y compatible.

El CMS conserva el enlace en el borrador y en la publicación. La página
y las vistas previas consultan la oferta vigente al abrirse. Reservas
proporciona el importe, la descripción, la disponibilidad y el checkout
de cada opción. Las opciones agotadas no tienen botón. Si la oferta no se
puede consultar, el resto del evento se sigue mostrando.

Para personalizar una sección vinculada mediante la API, usá
`optionColors` con el `codigo` estable de cada opción devuelto por
`check-reservas-link`. Podés indicar fondo, acento y botón con la
misma paleta de las tarjetas manuales. La tarjeta destacada es la opción
que Reservas marca con `sugerida: true`. Si trae `etiqueta_destacada`,
se muestra ese texto. Cuando la etiqueta es nula o falta, se muestra
«Recomendada». Los estilos de los códigos que ya no están en la oferta
se ignoran.

    {
      "type": "pricing",
      "id": "precios",
      "title": "Precios",
      "source": "reservas",
      "bookingUrl": "https://reservas.example.test/retiros/0123456789abcdef0123456789abcdef",
      "optionColors": {
        "general": { "background": "paper", "accent": "forest" },
        "op_0123456789abcdef0123456789abcdef": {
          "background": "clay", "accent": "terracotta", "button": "forest"
        }
      }
    }

Las tarjetas manuales usan `title`, `amountMinor`, `currency`, `unit`,
`text`, `highlighted` y `action`. El importe es entero en centavos o
`null` para «Consultar», en ARS o USD.

La acción autenticada `event-layout-schema` devuelve el catálogo de nombres,
valores de color, límites e íconos. `colors.background` se elige de
`pricing.backgrounds`. `colors.accent` y `colors.button` se eligen de
`pricing.accents`. El acento se aplica al borde, etiqueta y detalles de la
tarjeta. El botón tiene su propio color. Los colores omitidos toman los
valores predeterminados. `features` es una lista de hasta 12 textos, con un
máximo de 180 caracteres por punto. `badge` acepta hasta 48 caracteres.
Una tarjeta destacada sin etiqueta personalizada conserva «Opción destacada».

    {
      "title": "Valor del retiro",
      "amountMinor": 49500000,
      "currency": "ARS",
      "unit": "por persona",
      "highlighted": true,
      "badge": "Valor sugerido",
      "colors": { "background": "clay", "accent": "terracotta", "button": "forest" },
      "features": ["Todas las comidas", "Tres jornadas de intercambio"],
      "action": { "label": "Consultar", "href": "https://wa.me/5493516765820" }
    }

En cada pregunta, `icon` puede ser una clave de `faq.icons`, por ejemplo
`backpack` o `help`. Podés omitirlo para mostrar la pregunta sin ícono.

Las imágenes de sección utilizan `{ src, alt, caption }`: `src` acepta rutas existentes en `/uploads/` y URL HTTPS. Se requiere `alt` cuando la imagen se publica; `caption` es opcional y se muestra en imágenes con pie. La portada usa `image` y `alt` del evento. No hay subida de archivos en esta versión. La API valida locación y formato de las URL, no descarga ni verifica imágenes remotas.

Los textos enriquecidos de sección aceptan un subconjunto de Markdown: párrafos, énfasis, listas, citas y enlaces válidos; no HTML ni imágenes incrustadas. Ante un 400 usar el mapa `fields` con rutas como `hero.actions.0.href`, `sections.2.items.0.amountMinor` o `sections.6.items.0.alt`. Reordenar cambiando el orden del array y conservar cada `id` para no romper los enlaces a secciones.

Las secciones antiguas sin `type` (con `title`, `text`, `image` y `alt`) siguen siendo legibles; se muestran como secciones de texto. Si no se envía `hero`, el evento sigue usando `ctaLabel` y `ctaUrl`.

Hay un [ejemplo ficticio con los ocho tipos](../tests/fixtures/cms-colibri-layout.mjs). No debe publicarse. No se requiere una nueva migración de D1 para esta plantilla.
