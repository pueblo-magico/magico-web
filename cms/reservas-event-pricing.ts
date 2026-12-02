import type { EventContent } from './content.ts';

type DescriptionBlock =
  | { tipo: 'parrafo'; texto: string }
  | { tipo: 'lista' | 'lista_numerada'; items: string[] };

type PaymentPlan = {
  codigo: string;
  nombre: string;
  total_centavos: number;
  montos_centavos: number[];
  saldo_despues_del_pago_centavos: number;
  recargo_bps?: number;
};

export type ReservasEventOffer = {
  nombre: string;
  fecha_desde: string;
  fecha_hasta: string;
  moneda: 'ARS';
  opciones_precio: {
    codigo: string;
    nombre: string;
    precio_centavos: number;
    descripcion: DescriptionBlock[];
    sugerida: boolean;
    etiqueta_destacada?: string | null;
    cupos_disponibles: number;
    checkout_url: string;
    planes_pago_por_cupo?: PaymentPlan[];
  }[];
};

const bookingPath = /^\/(eventos|retiros)\/([a-f0-9]{32})\/?$/i;
export const RESERVAS_OPTION_CODE = /^(?:general|op_[a-f0-9]{32})$/;
export const MAX_RESERVAS_PRICE_OPTIONS = 12;

export function isReservasOptionCode(value: unknown): value is string {
  return typeof value === 'string' && RESERVAS_OPTION_CODE.test(value);
}

function httpsUrl(value: unknown) {
  if (typeof value !== 'string' || !/^https:\/\//i.test(value) || /[\\\u0000-\u0020\u007f]/.test(value)) return null;
  try {
    const url = new URL(value);
    return url.username || url.password ? null : url;
  } catch { return null; }
}

export function reservasOrigin(value: string | undefined) {
  const url = httpsUrl(value);
  return url && url.pathname === '/' && !url.search && !url.hash ? url.origin : '';
}

export function reservasBookingReference(value: unknown) {
  const url = httpsUrl(value);
  const match = url && bookingPath.exec(url.pathname);
  if (!url || !match || !['eventos', 'retiros'].includes(match[1])) return null;
  const path = '/' + match[1] + '/' + match[2];
  return { origin: url.origin, token: match[2], path, url: url.origin + path };
}

const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
const text = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.length <= max && !!value.trim();
const integer = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

function readPaymentPlans(value: unknown): PaymentPlan[] {
  if (!Array.isArray(value) || value.length > 10) return [];
  const codes = new Set<string>();
  return value.flatMap((item) => {
    const plan = record(item);
    if (!plan || !text(plan.codigo, 80) || codes.has(plan.codigo) || !text(plan.nombre, 110)
      || !integer(plan.total_centavos) || !integer(plan.saldo_despues_del_pago_centavos)
      || !Array.isArray(plan.montos_centavos) || !plan.montos_centavos.length || plan.montos_centavos.length > 12
      || !plan.montos_centavos.every(integer) || plan.montos_centavos[0] !== plan.monto_a_pagar_centavos
      || plan.montos_centavos.reduce((sum, amount) => sum + amount, 0) !== plan.total_centavos
      || plan.total_centavos - plan.montos_centavos[0] !== plan.saldo_despues_del_pago_centavos) return [];
    codes.add(plan.codigo);
    return [{ codigo: plan.codigo, nombre: plan.nombre, total_centavos: plan.total_centavos,
      montos_centavos: plan.montos_centavos, saldo_despues_del_pago_centavos: plan.saldo_despues_del_pago_centavos,
      ...(integer(plan.recargo_bps) ? { recargo_bps: plan.recargo_bps } : {}) }];
  });
}

function readDescription(value: unknown): DescriptionBlock[] | null {
  if (!Array.isArray(value) || value.length > 8) return null;
  const blocks: DescriptionBlock[] = [];
  for (const block of value) {
    const data = record(block);
    if (data?.tipo === 'parrafo' && text(data.texto, 240)) {
      blocks.push({ tipo: 'parrafo', texto: data.texto });
    } else if ((data?.tipo === 'lista' || data?.tipo === 'lista_numerada') &&
      Array.isArray(data.items) && data.items.length > 0 && data.items.length <= 8 && data.items.every(item => text(item, 240))) {
      blocks.push({ tipo: data.tipo, items: data.items });
    } else return null;
  }
  return blocks;
}

function readOffer(value: unknown, reference: NonNullable<ReturnType<typeof reservasBookingReference>>): ReservasEventOffer | null {
  const envelope = record(value);
  const data = record(record(envelope?.data)?.evento);
  if (record(envelope?.meta)?.version !== 'v1' || !data || data.moneda !== 'ARS' ||
      !text(data.nombre, 240) || !text(data.fecha_desde, 30) || !text(data.fecha_hasta, 30) ||
      !Array.isArray(data.opciones_precio) || data.opciones_precio.length > MAX_RESERVAS_PRICE_OPTIONS) return null;
  const options: ReservasEventOffer['opciones_precio'] = [];
  const codes = new Set<string>();
  for (const entry of data.opciones_precio) {
    const option = record(entry);
    if (!option || !isReservasOptionCode(option.codigo) || codes.has(option.codigo) ||
        !text(option.nombre, 240) || !integer(option.precio_centavos) || !integer(option.cupos_disponibles) ||
        typeof option.sugerida !== 'boolean') return null;
    const description = readDescription(option.descripcion);
    const checkout = httpsUrl(option.checkout_url);
    if (!description || !checkout || checkout.origin !== reference.origin || checkout.pathname !== reference.path ||
        checkout.hash || checkout.searchParams.size !== 1 || checkout.searchParams.get('opcion') !== option.codigo) return null;
    codes.add(option.codigo);
    const label = option.etiqueta_destacada;
    const plans = readPaymentPlans(option.planes_pago_por_cupo);
    options.push({ codigo: option.codigo, nombre: option.nombre, precio_centavos: option.precio_centavos,
      descripcion: description, sugerida: option.sugerida,
      ...(label !== undefined ? { etiqueta_destacada: option.sugerida && text(label, 40) ? label.trim() : null } : {}),
      cupos_disponibles: option.cupos_disponibles, checkout_url: checkout.href,
      ...(plans.length ? { planes_pago_por_cupo: plans } : {}) });
  }
  return { nombre: data.nombre, fecha_desde: data.fecha_desde, fecha_hasta: data.fecha_hasta,
    moneda: data.moneda, opciones_precio: options };
}

export async function fetchReservasEventOffer(value: unknown, configuredOrigin: string | undefined) {
  const reference = reservasBookingReference(value);
  if (!reference || reference.origin !== reservasOrigin(configuredOrigin)) return null;
  try {
    const response = await fetch(reference.origin + '/api/v1/public/eventos/' + reference.token, {
      headers: { Accept: 'application/json' }, redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(2500),
    });
    if (response.status !== 200) {
      await response.body?.cancel();
      return null;
    }
    return readOffer(await response.json(), reference);
  } catch { return null; }
}

export function linkedReservasPricing(event: EventContent) {
  for (const [index, section] of event.sections.entries()) {
    if ('type' in section && section.type === 'pricing' && section.source === 'reservas') {
      return { bookingUrl: section.bookingUrl, field: 'sections.' + index + '.bookingUrl' };
    }
  }
}
