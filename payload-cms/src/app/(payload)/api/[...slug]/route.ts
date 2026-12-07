import config from '@payload-config';
import { REST_DELETE, REST_GET, REST_PATCH, REST_POST } from '@payloadcms/next/routes';
import { authConfig, matchesOrigin, privateHeaders } from '@/runtime';

function sameOrigin(handler: ReturnType<typeof REST_POST>) {
  return (request: Request, context: Parameters<typeof handler>[1]) => {
    const origin = authConfig().appBaseUrl;
    if (!matchesOrigin(request, origin) || request.headers.get('Origin') !== origin.origin) {
      return new Response(null, { status: 403, headers: privateHeaders });
    }
    return handler(request, context);
  };
}

export const GET = REST_GET(config);
export const POST = sameOrigin(REST_POST(config));
export const PATCH = sameOrigin(REST_PATCH(config));
export const DELETE = sameOrigin(REST_DELETE(config));
