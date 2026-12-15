import { createClient } from '@supabase/supabase-js';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');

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
