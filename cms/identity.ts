export const cmsIdentity = (issuer: string, subject: string) =>
  JSON.stringify(['magico-web/cms/oidc/v1', issuer, subject]);
