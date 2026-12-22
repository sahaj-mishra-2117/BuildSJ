CREATE OR REPLACE FUNCTION public.get_neighborhood_checklist_completion_rates()
RETURNS TABLE (neighborhood text, completion_rate integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
    WITH profile_progress AS (
        SELECT
            p.neighborhood::text AS neighborhood,
            p.id,
            CASE
                WHEN pg_catalog.jsonb_typeof(p.checklist_answers) = 'object'
                    THEN pg_catalog.round(
                        (
                            SELECT pg_catalog.count(*)::integer
                            FROM pg_catalog.generate_series(1, 19) AS numbers(item_number)
                            WHERE p.checklist_answers ->
                                ('check_item' || item_number) = 'true'::jsonb
                        ) * 100.0 / 19
                    )
                ELSE pg_catalog.round(
                    pg_catalog.least(
                        100,
                        pg_catalog.greatest(0, COALESCE(p.progress_percentage, 0))
                    )
                )
            END::integer AS completion_rate
        FROM public.profiles AS p
        WHERE p.neighborhood IS NOT NULL
          AND pg_catalog.btrim(p.neighborhood) <> ''
    )
    SELECT
        profile_progress.neighborhood,
        pg_catalog.round(pg_catalog.avg(profile_progress.completion_rate))::integer
            AS completion_rate
    FROM profile_progress
    GROUP BY profile_progress.neighborhood
    HAVING pg_catalog.count(DISTINCT profile_progress.id) >= 5
    ORDER BY profile_progress.neighborhood;
$function$;

REVOKE ALL ON FUNCTION public.get_neighborhood_checklist_completion_rates() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_neighborhood_checklist_completion_rates() TO anon, authenticated;

WITH profile_completion AS (
    SELECT
        profile.id,
        (
            SELECT pg_catalog.count(*)::integer
            FROM pg_catalog.generate_series(1, 19) AS numbers(item_number)
            WHERE profile.checklist_answers ->
                ('check_item' || item_number) = 'true'::jsonb
        ) AS answered_count
    FROM public.profiles AS profile
    WHERE pg_catalog.jsonb_typeof(profile.checklist_answers) = 'object'
)
UPDATE public.profiles AS profile
SET tasks_completed = profile_completion.answered_count,
    progress_percentage = pg_catalog.round(profile_completion.answered_count * 100.0 / 19),
    checked_in = (profile_completion.answered_count = 19)
FROM profile_completion
WHERE profile.id = profile_completion.id;
