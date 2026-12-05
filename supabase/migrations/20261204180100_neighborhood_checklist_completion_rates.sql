CREATE OR REPLACE FUNCTION public.get_neighborhood_checklist_completion_rates()
RETURNS TABLE (neighborhood text, completion_rate integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
    SELECT
        p.neighborhood::text,
        pg_catalog.round(
            pg_catalog.avg(COALESCE(p.progress_percentage, 0))
        )::integer
    FROM public.profiles AS p
    WHERE p.neighborhood IS NOT NULL
      AND pg_catalog.btrim(p.neighborhood) <> ''
    GROUP BY p.neighborhood
    HAVING pg_catalog.count(DISTINCT p.id) >= 5
    ORDER BY p.neighborhood;
$function$;

REVOKE ALL ON FUNCTION public.get_neighborhood_checklist_completion_rates() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_neighborhood_checklist_completion_rates() TO anon, authenticated;
