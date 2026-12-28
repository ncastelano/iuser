-- Desfaz a 20261230000220: tira image/avif das listas do Flash.
update storage.buckets
   set allowed_mime_types = array_remove(allowed_mime_types, 'image/avif')
 where id = 'flash-media';

update public.upload_kinds
   set mime_types = array_remove(mime_types, 'image/avif')
 where kind = 'flash_media';
