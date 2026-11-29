import { configuredWebsiteAuth, websiteAuthFailure } from '../../../_lib/websiteAuthResponses.ts';
import { beginWebsiteLogin, cmsLoginDestination, websiteLoginIsPopup } from '../../../_lib/websiteOidc.ts';

export async function onRequestGet({ request, env }: any): Promise<Response> {
  const config = configuredWebsiteAuth(env);
  if (config instanceof Response) return config;
  try {
    return await beginWebsiteLogin(config, 'select_account', cmsLoginDestination(request, env.CMS_AUTH_ORIGIN),
      websiteLoginIsPopup(request, config.appBaseUrl));
  } catch {
    return websiteAuthFailure();
  }
}
