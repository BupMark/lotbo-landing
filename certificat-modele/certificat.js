// Page /certificat/[numéro] : vérifie le certificat, l'affiche et produit le PDF.
// Le fond (fond.pdf, fond.webp) est le certificat sans ses données ; les textes sont
// posés dessus aux positions ci-dessous, les mêmes à l'écran et dans le PDF.
// Sources du fond : fichiers du projet, certificats-enqueteurs/sources/.
// pdf-lib.js (pdf-lib + fontkit, MIT) n'est chargé qu'au clic sur « Télécharger ».
import { creerQR } from './qr.js'

const L = 297, H = 210 // A4 paysage, en mm
const PT = 25.4 / 72   // 1 point en mm
const POS = { // x et ligne de base en mm, taille en points
  nom:     { x: 20,    y: 74.16,  pt: 46, max: 185, couleur: '#C8431A', police: 'nom' },
  lieu:    { x: 20,    y: 136.14, pt: 11.5, max: 87, couleur: '#1A1410', police: 'moyen' },
  periode: { x: 117.5, y: 136.14, pt: 11.5, max: 87, couleur: '#1A1410', police: 'moyen' },
  date:    { x: 117.5, y: 171.98, pt: 11.5, max: 87, couleur: '#1A1410', police: 'moyen' },
  id:      { x: 117.5, y: 184.84, pt: 11.5, max: 87, couleur: '#1A1410', police: 'moyen' },
  id2:     { x: 232,   y: 195.68, pt: 9, max: 55, couleur: '#F7F2E8', police: 'normal' },
}
const QR = { x: 235, y: 136.61, c: 30 }
const POLICES = { nom: "'Certificat Nom', serif", moyen: "'DM Sans', sans-serif", normal: "'DM Sans', sans-serif" }

const $ = (id) => document.getElementById(id)
const date = (iso) => new Date(iso + 'T12:00:00Z')
const format = (langue, options) => new Intl.DateTimeFormat(langue, { timeZone: 'UTC', ...options })

function periodeLisible(debut, fin) {
  const une = (langue) => {
    const mois = format(langue, { month: 'long' }), complet = format(langue, { month: 'long', year: 'numeric' })
    if (debut.slice(0, 7) === fin.slice(0, 7)) return complet.format(date(fin))
    const premier = debut.slice(0, 4) === fin.slice(0, 4) ? mois : complet
    return premier.format(date(debut)) + ' – ' + complet.format(date(fin))
  }
  return une('fr') + ' · ' + une('en-GB')
}
function dateLisible(iso) {
  const o = { day: 'numeric', month: 'long', year: 'numeric' }
  return format('fr', o).format(date(iso)) + ' · ' + format('en-GB', o).format(date(iso))
}
function textes(c) {
  return { nom: c.nom_complet, lieu: c.lieu, periode: periodeLisible(c.periode_debut, c.periode_fin), date: dateLisible(c.delivre_le), id: c.id, id2: c.id }
}
const adresse = (id) => 'https://lotbo.app/certificat/' + id

function etat(fr, en) { $('etat').textContent = fr; $('etatEn').textContent = en }

async function dessinerApercu(c) {
  const cadre = $('cert')
  cadre.replaceChildren()
  await Promise.all([document.fonts.load("700 40px 'Certificat Nom'", c.nom_complet), document.fonts.load("500 16px 'DM Sans'", c.lieu)]).catch(() => {})
  const crayon = document.createElement('canvas').getContext('2d')
  for (const [cle, texte] of Object.entries(textes(c))) {
    const p = POS[cle], s = document.createElement('span')
    const graisse = p.police === 'nom' ? 700 : p.police === 'moyen' ? 500 : 400
    crayon.font = `${graisse} 100px ${POLICES[p.police]}`
    const m = crayon.measureText(texte)
    const pt = Math.min(p.pt, p.max / (m.width / 100 * PT))
    const taille = pt * PT / L * 100
    s.textContent = texte
    s.style.cssText = `left:${p.x / L * 100}cqw;font:${graisse} ${taille}cqw/1 ${POLICES[p.police]};color:${p.couleur}`
    // Ligne de base : milieu de la ligne (hauteur 1) corrigé par les métriques de la police.
    const base = 0.5 + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 200
    s.style.top = `${p.y / L * 100 - base * taille}cqw`
    cadre.append(s)
  }
  const q = creerQR(adresse(c.id))
  let d = ''
  for (let y = 0; y < q.size; y++) for (let x = 0; x < q.size; x++) if (q.get(y, x)) d += `M${x} ${y}h1v1h-1z`
  cadre.insertAdjacentHTML('beforeend', `<svg viewBox="0 0 ${q.size} ${q.size}" shape-rendering="crispEdges" style="left:${QR.x / L * 100}cqw;top:${QR.y / L * 100}cqw;width:${QR.c / L * 100}cqw"><path fill="#1A1410" d="${d}"/></svg>`)
}

