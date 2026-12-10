interface Env {
  BACKEND_API_URL?: string;
}

interface PagesContext {
  request: Request;
  env: Env;
}

export async function onRequest(context: PagesContext): Promise<Response> {
  const backendBase = context.env.BACKEND_API_URL?.replace(/\/$/, '');
  if (!backendBase) {
    return new Response(
      JSON.stringify({
        error: {
          code: 'BACKEND_NOT_CONFIGURED',
          message:
            'BACKEND_API_URL is not configured in Cloudflare Pages environment variables.'
        }
      }),
      {
        status: 503,
        headers: { 'Content-Type': 'application/json' }
      }
    );
  }

  const incomingUrl = new URL(context.request.url);
  const targetUrl = `${backendBase}${incomingUrl.pathname}${incomingUrl.search}`;

  const headers = new Headers(context.request.headers);
  headers.delete('host');

  const init: RequestInit = {
    method: context.request.method,
    headers,
    redirect: 'manual'
  };

  if (context.request.method !== 'GET' && context.request.method !== 'HEAD') {
    init.body = context.request.body;
  }

  return fetch(targetUrl, init);
}
