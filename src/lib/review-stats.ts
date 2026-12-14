import type { SupabaseClient } from '@supabase/supabase-js';
import { addDaysToDate } from '@/types/database';

export interface ReviewLogLite {
  review_date: string;
  is_correct?: boolean;
}

/**
 * Computes consecutive daily review streak up to `today` (or yesterday if no review yet today).
 */
export function computeDailyStreak(
  reviewDates: Iterable<string>,
  today: string
): number {
  const logDays = new Set<string>();
  for (const d of reviewDates) {
    if (d) logDays.add(String(d).slice(0, 10));
  }
  let streak = 0;
  let cur = logDays.has(today) ? today : addDaysToDate(today, -1);
  while (logDays.has(cur)) {
    streak++;
    cur = addDaysToDate(cur, -1);
  }
  return streak;
}

/**
 * Fetches review_logs for a user & language in pages so active users (>200 logs)
 * don't get their streak or 7-day accuracy artificially truncated.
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
  const logDays = new Set<string>();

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
      logDays.add(String(row.review_date).slice(0, 10));
    }

    if (batch.length < pageSize) break;

    // Stop paginating once we've gone past a streak break and past the 7-day window
    const oldestInBatch = String(batch[batch.length - 1].review_date).slice(0, 10);
    const weekAgo = addDaysToDate(today, -7);
    if (oldestInBatch < weekAgo) {
      // Check if the current streak already broke inside the days we fetched
      let cur = logDays.has(today) ? today : addDaysToDate(today, -1);
      let broken = false;
      while (cur >= oldestInBatch) {
        if (!logDays.has(cur)) {
          broken = true;
          break;
        }
        cur = addDaysToDate(cur, -1);
      }
      if (broken) break;
    }
  }

  const streak = computeDailyStreak(logDays, today);
  const reviewsToday = allLogs.filter(
    (l) => String(l.review_date).slice(0, 10) === today
  ).length;

  return { logs: allLogs, streak, reviewsToday };
}
