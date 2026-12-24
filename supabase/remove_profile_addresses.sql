-- Remove street addresses from profiles and block new ones.
-- Run this in the Supabase SQL Editor. It is not a migration file.
-- The site keeps the street address in the browser only.

-- 1. Check for addresses already stored in the database.
-- Run these SELECT queries first to see what is there.
--
-- How many profiles have an address:
--   SELECT count(*) AS profiles_with_address
--   FROM public.profiles
--   WHERE address IS NOT NULL AND pg_catalog.btrim(address) <> '';
--
-- Which profiles have an address (for review or a record of the cleanup):
--   SELECT id, address
--   FROM public.profiles
--   WHERE address IS NOT NULL AND pg_catalog.btrim(address) <> ''
--   ORDER BY id;

-- 2. Remove stored addresses. Keep the rest of each profile.
UPDATE public.profiles
SET address = NULL
WHERE address IS NOT NULL;

-- 3. Block signed-in and anonymous users from writing the address column.
REVOKE INSERT (address), UPDATE (address)
    ON TABLE public.profiles FROM PUBLIC, anon, authenticated;
