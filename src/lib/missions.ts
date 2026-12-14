import type { SupabaseClient } from '@supabase/supabase-js';
import type { DailyMissionRow, ErrorPatternRow } from '@/types/database';

/**
 * Converts an ISO timestamp into local YYYY-MM-DD using the client's timezone offset.
 * Default offset -420 corresponds to WIB (Asia/Jakarta, UTC+7).
 */
export function isoToLocalDate(
  iso: string | null | undefined,
  tzOffsetMinutes = -420
): string {
  if (!iso) return '';
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return String(iso).slice(0, 10);
  // JS getTimezoneOffset() returns minutes behind UTC (e.g. -420 for UTC+7)
  const localMs = ms - tzOffsetMinutes * 60_000;
  return new Date(localMs).toISOString().slice(0, 10);
}

/**
 * Marks a single daily mission slot immediately when a drill/lesson/writing/speaking
 * completes, so streak momentum is persisted even if the user never opens /home that day.
 */
export async function markDailyMissionSlot(
  supabase: SupabaseClient,
  userId: string,
  targetLang: string,
  slot: 'review_done' | 'drill_done' | 'output_done',
  dateOverride?: string
): Promise<void> {
  const missionDate =
    dateOverride && /^\d{4}-\d{2}-\d{2}$/.test(dateOverride)
      ? dateOverride
      : isoToLocalDate(new Date().toISOString());

  try {
    const nowIso = new Date().toISOString();
    // 1) Ensure row exists without overwriting any existing slot or reward flags
    await supabase.from('daily_missions').upsert(
      {
        user_id: userId,
        target_lang: targetLang,
        mission_date: missionDate,
        updated_at: nowIso,
      },
      { onConflict: 'user_id,target_lang,mission_date', ignoreDuplicates: true }
    );

    // 2) Atomically flip only the completed slot from false -> true (zero flag clobber)
    await supabase
      .from('daily_missions')
      .update({
        [slot]: true,
        updated_at: nowIso,
      })
      .eq('user_id', userId)
      .eq('target_lang', targetLang)
      .eq('mission_date', missionDate)
      .eq(slot, false);
  } catch {
    // Fail silently if Fase 1 migration hasn't been run yet
  }
}

export interface ComputedMissionState {
  missionDate: string;
  reviewDone: boolean;
  drillDone: boolean;
  outputDone: boolean;
  completedCount: number;
  momentumSecured: boolean;
  restDayUsed: boolean;
  restTokens: number;
  perfectDaysStreak: number;
  reviewsToday: number;
  reviewTarget: number;
}

export async function syncTodayMission(params: {
  supabase: SupabaseClient;
  userId: string;
  targetLang: string;
  today: string;
  reviewsToday: number;
  dueToday: number;
  drillDoneToday: boolean;
  outputDoneToday: boolean;
  currentRestTokens: number;
  currentPerfectStreak: number;
}): Promise<ComputedMissionState> {
  const {
    supabase,
    userId,
    targetLang,
    today,
    reviewsToday,
    dueToday,
    drillDoneToday,
    outputDoneToday,
  } = params;

  const reviewTarget = 10;
  const reviewDoneLive =
    reviewsToday >= reviewTarget || (dueToday === 0 && reviewsToday > 0);

  let existing: DailyMissionRow | null = null;
  try {
    const { data } = await supabase
      .from('daily_missions')
      .select('*')
      .eq('user_id', userId)
      .eq('target_lang', targetLang)
      .eq('mission_date', today)
      .maybeSingle();
    existing = (data as DailyMissionRow | null) || null;
  } catch {
    existing = null;
  }

  const reviewDone = Boolean(existing?.review_done) || reviewDoneLive;
  const drillDone = Boolean(existing?.drill_done) || drillDoneToday;
  const outputDone = Boolean(existing?.output_done) || outputDoneToday;
  const restDayUsed = Boolean(existing?.rest_day_used);
  let restRewardClaimed = Boolean(existing?.rest_reward_claimed);
  let restTokens = Math.max(0, Math.min(2, Number(params.currentRestTokens) || 0));
  let perfectDaysStreak = Math.max(0, Number(params.currentPerfectStreak) || 0);

  const completedCount =
    (reviewDone ? 1 : 0) + (drillDone ? 1 : 0) + (outputDone ? 1 : 0);

  // Persist daily_missions row safely without ever clobbering existing true flags or rest_reward_claimed
  const slotPatch: Record<string, unknown> = {};
  if (reviewDone && !existing?.review_done) slotPatch.review_done = true;
  if (drillDone && !existing?.drill_done) slotPatch.drill_done = true;
  if (outputDone && !existing?.output_done) slotPatch.output_done = true;

  if (completedCount > 0 && (!existing || Object.keys(slotPatch).length > 0)) {
    try {
      const nowIso = new Date().toISOString();
      await supabase.from('daily_missions').upsert(
        {
          user_id: userId,
          target_lang: targetLang,
          mission_date: today,
          updated_at: nowIso,
        },
        { onConflict: 'user_id,target_lang,mission_date', ignoreDuplicates: true }
      );

      if (Object.keys(slotPatch).length > 0) {
        await supabase
          .from('daily_missions')
          .update({
            ...slotPatch,
            updated_at: nowIso,
          })
          .eq('user_id', userId)
          .eq('target_lang', targetLang)
          .eq('mission_date', today);
      }
    } catch {
      // Fail safely if table hasn't been migrated yet
    }
  }

  // Atomic Earned Rest Day reward: claim `rest_reward_claimed` only once per day
  if (completedCount === 3 && !restRewardClaimed) {
    try {
      const { data: claimedRows } = await supabase
        .from('daily_missions')
        .update({
          rest_reward_claimed: true,
          updated_at: new Date().toISOString(),
        })
        .eq('user_id', userId)
        .eq('target_lang', targetLang)
        .eq('mission_date', today)
        .eq('rest_reward_claimed', false)
        .select('id');

      if (claimedRows && claimedRows.length > 0) {
        restRewardClaimed = true;
        perfectDaysStreak += 1;
        if (perfectDaysStreak >= 3) {
          if (restTokens < 2) {
            restTokens += 1;
          }
          perfectDaysStreak = 0;
        }
        await supabase
          .from('profiles')
          .update({
            rest_tokens: restTokens,
            perfect_days_streak: perfectDaysStreak,
            updated_at: new Date().toISOString(),
          })
          .eq('id', userId);
      }
    } catch {
      // Ignore if columns/table are not migrated yet
    }
  }

  return {
    missionDate: today,
    reviewDone,
    drillDone,
    outputDone,
    completedCount,
    momentumSecured: completedCount >= 1 || restDayUsed,
    restDayUsed,
    restTokens,
    perfectDaysStreak,
    reviewsToday,
    reviewTarget,
  };
}

