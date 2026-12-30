-- Profile integrity checks and neighborhood totals.
--
-- Run this SELECT first to find existing rows that would fail the new CHECK
-- constraints. This migration does not delete or change existing data.
/*
SELECT id, neighborhood, fire_zone
FROM public.profiles
WHERE (
        neighborhood IS NOT NULL
        AND neighborhood NOT IN (
            'Coyote Creek', 'Umbarger', 'Communications Hill', 'Santa Teresa', 'Silver Leaf', 'Metcalf', 'Valley Medical', 'Valley Christian', 'Roundtable', 'Los Paseos NA', 'Davis and Roeder', 'Magic Sands Mobile Homes', 'The Villages', 'Oak Grove', 'Skyway and Monterey', 'Dahl', 'Dentwood', 'Rancho Santa Teresa Mobile Homes', 'Edenvale', 'Hayes', 'Village Oaks', 'Palmia Park', 'Belwood-Belgatos', 'Steinbeck and Allen', 'Blossom Valley', 'Oakridge Palmia NA', 'Noddin', 'Los Paseos', 'Seven Trees and Lairon', 'Rosenbaum', 'Avenida España', 'Shady Oaks and Basking Ridge', 'California Grove', 'Park View', 'Santa Teresa Bernal NA', 'Rancho Santa Teresa NA', 'The Plant', 'Narvaez', 'Alta Vista', 'Santa Teresa Hills', 'Los Arboles', 'Parma', 'Canoas Garden and Almaden', 'Ariel View NA', 'La Colina', 'Stripe Elementary and Great Oaks', 'Martial Cottle Park', 'Fairground', 'Los Alamitos Creek', 'Mulberry', 'Coyote and Senter', 'Campbell Village Shamrock', 'Gunderson and Vista Park', 'Hamann Park', 'Carson and Meadows', 'Fowler Creek', 'Glider NA', 'Estates', 'Hellyer', 'Comanche Blossom Valley NA', 'Frost and Herman', 'Hammer', 'Guadalupe', 'Playa del Rey NA', 'Noddin and Leigh', 'Chesbro', 'Hidden Glen Santa Teresa NA', 'Spanish Cove', 'Cahalan-Canoas NA', 'Andrew Hill and Sylvandale', 'Playa del Rey', 'Cambrian', 'Mountain Shadows', 'Pinehurst', 'Farm and Rubino Dr', 'San Tomas West', 'Cahalan', 'Woodside of Almaden NA', 'River Glen', 'The Willows', 'Branham/Pearl and Erikson', 'Thousand Oaks', 'Hillview', 'Lincoln and Roy', 'Foxchase and Oakridge', 'West Santa Teresa Foothills', 'Westfield Oakridge', 'Shadowbrook II NA', 'Graystone', 'Greystone Park', 'Santa Teresa Foothills NA', 'Ramblewood/Tuers', 'Almaden Hills Estates', 'Almaden Mockingbird', 'Sunrise Almaden', 'Almaden Lake', 'Windmill Springs', 'Country View Estates', 'Muir', 'Williams', 'Almaden Springs', 'Trinidad', 'Schallenberger', 'Almaden-Williams', 'Crossgates', 'Valley View Reed', 'Guadalupe Oak Grove', 'Willow Glen South', 'California Ridge', 'Silver Crest of Almaden Valley', 'Orchard Creek NA', 'Jeffrey Fontana Park NA', 'Hoffman Via Monte', 'Glenview Serenity', 'Hoffman Via Monte NAC', 'Downtown Lincoln Ave', 'Castillero and Simonds', 'Almaden Country Club', 'Holy Spirit', 'Willow Glen West', 'Croydon-Holland', 'Los Alamitos', 'Greylands', 'Almaden Guadalupe Park', 'Cherry', 'Lincoln Glen', 'Kooser', 'Silver Creek Country Club', 'Almaden Meadows', 'Monroe', 'Redmond', 'Reed', 'Cadillac Winchester', 'Fruitdale and Sherman Oaks', 'Pierce Ranch', 'TJ Martin Park NA', 'Dartmouth', 'Dry Creek', 'Branham', 'Dove Hill', 'South Stokes', 'Oak Canyon NA', 'Almaden Winery', 'Almaden Winery NA', 'Montevideo Improvement Association', 'Brookfield-Campagna', 'Kirk', 'Willowmont', 'Cinnabar', 'Briarwood', 'Lone Hill', 'Sartortte and Rose', 'Willow Vale', 'Steindorf-Doerr', 'Bagby', 'Oster', 'Southwest', 'Carden', 'Villages', 'Union', 'Cambrian Park', 'Houge Parker', 'Good Samaritan', 'Los Gatos Memorial', 'Farnham', 'Cadwallader', 'San Tomas Aquino Park', 'Silver Creek High School', 'Carlton', 'Meadowlands', 'Stonegate', 'The Woods', 'Santa Teresa West', 'Sakamota', 'Calero and Oak Ridge', 'Camino Verde Estates', 'Glider', 'Santa Teresa Country Club', 'Quicksilver', 'McKean'
        )
    )
    OR (
        fire_zone IS NOT NULL
        AND fire_zone NOT IN ('Non-Hazard', 'Moderate', 'High', 'Very High')
    );
*/

