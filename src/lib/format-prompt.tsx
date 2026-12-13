'use client';

import React from 'react';

/**
 * Safely renders TOEFL prompts with:
 * - **bold** target words highlighted in yellow underline
 * - [A]..[D] Error Recognition tags highlighted with .toefl-err-tag
 * - _____ blanks highlighted cleanly
 */
export function FormattedToeflPrompt({ text }: { text: string }) {
  const lines = String(text || '').split('\n');

  const renderInline = (line: string) => {
    // Tokenize **bold**, [A] word(s), and _____ blanks
    const tokenRegex =
      /(\*\*[^*]+\*\*|\[[A-D]\]\s*[^\s.,;?!]+(?:\s+[^\s.,;?!]+)?|[_]{3,})/g;
    const parts = line.split(tokenRegex);

    return parts.map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return (
          <strong
            key={idx}
            className="text-duo-yellow underline decoration-duo-yellow/70 underline-offset-4"
          >
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (/^\[[A-D]\]/.test(part)) {
        return (
          <span key={idx} className="toefl-err-tag">
            {part}
          </span>
        );
      }
      if (/^[_]{3,}$/.test(part)) {
        return (
          <span
            key={idx}
            className="mx-1 inline-block min-w-[74px] border-b-[3px] border-duo-yellow text-center font-black text-duo-yellow"
          >
            &nbsp;
          </span>
        );
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  };

  return (
    <div className="space-y-1.5">
      {lines.map((line, i) => (
        <p key={i} className="leading-relaxed">
          {renderInline(line)}
        </p>
      ))}
    </div>
  );
}