async function creerPdf(c) {
  const lire = (nom) => fetch('/certificat-modele/' + nom).then((r) => { if (!r.ok) throw new Error(nom); return r.arrayBuffer() })
  const [{ PDFDocument, rgb, fontkit }, fond, pNom, pMoyen, pNormal] = await Promise.all([
    import('./pdf-lib.js'), lire('fond.pdf'), lire('playfair-display-bold.ttf'), lire('dm-sans-medium.ttf'), lire('dm-sans-regular.ttf'),
  ])
  const couleur = (h) => rgb(...[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255))
  const doc = await PDFDocument.load(fond)
  doc.registerFontkit(fontkit)
  const polices = {
    nom: await doc.embedFont(pNom, { subset: true }),
    moyen: await doc.embedFont(pMoyen, { subset: true }),
    normal: await doc.embedFont(pNormal, { subset: true }),
  }
  const page = doc.getPage(0), haut = page.getHeight()
  for (const [cle, texte] of Object.entries(textes(c))) {
    const p = POS[cle], font = polices[p.police]
    const size = Math.min(p.pt, p.max / PT / font.widthOfTextAtSize(texte, 1))
    page.drawText(texte, { x: p.x / PT, y: haut - p.y / PT, size, font, color: couleur(p.couleur) })
  }
  const q = creerQR(adresse(c.id)), m = QR.c / PT / q.size, encre = couleur('#1A1410')
  for (let y = 0; y < q.size; y++) {
    for (let x = 0; x < q.size; x++) {
      if (!q.get(y, x)) continue
      let n = 1
      while (x + n < q.size && q.get(y, x + n)) n++
      page.drawRectangle({ x: QR.x / PT + x * m, y: haut - QR.y / PT - (y + 1) * m, width: n * m, height: m + 0.05, color: encre })
      x += n
    }
  }
  doc.setTitle('Certificat de contribution LOTBO – ' + c.nom_complet)
  doc.setAuthor('LOTBO')
  doc.setSubject(adresse(c.id))
  return doc.save()
}

async function telecharger(c) {
  const bouton = $('btnPdf'), libelle = bouton.textContent
  bouton.disabled = true
  bouton.textContent = 'Préparation… · Preparing…'
  $('msgPdf').textContent = ''
  try {
    const lien = document.createElement('a')
    lien.href = URL.createObjectURL(new Blob([await creerPdf(c)], { type: 'application/pdf' }))
    lien.download = `Certificat-${c.id}.pdf`
    document.body.append(lien)
    lien.click()
    lien.remove()
    setTimeout(() => URL.revokeObjectURL(lien.href), 60000)
  } catch (e) {
    console.error('[certificat] pdf', e)
    $('msgPdf').textContent = 'Le PDF n’a pas pu être créé. Vérifie ta connexion et réessaie. · The PDF could not be created. Please try again.'
  }
  bouton.disabled = false
  bouton.textContent = libelle
}

async function verifier() {
  const numero = decodeURIComponent(location.pathname.split('/')[2] || '').toUpperCase()
  if (!numero) {
    etat('Vérifier un certificat', 'Verify a certificate')
    $('formulaire').hidden = false
    return
  }
  $('numero').value = numero
  let c
  try {
    const r = await fetch('/api/certificat?id=' + encodeURIComponent(numero))
    if (r.status === 404) {
      etat('Aucun certificat ne porte ce numéro', 'No certificate matches this ID')
      $('formulaire').hidden = false
      return
    }
    if (!r.ok) throw new Error(String(r.status))
    c = await r.json()
  } catch (e) {
    console.error('[certificat]', e)
    etat('La vérification n’a pas abouti, réessaie dans un instant', 'Verification failed, please try again shortly')
    $('formulaire').hidden = false
    return
  }
  if (c.statut !== 'valide') {
    etat('Ce certificat a été annulé', 'This certificate has been revoked')
    $('formulaire').hidden = false
    return
  }
  etat('Certificat authentique', 'This certificate is authentic')
  const t = textes(c)
  $('iNom').textContent = t.nom
  $('iLieu').textContent = t.lieu
  $('iPeriode').textContent = t.periode
  $('iDate').textContent = t.date
  $('iId').textContent = t.id
  $('resultat').hidden = false
  $('btnPdf').addEventListener('click', () => telecharger(c))
  await dessinerApercu(c)
}

$('formulaire').addEventListener('submit', (e) => {
  e.preventDefault()
  const n = $('numero').value.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '')
  if (n) location.href = '/certificat/' + n
})
verifier()
