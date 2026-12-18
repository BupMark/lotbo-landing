import handler from './api/stripe-webhook.js';

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname !== '/api/stripe-webhook') {
      return new Response('Not found', { status: 404 });
    }
    try {
      const body = Buffer.from(await request.arrayBuffer());
      const headers = {};
      request.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });
      const req = {
        method: request.method,
        headers,
        on(event, cb) {
          if (event === 'data') cb(body);
          else if (event === 'end') cb();
          return this;
        },
      };
      let status = 200;
      let payload = '';
      const res = {
        status(c) { status = c; return res; },
        json(o) { payload = JSON.stringify(o); return res; },
        end() { return res; },
      };
      await handler(req, res);
      return new Response(payload || null, {
        status,
        headers: { 'Content-Type': 'application/json' },
      });
    } catch (e) {
      return new Response(JSON.stringify({ error: 'Erreur interne' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      });
    }
  },
};
