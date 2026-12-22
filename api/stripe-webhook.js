import crypto from 'crypto';

const PRICE_TO_PALIER = {
  'price_1TbL4SQe7LMIgCnJR9nSs6WA': 'graine',
  'price_1TbL96Qe7LMIgCnJV4gecu5z': 'bouquet',
  'price_1TbLDjQe7LMIgCnJmurEET1W': 'lotbo_fam',
  'price_1TbLHDQe7LMIgCnJczD51n85': 'batisseur',
  'price_1TbLK3Qe7LMIgCnJirzvmpTO': 'platine',
};

const PALIER_LABEL = {
  graine:    'Graine',
  bouquet:   'Bouquet',
  lotbo_fam: 'Lotbo Fam',
  batisseur: 'Bâtisseur',
  platine:   'Platine',
};

const PALIER_EMOJI = {
  graine:    '🌱',
  bouquet:   '🥉',
  lotbo_fam: '🥈',
  batisseur: '🥇',
  platine:   '💎',
};

// ── Stripe webhook signature verification ─────────────────────────────────────
function verifyStripeSignature(rawBody, sigHeader, secret) {
  const elements  = sigHeader.split(',');
  const timestamp = (elements.find(e => e.startsWith('t=')) || '').slice(2);
  const sigs      = elements.filter(e => e.startsWith('v1=')).map(e => e.slice(3));

  if (!timestamp || !sigs.length) throw new Error('En-tête signature invalide');

  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (age > 300) throw new Error('Webhook trop ancien (replay attack)');

  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${rawBody}`, 'utf8')
    .digest('hex');

  const valid = sigs.some(sig => {
    try {
      return crypto.timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(expected, 'hex'));
    } catch { return false; }
  });

  if (!valid) throw new Error('Signature webhook invalide');
}

// ── Supabase insert ────────────────────────────────────────────────────────────
async function insertSupporter({ nom, email, palier, montant, stripe_payment_id }) {
  const url = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/supporters`;
  const res = await fetch(url, {
    method:  'POST',
    headers: {
      'Content-Type':  'application/json',
      'apikey':        process.env.SUPABASE_SERVICE_ROLE_KEY,
      'Authorization': `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
      'Prefer':        'return=minimal',
    },
    body: JSON.stringify({
      nom,
      email,
      affichage:         'complet',
      palier,
      montant,
      stripe_payment_id,
    }),
  });

  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Supabase insert failed (${res.status}): ${txt}`);
  }
}

// ── Comptabilité privée de l'admin : chaque paiement devient une recette ───────
// Aucun nom ni e-mail n'y est recopié. ref_externe évite de compter deux fois un
// paiement que Stripe annonce plusieurs fois. Un échec ne bloque jamais le webhook.
async function enregistrerRecette({ montant, devise, description, ref }) {
  try {
    const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/comptabilite_recettes?on_conflict=ref_externe`, {
      method:  'POST',
      headers: {
        'Content-Type':  'application/json',
        'apikey':        process.env.SUPABASE_SERVICE_ROLE_KEY,
        'Authorization': `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
        'Prefer':        'resolution=ignore-duplicates,return=minimal',
      },
      body: JSON.stringify({
        date_recette: new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Port-au-Prince' }).format(new Date()),
        source:       'Stripe',
        description,
        type:         'contribution',
        montant,
        devise,
        ref_externe:  ref,
      }),
    });
    if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
    console.log('[Webhook] ✅ recette enregistrée');
  } catch (e) {
    console.error('[Webhook] ❌ recette non enregistrée:', e.message);
  }
}

// ── Supabase update email status ───────────────────────────────────────────────
async function updateEmailStatus({ stripe_payment_id, email_sent, email_error }) {
  const url = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/supporters?stripe_payment_id=eq.${stripe_payment_id}`;
  await fetch(url, {
    method: 'PATCH',
    headers: {
      'Content-Type':  'application/json',
      'apikey':        process.env.SUPABASE_SERVICE_ROLE_KEY,
      'Authorization': `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
    },
    body: JSON.stringify(
      email_sent
        ? { email_sent: true }
        : { email_sent: false, email_error }
    ),
  });
}

