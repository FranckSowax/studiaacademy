/**
 * Modèle HTML de l'e-mail aux RH, fourni par Franck (25/12/2026). Deux images
 * légères servies par le site : le logo (public/logo-email.png) et la couverture de Clavier Express
 * (public/clavier-express-email.jpg, copie de celle de la formation). Composé par composerEmailRh(), jamais envoyé tel quel.
 */
export const MODELE_EMAIL_RH = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>{{sujet}}</title>
<style>
@media (max-width:620px){
  .px{padding-left:22px!important;padding-right:22px!important}
  .h1{font-size:25px!important}
  .btn,.btn a{display:block!important;text-align:center!important}
}
</style>
</head>
<body style="margin:0;padding:0;background:#fbf8f3;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:#fbf8f3;">Un diagnostic pour vos équipes et 48&nbsp;h d’essai de Clavier Express, sans frais.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#fbf8f3;">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#ffffff;border:1px solid #ece4d8;border-radius:14px;font-family:Poppins,Arial,Helvetica,sans-serif;color:#1f2937;">

<tr><td class="px" style="padding:26px 36px 0;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
    <td style="padding-right:12px;"><img src="https://www.studia.academy/logo-email.png" width="62" height="42" alt="" style="display:block;border:0;"></td>
    <td style="font-size:17px;font-weight:700;color:#101828;">Studia Academy</td>
  </tr></table>
</td></tr>

<tr><td class="px" style="padding:26px 36px 0;">
  <h1 class="h1" style="margin:0;font-size:29px;line-height:1.22;font-weight:700;color:#101828;">Des équipes à l’aise avec l’IA, en commençant par les bases</h1>
</td></tr>

<tr><td class="px" style="padding:20px 36px 0;font-size:16px;line-height:1.6;">
  <p style="margin:0 0 14px;">Bonjour {{contact_nom}},</p>
  <p style="margin:0 0 14px;">{{accroche}}</p>
  <p style="margin:0;">Avant de choisir un outil d’IA, une question compte davantage&nbsp;: que doivent savoir faire vos équipes, et dans quel ordre&nbsp;? Voici comment nous procédons.</p>
</td></tr>

<tr><td class="px" style="padding:22px 36px 0;font-size:16px;line-height:1.6;">
  <p style="margin:0 0 4px;font-weight:700;color:#a84d16;">D’abord les gestes de base</p>
  <p style="margin:0 0 16px;">Copier, coller, passer d’une fenêtre à l’autre, corriger un texte sans lâcher le clavier. Ces gestes reviennent toute la journée. Une personne à l’aise sur son poste apprend ensuite l’IA plus sereinement.</p>
  <p style="margin:0 0 4px;font-weight:700;color:#a84d16;">Ensuite l’IA, sur de vraies tâches</p>
  <p style="margin:0;">Par exemple {{exemples_ia}}. Chacun apprend à formuler une demande claire, à vérifier la réponse et à protéger les données de l’entreprise.</p>
</td></tr>

<tr><td class="px" style="padding:26px 36px 0;">
  <p style="margin:0;font-size:16px;line-height:1.6;">Pour juger par vous-même, nous vous ouvrons deux accès, sans frais ni engagement.</p>
</td></tr>

<tr><td class="px" style="padding:16px 36px 0;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#fff1e7;border-radius:12px;">
  <tr><td style="padding:22px 22px 24px;font-size:15px;line-height:1.6;">
    <p style="margin:0 0 6px;font-size:18px;line-height:1.35;font-weight:700;color:#101828;">Un diagnostic IA préparé pour {{entreprise}}</p>
    <p style="margin:0 0 18px;">Un questionnaire adapté à votre secteur, à transmettre à vos équipes&nbsp;: 8 minutes par personne, sur téléphone, sans créer de compte. À la clôture, vous recevez une synthèse par service&nbsp;: le temps passé par tâche, et celles où l’IA peut en faire gagner. Les réponses individuelles restent confidentielles.</p>
    <table role="presentation" class="btn" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#a84d16" style="border-radius:9px;"><a href="{{lien_diagnostic}}" style="display:inline-block;padding:13px 22px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;">Ouvrir le diagnostic</a></td></tr></table>
  </td></tr></table>
</td></tr>

<tr><td class="px" style="padding:14px 36px 0;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#fbf8f3;border-radius:12px;">
  <tr><td style="font-size:0;line-height:0;"><a href="{{lien_essai}}" style="display:block;text-decoration:none;"><img src="https://www.studia.academy/clavier-express-email.jpg" width="526" alt="Clavier Express, les raccourcis essentiels" style="display:block;width:100%;max-width:526px;height:auto;border:0;border-radius:12px 12px 0 0;font-size:16px;line-height:1.5;color:#101828;"></a></td></tr>
  <tr><td style="padding:22px 22px 24px;font-size:15px;line-height:1.6;">
    <p style="margin:0 0 6px;font-size:18px;line-height:1.35;font-weight:700;color:#101828;">48&nbsp;h d’essai de Clavier Express</p>
    <p style="margin:0 0 18px;">Notre formation aux raccourcis clavier, sur la plateforme Studia Live&nbsp;: des leçons animées courtes, puis des exercices chronométrés avec note et progression. À ouvrir sur un ordinateur. Les 48&nbsp;h ne commencent qu’à votre première connexion.</p>
    <table role="presentation" class="btn" cellpadding="0" cellspacing="0" border="0"><tr><td style="border-radius:9px;border:2px solid #a84d16;"><a href="{{lien_essai}}" style="display:inline-block;padding:11px 20px;font-size:15px;font-weight:700;color:#a84d16;text-decoration:none;">Commencer mon essai</a></td></tr></table>
  </td></tr></table>
</td></tr>

<tr><td class="px" style="padding:26px 36px 0;font-size:16px;line-height:1.6;">
  <p style="margin:0 0 18px;">Souhaitez-vous en parler 15 minutes&nbsp;? Répondez à cet e-mail avec le jour qui vous convient, ou écrivez-nous sur WhatsApp au <a href="https://wa.me/24177670158" style="color:#a84d16;">+241 77 67 01 58</a>.</p>
  <p style="margin:0;">Bien cordialement,<br><strong>Jade</strong>, assistante IA de Studia Academy<br>Un membre de l’équipe, à Libreville, lit vos réponses.</p>
</td></tr>

<tr><td class="px" style="padding:26px 36px 28px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="border-top:1px solid #ece4d8;padding-top:16px;font-size:13px;line-height:1.6;color:#5f6673;">
    Studia Academy, formations IA et numérique, Libreville (Gabon) · <a href="https://www.studia.academy" style="color:#5f6673;">www.studia.academy</a><br>
    {{origine_contact}} <a href="{{lien_desinscription}}" style="color:#5f6673;">Ne plus recevoir nos messages</a>
  </td></tr></table>
</td></tr>

</table>
</td></tr></table>
</body>
</html>`
