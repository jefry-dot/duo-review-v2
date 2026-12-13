/**
 * Ported from Duo-Review V1 (Script.html) — prevents false positives when matching
 * multiple choice options including TOEFL Error Recognition prefixes [A], [B], [C], [D].
 */
export function isAnswerMatch(opt: string, ans: string): boolean {
  const o = String(opt || '').trim();
  const a = String(ans || '').trim();
  if (!o || !a) return false;
  if (o.toLowerCase() === a.toLowerCase()) return true;

  // Handle prefix labels like [A], [B], [C], [D] or A., B., C., D. or (A), (B)
  const oPref = o.match(/^\[?([A-D])\]?[.\s)]+/i);
  const aPref = a.match(/^\[?([A-D])\]?[.\s)]*/i);
  if (oPref && aPref) {
    return oPref[1].toUpperCase() === aPref[1].toUpperCase();
  }
  return false;
}
