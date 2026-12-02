DROP POLICY IF EXISTS book_identidade_logo_consultoria_publico ON storage.objects;

CREATE POLICY book_identidade_logo_consultoria_logados ON storage.objects
FOR SELECT TO authenticated
USING (
  bucket_id = 'book-identidade'
  AND name = 'consultoria/logo'
  AND (SELECT auth.uid()) IS NOT NULL
  AND public.usuario_ativo()
);