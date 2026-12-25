#!/usr/bin/env node
/**
 * Migrate all Supabase Storage buckets & objects from Sydney (old) to Mumbai (new).
 *
 * Usage:
 *   OLD_SUPABASE_URL=https://tbacsyjfbwaqobtmbwdr.supabase.co \
 *   OLD_SERVICE_ROLE_KEY=... \
 *   NEW_SUPABASE_URL=https://pwobypkzinssxcjaxlph.supabase.co \
 *   NEW_SERVICE_ROLE_KEY=... \
 *   node scripts/migrate-storage-to-mumbai.mjs
 */

import { createClient } from '@supabase/supabase-js';

const OLD_URL = process.env.OLD_SUPABASE_URL || 'https://tbacsyjfbwaqobtmbwdr.supabase.co';
const OLD_KEY = process.env.OLD_SERVICE_ROLE_KEY;
const NEW_URL = process.env.NEW_SUPABASE_URL || 'https://pwobypkzinssxcjaxlph.supabase.co';
const NEW_KEY = process.env.NEW_SERVICE_ROLE_KEY;

if (!OLD_KEY || !NEW_KEY) {
  console.error('Missing OLD_SERVICE_ROLE_KEY or NEW_SERVICE_ROLE_KEY environment variables.');
  process.exit(1);
}

const oldClient = createClient(OLD_URL, OLD_KEY, { auth: { persistSession: false } });
const newClient = createClient(NEW_URL, NEW_KEY, { auth: { persistSession: false } });

async function listAllObjects(bucket, prefix = '') {
  const results = [];
  let offset = 0;
  const limit = 1000;

  while (true) {
    const { data, error } = await oldClient.storage
      .from(bucket)
      .list(prefix, { limit, offset, sortBy: { column: 'name', order: 'asc' } });
    if (error) throw error;
    if (!data || data.length === 0) break;

    for (const item of data) {
      const fullPath = prefix ? `${prefix}/${item.name}` : item.name;
      // Folders in Supabase Storage list have id === null
      if (item.id === null) {
        const nested = await listAllObjects(bucket, fullPath);
        results.push(...nested);
      } else {
        results.push({ path: fullPath, metadata: item.metadata || {} });
      }
    }

    if (data.length < limit) break;
    offset += limit;
  }

  return results;
}

async function run() {
  const { data: buckets, error: bucketsErr } = await oldClient.storage.listBuckets();
  if (bucketsErr) throw bucketsErr;

  const { data: existingNewBuckets } = await newClient.storage.listBuckets();
  const existingSet = new Set((existingNewBuckets || []).map((b) => b.name));

  console.log(`Found ${buckets.length} bucket(s): ${buckets.map((b) => b.name).join(', ')}`);

  for (const b of buckets) {
    if (!existingSet.has(b.name)) {
      const { error: createErr } = await newClient.storage.createBucket(b.name, {
        public: b.public,
        fileSizeLimit: b.file_size_limit || undefined,
        allowedMimeTypes: b.allowed_mime_types || undefined,
      });
      if (createErr) {
        console.error(`Failed creating bucket ${b.name}:`, createErr.message);
        continue;
      }
      console.log(`Created bucket: ${b.name} (public=${b.public})`);
    }

    const objects = await listAllObjects(b.name);
    console.log(`\n[${b.name}] Migrating ${objects.length} object(s)...`);

    let ok = 0;
    let failed = 0;
    const CONCURRENCY = 5;

    for (let i = 0; i < objects.length; i += CONCURRENCY) {
      const batch = objects.slice(i, i + CONCURRENCY);
      await Promise.all(
        batch.map(async (obj) => {
          try {
            const { data: blob, error: dlErr } = await oldClient.storage.from(b.name).download(obj.path);
            if (dlErr || !blob) throw dlErr || new Error('Empty download');

            const contentType = obj.metadata?.mimetype || blob.type || 'application/octet-stream';
            const buf = Buffer.from(await blob.arrayBuffer());

            const { error: upErr } = await newClient.storage.from(b.name).upload(obj.path, buf, {
              contentType,
              upsert: true,
            });
            if (upErr) throw upErr;
            ok++;
          } catch (err) {
            failed++;
            console.error(`  [FAIL] ${b.name}/${obj.path}:`, err?.message || err);
          }
        })
      );
      process.stdout.write(`  Progress: ${Math.min(i + CONCURRENCY, objects.length)}/${objects.length} (ok=${ok}, fail=${failed})\r`);
    }
    console.log(`\n[${b.name}] Done: ${ok} copied, ${failed} failed.`);
  }
}

run().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
