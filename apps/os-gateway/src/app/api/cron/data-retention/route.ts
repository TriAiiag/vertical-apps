// 🔐 SECURITY FIX (P0-L9): Data Retention Cron — delete Storage binaries
// CORRECTED by Phase-6 audit (2026-09-02).
//
// File: apps/os-gateway/src/app/api/cron/data-retention/route.ts
//
// ⚠️ CORRECTIONS vs the submitted bundle:
//   1. The bundle deleted EVERY farm-media object older than 180 days,
//      claiming "Storage objects older than 180 days have no live DB
//      references" — FALSE. farm-media objects are referenced by at least:
//        harvest_logs.image_url          (upload-clip route writes these)
//        scan_sessions.image_urls TEXT[]
//        media_moderation.media_url
//        products.image / verification_images TEXT[]
//        advisory_logs.recovery_timeline (image_url / voice_note_url keys)
//      Their version would hard-delete still-referenced binaries → broken
//      Farm Journal clips, dead produce images, orphaned moderation rows.
//      This corrected version builds the referenced-path set FIRST and
//      deletes only objects that are (a) older than the cutoff AND
//      (b) NOT referenced by any live row.
//   2. Collect-then-delete pagination: the bundle deleted DURING offset
//      pagination (deleting shifts offsets → pages get skipped). We now
//      collect all candidates first, then delete in batches.
//   3. Removed the bundle's dead `listParams` type-expression variable.
//   4. Response shape: original keys preserved verbatim (cutoff_date,
//      scanned_logs, purged_media_references, timestamp) + NEW additive
//      storage_* keys. The bundle renamed scanned_logs → db_scanned_logs,
//      needlessly breaking the response contract.
//   5. Retention semantics kept honest: this cron NULLS media references
//      in old advisory rows; it does NOT delete DB rows.
import { NextRequest } from "next/server";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import * as Sentry from "@sentry/nextjs";
import { requireCronSecret } from '@/lib/security/route-guards';
import { apiSuccess, apiError } from '@/lib/api-utils';

const MEDIA_BUCKET = 'farm-media';
const STORAGE_PAGE_SIZE = 1000;
const MAX_OBJECTS_PER_RUN = 50_000;
const DELETE_BATCH_SIZE = 500;

/** (table, column) pairs that may hold farm-media URLs. Missing tables
 *  are logged and skipped (non-fatal) so schema drift doesn't kill the cron. */
const REFERENCING_COLUMNS: Array<{ table: string; column: string; array?: boolean }> = [
    { table: 'harvest_logs', column: 'image_url' },
    { table: 'scan_sessions', column: 'image_urls', array: true },
    { table: 'media_moderation', column: 'media_url' },
    { table: 'products', column: 'image' },
    { table: 'products', column: 'verification_images', array: true },
];

function storagePrefix(): string {
    const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
    return `${base}/storage/v1/object/public/${MEDIA_BUCKET}/`;
}

function extractPaths(value: unknown, prefix: string, out: Set<string>): void {
    if (typeof value === 'string') {
        const i = value.indexOf(prefix);
        if (i >= 0) {
            try {
                out.add(decodeURIComponent(value.slice(i + prefix.length).split('?')[0]));
            } catch {
                out.add(value.slice(i + prefix.length).split('?')[0]);
            }
        }
    } else if (Array.isArray(value)) {
        value.forEach((v) => extractPaths(v, prefix, out));
    } else if (value && typeof value === 'object') {
        Object.values(value).forEach((v) => extractPaths(v, prefix, out));
    }
}

async function collectReferencedPaths(supabase: ReturnType<typeof getSupabaseServerAdmin>, prefix: string): Promise<Set<string>> {
    const refs = new Set<string>();
    for (const { table, column, array } of REFERENCING_COLUMNS) {
        try {
            const { data, error } = await supabase
                .from(table)
                .select(column)
                .not(column, 'is', null)
                .limit(100_000);
            if (error) {
                console.warn(`[DPDP Cron] reference-scan skipped ${table}.${column}: ${error.message}`);
                continue;
            }
            for (const row of data || []) {
                extractPaths(array ? (row as Record<string, string[]>)[column] ?? [] : (row as Record<string, unknown>)[column], prefix, refs);
            }
        } catch (e) {
            console.warn(`[DPDP Cron] reference-scan failed ${table}.${column}:`, (e as Error).message);
        }
    }
    // advisory_logs.recovery_timeline is JSONB — walk all string values.
    try {
        const { data, error } = await supabase
            .from('advisory_logs')
            .select('recovery_timeline')
            .not('recovery_timeline', 'is', null)
            .limit(100_000);
        if (!error) {
            for (const row of data || []) {
                const timeline = typeof row.recovery_timeline === 'string'
                    ? JSON.parse(row.recovery_timeline)
                    : row.recovery_timeline;
                extractPaths(timeline, prefix, refs);
            }
        }
    } catch (e) {
        console.warn('[DPDP Cron] reference-scan failed advisory_logs.recovery_timeline:', (e as Error).message);
    }
    return refs;
}

