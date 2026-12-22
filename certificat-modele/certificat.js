// Page /certificat/[numéro] : vérifie le certificat, l'affiche, le télécharge (PDF ou
// image PNG) et le partage.
// Le fond (fond.pdf, fond.webp, fond-hd.webp pour le PNG) est le certificat sans ses données ; les textes sont
// posés dessus aux positions ci-dessous, les mêmes à l'écran, dans le PDF et dans le PNG.
// Sources du fond : fichiers du projet, certificats-enqueteurs/sources/.
// pdf-lib.js (pdf-lib + fontkit, MIT) n'est chargé qu'au clic sur « PDF ».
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

// Image PNG du certificat, 3508 × 2480 px (A4 à 300 points par pouce).
async function creerPng(c) {
  const fond = new Image()
  fond.src = '/certificat-modele/fond-hd.webp'
  const t = textes(c)
  await Promise.all([
    fond.decode(),
    document.fonts.load("700 40px 'Certificat Nom'", c.nom_complet),
    document.fonts.load("500 16px 'DM Sans'", c.lieu),
    document.fonts.load("400 16px 'DM Sans'", c.id),
  ])
  const toile = document.createElement('canvas')
  toile.width = fond.naturalWidth
  toile.height = fond.naturalHeight
  const x = toile.getContext('2d'), mm = toile.width / L
  x.drawImage(fond, 0, 0)
  for (const [cle, texte] of Object.entries(t)) {
    const p = POS[cle], graisse = p.police === 'nom' ? 700 : p.police === 'moyen' ? 500 : 400
    x.font = `${graisse} 100px ${POLICES[p.police]}`
    const pt = Math.min(p.pt, p.max / (x.measureText(texte).width / 100 * PT))
    x.font = `${graisse} ${pt * PT * mm}px ${POLICES[p.police]}`
    x.fillStyle = p.couleur
    x.fillText(texte, p.x * mm, p.y * mm)
  }
  const q = creerQR(adresse(c.id)), bord = (n) => Math.round(n * QR.c * mm / q.size)
  x.fillStyle = '#1A1410'
  for (let l = 0; l < q.size; l++) {
    for (let k = 0; k < q.size; k++) {
      if (q.get(l, k)) x.fillRect(Math.round(QR.x * mm) + bord(k), Math.round(QR.y * mm) + bord(l), bord(k + 1) - bord(k), bord(l + 1) - bord(l))
    }
  }
  return new Promise((ok, non) => toile.toBlob((b) => (b ? ok(b) : non(new Error('png'))), 'image/png'))
}

function message(texte) { $('msg').textContent = texte }

// Désactive le bouton pendant l'action et affiche `echec` si elle échoue.
async function occuper(bouton, echec, action) {
  const zone = bouton.querySelector('span') || bouton // garde l'icône quand il y en a une
  const libelle = zone.textContent
  bouton.disabled = true
  zone.textContent = 'Préparation… · Preparing…'
  message('')
  try {
    await action()
  } catch (e) {
    console.error('[certificat]', e)
    message(echec)
  }
  bouton.disabled = false
  zone.textContent = libelle
}

function enregistrer(blob, nom) {
  const lien = document.createElement('a')
  lien.href = URL.createObjectURL(blob)
  lien.download = nom
  document.body.append(lien)
  lien.click()
  lien.remove()
  setTimeout(() => URL.revokeObjectURL(lien.href), 60000)
}

function preparerTelechargement(c) {
  const echec = 'Le fichier n’a pas pu être créé. Vérifie ta connexion et réessaie. · The file could not be created. Please try again.'
  $('btnPdf').addEventListener('click', (e) => occuper(e.currentTarget, echec, async () => {
    enregistrer(new Blob([await creerPdf(c)], { type: 'application/pdf' }), `Certificat-${c.id}.pdf`)
  }))
  $('btnPng').addEventListener('click', (e) => occuper(e.currentTarget, echec, async () => {
    enregistrer(await creerPng(c), `Certificat-${c.id}.png`)
  }))
}

function preparerPartage(c) {
  const url = adresse(c.id)
  const texte = 'Mon certificat de contribution à l’enquête terrain LOTBO'
  const liens = {
    lkProfil: ['https://www.linkedin.com/profile/add', {
      startTask: 'CERTIFICATION_NAME', name: 'Certificat de contribution – Enquête terrain LOTBO', organizationName: 'LOTBO',
      issueYear: c.delivre_le.slice(0, 4), issueMonth: String(Number(c.delivre_le.slice(5, 7))), certUrl: url, certId: c.id,
    }],
    lkPost: ['https://www.linkedin.com/sharing/share-offsite/', { url }],
    lkFacebook: ['https://www.facebook.com/sharer/sharer.php', { u: url }],
    lkWhatsapp: ['https://wa.me/', { text: texte + ' : ' + url }],
    lkX: ['https://twitter.com/intent/tweet', { text: texte, url }],
  }
  for (const [id, [base, params]] of Object.entries(liens)) {
    $(id).href = base + '?' + Object.entries(params).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&')
  }

  $('btnCopier').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(url)
      message('Lien copié · Link copied')
    } catch {
      message('Copie ce lien · Copy this link : ' + url)
    }
  })

  // Feuille de partage du téléphone (Instagram, statut WhatsApp…), avec l'image du certificat.
  const essai = new File([''], 'c.png', { type: 'image/png' })
  if (!navigator.canShare || !navigator.canShare({ files: [essai] })) return
  let fichier = null
  $('btnImage').hidden = false
  $('btnImage').addEventListener('click', (e) => occuper(e.currentTarget, 'Le partage n’a pas abouti. Télécharge l’image PNG, puis publie-la. · Sharing failed. Download the PNG image, then post it.', async () => {
    fichier ||= new File([await creerPng(c)], `Certificat-${c.id}.png`, { type: 'image/png' })
    try {
      await navigator.share({ files: [fichier] })
    } catch (err) {
      if (err.name === 'AbortError') return // la personne a fermé la feuille de partage
      // Le navigateur refuse si la préparation a été trop longue après l'appui : un second suffit.
      if (err.name === 'NotAllowedError') return message('Image prête : appuie encore une fois pour la partager. · Image ready: tap again to share it.')
      throw err
    }
  }))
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
  preparerTelechargement(c)
  preparerPartage(c)
  await dessinerApercu(c)
}

$('formulaire').addEventListener('submit', (e) => {
  e.preventDefault()
  const n = $('numero').value.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '')
  if (n) location.href = '/certificat/' + n
})
verifier()
