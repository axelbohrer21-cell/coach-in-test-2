import { createClient } from '@supabase/supabase-js';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');

// Storage admin endpoints require the legacy project service_role JWT.
 // Catch a wrong secret (for example an anon/publishable key or an sb_secret_ key)
 // before making requests; never print the credential itself.
function decodeJwtPayload(token) {
  const parts = token.split('.');
  if (parts.length !== 3 || parts.some(part => !part)) {
    throw new Error(
      'SUPABASE_SERVICE_ROLE_KEY is not a three-part JWT. Set this GitHub Actions secret to the project legacy service_role JWT from Supabase Dashboard > Project Settings > API Keys (do not use anon/publishable or sb_secret_ keys).'
    );
  }
  try {
    return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY has an invalid JWT payload; replace it with the project legacy service_role JWT.');
  }
}
const claims = decodeJwtPayload(key);
if (claims.role !== 'service_role') {
  throw new Error(
    `SUPABASE_SERVICE_ROLE_KEY has role "${String(claims.role ?? 'missing')}", not "service_role". Set the legacy service_role JWT from the same Supabase project.`
  );
}

const supabase = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false }
});
const root = path.resolve('backup/storage');
await mkdir(root, { recursive: true });

const { data: buckets, error: bucketError } = await supabase.storage.listBuckets();
if (bucketError) throw bucketError;
await writeFile('backup/storage-buckets.json', JSON.stringify(buckets, null, 2));

let totalFiles = 0;
async function walk(bucket, prefix = '') {
  let offset = 0;
  while (true) {
    const { data: entries, error } = await supabase.storage.from(bucket).list(prefix, {
      limit: 1000, offset, sortBy: { column: 'name', order: 'asc' }
    });
    if (error) throw new Error(`Storage listing failed for ${bucket}/${prefix}: ${error.message}`);
    if (!entries?.length) break;

    for (const entry of entries) {
      const objectPath = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.id == null && entry.metadata == null) {
        await walk(bucket, objectPath);
        continue;
      }

      const safeParts = objectPath.split('/');
      if (safeParts.some(part => !part || part === '.' || part === '..')) {
        throw new Error(`Unsafe Storage object path: ${objectPath}`);
      }
      const { data, error: downloadError } = await supabase.storage.from(bucket).download(objectPath);
      if (downloadError) throw new Error(`Storage download failed for ${bucket}/${objectPath}: ${downloadError.message}`);
      const target = path.join(root, bucket, ...safeParts);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, Buffer.from(await data.arrayBuffer()));
      totalFiles++;
    }

    if (entries.length < 1000) break;
    offset += entries.length;
  }
}

for (const bucket of buckets) await walk(bucket.name);
await writeFile('backup/storage-manifest.json', JSON.stringify({
  createdAt: new Date().toISOString(),
  buckets: buckets.length,
  files: totalFiles
}, null, 2));
console.log(`Storage backup complete: ${buckets.length} buckets, ${totalFiles} files`);
