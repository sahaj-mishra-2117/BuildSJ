-- Remove stored street addresses from profiles and block new address writes.
-- The site keeps the street address in the browser only.

-- Clear the stored address values. Profiles and all other data stay in place.
UPDATE public.profiles
SET address = NULL
WHERE address IS NOT NULL;

-- Block signed-in and anonymous users from inserting or updating the address column.
REVOKE INSERT (address), UPDATE (address)
    ON TABLE public.profiles FROM PUBLIC, anon, authenticated;

-- Keep profile saves working: signed-in users still need the columns used by
-- the address save flow to store neighborhood and hazard zone.
GRANT INSERT (id, email, neighborhood, fire_zone)
    ON TABLE public.profiles TO authenticated;
GRANT UPDATE (neighborhood, fire_zone)
    ON TABLE public.profiles TO authenticated;
