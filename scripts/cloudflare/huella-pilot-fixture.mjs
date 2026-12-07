import { huellaCopy, huellaPilotSlug, initialHuellaLayout, normalizeHuellaLayout } from '../../src/huella-sonora/layout.ts';

const quote = value => "'" + String(value).replaceAll("'", "''") + "'";

// The same seed initializes the isolated Pages smoke test and the single DEV rehearsal draft.
// The caller must target the Payload DEV binding and an existing editorial actor.
export function huellaPilotSeed({ issuer, subject, timestamp }) {
  const seedTime = quote(timestamp);
  const slug = quote(huellaPilotSlug);
  const source = normalizeHuellaLayout(initialHuellaLayout());
  const layout = quote(JSON.stringify(source));
  const intro = quote(huellaCopy.es.hero.text);
  return `
INSERT INTO experiences
  (title,slug,intro,image,alt,category,start,end,location,show_in_agenda,layout_sections,last_edited_by_id,updated_at,created_at,_status)
SELECT 'Huella Sonora',${slug},${intro},'/uploads/reforestacion/montana-hero.webp','Pueblo Mágico, Los Gigantes',
  'retreat','2027-01-08T18:00:00.000Z','2027-01-11T17:00:00.000Z','Pueblo Mágico, Los Gigantes',0,${layout},id,${seedTime},${seedTime},'draft'
FROM users WHERE oidc_issuer=${quote(issuer)} AND oidc_subject=${quote(subject)} AND active=1 AND role IN ('editor','publisher','admin')
  AND NOT EXISTS (SELECT 1 FROM experiences WHERE slug=${slug});
INSERT INTO _experiences_v
  (parent_id,version_title,version_slug,version_intro,version_image,version_alt,version_category,version_start,version_end,
   version_location,version_show_in_agenda,version_layout_sections,version_last_edited_by_id,version_updated_at,
   version_created_at,version__status,created_at,updated_at,latest)
SELECT e.id,e.title,e.slug,e.intro,e.image,e.alt,e.category,e.start,e.end,e.location,e.show_in_agenda,e.layout_sections,
  e.last_edited_by_id,e.updated_at,e.created_at,'draft',e.created_at,e.updated_at,1
FROM experiences e WHERE e.slug=${slug} AND e._status='draft' AND e.created_at=${seedTime}
  AND NOT EXISTS (SELECT 1 FROM _experiences_v WHERE parent_id=e.id);
`;
}
