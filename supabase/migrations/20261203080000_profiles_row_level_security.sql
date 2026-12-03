ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS profiles_select_own_row ON public.profiles;
CREATE POLICY profiles_select_own_row
ON public.profiles
AS PERMISSIVE
FOR SELECT
TO authenticated
USING (id = (SELECT auth.uid()));

DROP POLICY IF EXISTS profiles_insert_own_row ON public.profiles;
CREATE POLICY profiles_insert_own_row
ON public.profiles
AS PERMISSIVE
FOR INSERT
TO authenticated
WITH CHECK (id = (SELECT auth.uid()));

DROP POLICY IF EXISTS profiles_update_own_row ON public.profiles;
CREATE POLICY profiles_update_own_row
ON public.profiles
AS PERMISSIVE
FOR UPDATE
TO authenticated
USING (id = (SELECT auth.uid()))
WITH CHECK (id = (SELECT auth.uid()));

DROP POLICY IF EXISTS profiles_select_owner_guard ON public.profiles;
CREATE POLICY profiles_select_owner_guard
ON public.profiles
AS RESTRICTIVE
FOR SELECT
TO anon, authenticated
USING ((SELECT auth.uid()) IS NOT NULL AND id = (SELECT auth.uid()));

DROP POLICY IF EXISTS profiles_insert_owner_guard ON public.profiles;
CREATE POLICY profiles_insert_owner_guard
ON public.profiles
AS RESTRICTIVE
FOR INSERT
TO anon, authenticated
WITH CHECK ((SELECT auth.uid()) IS NOT NULL AND id = (SELECT auth.uid()));

DROP POLICY IF EXISTS profiles_update_owner_guard ON public.profiles;
CREATE POLICY profiles_update_owner_guard
ON public.profiles
AS RESTRICTIVE
FOR UPDATE
TO anon, authenticated
USING ((SELECT auth.uid()) IS NOT NULL AND id = (SELECT auth.uid()))
WITH CHECK ((SELECT auth.uid()) IS NOT NULL AND id = (SELECT auth.uid()));
