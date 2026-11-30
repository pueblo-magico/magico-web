# Presupuestos compuestos — API editorial v1

Plantillas: **Retiro y estadía grupal** (`retreat`), **Encuentro corporativo** (`corporate`) y **Aula Verde** (`aula-verde`). Aula Verde muestra navegación, portada dividida, datos del viaje, itinerario visible y contacto con su presentación propia. El mismo contenido se usa en la vista privada y en la publicación. Los documentos existentes sin `composer` conservan sus ítems, vista y reglas de acceso.

## Contrato y flujo

- `POST /api/v1/cms/service/proposal-schema` con `{}` devuelve `revision`, `presets` (con bloques iniciales) y `draftSchema` (JSON Schema 2020-12). Autenticación editorial normal. La pantalla del CMS usa el mismo descriptor.
- `create`, `save`, `open`, `lookup`, `preview`, `validate`, `publish`, `rotate-link` y `unpublish` conservan sus firmas de [API v1](cms-service-api.md). La vista previa lee el borrador guardado. El enlace del cliente sólo sirve la última publicación.
- Si el borrador es compuesto, `validate` y las respuestas de detalle devuelven `quoteTotals: [{ id, totalMinor, balanceMinor }]`. Los importes son enteros en unidades menores en la moneda del presupuesto; `null` indica que no se puede calcular o que no hay seña. No enviar los totales de vuelta como datos canónicos.
- Si el CMS devuelve `400`, mostrar `fields`. Ejemplos: `composer.options.0.pricing.quantity`, `composer.blocks.0.items.0.alt`, `composer.linkExpiresOn`. Ante `409 version_conflict`, reabrir y comparar antes de intentar otras escrituras.

## Ejemplo mínimo para validar

    {
      "kind": "proposal",
      "slug": "retiro-equipo-prueba",
      "draft": {
        "title": "Retiro en Los Gigantes",
        "intro": "Propuesta de estadía para compartir en equipo.",
        "client": "Grupo de prueba",
        "dates": "Marzo 2027",
        "guests": "18 personas",
        "currency": "ARS",
        "validThrough": "",
        "terms": "Fechas y condiciones a confirmar.",
        "composer": {
          "preset": "retreat",
          "status": "preliminary",
          "linkExpiresOn": "2099-04-15",
          "options": [
            {
              "id": "estadias",
              "title": "Dos noches",
              "pricing": { "mode": "per_person", "amountMinor": 1250000, "quantity": 18, "advanceMinor": 4000000 },
              "scope": { "included": ["Alojamiento"], "excluded": ["Transporte"], "optional": ["Trekking guiado"] },
              "itinerary": [{ "title": "Día 1", "text": "Llegada y bienvenida." }]
            }
          ]
        }
      }
    }

Para el ejemplo: total `22500000`; saldo `18500000`. `group` usa el valor como total sin cantidad; `per_person` multiplica por cantidad; `pending` muestra **A confirmar** y sólo se publica como propuesta preliminar. La seña descuenta del total, nunca es un extra. No se calculan cobros, disponibilidad ni impuestos implícitos.

`validThrough` es la vigencia comercial y se exige al publicar propuestas firmes. `composer.linkExpiresOn` es la fecha inclusive de acceso al enlace y se exige para cualquier propuesta compuesta publicada. Ambas fechas usan el día de Córdoba. Pasada la vigencia comercial, un enlace aún activo muestra que la vigencia venció. El enlace se puede revocar o renovar como antes. No registrar ni compartir el fragmento del enlace salvo con el destinatario.

Los bloques editoriales (`text`, `list`, `gallery`, `faq`, `team`) usan el mismo contrato base que los eventos; se pueden reordenar. Las imágenes son archivos existentes en `/uploads/`; requieren descripción al publicar. Los identificadores son únicos y no deben usar los anclajes del sistema (`inversion`, `condiciones`, `contacto`, `cms-page` y el prefijo `opcion-`). Aula Verde también reserva `inicio`, `programas` e `itinerario`. Los campos `lines`, `includes` y `sections` del formato clásico no se usan al componer; cada opción tiene su propio alcance e itinerario.