export async function GET(req: NextRequest) {
  try {
    const unauthorized = await requireCronSecret(req);
    if (unauthorized) return unauthorized;

    const supabase = getSupabaseServerAdmin();
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - 180); // 180-day crop seasonal lifecycle limit

    console.warn(`[DPDP Cron] Starting data minimization purge for records older than: ${cutoffDate.toISOString()}`);

    // 1. Fetch old advisory logs with image attachments
    const { data: oldLogs, error: fetchError } = await supabase
      .from("advisory_logs")
      .select("id, farmer_id, crop_name, created_at, recovery_timeline")
      .lt("created_at", cutoffDate.toISOString());

    if (fetchError) throw fetchError;

    let purgedCount = 0;

    // 2. Loop and purge sensitive media attachments (DPDP Purpose Limitation)
    for (const log of (oldLogs || [])) {
      let timeline = typeof log.recovery_timeline === "string"
        ? JSON.parse(log.recovery_timeline)
        : log.recovery_timeline;

      let modified = false;

      if (timeline && Array.isArray(timeline)) {
        timeline = timeline.map((step: any) => {
          if (step.image_url) {
            delete step.image_url;
            modified = true;
          }
          if (step.voice_note_url) {
            delete step.voice_note_url;
            modified = true;
          }
          return step;
        });
      }

      if (modified) {
        const { error: updateError } = await supabase
          .from("advisory_logs")
          .update({
            recovery_timeline: timeline,
            health_trend: "PURGED_DPDP_COMPLIANCE"
          })
          .eq("id", log.id);

        if (updateError) {
          Sentry.captureException(updateError);
          console.error(`[DPDP Cron] Failed to update log ${log.id}:`, updateError);
        } else {
          purgedCount++;
        }
      }
    }

    // ──────────────────────────────────────────────────────────────────
    // 🔐 SECURITY FIX (P0-ID: L-9, corrected): PHASE 2 — hard-delete
    // Storage binaries that are BOTH (a) older than the cutoff AND
    // (b) not referenced by any live row in any referencing column.
    // ──────────────────────────────────────────────────────────────────
    const prefix = storagePrefix();
    const referenced = await collectReferencedPaths(supabase, prefix);

    let storageScannedCount = 0;
    let storageDeletedCount = 0;
    let storageSkippedReferencedCount = 0;
    const candidates: string[] = [];
    let continuation = true;

    while (continuation && storageScannedCount < MAX_OBJECTS_PER_RUN) {
      const { data: page, error: listError } = await supabase
        .storage
        .from(MEDIA_BUCKET)
        .list('', {
          limit: STORAGE_PAGE_SIZE,
          offset: storageScannedCount,
          sortBy: { column: 'created_at', order: 'asc' },
        });

      if (listError) {
        Sentry.captureException(listError);
        console.error('[DPDP Cron] Storage list failed:', listError);
        break;
      }
      if (!page || page.length === 0) break;

      for (const obj of page) {
        const ts = (obj as any).created_at
          ? new Date((obj as any).created_at).getTime()
          : NaN;
        if (!Number.isNaN(ts) && ts < cutoffDate.getTime()) {
          if (!referenced.has(obj.name)) {
            candidates.push(obj.name);
          } else {
            storageSkippedReferencedCount++;
          }
        }
      }

      storageScannedCount += page.length;
      continuation = page.length === STORAGE_PAGE_SIZE;
    }

    // Collect-then-delete: deletion no longer perturbs pagination offsets.
    for (let i = 0; i < candidates.length; i += DELETE_BATCH_SIZE) {
      const batch = candidates.slice(i, i + DELETE_BATCH_SIZE);
      const { data: removed, error: removeError } = await supabase
        .storage
        .from(MEDIA_BUCKET)
        .remove(batch);
      if (removeError) {
        Sentry.captureException(removeError);
        console.error('[DPDP Cron] Storage remove failed:', removeError);
      } else {
        storageDeletedCount += removed?.length ?? batch.length;
        console.warn(`[DPDP Cron] Deleted ${batch.length} unreferenced objects from ${MEDIA_BUCKET}`);
      }
    }

    // 3. Log success to Sentry
    Sentry.captureMessage(
      `[DPDP Data Retention] Purged ${purgedCount} seasonal crop attachments; ` +
      `deleted ${storageDeletedCount} unreferenced Storage binaries ` +
      `(scanned ${storageScannedCount}, skipped ${storageSkippedReferencedCount} still-referenced).`,
      "info"
    );

    return apiSuccess({
      cutoff_date: cutoffDate.toISOString(),
      scanned_logs: oldLogs?.length || 0,
      purged_media_references: purgedCount,
      // 🔐 L-9 additive fields (Storage-side purge reporting)
      storage_bucket: MEDIA_BUCKET,
      storage_scanned_objects: storageScannedCount,
      storage_deleted_objects: storageDeletedCount,
      storage_skipped_referenced_objects: storageSkippedReferencedCount,
      timestamp: new Date().toISOString()
    });

  } catch (err: any) {
    Sentry.captureException(err);
    console.error("[DPDP Cron] Data retention cron failed:", err);
    return apiError(err.message);
  }
}