-- Allowed neighborhood names come from the neighborhood table in
-- docs/addresses.json (the values the address lookup can return).
ALTER TABLE public.profiles
    DROP CONSTRAINT IF EXISTS profiles_neighborhood_allowed;
ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_neighborhood_allowed
    CHECK (
        neighborhood IS NULL OR neighborhood IN (
            'Coyote Creek',
            'Umbarger',
            'Communications Hill',
            'Santa Teresa',
            'Silver Leaf',
            'Metcalf',
            'Valley Medical',
            'Valley Christian',
            'Roundtable',
            'Los Paseos NA',
            'Davis and Roeder',
            'Magic Sands Mobile Homes',
            'The Villages',
            'Oak Grove',
            'Skyway and Monterey',
            'Dahl',
            'Dentwood',
            'Rancho Santa Teresa Mobile Homes',
            'Edenvale',
            'Hayes',
            'Village Oaks',
            'Palmia Park',
            'Belwood-Belgatos',
            'Steinbeck and Allen',
            'Blossom Valley',
            'Oakridge Palmia NA',
            'Noddin',
            'Los Paseos',
            'Seven Trees and Lairon',
            'Rosenbaum',
            'Avenida España',
            'Shady Oaks and Basking Ridge',
            'California Grove',
            'Park View',
            'Santa Teresa Bernal NA',
            'Rancho Santa Teresa NA',
            'The Plant',
            'Narvaez',
            'Alta Vista',
            'Santa Teresa Hills',
            'Los Arboles',
            'Parma',
            'Canoas Garden and Almaden',
            'Ariel View NA',
            'La Colina',
            'Stripe Elementary and Great Oaks',
            'Martial Cottle Park',
            'Fairground',
            'Los Alamitos Creek',
            'Mulberry',
            'Coyote and Senter',
            'Campbell Village Shamrock',
            'Gunderson and Vista Park',
            'Hamann Park',
            'Carson and Meadows',
            'Fowler Creek',
            'Glider NA',
            'Estates',
            'Hellyer',
            'Comanche Blossom Valley NA',
            'Frost and Herman',
            'Hammer',
            'Guadalupe',
            'Playa del Rey NA',
            'Noddin and Leigh',
            'Chesbro',
            'Hidden Glen Santa Teresa NA',
            'Spanish Cove',
            'Cahalan-Canoas NA',
            'Andrew Hill and Sylvandale',
            'Playa del Rey',
            'Cambrian',
            'Mountain Shadows',
            'Pinehurst',
            'Farm and Rubino Dr',
            'San Tomas West',
            'Cahalan',
            'Woodside of Almaden NA',
            'River Glen',
            'The Willows',
            'Branham/Pearl and Erikson',
            'Thousand Oaks',
            'Hillview',
            'Lincoln and Roy',
            'Foxchase and Oakridge',
            'West Santa Teresa Foothills',
            'Westfield Oakridge',
            'Shadowbrook II NA',
            'Graystone',
            'Greystone Park',
            'Santa Teresa Foothills NA',
            'Ramblewood/Tuers',
            'Almaden Hills Estates',
            'Almaden Mockingbird',
            'Sunrise Almaden',
            'Almaden Lake',
            'Windmill Springs',
            'Country View Estates',
            'Muir',
            'Williams',
            'Almaden Springs',
            'Trinidad',
            'Schallenberger',
            'Almaden-Williams',
            'Crossgates',
            'Valley View Reed',
            'Guadalupe Oak Grove',
            'Willow Glen South',
            'California Ridge',
            'Silver Crest of Almaden Valley',
            'Orchard Creek NA',
            'Jeffrey Fontana Park NA',
            'Hoffman Via Monte',
            'Glenview Serenity',
            'Hoffman Via Monte NAC',
            'Downtown Lincoln Ave',
            'Castillero and Simonds',
            'Almaden Country Club',
            'Holy Spirit',
            'Willow Glen West',
            'Croydon-Holland',
            'Los Alamitos',
            'Greylands',
            'Almaden Guadalupe Park',
            'Cherry',
            'Lincoln Glen',
            'Kooser',
            'Silver Creek Country Club',
            'Almaden Meadows',
            'Monroe',
            'Redmond',
            'Reed',
            'Cadillac Winchester',
            'Fruitdale and Sherman Oaks',
            'Pierce Ranch',
            'TJ Martin Park NA',
            'Dartmouth',
            'Dry Creek',
            'Branham',
            'Dove Hill',
            'South Stokes',
            'Oak Canyon NA',
            'Almaden Winery',
            'Almaden Winery NA',
            'Montevideo Improvement Association',
            'Brookfield-Campagna',
            'Kirk',
            'Willowmont',
            'Cinnabar',
            'Briarwood',
            'Lone Hill',
            'Sartortte and Rose',
            'Willow Vale',
            'Steindorf-Doerr',
            'Bagby',
            'Oster',
            'Southwest',
            'Carden',
            'Villages',
            'Union',
            'Cambrian Park',
            'Houge Parker',
            'Good Samaritan',
            'Los Gatos Memorial',
            'Farnham',
            'Cadwallader',
            'San Tomas Aquino Park',
            'Silver Creek High School',
            'Carlton',
            'Meadowlands',
            'Stonegate',
            'The Woods',
            'Santa Teresa West',
            'Sakamota',
            'Calero and Oak Ridge',
            'Camino Verde Estates',
            'Glider',
            'Santa Teresa Country Club',
            'Quicksilver',
            'McKean'
        )
    );

