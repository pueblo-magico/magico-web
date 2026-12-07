import type { CollectionConfig } from 'payload';
import { findGrant, getIdentity, manageUsers } from './access.ts';
import { authConfig } from './runtime.ts';

export const Users: CollectionConfig = {
  slug: 'users',
  labels: { singular: 'Persona', plural: 'Personas y permisos' },
  admin: { useAsTitle: 'name', defaultColumns: ['name', 'role', 'active'] },
  auth: {
    disableLocalStrategy: true,
    strategies: [{ name: 'magico-auth', async authenticate({ headers, payload }) {
      const identity = await getIdentity(headers);
      const grant = identity && await findGrant(payload, identity);
      return { user: grant?.active ? { ...grant, collection: 'users' } : null };
    } }],
  },
  access: {
    admin: ({ req }) => req.user?.collection === 'users' && req.user.active === true,
    create: manageUsers, read: manageUsers, update: manageUsers, delete: () => false,
  },
  hooks: { beforeValidate: [({ data, operation }) => {
    if (operation === 'create') return { ...data, oidcIssuer: authConfig().issuer };
    return data;
  }] },
  fields: [
    { name: 'name', label: 'Nombre', type: 'text', required: true },
    { name: 'email', label: 'Correo electrónico', type: 'email', required: true },
    { name: 'role', label: 'Permiso', type: 'select', required: true, defaultValue: 'reader', options: [
      { label: 'Lectura', value: 'reader' }, { label: 'Edición de borradores', value: 'editor' },
      { label: 'Edición y publicación', value: 'publisher' }, { label: 'Administración', value: 'admin' },
    ] },
    { name: 'active', label: 'Acceso activo', type: 'checkbox', defaultValue: true },
    { name: 'oidcSubject', label: 'ID de persona en Mágico Auth', type: 'text', unique: true, required: true,
      access: { update: () => false }, admin: { description: 'Usá el ID de usuario, sin el correo electrónico.' } },
    { name: 'oidcIssuer', type: 'text', required: true, access: { update: () => false }, admin: { hidden: true } },
  ],
};
