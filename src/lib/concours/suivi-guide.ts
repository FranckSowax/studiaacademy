// ============================================
// Guide d'inscription personnalisé — document HTML autonome
// ============================================
// Un seul fichier, sans script ni ressource externe : il s'ouvre hors connexion
// et s'imprime. Tout texte venu de la base est échappé.

import { dateLongue } from './regles'
import { LIBELLES_PIECE } from './suivi-regles'
import type { Dossier } from './suivi'

const e = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
const liste = (balise: 'ol' | 'ul', lignes: string[]) => `<${balise}>${lignes.map((l) => `<li>${e(l)}</li>`).join('')}</${balise}>`

/**
 * Guide pas à pas du candidat : dates, pièces, étapes, pièges, lien officiel.
 *
 * @example
 * new Response(guideHtml(dossier, lien), { headers: { 'Content-Type': 'text/html; charset=utf-8' } })
 */
export function guideHtml(d: Pick<Dossier, 'nom' | 'pieces' | 'concours'>, lienDossier: string): string {
  const c = d.concours
  const dates = [
    c.date_ouverture && `Ouverture des inscriptions : ${dateLongue(c.date_ouverture)}`,
    c.date_limite && `Date limite d’inscription : ${dateLongue(c.date_limite)}`,
    c.date_epreuve && `Épreuve : ${dateLongue(c.date_epreuve)}`,
    c.date_resultats && `Résultats : ${dateLongue(c.date_resultats)}`,
    c.dates_note,
  ].filter((v): v is string => !!v)
  const pieces = d.pieces.filter((p) => p.statut !== 'sans_objet')
  const url = c.url_officielle && /^https?:\/\//i.test(c.url_officielle) ? c.url_officielle : null
  const etapes = c.etapes.length ? c.etapes : ['Ouvrez le site officiel du concours et créez votre compte.', 'Remplissez le formulaire et joignez vos pièces.', 'Validez, puis gardez le reçu ou le numéro de dossier.']

  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="referrer" content="no-referrer">
<title>Guide d’inscription : ${e(c.intitule)}</title>
<style>
body{font:17px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1f2937;background:#fbf8f3;margin:0}
main{max-width:44rem;margin:0 auto;padding:2rem 1.25rem 4rem}
h1{font-size:1.7rem;line-height:1.2;margin:.2rem 0 1rem}
h2{font-size:1.2rem;margin:2.2rem 0 .6rem}
ol,ul{padding-left:1.4rem;margin:0}li{margin:.5rem 0}
ol li::marker{font-weight:700;color:#a84d16}
.pieces{list-style:none;padding:0}.pieces li{border-top:1px solid #e5dccd;padding:.55rem 0;margin:0;display:flex;gap:1rem;justify-content:space-between}
.pieces span{color:#6b7280;font-size:.9rem;white-space:nowrap}
.bouton{display:inline-block;background:#a84d16;color:#fff;font-weight:600;padding:.75rem 1.2rem;border-radius:.75rem;text-decoration:none;margin-top:1rem}
.note{background:#fff;border:1px solid #f0ebe3;border-radius:1rem;padding:1rem 1.2rem;margin-top:2rem}
a{color:#a84d16}
@media print{body{background:#fff}.bouton{color:#000;background:none;padding:0}}
</style>
</head>
<body><main>
<p>Guide préparé pour ${e(d.nom)}</p>
<h1>S’inscrire : ${e(c.intitule)}</h1>
<p>${e(c.organisme)}</p>
${dates.length ? `<h2>Les dates</h2>${liste('ul', dates)}` : ''}
${pieces.length ? `<h2>À avoir sous la main</h2><ul class="pieces">${pieces.map((p) => `<li>${e(p.intitule)}<span>${LIBELLES_PIECE[p.statut]}</span></li>`).join('')}</ul>` : ''}
${c.frais ? `<h2>Frais du concours</h2><p>${e(c.frais)}</p>` : ''}
<h2>Les étapes</h2>${liste('ol', etapes)}
${url ? `<a class="bouton" href="${e(url)}" rel="noopener noreferrer">Ouvrir le site officiel</a><p>${e(url)}</p>` : ''}
${c.pieges.length ? `<h2>Les erreurs à éviter</h2>${liste('ul', c.pieges)}` : ''}
<div class="note"><strong>Votre compte vous appartient.</strong> Choisissez vous-même votre mot de passe et ne le donnez à personne, pas même à nous. Une fois inscrit(e), indiquez-le sur <a href="${e(lienDossier)}">votre dossier Studia Academy</a>. Vérifiez toujours les dates sur le site officiel.</div>
</main></body></html>`
}
