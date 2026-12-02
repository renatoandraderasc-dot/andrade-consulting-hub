CREATE POLICY "book_identidade_logo_consultoria_publico" ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'book-identidade' AND name = 'consultoria/logo');

CREATE POLICY "book_identidade_logo_loja_leitura" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'book-identidade'
    AND CASE WHEN name ~ '^lojas/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/logo$'
      THEN public.tem_acesso_loja(split_part(name, '/', 2)::uuid) ELSE false END
  );

CREATE POLICY "book_identidade_admin_le" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'book-identidade' AND public.has_role(auth.uid(), 'admin'));
CREATE POLICY "book_identidade_admin_insere" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'book-identidade' AND public.has_role(auth.uid(), 'admin')
    AND name ~ '^(consultoria|lojas/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/logo$');
CREATE POLICY "book_identidade_admin_altera" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'book-identidade' AND public.has_role(auth.uid(), 'admin'))
  WITH CHECK (bucket_id = 'book-identidade' AND public.has_role(auth.uid(), 'admin')
    AND name ~ '^(consultoria|lojas/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/logo$');
CREATE POLICY "book_identidade_admin_apaga" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'book-identidade' AND public.has_role(auth.uid(), 'admin'));