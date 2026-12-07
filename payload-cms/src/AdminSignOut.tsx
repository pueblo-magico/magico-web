import { payloadPath } from './paths';

export default function AdminSignOut() {
  return <form action={payloadPath('/api/v1/auth/logout')} method="post">
    <button type="submit">Cerrar sesión</button>
  </form>;
}
