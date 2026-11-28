const limit = 5 * 1024 * 1024;
const mimeTypes = 'image/jpeg,image/png,image/webp,image/gif,image/avif';

export class ImageImportError extends Error {}

function publicAddress(type: number, data: string) {
  if (type === 28) {
    return /^[23][0-9a-f]{3}:/i.test(data) &&
      !/^(?:200[01]:|2002:|3fff:)/i.test(data);
  }
  const octets = data.split('.');
  if (octets.length !== 4 || !octets.every(value => /^\d{1,3}$/.test(value) && Number(value) < 256)) return false;
  const [a, b, c] = octets.map(Number);
  return a > 0 && a < 224 && ![10, 127].includes(a) &&
    !(a === 100 && b >= 64 && b <= 127) && !(a === 169 && b === 254) &&
    !(a === 172 && b >= 16 && b <= 31) &&
    !(a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)) || (b === 88 && c === 99))) &&
    !(a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) &&
    !(a === 203 && b === 0 && c === 113);
}

async function publicDestination(url: URL, signal: AbortSignal) {
  if (url.protocol !== 'https:' || url.username || url.password || url.port ||
      !/^(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z][a-z\d-]{0,62}$/i.test(url.hostname) ||
      /\.(?:localhost|local|internal|test|invalid|example|onion|arpa)$/i.test(url.hostname)) {
    throw new ImageImportError('La dirección de la imagen no es un destino HTTPS público.');
  }
  const records = await Promise.all(['A', 'AAAA'].map(async type => {
    for (const endpoint of ['https://cloudflare-dns.com/dns-query', 'https://dns.google/resolve']) {
      const dns = new URL(endpoint);
      dns.searchParams.set('name', url.hostname);
      dns.searchParams.set('type', type);
      try {
        const response = await fetch(dns.href, { headers: { Accept: 'application/dns-json' }, redirect: 'manual', signal });
        if (response.ok) {
          const { Status, Answer } = await response.json() as { Status: number; Answer?: { type: number; data: string }[] };
          if (Status === 0) return (Answer ?? []).filter(record => record.type === 1 || record.type === 28);
          if (Status === 3) return [];
        } else {
          await response.body?.cancel();
        }
      } catch {
        if (signal.aborted) break;
      }
    }
    throw new ImageImportError('No pudimos resolver el dominio de la imagen.');
  }));
  const addresses = records.flat();
  if (!addresses.length || addresses.some(record => !publicAddress(record.type, record.data))) {
    throw new ImageImportError('El dominio de la imagen no resuelve a direcciones públicas.');
  }
}

function imageType(bytes: Uint8Array) {
  const has = (offset: number, value: string) =>
    [...value].every((char, i) => bytes[offset + i] === char.charCodeAt(0));
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  if (has(0, '\x89PNG\r\n\x1a\n')) return 'image/png';
  if (has(0, 'RIFF') && has(8, 'WEBP')) return 'image/webp';
  if (has(0, 'GIF87a') || has(0, 'GIF89a')) return 'image/gif';
  if (has(4, 'ftyp') && (has(8, 'avif') || has(8, 'avis'))) return 'image/avif';
  throw new ImageImportError('Usá una imagen JPEG, PNG, WebP, GIF o AVIF.');
}

async function imageBytes(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) throw new ImageImportError('El servidor no devolvió una imagen.');
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    if (Number(response.headers.get('Content-Length')) > limit) throw new ImageImportError('La imagen supera los 5 MB.');
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > limit) throw new ImageImportError('La imagen supera los 5 MB.');
      chunks.push(part.value);
    }
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

export async function downloadPreviewImage(source: string) {
  // The preview deployment also routes fetch through the public Internet via
  // global_fetch_strictly_public. Recheck the destination on every redirect.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  const { signal } = controller;
  try {
    let url = new URL(source);
    for (let redirects = 0; redirects <= 3; redirects++) {
      await publicDestination(url, signal);
      const response = await fetch(url.href, { headers: { Accept: mimeTypes, 'User-Agent': 'PuebloMagico-CMS/1.0' },
        redirect: 'manual', signal });
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get('Location');
        await response.body?.cancel();
        if (!location || redirects === 3) break;
        url = new URL(location, url);
        continue;
      }
      if (response.status !== 200) {
        await response.body?.cancel();
        throw new ImageImportError('El servidor de la imagen devolvió HTTP ' + response.status + '.');
      }
      const bytes = await imageBytes(response);
      return { bytes, contentType: imageType(bytes) };
    }
    throw new ImageImportError('La dirección de la imagen tiene demasiadas redirecciones.');
  } catch (error) {
    if (error instanceof ImageImportError) throw error;
    throw new ImageImportError(signal.aborted ? 'La descarga de la imagen tardó demasiado.' : 'No pudimos descargar la imagen.');
  } finally {
    clearTimeout(timer);
  }
}
