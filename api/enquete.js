const { createClient } = require('@supabase/supabase-js')

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
)

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', 'https://lotbo.app')
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  if (req.method === 'OPTIONS') return res.status(200).end()
  if (req.method !== 'POST') return res.status(405).json({ error: 'Méthode non autorisée' })

  let body = {}
  try {
    if (typeof req.body === 'string') body = JSON.parse(req.body)
    else if (typeof req.body === 'object' && req.body !== null) body = req.body
    else {
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      body = JSON.parse(Buffer.concat(chunks).toString())
    }
  } catch { return res.status(400).json({ error: 'Body invalide' }) }

  const { email, whatsapp, type, enqueteur, profil, reponses } = body

  // Nom lisible de l'enquêteur — rempli seulement pour le type 'terrain', reste null sinon
  let nomAffiche = null

  // ── Sauvegarde Supabase si type terrain ──────────────────────────────────
  if (type === 'terrain' && reponses) {
    const r = reponses
    const enqueteurId = r.enqueteur || enqueteur || null

    // Lookup du nom lisible depuis l'id — best effort, ne bloque jamais la soumission
    if (enqueteurId) {
      try {
        const { data: enq } = await supabase
          .from('enqueteurs')
          .select('nom_affichage')
          .eq('id', enqueteurId)
          .single()
        nomAffiche = enq?.nom_affichage || null
      } catch {
        nomAffiche = null
      }
    }

    const { error: insertError } = await supabase.from('enquetes_terrain').insert([{
      enqueteur:        nomAffiche,
      enqueteur_id:     enqueteurId,
      date:             r.date || null,
      heure:            r.heure || null,
      zone:             r.zone || null,
      age:              r.age || null,
      genre:            r.genre || null,
      lieu:             r.lieu || null,
      profil:           r.profil || profil || null,
      a1:               r.a1 || null,
      a2:               r.a2 || null,
      a3:               r.a3 ? parseInt(r.a3) : null,
      a4:               r.a4 || null,
      a5:               r.a5 || null,
      a6:               r.a6 || null,
      a7:               r.a7 || null,
      b1:               r.b1 || null,
      b2:               r.b2 || null,
      b3:               r.b3 || null,
      b4:               r.b4 ? parseInt(r.b4) : null,
      b5:               r.b5 || null,
      b6:               r.b6 || null,
      citation:         r.citation || null,
      enthousiasme:     r.enthousiasme || null,
      notes:            r.notes || null,
      contact_whatsapp: whatsapp || null,
      contact_email:    email || null,
    }])

    // Une fiche non enregistrée ne doit jamais être annoncée comme sauvegardée : sur une
    // erreur 5xx, le formulaire la garde sur le téléphone et la renvoie plus tard.
    if (insertError) {
      console.error('ENQUETE_TERRAIN_INSERT_ERROR', JSON.stringify(insertError))
      return res.status(500).json({ success: false, error: 'db_insert_failed' })
    }

    // Incrément non-bloquant + détection objectif/certificat — une fiche terrain
    // ne doit jamais être perdue à cause d'un échec de comptage ou de log
    if (enqueteurId) {
      try {
        // supabase.rpc renvoie l'erreur sans la lever : il faut la lire pour la voir
        const { error: compteurError } = await supabase.rpc('increment_fiches_total', { p_enqueteur_id: enqueteurId })
        if (compteurError) console.error('INCREMENT_FICHES_TOTAL_ERROR', JSON.stringify(compteurError))

        // Points crédités uniquement si l'enquêteur a un compte lié (user_id non null) —
        // un enquêteur candidat/non lié n'a pas de ligne profiles à créditer
        try {
          const { data: enqData } = await supabase.from('enqueteurs').select('user_id').eq('id', enqueteurId).single()
          if (enqData?.user_id) {
            const resPoints = await fetch('https://app.lotbo.app/api/attributer-points', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-internal-secret': process.env.INTERNAL_API_SECRET },
              body: JSON.stringify({ user_id: enqData.user_id, action: 'fiche_terrain', type_role: 'utilisateur' }),
            })
            if (!resPoints.ok) console.error('[Terrain] attributer-points échoué:', resPoints.status)
          }
        } catch (ptsErr) {
          console.error('[Terrain] attributer-points erreur (non bloquant):', ptsErr)
        }

        // Vérifie si l'objectif ou le seuil certificat (20) est atteint
        const { data: enqApres } = await supabase
          .from('enqueteurs')
          .select('fiches_total, objectif_fiches, ville')
          .eq('id', enqueteurId)
          .single()

        if (enqApres && (enqApres.fiches_total === enqApres.objectif_fiches || enqApres.fiches_total === 20)) {
          const resLog = await fetch('https://app.lotbo.app/api/activite-communautaire/log', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-internal-secret': process.env.INTERNAL_API_SECRET },
            body: JSON.stringify({
              type: 'objectif_enqueteur',
              user_id: null,
              ville: enqApres.ville,
              contenu: { objectif: enqApres.objectif_fiches, ville: enqApres.ville, certificat: enqApres.fiches_total === 20 },
            }),
          })
          if (!resLog.ok) {
            console.error('[Terrain] activite-communautaire/log a échoué:', resLog.status, await resLog.text())
          }
        }
      } catch (incrErr) {
        console.error('INCREMENT_FICHES_TOTAL_ERROR', incrErr)
      }
    }
  }

  const emailFinal = email && email.includes('@') ? email : null

  // ── Sauvegarde Supabase si type public ───────────────────────────────────
  if (type === 'public') {
    const now = new Date()
    // locale 'sv' (suédois) produit toujours "YYYY-MM-DD HH:MM:SS" — indépendant de la locale système
    const haitiStr = now.toLocaleString('sv', { timeZone: 'America/Port-au-Prince' })
    const dateStr  = haitiStr.slice(0, 10)   // "YYYY-MM-DD"
    const heureStr = haitiStr.slice(11, 16)  // "HH:MM"

    const r = body.reponses || {}
    const { error: dbError } = await supabase.from('enquetes_terrain').insert([{
      type:             'public',
      enqueteur:        null,
      date:             dateStr,
      heure:            heureStr,
      a1:               r.q1 ? [r.q1] : [],
      a2:               r.q2 || null,
      a3:               (v => Number.isNaN(v) ? null : v)(parseInt(r.q3, 10)),
      a4:               r.q4 || [],
      a5:               r.q5 || null,
      a6:               r.q6 || null,
      a7:               r.q7 || [],
      ville:            body.ville || null,
      pays:             body.pays  || null,
      notes:            body.commentaire || null,
      newsletter:       body.newsletter === true,
      contact_email:    emailFinal || null,
      contact_whatsapp: body.whatsapp || null,
    }])

    if (dbError) {
      console.error('ENQUETE_PUBLIC_INSERT_ERROR', JSON.stringify(dbError))
      return res.status(500).json({ success: false, error: 'db_insert_failed' })
    }
  }

  // ── Brevo si email disponible ─────────────────────────────────────────────
  const listId = type === 'terrain' ? 7 : 6

  if (emailFinal) {
    const attributes = {}
    if (nomAffiche)             attributes.ENQUETEUR  = nomAffiche
    if (profil)                 attributes.PROFIL     = profil
    if (body.whatsapp)          attributes.WHATSAPP   = body.whatsapp
    if (body.newsletter === true) attributes.NEWSLETTER = true

    try {
      await fetch('https://api.brevo.com/v3/contacts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'api-key': process.env.BREVO_API_KEY },
        body: JSON.stringify({ email: emailFinal, listIds: [listId], attributes, updateEnabled: true })
      })
    } catch (brevoErr) {
      console.error('Brevo error:', brevoErr)
    }
  }

  return res.status(200).json({ success: true })
}
