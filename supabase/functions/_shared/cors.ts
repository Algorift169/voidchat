export function corsHeaders(request: Request) {
  const origin = request.headers.get('Origin') || '';
  const configured = Deno.env.get('VOIDCHAT_ALLOWED_ORIGINS') || '';
  const allowed = new Set([
    'https://algorift169.github.io',
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    ...configured.split(',').map((item: string) => item.trim()).filter(Boolean)
  ]);

  return {
    'Access-Control-Allow-Origin': allowed.has(origin) ? origin : '',
    'Vary': 'Origin',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS'
  };
}

export function json(body: unknown, status = 200, request?: Request) {
  const headers = request ? corsHeaders(request) : {};
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, 'Content-Type': 'application/json' }
  });
}
