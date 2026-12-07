import { payloadPath } from './paths';

export default function AdminSignIn() {
  return <section>
    <h1>Contenido Pueblo Mágico</h1>
    <p>Ingresá con tu cuenta de Mágico Auth para administrar eventos, retiros y presupuestos.</p>
    <a href={payloadPath('/api/v1/auth/login')}>Continuar con Mágico Auth</a>
  </section>;
}
