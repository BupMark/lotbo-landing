# LOTBO Landing — Contexte Claude Code

## Repo
Landing page statique de LOTBO — /Users/handgod/lotbo-landing/
URL production : https://lotbo.app

## Stack
HTML statique · CSS inline · JS vanilla · Cloudflare Workers
(worker « lotbo-landing » : worker.js sert les fichiers et les routes api/, wrangler.jsonc)
Langues : FR (racine) · en/ · es/ · pt/ · ht/ (kreyòl, code `ht`)

## Pages existantes
- index.html — page principale
- a-propos.html — histoire + fondateur + timeline
- faq.html — 35 Q&A accordéon (3 sections)
- contact.html — formulaire + réseaux sociaux
- partenariats.html — offres partenariat
- supporters.html — supporters fondateurs
- supporter-fondateur.html — campagne terminée

## Règles absolues
- Palette : #F7F2E8 (clair) · #1A1410 (sombre) · #C8431A (brand) · #E8620A (brand2)
- #1D9E75 BANNI
- Alternance sections : sombre → clair → brique (pattern index.html)
- Nav et footer IDENTIQUES sur toutes les pages
- Images : Unsplash avec crossorigin="anonymous"
- Pas de framework — HTML/CSS/JS pur uniquement

## Nav liens corrects
- / → index.html
- /a-propos.html
- /faq.html
- /contact.html
- /partenariats.html
- https://app.lotbo.app
- https://app.lotbo.app/login

## Réseaux sociaux
- https://x.com/Lotboapp
- https://www.facebook.com/lotboapp
- https://www.instagram.com/lotboapp/

## Déploiement
branche → PR → fusion sur main (seulement quand le fondateur dit « fusionne »)
(Cloudflare Workers Builds déploie automatiquement depuis main : `npx wrangler deploy`)
Secrets (Stripe, Supabase, Brevo…) : type « Secret » dans le tableau de bord Cloudflare
vercel.json n'est plus lu (redirections dans _redirects)
