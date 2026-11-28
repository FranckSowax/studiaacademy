-- ============================================================
-- Studia Academy — « PC Express » devient « Clavier Express »
--
-- Renomme la formation existante, repérée par son code Studia Live
-- (live_code = 'pc-express'), sans la recréer :
--   titre       -> « Clavier Express »
--   sous-titre  -> « Les raccourcis essentiels »
--   description, objectifs, prérequis : seul le nom (et l'ancien
--   slogan) est remplacé là où il apparaît, le reste du texte est gardé.
--
-- Ne change PAS : live_code, slug, id, image de couverture, prix,
-- publication, inscriptions, points, progressions (aucune ligne
-- supprimée, créée ni dupliquée).
--
-- Rejouable sans risque : une seconde exécution ne modifie plus rien.
-- ============================================================

do $$
declare
  ancien_nom    constant text := 'pc([[:space:]]| )+express';
  ancien_slogan constant text := 'des raccourcis pour raccourcir votre temps';
  nb            integer;
  col           record;
  expr          text;
begin
  select count(*) into nb from public.formations where live_code = 'pc-express';
  if nb = 0 then
    raise notice 'Aucune formation avec live_code = pc-express : rien à renommer.';
    return;
  end if;
  if nb > 1 then
    raise exception 'Plusieurs formations portent live_code = pc-express (%) : renommage annulé.', nb;
  end if;

  -- Titre, sous-titre et description.
  update public.formations
     set titre       = 'Clavier Express',
         sous_titre  = 'Les raccourcis essentiels',
         description = regexp_replace(
                         regexp_replace(description, ancien_nom, 'Clavier Express', 'gi'),
                         ancien_slogan, 'Les raccourcis essentiels', 'gi')
   where live_code = 'pc-express'
     and (titre is distinct from 'Clavier Express'
          or sous_titre is distinct from 'Les raccourcis essentiels'
          or description ~* ancien_nom
          or description ~* ancien_slogan);

  -- Objectifs et prérequis : listes de textes (text[] ou jsonb selon
  -- l'installation). Chaque élément garde sa place et son texte.
  for col in
    select column_name, data_type
      from information_schema.columns
     where table_schema = 'public'
       and table_name = 'formations'
       and column_name in ('objectifs', 'prerequis')
  loop
    if col.data_type = 'ARRAY' then
      expr := format(
        'array(select regexp_replace(regexp_replace(x, %L, %L, %L), %L, %L, %L)
                 from unnest(%I) with ordinality as t(x, ordre) order by ordre)',
        ancien_nom, 'Clavier Express', 'gi', ancien_slogan, 'Les raccourcis essentiels', 'gi', col.column_name);
    elsif col.data_type in ('jsonb', 'json') then
      expr := format(
        'regexp_replace(regexp_replace(%I::text, %L, %L, %L), %L, %L, %L)::%s',
        col.column_name, ancien_nom, 'Clavier Express', 'gi', ancien_slogan, 'Les raccourcis essentiels', 'gi',
        col.data_type);
    else
      expr := format(
        'regexp_replace(regexp_replace(%I, %L, %L, %L), %L, %L, %L)',
        col.column_name, ancien_nom, 'Clavier Express', 'gi', ancien_slogan, 'Les raccourcis essentiels', 'gi');
    end if;

    execute format(
      'update public.formations set %I = %s
        where live_code = %L and %I is not null
          and (%I::text ~* %L or %I::text ~* %L)',
      col.column_name, expr, 'pc-express', col.column_name,
      col.column_name, ancien_nom, col.column_name, ancien_slogan);
  end loop;

  -- Nom affiché à l'élève dans « Mes formations sur Studia Live » : il est
  -- recopié depuis Studia Live à chaque envoi de progression. On corrige
  -- les lignes déjà reçues ; points, niveau et exercices ne sont pas touchés.
  update public.live_progressions
     set formation_label = regexp_replace(formation_label, ancien_nom, 'Clavier Express', 'gi')
   where formation_code = 'pc-express'
     and formation_label ~* ancien_nom;
end $$;
