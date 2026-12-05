-- Boatswain private project asset bucket.
-- Private by design: Storage operations remain denied until project ownership
-- policies are installed alongside the Supabase Auth customer-link migration.
insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'boatswain-project-assets',
  'boatswain-project-assets',
  false,
  15728640,
  array[
    'model/gltf-binary',
    'application/octet-stream',
    'model/gltf+json',
    'application/json'
  ]
)
on conflict (id) do update
set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
