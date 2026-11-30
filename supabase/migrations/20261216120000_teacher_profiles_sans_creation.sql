-- ============================================
-- teacher_profiles : plus de création depuis le navigateur
-- ============================================
-- Les politiques historiques sont de type FOR ALL (USING / WITH CHECK
-- auth.uid() = user_id) : tout compte connecté pouvait insérer sa propre
-- ligne depuis le navigateur et devenir « ancien professeur », donc contourner
-- la fermeture du mode professeur en libre-service.
--
-- On les remplace par trois politiques propriétaire (lecture, mise à jour,
-- suppression) et AUCUNE politique d'insertion : seule la clé service_role
-- (qui ignore la RLS) peut désormais créer une ligne.
--
-- Deux migrations historiques définissaient chacune une politique FOR ALL
-- sous un nom différent ; les deux sont supprimées.
-- Idempotent : peut être rejouée sans erreur.

DROP POLICY IF EXISTS "Teachers own profile" ON public.teacher_profiles;
DROP POLICY IF EXISTS "Teachers manage own profile" ON public.teacher_profiles;

DROP POLICY IF EXISTS "Teachers select own profile" ON public.teacher_profiles;
CREATE POLICY "Teachers select own profile" ON public.teacher_profiles
    FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Teachers update own profile" ON public.teacher_profiles;
CREATE POLICY "Teachers update own profile" ON public.teacher_profiles
    FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Teachers delete own profile" ON public.teacher_profiles;
CREATE POLICY "Teachers delete own profile" ON public.teacher_profiles
    FOR DELETE USING (auth.uid() = user_id);