-- Allowed fire zone values come from the fire-zone table in
-- docs/addresses.json and the map/checklist code.
ALTER TABLE public.profiles
    DROP CONSTRAINT IF EXISTS profiles_fire_zone_allowed;
ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_fire_zone_allowed
    CHECK (
        fire_zone IS NULL OR fire_zone IN ('Non-Hazard', 'Moderate', 'High', 'Very High')
    );

-- Signed-in users may only write the email address from their own auth token.
-- Service-role and database triggers (no signed-in user) keep working.
CREATE OR REPLACE FUNCTION public.enforce_profile_email_from_jwt()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    v_jwt_email text := auth.jwt() ->> 'email';
BEGIN
    IF auth.uid() IS NULL THEN
        RETURN NEW;
    END IF;

    -- On update, only check when email is being changed.
    IF TG_OP = 'UPDATE' AND NEW.email IS NOT DISTINCT FROM OLD.email THEN
        RETURN NEW;
    END IF;

    IF pg_catalog.lower(pg_catalog.btrim(COALESCE(NEW.email, '')))
       IS DISTINCT FROM
       pg_catalog.lower(pg_catalog.btrim(COALESCE(v_jwt_email, ''))) THEN
        RAISE EXCEPTION 'Profile email must match the signed-in account email.';
    END IF;

    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS profiles_enforce_email_from_jwt ON public.profiles;
CREATE TRIGGER profiles_enforce_email_from_jwt
BEFORE INSERT OR UPDATE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.enforce_profile_email_from_jwt();

-- Show every neighborhood with at least one completed checklist. There is no
-- 5-account minimum. Only neighborhood names and totals are returned.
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

-- Show the average completion rate for every neighborhood with at least one
-- profile. There is no 5-account minimum. Only names and averages are returned.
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
    HAVING pg_catalog.count(DISTINCT profile_progress.id) >= 1
    ORDER BY profile_progress.neighborhood;
$function$;

REVOKE ALL ON FUNCTION public.get_neighborhood_checklist_completion_rates() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_neighborhood_checklist_completion_rates() TO anon, authenticated;