export interface ErrorPatternInput {
  grammarTag: string;
  sourceModule: string;
  example?: string;
}

/**
 * Safely increments recurring Indonesian-L1 / TOEFL grammar error patterns.
 * Designed to fail silently if the Fase 1 migration hasn't been applied yet.
 */
export async function recordErrorPatterns(
  supabase: SupabaseClient,
  userId: string,
  targetLang: string,
  entries: ErrorPatternInput[]
): Promise<void> {
  const cleaned = new Map<string, { sourceModule: string; example: string; count: number }>();

  for (const e of entries) {
    const tag = String(e.grammarTag || '').trim().slice(0, 64);
    if (!tag) continue;
    const key = tag.toLowerCase();
    const prev = cleaned.get(key);
    if (prev) {
      prev.count += 1;
      if (e.example && !prev.example) prev.example = e.example.slice(0, 220);
    } else {
      cleaned.set(key, {
        sourceModule: String(e.sourceModule || 'general').slice(0, 40),
        example: String(e.example || '').trim().slice(0, 220),
        count: 1,
      });
    }
  }

  if (cleaned.size === 0) return;

  const labelByKey = new Map<string, string>();
  for (const e of entries) {
    const tag = String(e.grammarTag || '').trim().slice(0, 64);
    if (tag && !labelByKey.has(tag.toLowerCase())) {
      labelByKey.set(tag.toLowerCase(), tag);
    }
  }

  try {
    const { data: existingRows } = await supabase
      .from('error_patterns')
      .select('id, grammar_tag, mistake_count, last_example')
      .eq('user_id', userId)
      .eq('target_lang', targetLang);

    const existingMap = new Map<string, Pick<ErrorPatternRow, 'id' | 'grammar_tag' | 'mistake_count' | 'last_example'>>();
    for (const row of existingRows || []) {
      const k = String(row.grammar_tag || '').toLowerCase();
      if (k) {
        existingMap.set(k, row as Pick<ErrorPatternRow, 'id' | 'grammar_tag' | 'mistake_count' | 'last_example'>);
      }
    }

    const nowIso = new Date().toISOString();
    const ops: PromiseLike<unknown>[] = [];

    for (const [key, info] of cleaned.entries()) {
      const found = existingMap.get(key);
      if (found) {
        ops.push(
          supabase
            .from('error_patterns')
            .update({
              mistake_count: (Number(found.mistake_count) || 0) + info.count,
              source_module: info.sourceModule,
              last_example: info.example || found.last_example || '',
              last_seen_at: nowIso,
            })
            .eq('id', found.id)
            .eq('user_id', userId)
        );
      } else {
        ops.push(
          supabase.from('error_patterns').upsert(
            {
              user_id: userId,
              target_lang: targetLang,
              grammar_tag: labelByKey.get(key) || key,
              source_module: info.sourceModule,
              mistake_count: info.count,
              last_example: info.example,
              last_seen_at: nowIso,
            },
            { onConflict: 'user_id,target_lang,grammar_tag' }
          )
        );
      }
    }

    await Promise.allSettled(ops);
  } catch {
    // Ignore if error_patterns table is not migrated yet
  }
}
