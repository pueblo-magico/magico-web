import { createHash, randomBytes } from 'node:crypto';

const [command, value] = process.argv.slice(2);
const digest = key => createHash('sha256').update(key).digest('hex');
if (command === 'signing-secret') {
  console.log(randomBytes(32).toString('hex'));
} else if (['issue', 'issue-service'].includes(command) && value && value.trim() && value.length <= 80 && !/[\r\n\0]/.test(value)) {
  const service = command === 'issue-service';
  const key = (service ? 'pmcms_api_' : 'pmcms_') + randomBytes(32).toString('hex');
  const label = ((service ? 'API: ' : '') + value.trim()).replaceAll("'", "''");
  console.log((service ? 'Clave de servicio (guardar en el backend): ' : 'Clave personal (entregar en privado): ') + key);
  console.log('SQL para CMS_DB:');
  console.log("INSERT INTO cms_keys(digest,label) VALUES ('" + digest(key) + "','" + label + "');");
} else if (command === 'revoke' && value && /^[0-9a-f]{64}$/.test(value)) {
  console.log("UPDATE cms_keys SET revoked_at=unixepoch()*1000 WHERE digest='" + value + "' AND revoked_at IS NULL;");
} else {
  console.error('Uso: node cms/key.mjs issue "Nombre" | issue-service "Integración" | revoke DIGEST | signing-secret');
  process.exitCode = 1;
}
