#!/usr/bin/env node
/**
 * Losslessly offloads legacy inline `data:image/...;base64,...` blobs stored in
 * `public.exam_responses.file_url` to Mumbai's `candidate-submissions` Storage bucket.
 *
 * Safety guarantees:
 * - Processes in small batches of 10 rows.
 * - Uploads binary image to `candidate-submissions/submissions/<attempt_id>/...`.
 * - Verifies HTTP 200 + exact byte length via HEAD request on the new public URL
 *   BEFORE updating `exam_responses.file_url`.
 * - Preserves single-string vs JSON-array `file_url` encoding.
 */

import { execSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';

const PROJECT_REF = process.env.SUPABASE_PROJECT_REF || 'pwobypkzinssxcjaxlph';
const SUPABASE_URL = process.env.SUPABASE_URL || `https://${PROJECT_REF}.supabase.co`;

let serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!serviceRoleKey) {
  const raw = execSync(`supabase projects api-keys --project-ref ${PROJECT_REF} -o json`, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  serviceRoleKey = JSON.parse(raw).find((k) => k.name === 'service_role')?.api_key;
}

if (!serviceRoleKey) {
  console.error('Could not resolve SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, serviceRoleKey, {
  auth: { persistSession: false },
});

function mimeToExt(mime) {
  const m = mime.toLowerCase();
  if (m.includes('png')) return 'png';
  if (m.includes('webp')) return 'webp';
  if (m.includes('gif')) return 'gif';
  if (m.includes('heic')) return 'heic';
  if (m.includes('heif')) return 'heif';
  return 'jpg';
}

async function processRow(row) {
  const rawVal = String(row.file_url || '').trim();
  if (!rawVal.includes('data:image')) return { skipped: true };

  let isJsonArray = false;
  let items = [rawVal];
  if (rawVal.startsWith('[')) {
    try {
      const parsed = JSON.parse(rawVal);
      if (Array.isArray(parsed)) {
        isJsonArray = true;
        items = parsed.map((x) => String(x));
      }
    } catch {
      isJsonArray = false;
      items = [rawVal];
    }
  }

  let savedBytes = 0;
  const newItems = [];

  for (let idx = 0; idx < items.length; idx++) {
    const item = items[idx].trim();
    if (!item.startsWith('data:image/')) {
      newItems.push(items[idx]);
      continue;
    }

    const match = item.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/);
    if (!match) {
      throw new Error(`Malformed data:image URI on response ${row.id} index ${idx}`);
    }

    const mime = match[1];
    const b64 = match[2].replace(/\s+/g, '');
    const buf = Buffer.from(b64, 'base64');
    if (buf.length === 0) {
      throw new Error(`Decoded 0 bytes on response ${row.id} index ${idx}`);
    }

    const ext = mimeToExt(mime);
    const folder = row.attempt_id || 'migrated';
    const qPrefix = row.question_id || 'partb';
    const storagePath = `submissions/${folder}/${qPrefix}_offload_${row.id}_${idx}.${ext}`;

    const { error: upErr } = await supabase.storage
      .from('candidate-submissions')
      .upload(storagePath, buf, {
        contentType: mime,
        cacheControl: '31536000',
        upsert: true,
      });

    if (upErr) {
      throw new Error(`Storage upload failed for ${row.id}: ${upErr.message}`);
    }

    const {
      data: { publicUrl },
    } = supabase.storage.from('candidate-submissions').getPublicUrl(storagePath);

    // Byte-exact HTTP 200 verification before touching DB column
    const headRes = await fetch(publicUrl, { method: 'HEAD' });
    const remoteLen = Number(headRes.headers.get('content-length') || 0);
    if (!headRes.ok || remoteLen !== buf.length) {
      throw new Error(
        `Verification failed for ${publicUrl}: status=${headRes.status}, expected=${buf.length}, actual=${remoteLen}`
      );
    }

    newItems.push(publicUrl);
    savedBytes += item.length - publicUrl.length;
  }

  const nextFileUrl = isJsonArray ? JSON.stringify(newItems) : newItems[0];
  const { error: dbErr } = await supabase
    .from('exam_responses')
    .update({ file_url: nextFileUrl })
    .eq('id', row.id);

  if (dbErr) {
    throw new Error(`DB update failed for ${row.id}: ${dbErr.message}`);
  }

  return { skipped: false, savedBytes };
}

async function main() {
  let totalMigrated = 0;
  let totalFailed = 0;
  let totalSavedBytes = 0;
  const failedIds = new Set();

  console.log(`Starting lossless base64 -> Mumbai Storage offload on ${SUPABASE_URL}...`);

  while (true) {
    const { data: rows, error } = await supabase
      .from('exam_responses')
      .select('id, attempt_id, question_id, file_url')
      .like('file_url', '%data:image%')
      .order('id', { ascending: true })
      .limit(15);

    if (error) throw error;
    const actionable = (rows || []).filter((r) => !failedIds.has(r.id));
    if (actionable.length === 0) break;

    const batch = actionable.slice(0, 10);
    await Promise.all(
      batch.map(async (row) => {
        try {
          const res = await processRow(row);
          if (!res.skipped) {
            totalMigrated++;
            totalSavedBytes += res.savedBytes;
          } else {
            failedIds.add(row.id);
          }
        } catch (err) {
          totalFailed++;
          failedIds.add(row.id);
          console.error(`\n[ERROR] row ${row.id}:`, err.message || err);
        }
      })
    );

    const mb = (totalSavedBytes / (1024 * 1024)).toFixed(2);
    process.stdout.write(`  Offloaded: ${totalMigrated} rows | Freed: ${mb} MB | Failed: ${totalFailed}\r`);
  }

  const mb = (totalSavedBytes / (1024 * 1024)).toFixed(2);
  console.log(`\nDone! Offloaded ${totalMigrated} rows, freed ${mb} MB of inline base64 text, failed: ${totalFailed}.`);
  if (totalFailed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
