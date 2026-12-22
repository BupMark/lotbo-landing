-- Certificats de contribution, vérifiables sur lotbo.app/certificat/[numéro].
-- À exécuter dans Supabase › SQL Editor. Peut être relancé sans risque.

CREATE TABLE IF NOT EXISTS public.certificats (
  -- Numéro tiré au hasard : on ne peut pas deviner celui d'une autre personne.
  id            text PRIMARY KEY DEFAULT (
    'LOTBO-' || to_char(now(), 'YYYY') || '-' || upper(substr(md5(gen_random_uuid()::text), 1, 8))
  ),
  enqueteur_id  uuid REFERENCES public.enqueteurs(id) ON DELETE SET NULL,
  nom_complet   text NOT NULL CHECK (length(trim(nom_complet)) > 0),
  lieu          text NOT NULL,
  periode_debut date NOT NULL,
  periode_fin   date NOT NULL CHECK (periode_fin >= periode_debut),
  delivre_le    date NOT NULL DEFAULT current_date,
  statut        text NOT NULL DEFAULT 'valide' CHECK (statut IN ('valide', 'annule')),
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- Aucune lecture directe : seul le serveur du site lit la table, un numéro à la fois.
ALTER TABLE public.certificats ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.certificats FROM anon, authenticated;
GRANT ALL ON public.certificats TO service_role;
