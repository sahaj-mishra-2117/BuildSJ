ALTER TABLE public.profiles
    ALTER COLUMN checked_in SET DEFAULT false,
    ALTER COLUMN progress_percentage SET DEFAULT 0,
    ALTER COLUMN tasks_completed SET DEFAULT 0;

-- Completion is writable only through the validated checklist RPC.
REVOKE INSERT, UPDATE ON TABLE public.profiles FROM PUBLIC, anon, authenticated;
REVOKE INSERT (checked_in, progress_percentage, tasks_completed, checklist_answers)
    ON TABLE public.profiles FROM PUBLIC, anon, authenticated;
REVOKE UPDATE (checked_in, progress_percentage, tasks_completed, checklist_answers)
    ON TABLE public.profiles FROM PUBLIC, anon, authenticated;

GRANT INSERT (id, email, address, neighborhood, fire_zone)
    ON TABLE public.profiles TO authenticated;
GRANT UPDATE (address, neighborhood, fire_zone)
    ON TABLE public.profiles TO authenticated;

CREATE OR REPLACE FUNCTION public.set_checklist_answer(
    p_item_id text,
    p_checked boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_user_id uuid := auth.uid();
    v_answers jsonb;
    v_default_answers jsonb;
    v_completed integer;
    v_item_ids text[] := ARRAY[
        'check_item1', 'check_item2', 'check_item3', 'check_item4',
        'check_item5', 'check_item6', 'check_item7', 'check_item8',
        'check_item10', 'check_item13', 'check_item14', 'check_item15',
        'check_item16', 'check_item17', 'check_item33', 'check_item34',
        'check_item35', 'check_item36', 'check_item37', 'check_item38',
        'check_item39', 'check_item40', 'check_item41', 'check_item42'
    ]::text[];
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication is required.';
    END IF;

    IF p_item_id IS NULL
       OR NOT (p_item_id = ANY (v_item_ids))
       OR p_checked IS NULL THEN
        RAISE EXCEPTION 'Invalid checklist answer.';
    END IF;

    SELECT pg_catalog.jsonb_object_agg(item.item_id, false)
    INTO v_default_answers
    FROM pg_catalog.unnest(v_item_ids) AS item(item_id);

    INSERT INTO public.profiles AS current_profile (
        id,
        email,
        checked_in,
        progress_percentage,
        tasks_completed,
        checklist_answers
    )
    VALUES (
        v_user_id,
        auth.jwt() ->> 'email',
        false,
        0,
        0,
        v_default_answers || pg_catalog.jsonb_build_object(p_item_id, p_checked)
    )
    ON CONFLICT (id) DO UPDATE
    SET checklist_answers =
        v_default_answers
        || COALESCE(current_profile.checklist_answers, '{}'::jsonb)
        || pg_catalog.jsonb_build_object(p_item_id, p_checked)
    RETURNING current_profile.checklist_answers INTO v_answers;

    SELECT pg_catalog.count(*)::integer
    INTO v_completed
    FROM pg_catalog.unnest(v_item_ids) AS item(item_id)
    WHERE v_answers -> item.item_id = 'true'::jsonb;

    UPDATE public.profiles
    SET tasks_completed = v_completed,
        progress_percentage = pg_catalog.round(
            v_completed * 100.0 / pg_catalog.cardinality(v_item_ids)
        ),
        checked_in = (v_completed = pg_catalog.cardinality(v_item_ids))
    WHERE id = v_user_id;

    RETURN v_answers;
END;
$function$;

REVOKE ALL ON FUNCTION public.set_checklist_answer(text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_checklist_answer(text, boolean) TO authenticated;

WITH checklist_items(item_id) AS (
    VALUES
        ('check_item1'), ('check_item2'), ('check_item3'), ('check_item4'),
        ('check_item5'), ('check_item6'), ('check_item7'), ('check_item8'),
        ('check_item10'), ('check_item13'), ('check_item14'), ('check_item15'),
        ('check_item16'), ('check_item17'), ('check_item33'), ('check_item34'),
        ('check_item35'), ('check_item36'), ('check_item37'), ('check_item38'),
        ('check_item39'), ('check_item40'), ('check_item41'), ('check_item42')
),
completion AS (
    SELECT
        profile.id,
        pg_catalog.bool_and(
            COALESCE(profile.checklist_answers -> item.item_id = 'true'::jsonb, false)
        ) AS is_complete
    FROM public.profiles AS profile
    CROSS JOIN checklist_items AS item
    GROUP BY profile.id
)
UPDATE public.profiles AS profile
SET checked_in = completion.is_complete,
    tasks_completed = CASE
        WHEN completion.is_complete THEN 24
        ELSE profile.tasks_completed
    END,
    progress_percentage = CASE
        WHEN completion.is_complete THEN 100
        ELSE profile.progress_percentage
    END
FROM completion
WHERE profile.id = completion.id
  AND (
      profile.checked_in IS DISTINCT FROM completion.is_complete
      OR (
          completion.is_complete
          AND (
              profile.tasks_completed IS DISTINCT FROM 24
              OR profile.progress_percentage IS DISTINCT FROM 100
          )
      )
  );

REVOKE ALL ON FUNCTION public.get_neighborhood_checklist_counts() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_neighborhood_completed_checklist_counts()
RETURNS TABLE (neighborhood text, completed bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
    SELECT p.neighborhood::text, pg_catalog.count(DISTINCT p.id)
    FROM public.profiles AS p
    WHERE p.neighborhood IS NOT NULL
      AND pg_catalog.btrim(p.neighborhood) <> ''
      AND p.checked_in IS TRUE
    GROUP BY p.neighborhood
    HAVING pg_catalog.count(DISTINCT p.id) >= 1
    ORDER BY p.neighborhood;
$function$;

REVOKE ALL ON FUNCTION public.get_neighborhood_completed_checklist_counts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_neighborhood_completed_checklist_counts() TO anon, authenticated;