// ── Template email HTML inline ─────────────────────────────────────────────────
// IMPORTANT : reçoit aussi toEmail pour l'afficher dans le corps
function buildEmailHtml({ nom, palier, toEmail }) {
  const label  = PALIER_LABEL[palier] || palier;
  const emoji  = PALIER_EMOJI[palier] || '🎉';
  const prenom = nom ? nom.split(' ')[0] : 'Supporter';

  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Bienvenue parmi les ${label} LOTBO</title>
</head>
<body style="margin:0;padding:0;background:#F7F2E8;font-family:Georgia,serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#F7F2E8;padding:40px 0;">
    <tr>
      <td align="center">
        <table width="560" cellpadding="0" cellspacing="0" style="background:#1A1410;border-radius:16px;overflow:hidden;max-width:560px;width:100%;">

          <!-- Header -->
          <tr>
            <td style="background:#C8431A;padding:32px 40px;text-align:center;">
              <p style="margin:0;font-size:48px;line-height:1;">${emoji}</p>
              <h1 style="margin:12px 0 0;color:#F7F2E8;font-size:26px;font-family:Georgia,serif;font-weight:bold;">
                Tu es Supporteur Fondateur ${label}
              </h1>
            </td>
          </tr>

          <!-- Body -->
          <tr>
            <td style="padding:36px 40px;">
              <p style="color:#F7F2E8;font-size:17px;line-height:1.7;margin:0 0 20px;">
                Bonjour ${prenom},
              </p>
              <p style="color:#D4C5B0;font-size:16px;line-height:1.7;margin:0 0 20px;">
                Ton soutien est enregistré. Tu fais maintenant partie des premiers à avoir cru en LOTBO —
                une plateforme mondiale d'événements née en Haïti le 5 mai 2026.
              </p>
              <p style="color:#D4C5B0;font-size:16px;line-height:1.7;margin:0 0 20px;">
                Ton nom sera visible pour toujours sur
                <a href="https://lotbo.app/supporters" style="color:#C8431A;">lotbo.app/supporters</a>.
              </p>
              <p style="color:#F7F2E8;font-size:16px;font-weight:bold;line-height:1.7;margin:0 0 8px;">
                🏅 Ton badge Supporteur Fondateur t'attend.
              </p>
              <p style="color:#D4C5B0;font-size:15px;line-height:1.7;margin:0 0 32px;">
                Crée ton compte LOTBO avec cette adresse email
                (<strong style="color:#F7F2E8;">${toEmail}</strong>)
                pour recevoir ton badge automatiquement sur ton profil.
              </p>

              <!-- CTA -->
              <table width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td align="center">
                    <a href="https://app.lotbo.app/login"
                       style="display:inline-block;background:#C8431A;color:#F7F2E8;text-decoration:none;
                              padding:14px 32px;border-radius:8px;font-size:16px;font-weight:bold;
                              font-family:Georgia,serif;">
                      Créer mon compte LOTBO →
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:24px 40px;border-top:1px solid #2A1F18;text-align:center;">
              <p style="margin:0;color:#8C5A40;font-size:13px;line-height:1.6;">
                LOTBO · Bup Mark Ltd · Manchester, UK 🇬🇧 · Né en Haïti 🇭🇹<br/>
                <a href="https://lotbo.app" style="color:#C8431A;text-decoration:none;">lotbo.app</a>
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

// ── Brevo email ────────────────────────────────────────────────────────────────
async function sendSupporterEmail({ toEmail, toName, palier }) {
  const label = PALIER_LABEL[palier] || palier;

  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method:  'POST',
    headers: {
      'api-key':      process.env.BREVO_API_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      sender:      { name: 'Handgod · LOTBO', email: 'hello@lotbo.app' },
      to:          [{ email: toEmail, name: toName || 'Supporter' }],
      subject:     `${PALIER_EMOJI[palier] || '🎉'} Tu es Supporteur Fondateur ${label} — LOTBO`,
      htmlContent: buildEmailHtml({ nom: toName, palier, toEmail }),
    }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(`Brevo send failed: ${err.message || res.status}`);
  }
}

