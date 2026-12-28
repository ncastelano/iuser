-- Flash aceita fotos AVIF (além de JPEG, PNG, WebP e GIF).
-- Antes o app recusava o arquivo (validação) e o bucket flash-media também não aceitava image/avif.
-- Só amplia as listas: nada que já existe muda. Rollback: supabase/rollbacks/flash_avif_rollback.sql

update storage.buckets
   set allowed_mime_types = array_append(allowed_mime_types, 'image/avif')
 where id = 'flash-media'
   and allowed_mime_types is not null
   and not ('image/avif' = any (allowed_mime_types));

update public.upload_kinds
   set mime_types = array_append(mime_types, 'image/avif')
 where kind = 'flash_media'
   and not ('image/avif' = any (mime_types));
