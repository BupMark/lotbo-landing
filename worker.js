// Worker Cloudflare du site vitrine lotbo.app.
//
// Les pages HTML sont servies directement comme fichiers statiques (voir
// wrangler.jsonc). Ce Worker ne reçoit que les adresses qui ne correspondent à
// aucun fichier : il exécute les fonctions du dossier api/ (écrites au départ
// pour Vercel) grâce à un petit adaptateur, et renvoie la page 404 sinon.

const ROUTES = {
  '/api/stripe-webhook':          () => import('./api/stripe-webhook.js'),
  '/api/create-checkout-session': () => import('./api/create-checkout-session.js'),
  '/api/subscribe':               () => import('./api/subscribe.js'),
  '/api/enquete':                 () => import('./api/enquete.js'),
  '/api/partenariat':             () => import('./api/partenariat.js'),
  '/api/certificat':              () => import('./api/certificat.js'),
};

// Adresse publique du projet Supabase (pas un secret) : valeur par défaut si
// aucune variable n'est définie.
const SUPABASE_URL_DEFAUT = 'https://cwshefnimydmycttzish.supabase.co';

// Recopie les secrets du Worker dans process.env, sous tous les noms que les
// fonctions utilisent (elles ont été écrites à des moments différents).
function remplirEnv(env) {
  for (const [k, v] of Object.entries(env)) {
    if (typeof v === 'string') process.env[k] = v;
  }
  const url = env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || SUPABASE_URL_DEFAUT;
  process.env.SUPABASE_URL = url;
  process.env.NEXT_PUBLIC_SUPABASE_URL = url;
  const cle = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_KEY;
  if (cle) {
    process.env.SUPABASE_SERVICE_ROLE_KEY = cle;
    process.env.SUPABASE_SERVICE_KEY = cle;
  }
}

// Requête au format Node/Vercel à partir d'une Request Workers.
function versReqNode(request, body) {
  const headers = {};
  request.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });
  return {
    method: request.method,
    url: new URL(request.url).pathname + new URL(request.url).search,
    headers,
    body: undefined, // les fonctions lisent alors le corps brut (flux ci-dessous)
    on(event, cb) {
      if (event === 'data') { if (body.length) cb(body); }
      else if (event === 'end') queueMicrotask(cb);
      return this;
    },
    async *[Symbol.asyncIterator]() { if (body.length) yield body; },
  };
}

// Réponse au format Node/Vercel, convertie ensuite en Response Workers.
function creerResNode() {
  const res = {
    statusCode: 200,
    headers: {},
    corps: null,
    setHeader(k, v) { res.headers[k] = String(v); return res; },
    getHeader(k) { return res.headers[k]; },
    status(c) { res.statusCode = c; return res; },
    json(o) {
      if (!res.headers['Content-Type']) res.headers['Content-Type'] = 'application/json; charset=utf-8';
      res.corps = JSON.stringify(o);
      return res;
    },
    send(t) { res.corps = typeof t === 'string' ? t : JSON.stringify(t); return res; },
    end(t) { if (t !== undefined) res.corps = String(t); return res; },
  };
  return res;
}

// /certificat/LOTBO-2026-XXXXXXXX : la page certificat.html, qui lit le numéro
// dans l'adresse. Jamais indexée, car elle affiche le nom d'une personne.
const PAGE_CERTIFICAT = /^\/certificat\/[A-Za-z0-9-]+$/;

async function pageCertificat(request, env) {
  const r = await env.ASSETS.fetch(new URL('/certificat', request.url));
  if (!r.ok) return page404(request, env);
  // Les réseaux sociaux partagent l'adresse déclarée dans la page (og:url, canonical) :
  // elle doit être celle du certificat, avec un titre qui dit ce qu'on partage.
  const adresse = 'https://lotbo.app' + new URL(request.url).pathname.replace(/\/+$/, '');
  const html = (await r.text())
    .replace('property="og:url" content="https://lotbo.app/certificat"', `property="og:url" content="${adresse}"`)
    .replace('rel="canonical" href="https://lotbo.app/certificat"', `rel="canonical" href="${adresse}"`)
    .replace(/(property="og:title" content=")[^"]*/, '$1Certificat de contribution — LOTBO')
    .replace(/(property="og:description" content=")[^"]*/, '$1Certificat délivré par LOTBO pour une contribution à l’enquête terrain. Ouvre le lien pour le vérifier.');
  return new Response(html, {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-cache' },
  });
}

async function page404(request, env) {
  if (env.ASSETS) {
    const r = await env.ASSETS.fetch(new URL('/404.html', request.url));
    if (r.ok) {
      return new Response(r.body, {
        status: 404,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    }
  }
  return new Response('Page introuvable', { status: 404 });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const chemin = url.pathname.replace(/\/+$/, '') || '/';
    const charger = ROUTES[chemin];

    if (PAGE_CERTIFICAT.test(chemin)) return pageCertificat(request, env);
    if (!charger) return page404(request, env);

    try {
      remplirEnv(env);
      const mod = await charger();
      const handler = mod.default || mod;
      const body = Buffer.from(await request.arrayBuffer());
      const req = versReqNode(request, body);
      const res = creerResNode();
      await handler(req, res);
      const sansCorps = res.statusCode === 204 || res.statusCode === 304;
      return new Response(sansCorps ? null : res.corps, {
        status: res.statusCode,
        headers: res.headers,
      });
    } catch (e) {
      console.error('[worker]', chemin, e && e.stack ? e.stack : e);
      return new Response(JSON.stringify({ error: 'Erreur interne' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      });
    }
  },
};