// ── Soutenir LOTBO : e-mail de remerciement (contribution volontaire) ─────────
// Aucun badge, aucun palier, aucune inscription dans la liste des fondateurs
// (CGU v3, art. 22). Stripe garde la trace du paiement.
const MERCI = {
  fr: { objet: 'Merci pour ta contribution à LOTBO', bonjour: 'Bonjour', corps: 'Ta contribution volontaire de {m} $ est bien reçue. Elle aide à payer ce qui fait tourner LOTBO : la base de données, puis la mise en conformité européenne, puis l\'hébergement et les cartes. LOTBO reste gratuit pour tout le monde.', note: 'Ta contribution est versée à Bup Mark Ltd, la société qui édite LOTBO. Ce n\'est pas un don déductible des impôts et elle ne donne droit à aucun avantage sur LOTBO. Payé par erreur ? Réponds à cet e-mail ou écris à contact@lotbo.app dans les 14 jours : nous te remboursons.', merci: 'Mèsi anpil,' },
  en: { objet: 'Thank you for your contribution to LOTBO', bonjour: 'Hello', corps: 'Your voluntary contribution of ${m} has been received. It helps pay for what keeps LOTBO running: the database first, then European compliance, then hosting and maps. LOTBO stays free for everyone.', note: 'Your contribution is paid to Bup Mark Ltd, the company that publishes LOTBO. It is not a tax-deductible donation and gives no benefit on LOTBO. Paid by mistake? Reply to this email or write to contact@lotbo.app within 14 days and we will refund you.', merci: 'Mèsi anpil,' },
  es: { objet: 'Gracias por tu contribución a LOTBO', bonjour: 'Hola', corps: 'Hemos recibido tu contribución voluntaria de {m} $. Ayuda a pagar lo que mantiene LOTBO en marcha: primero la base de datos, luego el cumplimiento europeo, luego el alojamiento y los mapas. LOTBO sigue siendo gratis para todos.', note: 'Tu contribución se paga a Bup Mark Ltd, la empresa que edita LOTBO. No es una donación deducible de impuestos y no da ninguna ventaja en LOTBO. ¿Pagaste por error? Responde a este correo o escribe a contact@lotbo.app en un plazo de 14 días y te lo devolvemos.', merci: 'Mèsi anpil,' },
  pt: { objet: 'Obrigado pela sua contribuição à LOTBO', bonjour: 'Olá', corps: 'Recebemos sua contribuição voluntária de {m} $. Ela ajuda a pagar o que mantém a LOTBO funcionando: primeiro o banco de dados, depois a conformidade europeia, depois a hospedagem e os mapas. A LOTBO continua gratuita para todos.', note: 'Sua contribuição é paga à Bup Mark Ltd, a empresa que edita a LOTBO. Não é uma doação dedutível de impostos e não dá nenhuma vantagem na LOTBO. Pagou por engano? Responda a este e-mail ou escreva para contact@lotbo.app em até 14 dias e devolvemos o valor.', merci: 'Mèsi anpil,' },
  ht: { objet: 'Mèsi pou kontribisyon ou bay LOTBO', bonjour: 'Bonjou', corps: 'Nou resevwa kontribisyon volontè ou de {m} $. Li ede peye sa ki fè LOTBO mache : premye, baz done a, apre sa, konfòmite ewopeyen an, apre sa, sèvè yo ak kat yo. LOTBO rete gratis pou tout moun.', note: 'Kontribisyon ou ale bay Bup Mark Ltd, konpayi ki pibliye LOTBO. Se pa yon don ou ka retire nan enpo, epi li pa ba ou okenn avantaj sou LOTBO. Ou peye pa erè ? Reponn imèl sa a oswa ekri contact@lotbo.app nan 14 jou : n ap remèt ou lajan an.', merci: 'Mèsi anpil,' },
};

