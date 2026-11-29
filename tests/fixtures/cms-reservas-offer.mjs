export const reservasTestOrigin = 'https://reservas-dev.test';
export const reservasToken = '96'.repeat(16);
export const reservasBooking = reservasTestOrigin + '/retiros/' + reservasToken;
const recommended = 'op_' + '73'.repeat(16);
export const reservasOffer = {
  nombre: 'Retiro bilingüe de prueba', fecha_desde: '2099-01-02', fecha_hasta: '2099-01-03', moneda: 'ARS',
  opciones_precio: [
    { codigo: 'general', nombre: 'Participación agotada', precio_centavos: 20000000, descripcion: [],
      sugerida: false, cupos_disponibles: 0, checkout_url: reservasBooking + '?opcion=general' },
    { codigo: recommended, nombre: 'Opción con alojamiento', precio_centavos: 30000000, sugerida: true,
      descripcion: [
        { tipo: 'parrafo', texto: 'La descripción incluye <b>texto literal</b>.' },
        { tipo: 'lista', items: ['Comidas incluidas'] },
        { tipo: 'lista_numerada', items: ['Elegí tu opción'] },
      ],
      cupos_disponibles: 4, checkout_url: reservasBooking + '?opcion=' + recommended },
  ],
};
export const reservasResponse = (offer = reservasOffer) =>
  Response.json({ meta: { version: 'v1' }, data: { evento: offer } });
