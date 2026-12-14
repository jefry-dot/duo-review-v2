const EXPLICIT_PREFIX_RE = /^(?:\[([A-D])\]|\(([A-D])\)|([A-D])[.):])(?:\s+|$)/i;
const STANDALONE_LETTER_RE = /^(?:\[([A-D])\]|\(([A-D])\)|([A-D])[.)]?)$/i;

function extractExplicitPrefix(value: string): string | null {
  const m = value.match(EXPLICIT_PREFIX_RE);
  if (!m) return null;
  return (m[1] || m[2] || m[3] || '').toUpperCase() || null;
}

function extractStandaloneLetter(value: string): string | null {
  const m = value.match(STANDALONE_LETTER_RE);
  if (!m) return null;
  return (m[1] || m[2] || m[3] || '').toUpperCase() || null;
}

function stripExplicitPrefix(value: string): string {
  return value.replace(EXPLICIT_PREFIX_RE, '').trim();
}

/**
 * Matches multiple-choice options including TOEFL Error Recognition prefixes
 * like [A], (A), A., A), A: without false positives on English articles ("A ...").
 */
export function isAnswerMatch(opt: string, ans: string): boolean {
  const o = String(opt || '').trim();
  const a = String(ans || '').trim();
  if (!o || !a) return false;
  if (o.toLowerCase() === a.toLowerCase()) return true;

  const oPref = extractExplicitPrefix(o);
  const aPref = extractExplicitPrefix(a) || extractStandaloneLetter(a);

  if (oPref && aPref) {
    return oPref === aPref;
  }

  // Fallback when one side includes an explicit label (e.g. "[A] The box") and the other omits it ("The box")
  if (oPref && !aPref) {
    const oBody = stripExplicitPrefix(o);
    if (oBody && oBody.toLowerCase() === a.toLowerCase()) return true;
  }
  if (!oPref && aPref) {
    const aBody = stripExplicitPrefix(a);
    if (aBody && aBody.toLowerCase() === o.toLowerCase()) return true;
  }

  return false;
}
