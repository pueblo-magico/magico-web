export default function AdminSignOut() {
  return <form action="/api/v1/auth/logout" method="post">
    <button type="submit">Cerrar sesión</button>
  </form>;
}
