-- Public picture links still work because the avatars bucket stays public.
-- Listing objects in the bucket is limited to the signed-in owner's folder.
DROP POLICY IF EXISTS "Avatar images are publicly readable" ON storage.objects;

DROP POLICY IF EXISTS "Users can list their own avatars" ON storage.objects;
CREATE POLICY "Users can list their own avatars"
ON storage.objects
FOR SELECT
TO authenticated
USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
);
