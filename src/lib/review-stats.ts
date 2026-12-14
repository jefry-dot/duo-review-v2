import type { SupabaseClient } from '@supabase/supabase-js';
import { addDaysToDate } from '@/types/database';

export interface ReviewLogLite {
  review_date: string;
  is_correct?: boolean;
}

/**
 * Computes consecutive daily streak up to `today` (or yesterday if no activity yet today).
 * - Days in `activeDates` (review_logs or any completed daily mission slot) increment streak.
 * - Days in `restDates` (Earned Rest Days) bridge/protect the streak without breaking it
 *   and without inflating the streak count if no study activity occurred.
 */
export function computeDailyStreak(
  activeDates: Iterable<string>,
  today: string,
  restDates?: Iterable<string>
): number {
  const activeSet = new Set<string>();
  for (const d of activeDates) {
    if (d) activeSet.add(String(d).slice(0, 10));
  }
  const restSet = new Set<string>();
  if (restDates) {
    for (const d of restDates) {
      if (d) restSet.add(String(d).slice(0, 10));
    }
  }

  const isCovered = (d: string) => activeSet.has(d) || restSet.has(d);

  let streak = 0;
  let cur = isCovered(today) ? today : addDaysToDate(today, -1);
  while (isCovered(cur)) {
    if (activeSet.has(cur)) {
      streak++;
    }
    cur = addDaysToDate(cur, -1);
  }
  return streak;
}

/**
 * Fetches review_logs for a user & language in pages so active users (>200 logs)
 * don't get their streak or 7-day accuracy artificially truncated.
 * Also safely reads `daily_missions` (completed slots + Earned Rest Days) so completing
 * any 1 daily slot keeps streak alive and Rest Days bridge without inflating count.
 */
export async function fetchReviewLogsForStats(
  supabase: SupabaseClient,
  userId: string,
  targetLang: string,
  today: string,
  includeAccuracy = false
): Promise<{
  logs: ReviewLogLite[];
  streak: number;
  reviewsToday: number;
}> {
  const pageSize = 1000;
  const maxPages = 5;
  const allLogs: ReviewLogLite[] = [];
  const activeDays = new Set<string>();
  const restDays = new Set<string>();

  // Read completed mission days & Earned Rest Days safely (graceful fallback if not migrated)
  try {
    const { data: missionRows } = await supabase
      .from('daily_missions')
      .select('mission_date, review_done, drill_done, output_done, rest_day_used')
      .eq('user_id', userId)
      .eq('target_lang', targetLang)
      .order('mission_date', { ascending: false })
      .limit(120);

    for (const row of missionRows || []) {
      const d = row?.mission_date ? String(row.mission_date).slice(0, 10) : '';
      if (!d) continue;
      if (row.review_done || row.drill_done || row.output_done) {
        activeDays.add(d);
      } else if (row.rest_day_used) {
        restDays.add(d);
      }
    }
  } catch {
    // Table not migrated yet — fall back silently to review_logs only
  }

  for (let page = 0; page < maxPages; page++) {
    const from = page * pageSize;
    const to = from + pageSize - 1;
    const selectCols = includeAccuracy ? 'review_date, is_correct' : 'review_date';

    const { data, error } = await supabase
      .from('review_logs')
      .select(selectCols)
      .eq('user_id', userId)
      .eq('target_lang', targetLang)
      .order('review_date', { ascending: false })
      .range(from, to);

    if (error || !data || data.length === 0) break;

    const batch = data as unknown as ReviewLogLite[];
    allLogs.push(...batch);
    for (const row of batch) {
      activeDays.add(String(row.review_date).slice(0, 10));
    }

    if (batch.length < pageSize) break;

    // Stop paginating once we've gone past a streak break and past the 7-day window
    const oldestInBatch = String(batch[batch.length - 1].review_date).slice(0, 10);
    const weekAgo = addDaysToDate(today, -7);
    if (oldestInBatch < weekAgo) {
      const isCovered = (d: string) => activeDays.has(d) || restDays.has(d);
      let cur = isCovered(today) ? today : addDaysToDate(today, -1);
      let broken = false;
      while (cur >= oldestInBatch) {
        if (!isCovered(cur)) {
          broken = true;
          break;
        }
        cur = addDaysToDate(cur, -1);
      }
      if (broken) break;
    }
  }

  const streak = computeDailyStreak(activeDays, today, restDays);
  const reviewsToday = allLogs.filter(
    (l) => String(l.review_date).slice(0, 10) === today
  ).length;

  return { logs: allLogs, streak, reviewsToday };
}
