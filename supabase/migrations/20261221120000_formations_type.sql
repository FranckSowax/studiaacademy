-- ============================================================
-- Studia Academy — catégorie de chaque formation
--
-- formations.type_formation (enum formation_type), dans l'ordre d'affichage :
--   atelier_masterclass    Ateliers & Masterclass
--   formation_courte       Formations courtes        (valeur par défaut)
--   formation_certifiante  Formations certifiantes
--   formation_partenaire   Formations partenaires
--   formation_metier       Formations métier
--   formation_entreprise   Formations entreprise
--
-- La colonne texte `categorie` ne change pas : elle reste la thématique.
--
-- Valeur initiale des formations existantes (uniquement au premier passage) :
--   rattachée à un secteur (secteur_slug)  → formation_metier
--   categorie « Entreprise »               → formation_entreprise
--   toutes les autres                      → formation_courte
--
-- Idempotent. Rien n'est supprimé.
-- ============================================================

do $$
begin
  if not exists (select 1 from pg_type where typname = 'formation_type' and typnamespace = 'public'::regnamespace) then
    create type public.formation_type as enum (
      'atelier_masterclass',
      'formation_courte',
      'formation_certifiante',
      'formation_partenaire',
      'formation_metier',
      'formation_entreprise'
    );
  end if;
end;
$$;

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'formations' and column_name = 'type_formation'
  ) then
    alter table public.formations
      add column type_formation public.formation_type not null default 'formation_courte';

    -- WHY: seulement quand la colonne vient d'être créée, pour ne jamais écraser
    -- un choix fait ensuite dans l'admin si la migration est rejouée.
    update public.formations set type_formation = 'formation_metier'
      where secteur_slug is not null;
    update public.formations set type_formation = 'formation_entreprise'
      where secteur_slug is null and lower(trim(coalesce(categorie, ''))) = 'entreprise';
  end if;
end;
$$;

create index if not exists formations_type_formation_idx
  on public.formations (type_formation)
  where is_published;

comment on column public.formations.type_formation is
  'Catégorie affichée (badge, lignes de l''accueil et du catalogue en ligne). La thématique reste dans categorie.';
