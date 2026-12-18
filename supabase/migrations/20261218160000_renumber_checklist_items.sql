WITH item_id_map(old_item_id, new_item_id) AS (
    VALUES
        ('check_item1', 'check_item1'),
        ('check_item2', 'check_item2'),
        ('check_item3', 'check_item3'),
        ('check_item15', 'check_item4'),
        ('check_item4', 'check_item5'),
        ('check_item8', 'check_item6'),
        ('check_item14', 'check_item7'),
        ('check_item6', 'check_item8'),
        ('check_item7', 'check_item9'),
        ('check_item5', 'check_item10'),
        ('check_item13', 'check_item11'),
        ('check_item10', 'check_item12'),
        ('check_item17', 'check_item13'),
        ('check_item33', 'check_item14'),
        ('check_item34', 'check_item15'),
        ('check_item35', 'check_item16'),
        ('check_item36', 'check_item17'),
        ('check_item37', 'check_item18'),
        ('check_item38', 'check_item19'),
        ('check_item39', 'check_item20'),
        ('check_item40', 'check_item21'),
        ('check_item41', 'check_item22'),
        ('check_item42', 'check_item23')
),
default_answers AS (
    SELECT pg_catalog.jsonb_object_agg(
        'check_item' || item_number,
        false
    ) AS answers
    FROM pg_catalog.generate_series(1, 23) AS numbers(item_number)
),
mapped_answers AS (
    SELECT
        profile.id,
        COALESCE(
            pg_catalog.jsonb_object_agg(
                item_id_map.new_item_id,
                CASE
                    WHEN pg_catalog.jsonb_typeof(profile.checklist_answers) = 'object'
                        THEN profile.checklist_answers -> item_id_map.old_item_id
                    ELSE NULL
                END
            ) FILTER (
                WHERE pg_catalog.jsonb_typeof(profile.checklist_answers) = 'object'
                  AND profile.checklist_answers ? item_id_map.old_item_id
            ),
            '{}'::jsonb
        ) AS answers
    FROM public.profiles AS profile
    CROSS JOIN item_id_map
    GROUP BY profile.id
),
renumbered_answers AS (
    SELECT
        mapped_answers.id,
        default_answers.answers || mapped_answers.answers AS answers
    FROM mapped_answers
    CROSS JOIN default_answers
),
completion AS (
    SELECT
        renumbered_answers.id,
        renumbered_answers.answers,
        (
            SELECT pg_catalog.count(*)::integer
            FROM pg_catalog.generate_series(1, 23) AS numbers(item_number)
            WHERE renumbered_answers.answers -> ('check_item' || item_number) = 'true'::jsonb
        ) AS answered_count
    FROM renumbered_answers
)
UPDATE public.profiles AS profile
SET checklist_answers = completion.answers,
    tasks_completed = CASE
        WHEN GREATEST(0, COALESCE(profile.tasks_completed, 0)) > completion.answered_count
            THEN LEAST(23, GREATEST(0, COALESCE(profile.tasks_completed, 0)))
        ELSE completion.answered_count
    END,
    progress_percentage = pg_catalog.round(
        CASE
            WHEN GREATEST(0, COALESCE(profile.tasks_completed, 0)) > completion.answered_count
                THEN LEAST(23, GREATEST(0, COALESCE(profile.tasks_completed, 0)))
            ELSE completion.answered_count
        END * 100.0 / 23
    ),
    checked_in = (completion.answered_count = 23)
FROM completion
WHERE profile.id = completion.id;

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
        'check_item9', 'check_item10', 'check_item11', 'check_item12',
        'check_item13', 'check_item14', 'check_item15', 'check_item16',
        'check_item17', 'check_item18', 'check_item19', 'check_item20',
        'check_item21', 'check_item22', 'check_item23'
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