function echapper(t) {
  return String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

async function sendSoutienEmail({ toEmail, toName, montant, langue }) {
  const t = MERCI[langue] || MERCI.fr;
  const prenom = toName ? echapper(toName.split(' ')[0]) : '';
  const corps = t.corps.replace('{m}', String(montant));
  const html = `<!DOCTYPE html>
<html lang="${langue}"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width, initial-scale=1.0"/><title>${t.objet}</title></head>
<body style="margin:0;padding:0;background:#F7F2E8;font-family:Georgia,serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#F7F2E8;padding:40px 0;"><tr><td align="center">
    <table width="560" cellpadding="0" cellspacing="0" style="background:#1A1410;border-radius:16px;overflow:hidden;max-width:560px;width:100%;">
      <tr><td style="background:#C8431A;padding:28px 40px;text-align:center;">
        <h1 style="margin:0;color:#F7F2E8;font-size:24px;font-family:Georgia,serif;">${t.objet}</h1>
      </td></tr>
      <tr><td style="padding:32px 40px;">
        <p style="color:#F7F2E8;font-size:17px;line-height:1.7;margin:0 0 18px;">${t.bonjour}${prenom ? ' ' + prenom : ''},</p>
        <p style="color:#D4C5B0;font-size:16px;line-height:1.7;margin:0 0 18px;">${corps}</p>
        <p style="color:#F7F2E8;font-size:16px;line-height:1.7;margin:0 0 24px;">${t.merci}<br/>Handgod · LOTBO</p>
        <p style="color:#8C5A40;font-size:13px;line-height:1.6;margin:0;">${t.note}</p>
      </td></tr>
      <tr><td style="padding:20px 40px;border-top:1px solid #2A1F18;text-align:center;">
        <p style="margin:0;color:#8C5A40;font-size:13px;line-height:1.6;">LOTBO · Bup Mark Ltd · Manchester, UK 🇬🇧 · Né en Haïti 🇭🇹<br/>
        <a href="https://lotbo.app" style="color:#C8431A;text-decoration:none;">lotbo.app</a></p>
      </td></tr>
    </table>
  </td></tr></table>
</body></html>`;

  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method:  'POST',
    headers: { 'Content-Type': 'application/json', 'api-key': process.env.BREVO_API_KEY },
    body: JSON.stringify({
      sender:      { name: 'Handgod · LOTBO', email: 'hello@lotbo.app' },
      replyTo:     { email: 'contact@lotbo.app' },
      to:          [{ email: toEmail, name: toName || toEmail }],
      subject:     t.objet,
      htmlContent: html,
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(`Brevo send failed: ${err.message || res.status}`);
  }
}

// ── Raw body ───────────────────────────────────────────────────────────────────
function getRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end',  () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

// ── Handler ────────────────────────────────────────────────────────────────────
export default async function handler(req, res) {
  console.log('[Webhook] reçu — method:', req.method);

  if (req.method !== 'POST') return res.status(405).end();

  const rawBodyBuffer = await getRawBody(req);
  const rawBody       = rawBodyBuffer.toString('utf8');
  const sigHeader     = req.headers['stripe-signature'];

  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!webhookSecret) {
    console.error('[Webhook] STRIPE_WEBHOOK_SECRET manquant');
    return res.status(500).json({ error: 'STRIPE_WEBHOOK_SECRET manquant' });
  }

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
    console.error('[Webhook] NEXT_PUBLIC_SUPABASE_URL manquant');
    return res.status(500).json({ error: 'NEXT_PUBLIC_SUPABASE_URL manquant' });
  }

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error('[Webhook] SUPABASE_SERVICE_ROLE_KEY manquant');
    return res.status(500).json({ error: 'SUPABASE_SERVICE_ROLE_KEY manquant' });
  }

  // Vérification signature
  try {
    verifyStripeSignature(rawBody, sigHeader || '', webhookSecret);
  } catch (e) {
    console.error('[Webhook] Signature invalide:', e.message);
    return res.status(400).json({ error: e.message });
  }

  let event;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return res.status(400).json({ error: 'JSON invalide' });
  }

  console.log('[Webhook] event type:', event.type);

  if (event.type !== 'checkout.session.completed') {
    return res.status(200).json({ received: true, ignored: true });
  }

  const session = event.data?.object;
  if (!session) return res.status(400).json({ error: 'Session manquante' });

  const customerEmail = session.customer_details?.email || '';
  const customerName  = session.customer_details?.name  || '';
  const amountTotal   = session.amount_total || 0;
  const paymentIntent = session.payment_intent || session.id;

  const estSoutien = session.metadata?.type === 'soutien';
  await enregistrerRecette({
    montant:     amountTotal / 100,
    devise:      (session.currency || 'usd').toUpperCase(),
    description: estSoutien ? 'Contribution volontaire (page Soutenir)' : 'Supporteur Fondateur',
    ref:         paymentIntent,
  });

  // Contribution volontaire « Soutenir LOTBO » : pas d'inscription dans supporters
  if (estSoutien) {
    const langue  = session.metadata?.langue || 'fr';
    const montant = Math.round(amountTotal / 100);
    console.log(`[Webhook] soutien | montant: ${montant} $ | langue: ${langue}`);
    if (customerEmail) {
      try {
        await sendSoutienEmail({ toEmail: customerEmail, toName: customerName, montant, langue });
        console.log('[Webhook] ✅ e-mail de remerciement envoyé');
      } catch (e) {
        console.error('[Webhook] ❌ e-mail de remerciement:', e.message);
      }
    }
    return res.status(200).json({ received: true, type: 'soutien' });
  }

  // Déterminer le palier
  let palier = session.metadata?.palier;
  if (!palier || !PALIER_LABEL[palier]) {
    const lineItems = session.line_items?.data || [];
    const priceId   = lineItems[0]?.price?.id;
    palier = PRICE_TO_PALIER[priceId] || 'graine';
  }

  console.log(`[Webhook] palier: ${palier} | email: ${customerEmail} | montant: ${amountTotal}`);

  // Insert Supabase
  try {
    await insertSupporter({
      nom:               customerName,
      email:             customerEmail,
      palier,
      montant:           Math.round(amountTotal / 100),
      stripe_payment_id: paymentIntent,
    });
    console.log('[Webhook] ✅ Supabase insert OK');
  } catch (e) {
    console.error('[Webhook] ❌ Supabase insert failed:', e.message);
  }

  // Email Brevo + log résultat dans Supabase
  if (customerEmail) {
    try {
      await sendSupporterEmail({
        toEmail: customerEmail,
        toName:  customerName,
        palier,
      });
      console.log('[Webhook] ✅ Brevo email envoyé à', customerEmail);
      await updateEmailStatus({ stripe_payment_id: paymentIntent, email_sent: true });
    } catch (e) {
      console.error('[Webhook] ❌ Brevo email failed:', e.message);
      await updateEmailStatus({ stripe_payment_id: paymentIntent, email_sent: false, email_error: e.message });
    }
  } else {
    console.warn('[Webhook] ⚠️ Pas d\'email client — Brevo skipped');
    await updateEmailStatus({ stripe_payment_id: paymentIntent, email_sent: false, email_error: 'Pas d\'email client' });
  }

  return res.status(200).json({ received: true });
}

export const config = {
  api: {
    bodyParser: false,
  },
};