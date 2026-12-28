-- ============================================================
-- SOBRAGA — conseils et demandes de l'atelier du 20/11/2026 (session NXUPU9)
--
-- Contenu repris du déroulé de l'atelier (studialive, docs/sobraga).
-- À exécuter APRÈS la migration 20270104120000_formation_suivi.sql, à part :
-- Postgres refuse d'utiliser une nouvelle rubrique dans la transaction qui la crée.
-- Rejouable : crée l'espace s'il manque, SANS le publier, et n'ajoute que les
-- ressources dont le titre est absent. Rien n'est modifié ni supprimé.
-- ============================================================

do $$
declare
  v_session uuid;
  v_espace  uuid;
begin
  select cs.id into v_session
  from public.company_sessions cs
  join public.live_sessions_suivi s on s.live_session_id = cs.live_session_id
  where s.code = 'NXUPU9';
  if v_session is null then
    raise exception 'La session NXUPU9 n''est rattachée à aucune entreprise : rattachez-la d''abord dans l''admin.';
  end if;

  insert into public.formation_espaces (company_session_id, titre)
  select v_session, 'Atelier d''initiation à l''IA'
  on conflict (company_session_id) do nothing;
  select id into v_espace from public.formation_espaces where company_session_id = v_session;

  insert into public.formation_ressources (espace_id, groupe, titre, texte, demandes, ordre)
  select v_espace, c.groupe::public.formation_ressource_groupe, c.titre, c.texte, c.demandes::jsonb, c.ordre
  from (values
  ('conseils', 'Les trois règles à garder', '1. On relit toujours, surtout les chiffres, les dates et les noms : une réponse plausible n''est pas forcément juste.
2. On reste avec le compte SOBRAGA, bouclier vert visible. Dans le doute, on anonymise.
3. C''est vous qui signez : Copilot propose, vous décidez.', '[]', 0),
  ('conseils', 'La recette d''une bonne demande', 'Quoi ? Ce que je veux : un résumé, un compte rendu, une réponse, un tableau.
À partir de quoi ? Je colle le texte ou je dépose le fichier.
Sous quelle forme ? Un tableau, 5 lignes, un e-mail, des puces, un ton.', '[]', 1),
  ('conseils', 'La réponse ne convient pas ? Continuez la conversation', 'Ne recommencez pas : demandez une correction à la suite.', '["Plus court", "En tableau", "Ton plus direct", "Ajoute une colonne échéance"]', 2),
  ('conseils', 'Vérifier avant d''envoyer', 'Contrôlez les chiffres ligne par ligne : chaque quantité, chaque heure, chaque total. Copilot ne connaît pas l''usine : les causes qu''il propose sont des pistes, pas des certitudes.', '[]', 3),
  ('conseils', 'Où retrouver Copilot Chat', 'Sur m365.cloud.microsoft (onglet Copilot), dans l''application Microsoft 365 Copilot sur ordinateur ou téléphone, ou dans Teams. Toujours avec votre compte SOBRAGA. Copilot Chat ne fouille ni vos e-mails ni vos fichiers : c''est vous qui lui donnez la matière.', '[]', 4),
  ('demandes', '10 demandes prêtes à réutiliser', 'Remplacez ce qui est entre crochets. On relit toujours, on reste dans Copilot Chat (bouclier vert), c''est vous qui signez.',
   '["Résume cet e-mail en 3 points et propose une réponse courte et polie : [coller]", "Voici mes notes de réunion : [coller]. Fais un compte rendu avec les décisions, puis un tableau des actions : action, responsable, échéance.", "Rédige une réponse à cet e-mail, ton professionnel, 5 lignes maximum, en disant que [mon message] : [coller]", "À partir de ce fichier [déposer], liste les points qui demandent une action, du plus urgent au moins urgent.", "Voici mon récit d''intervention : [coller ou dicter]. Fais un rapport : équipement, symptôme, cause, actions, pièces, durée d''arrêt, recommandation.", "Voici les chiffres du mois [coller]. Rédige un commentaire de 10 lignes : ce qui va, ce qui ne va pas, les causes probables à vérifier.", "Voici une non-conformité [coller]. Propose une analyse en 5 pourquoi, puis un plan d''action en tableau.", "Voici la liste des arrêts du poste [coller]. Classe les causes par minutes perdues et écris la synthèse de fin de poste.", "Transforme ce texte en check-list à cocher : [coller]", "Relis ce texte, corrige les fautes et rends-le plus clair, sans changer le sens : [coller]"]', 0)
  ) as c (groupe, titre, texte, demandes, ordre)
  where not exists (
    select 1 from public.formation_ressources r where r.espace_id = v_espace and r.titre = c.titre
  );
end $$;
