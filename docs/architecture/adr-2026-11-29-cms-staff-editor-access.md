# ADR local — Acceso editorial por membresía de Staff Portal

- Estado: aceptado para la instalación productiva Pueblo Mágico (2026-11-29).
- Alcance: editor web de Mágico Website, no la identidad de visitantes ni las claves de servicio editorial.

`CMS_EDITOR_ACCESS=active-staff` exige una sesión Website OIDC válida y consulta la decisión de membresía activa de Staff Portal en cada solicitud editorial. Se reutiliza el contrato `/api/v1/integrations/website/staff-membership`, con un token distinto por ambiente. No se comparten D1, cookies ni credenciales de inicio de sesión. Un visitante autenticado sin membresía activa no puede editar. Una falla de verificación también deniega el acceso; los grants manuales no pueden reemplazar esta comprobación en este modo. El CMS conserva un actor por identidad `(issuer, sub)` para su auditoría y preserva revocaciones editoriales explícitas.

Los demás ambientes mantienen el mecanismo de permisos explícitos por identidad mientras este modo no esté habilitado. Las API de servicio conservan su autenticación por credencial de integración independiente.
