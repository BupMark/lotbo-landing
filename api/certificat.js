// Vérification publique d'un certificat : GET /api/certificat?id=LOTBO-2026-XXXXXXXX
// Ne renvoie que ce qui est imprimé sur le certificat, et seulement à qui connaît son numéro.
const { createClient } = require('@supabase/supabase-js')

const FORMAT_NUMERO = /^LOTBO-\d{4}-[0-9A-F]{8}$/

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Robots-Tag', 'noindex')
  if (req.method !== 'GET') return res.status(405).json({ error: 'Méthode non autorisée' })

  const id = (new URL(req.url, 'https://lotbo.app').searchParams.get('id') || '').trim().toUpperCase()
  if (!FORMAT_NUMERO.test(id)) return res.status(404).json({ error: 'introuvable' })

  const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data, error } = await supabase
    .from('certificats')
    .select('id, nom_complet, lieu, periode_debut, periode_fin, delivre_le, statut')
    .eq('id', id)
    .maybeSingle()

  if (error) {
    console.error('CERTIFICAT_LECTURE_ERROR', error.message)
    return res.status(500).json({ error: 'lecture' })
  }
  if (!data) return res.status(404).json({ error: 'introuvable' })
  // Un certificat annulé ne montre plus aucune donnée personnelle.
  if (data.statut !== 'valide') return res.status(200).json({ id: data.id, statut: 'annule' })
  return res.status(200).json(data)
}
