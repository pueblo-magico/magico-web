import { createHash, randomBytes } from 'node:crypto';
import { cmsIdentity } from './identity.ts';

const [command, value, subject, name] = process.argv.slice(2);
const digest = key => createHash('sha256').update(key).digest('hex');
const validLabel = label => label?.trim() && label.length <= 80 && !/[\r\n\0]/.test(label);
function oidcIssuer(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash) {
      return url.href.replace(/\/$/, '');
    }
  } catch { /* See command usage. */ }
  return '';
}
if (command === 'signing-secret') {
  console.log(randomBytes(32).toString('hex'));
} else if (['issue', 'issue-service'].includes(command) && validLabel(value)) {
  const service = command === 'issue-service';
  const key = (service ? 'pmcms_api_' : 'pmcms_') + randomBytes(32).toString('hex');
  const label = ((service ? 'API: ' : '') + value.trim()).replaceAll("'", "''");
  console.log((service ? 'Clave de servicio (guardar en el backend): ' : 'Clave personal (entregar en privado): ') + key);
  console.log('SQL para CMS_DB:');
  console.log("INSERT INTO cms_keys(digest,label) VALUES ('" + digest(key) + "','" + label + "');");
} else if (command === 'grant-oidc' && oidcIssuer(value) && subject && subject.trim() === subject &&
    subject.length > 0 && subject.length <= 255 && !/[\r\n\0]/.test(subject) && validLabel(name)) {
  const actor = 'oidc:' + digest(cmsIdentity(oidcIssuer(value), subject));
  const label = name.trim().replaceAll("'", "''");
  console.log("INSERT INTO cms_keys(digest,label) VALUES ('" + actor + "','" + label + "');");
} else if (command === 'revoke' && value && /^(?:oidc:)?[0-9a-f]{64}$/.test(value)) {
  console.log("UPDATE cms_keys SET revoked_at=unixepoch()*1000 WHERE digest='" + value + "' AND revoked_at IS NULL;");
} else {
  console.error('Uso: node cms/key.mjs issue "Nombre" | issue-service "Integración" | grant-oidc ISSUER SUB "Nombre" | revoke DIGEST | signing-secret');
  process.exitCode = 1;
}
