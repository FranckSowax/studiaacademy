/**
 * Lit le corps d'une requête sans jamais garder plus de `maxOctets` en mémoire.
 * WHY: `request.text()` charge tout le corps avant de pouvoir le mesurer, et mesure des
 * caractères ; ici le refus tombe dès l'en-tête `Content-Length`, sinon au premier morceau
 * qui fait dépasser la borne, comptée en octets. L'en-tête n'est jamais cru pour accepter.
 *
 * @example
 * const lu = await lireCorpsBorne(request, 30_000)
 * if (!lu.ok) return refus(413, 'Réponse trop volumineuse.')
 */
export async function lireCorpsBorne(request: Request, maxOctets: number): Promise<{ ok: true; texte: string } | { ok: false }> {
  const annonce = Number(request.headers.get('content-length'))
  if (Number.isFinite(annonce) && annonce > maxOctets) return { ok: false }
  if (!request.body) return { ok: true, texte: '' }

  const lecteur = request.body.getReader()
  const decodeur = new TextDecoder()
  let texte = ''
  let octets = 0
  for (;;) {
    const { done, value } = await lecteur.read()
    if (done) break
    octets += value.byteLength
    if (octets > maxOctets) {
      await lecteur.cancel().catch(() => {})
      return { ok: false }
    }
    texte += decodeur.decode(value, { stream: true })
  }
  return { ok: true, texte: texte + decodeur.decode() }
}
