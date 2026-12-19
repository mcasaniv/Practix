export interface ParsedBulkQuestion {
  id: string;
  questionNumber: number | null;
  questionText: string;
  options: string[];
  correctIndex: number | null;
  hasKey: boolean;
  explanation: string;
}

export interface BulkParseOptions {
  joinWrappedLines?: boolean;
}

export interface BulkParseResult {
  questions: ParsedBulkQuestion[];
  parsedKeysByNumber: Record<number, number>;
  positionalKeys: number[];
  extractedKeysRaw: string;
}

const LETTERS = ['A', 'B', 'C', 'D', 'E'] as const;

/**
 * Parses answer key text in flexible formats:
 * - "1A 2A 3A 4B 5C"
 * - "1A2B3C4D5E"
 * - "1. A, 2. B, 3. C" / "1) A 2) B" / "1-A 2-B" / "1:A 2:B"
 * - Multi-line keys ("1. A\n2. B\n3. C")
 * - Pure letter list ("A B C D E" or "AABCE") when no numbers are present
 */
export function parseAnswerKeys(input: string): {
  byNumber: Record<number, number>;
  positional: number[];
} {
  const byNumber: Record<number, number> = {};
  const positional: number[] = [];

  if (!input || !input.trim()) {
    return { byNumber, positional };
  }

  // Strip optional labels like "Claves:", "Respuestas:", "Solucionario:"
  const cleaned = input
    .replace(/\b(?:claves?(?:\s+de\s+respuestas?)?|respuestas?\s*(?:correctas?)?|rptas?|solucionario)\s*[:=\-]?\s*/gi, ' ')
    .trim();

  if (!cleaned) {
    return { byNumber, positional };
  }

  // Match numbered pairs: 1A, 1. A, 1)A, 1-A, 1:A, 01A, P1:A, 1A2B3C, etc.
  const pairRegex = /(?<=^|[\s,;|/\-.)a-eA-E])(?:P\.?\s*|N[°º.]?\s*)?(\d{1,3})\s*[.)\-:=]{0,2}\s*\(?([A-Ea-e])\)?(?=$|[\s,;|/\-.\d)])/gi;
  let match: RegExpExecArray | null;
  let foundNumbered = false;

  while ((match = pairRegex.exec(cleaned)) !== null) {
    const qNum = parseInt(match[1], 10);
    const letter = match[2].toUpperCase();
    const idx = LETTERS.indexOf(letter as (typeof LETTERS)[number]);
    if (!isNaN(qNum) && qNum > 0 && idx !== -1) {
      byNumber[qNum] = idx;
      foundNumbered = true;
    }
  }

  if (foundNumbered) {
    return { byNumber, positional };
  }

  // Fallback: pure letters sequence (e.g. "A B C D E" or "AABCE" or "A, C, D")
  const tokensOnly = cleaned.replace(/[\s,;|/\-.\d()]+/g, '');
  if (tokensOnly.length > 0 && /^[A-Ea-e]+$/.test(tokensOnly)) {
    for (const ch of tokensOnly.toUpperCase()) {
      const idx = LETTERS.indexOf(ch as (typeof LETTERS)[number]);
      if (idx !== -1) {
        positional.push(idx);
      }
    }
  }

  return { byNumber, positional };
}

/**
 * Checks whether a single trimmed line looks strictly like answer key pairs (e.g. "1A 2A 3C", "1.A 2.B", "1A2B3C")
 */
function isStandaloneMultiKeyLine(trimmed: string): boolean {
  if (!trimmed) return false;
  const multiPairLineRegex = /^\s*(?:(?:P\.?\s*)?\d{1,3}\s*[.)\-:=]?\s*\(?[A-Ea-e]\)?(?:\s*[,;|/\-]\s*|\s+|$)){2,}\s*$/i;
  const compactMultiRegex = /^\s*(?:\d{1,3}[A-Ea-e]){2,}\s*$/i;
  return multiPairLineRegex.test(trimmed) || compactMultiRegex.test(trimmed);
}

/**
 * Checks whether a single trimmed line is a single key pair like "1A" or "1. A" or "2) C"
 */
function isSingleKeyPairLine(trimmed: string): boolean {
  if (!trimmed) return false;
  return /^\s*(?:P\.?\s*)?\d{1,3}\s*[.)\-:=]?\s*\(?([A-Ea-e])\)?[.,;]?\s*$/i.test(trimmed);
}

/**
 * Smartly joins wrapped PDF/Word lines while keeping blank paragraph breaks and structured list lines.
 */
function smartJoinStemLines(lines: string[], joinWrapped: boolean): string {
  const trimmedLines = lines.map(l => l.trim());
  if (!joinWrapped) {
    return trimmedLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  const out: string[] = [];
  for (let i = 0; i < trimmedLines.length; i++) {
    const line = trimmedLines[i];
    if (line === '') {
      if (out.length > 0 && out[out.length - 1] !== '') {
        out.push('');
      }
      continue;
    }

    const startsStructuredItem =
      /^(?:I|II|III|IV|V|VI|VII|VIII|IX|X)[.)\-]\s+/.test(line) ||
      /^(?:[-•*●▪]|\d+[.)]\s+|[a-e][.)]\s+)/.test(line);

    if (out.length === 0) {
      out.push(line);
    } else if (out[out.length - 1] === '') {
      out[out.length - 1] = line;
      if (i > 0 && trimmedLines[i - 1] === '' && out.length >= 2) {
        // Insert blank paragraph marker cleanly
        out.splice(out.length - 1, 0, '');
      }
    } else if (startsStructuredItem) {
      out.push(line);
    } else {
      out[out.length - 1] = `${out[out.length - 1]} ${line}`;
    }
  }

  return out
    .map((item, idx) => {
      if (item === '') return '\n';
      return idx === 0 ? item : (out[idx - 1] === '' ? item : `\n${item}`);
    })
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Splits horizontal inline options if someone pasted e.g. "A) 10   B) 20   C) 30   D) 40   E) 50"
 */
function extractInlineSequentialOptions(firstLetterIdx: number, firstContent: string): string[] {
  const results: string[] = [firstContent];
  let expectedIdx = firstLetterIdx + 1;

  while (expectedIdx < LETTERS.length) {
    const nextLetter = LETTERS[expectedIdx];
    const lastText = results[results.length - 1];
    // Look for 2+ spaces or tab followed by next expected option letter (e.g. "  B. ", "  B) ")
    const splitRegex = new RegExp(`\\s{2,}\\(?(${nextLetter})\\)?[.)\\-:]+\\s+`, 'i');
    const match = lastText.match(splitRegex);
    if (!match || match.index === undefined) break;

    results[results.length - 1] = lastText.slice(0, match.index).trim();
    results.push(lastText.slice(match.index + match[0].length).trim());
    expectedIdx++;
  }

  return results;
}

/**
 * Parses raw text containing numbered/unnumbered questions + alternatives A-E
 * and merges answer keys from either inline sections (e.g. "Claves: 1A 2B...")
 * or a dedicated answer key string.
 */
export function parseBulkQuestionsWithKeys(
  rawText: string,
  rawKeysText: string = '',
  parseOptions: BulkParseOptions = {}
): BulkParseResult {
  const joinWrapped = parseOptions.joinWrappedLines ?? true;

  if (!rawText || !rawText.trim()) {
    const standaloneKeys = parseAnswerKeys(rawKeysText);
    return {
      questions: [],
      parsedKeysByNumber: standaloneKeys.byNumber,
      positionalKeys: standaloneKeys.positional,
      extractedKeysRaw: rawKeysText
    };
  }

  const normalizedLines = rawText.replace(/\r\n?/g, '\n').split('\n');

  // Step 1: Detect and separate trailing/inline Answer Key block (e.g. "Claves: 1A 2A..." or "1A 2A 3A...")
  const bodyLines: string[] = [];
  const extractedKeyLines: string[] = [];
  let inExplicitKeysSection = false;
  let hasSeenOptions = false;

  const explicitKeysHeaderRegex = /^\s*(?:claves?(?:\s+de\s+respuestas?)?|respuestas?\s*(?:correctas?)?|rptas?|solucionario\s+de\s+claves?)\s*[:=\-]?\s*(.*)$/i;
  const anyOptionProbeRegex = /^\s*\(?[Aa]\)?[.)\-:]+\s+/;

  for (let i = 0; i < normalizedLines.length; i++) {
    const line = normalizedLines[i];
    const trimmed = line.trim();

    if (anyOptionProbeRegex.test(trimmed)) {
      hasSeenOptions = true;
    }

    if (inExplicitKeysSection) {
      if (trimmed) {
        extractedKeyLines.push(trimmed);
      }
      continue;
    }

    if (hasSeenOptions) {
      const headerMatch = trimmed.match(explicitKeysHeaderRegex);
      if (headerMatch) {
        // Ensure it's not a per-question single answer inside a multi-question list like "Respuesta: B"
        // when there are still questions after it, UNLESS it contains multiple keys or appears near the end
        const rest = headerMatch[1]?.trim() || '';
        const looksLikeSingleInlineAnswer = /^\(?[A-Ea-e]\)?[.)]?$/.test(rest);
        const remainingNonEmpty = normalizedLines.slice(i + 1).filter(l => l.trim().length > 0);
        const hasMoreQuestionsBelow = remainingNonEmpty.some(l => /^\s*\(?[Aa]\)?[.)\-:]+\s+/.test(l));

        if (!looksLikeSingleInlineAnswer || !hasMoreQuestionsBelow) {
          inExplicitKeysSection = true;
          if (rest) extractedKeyLines.push(rest);
          continue;
        }
      }

      if (isStandaloneMultiKeyLine(trimmed)) {
        // Check if there are no more question options below, or if this line is strictly multi-key pairs
        const remainingNonEmpty = normalizedLines.slice(i + 1).filter(l => l.trim().length > 0);
        const hasMoreOptionsBelow = remainingNonEmpty.some(l => /^\s*\(?[Aa]\)?[.)\-:]+\s+/.test(l));
        if (!hasMoreOptionsBelow) {
          inExplicitKeysSection = true;
          extractedKeyLines.push(trimmed);
          continue;
        }
      }
    }

    bodyLines.push(line);
  }

  // Also trim trailing consecutive single-pair lines (e.g. "1A\n2B\n3C" at the very bottom)
  while (bodyLines.length > 0) {
    const lastTrimmed = bodyLines[bodyLines.length - 1].trim();
    if (!lastTrimmed) {
      bodyLines.pop();
      continue;
    }
    if (hasSeenOptions && isSingleKeyPairLine(lastTrimmed)) {
      extractedKeyLines.unshift(lastTrimmed);
      bodyLines.pop();
    } else {
      break;
    }
  }

  // Step 2: Parse questions & alternatives from bodyLines
  interface RawParsedItem {
    questionNumber: number | null;
    questionLines: string[];
    options: string[];
    inlineCorrectIndex: number | null;
    explanationLines: string[];
  }

  const rawItems: RawParsedItem[] = [];
  let currentQNumber: number | null = null;
  let currentQLines: string[] = [];
  let currentOpts: string[] = [];
  let currentInlineCorrect: number | null = null;
  let currentExpLines: string[] = [];
  let state: 'IDLE' | 'QUESTION' | 'OPTIONS' | 'EXP' = 'IDLE';

  const commitCurrent = () => {
    if (currentQLines.some(l => l.trim().length > 0) && currentOpts.length >= 2) {
      rawItems.push({
        questionNumber: currentQNumber,
        questionLines: currentQLines,
        options: currentOpts.map(o => o.replace(/\s+/g, ' ').trim()),
        inlineCorrectIndex: currentInlineCorrect,
        explanationLines: currentExpLines
      });
    }
    currentQNumber = null;
    currentQLines = [];
    currentOpts = [];
    currentInlineCorrect = null;
    currentExpLines = [];
    state = 'IDLE';
  };

  const questionStartRegex = /^\s*(?:pregunta\s+|n[°º.]?\s*)?(\d{1,3})\s*[.)\-:]+\s*(.*)$/i;
  const optionLineRegex = /^\s*\(?([A-Ea-e])\)?[.)\-:]+\s*(.*)$/;
  const inlineAnswerRegex = /^\s*(?:respuesta(?:\s+correcta)?|clave|rpta|correcta)\s*[:=\-]\s*\(?([A-Ea-e])\)?[.)]?\s*(.*)$/i;
  const solutionLetterOnlyRegex = /^\s*(?:soluci[oó]n|explicaci[oó]n|resoluci[oó]n|sustento)\s*[:=\-]\s*\(?([A-Ea-e])\)?[.)]?\s*$/i;
  const explanationStartRegex = /^\s*(?:explicaci[oó]n|soluci[oó]n|sustento|resoluci[oó]n)\s*[:=\-]\s*(.*)$/i;

  for (let i = 0; i < bodyLines.length; i++) {
    const rawLine = bodyLines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      if (state === 'QUESTION' && currentQLines.length > 0) {
        currentQLines.push('');
      } else if (state === 'EXP' && currentExpLines.length > 0) {
        currentExpLines.push('');
      }
      continue;
    }

    // Check inline answer line (e.g. "Respuesta: B" or "Clave: C")
    const ansMatch = trimmed.match(inlineAnswerRegex);
    if (ansMatch && state !== 'IDLE') {
      const idx = LETTERS.indexOf(ansMatch[1].toUpperCase() as (typeof LETTERS)[number]);
      if (idx !== -1) {
        currentInlineCorrect = idx;
      }
      if (ansMatch[2] && ansMatch[2].trim()) {
        state = 'EXP';
        currentExpLines.push(ansMatch[2].trim());
      }
      continue;
    }

    // Check "Solución: C" (letter only) vs "Solución: Porque..."
    const solLetterMatch = trimmed.match(solutionLetterOnlyRegex);
    if (solLetterMatch && state !== 'IDLE') {
      const idx = LETTERS.indexOf(solLetterMatch[1].toUpperCase() as (typeof LETTERS)[number]);
      if (idx !== -1) {
        currentInlineCorrect = idx;
      }
      continue;
    }

    const expMatch = trimmed.match(explanationStartRegex);
    if (expMatch && state !== 'IDLE') {
      state = 'EXP';
      if (expMatch[1] && expMatch[1].trim()) {
        currentExpLines.push(expMatch[1].trim());
      }
      continue;
    }

    // Check if this starts a new numbered question (when IDLE or after >= 2 options were collected)
    const qStartMatch = trimmed.match(questionStartRegex);
    if (qStartMatch && (state === 'IDLE' || currentOpts.length >= 2)) {
      if (currentOpts.length >= 2) {
        commitCurrent();
      }
      currentQNumber = parseInt(qStartMatch[1], 10);
      state = 'QUESTION';
      if (qStartMatch[2] && qStartMatch[2].trim()) {
        currentQLines.push(qStartMatch[2].trim());
      }
      continue;
    }

    // Check if this is an option line (A, B, C, D, E)
    const optMatch = trimmed.match(optionLineRegex);
    if (optMatch && (state === 'QUESTION' || state === 'OPTIONS')) {
      const letterIdx = LETTERS.indexOf(optMatch[1].toUpperCase() as (typeof LETTERS)[number]);
      // Strict sequential check prevents "C. Vallejo" in question stem or Option A from breaking
      const isExpectedStart = state === 'QUESTION' && letterIdx === 0;
      const isExpectedNext = state === 'OPTIONS' && letterIdx === currentOpts.length;

      if (isExpectedStart || isExpectedNext) {
        state = 'OPTIONS';
        const splitInline = extractInlineSequentialOptions(letterIdx, optMatch[2].trim());
        currentOpts.push(...splitInline);
        continue;
      }
    }

    // Continuation lines
    if (state === 'IDLE') {
      state = 'QUESTION';
      currentQLines.push(trimmed);
    } else if (state === 'QUESTION') {
      currentQLines.push(trimmed);
    } else if (state === 'OPTIONS') {
      if (currentOpts.length > 0) {
        currentOpts[currentOpts.length - 1] = `${currentOpts[currentOpts.length - 1]} ${trimmed}`.trim();
      }
    } else if (state === 'EXP') {
      currentExpLines.push(trimmed);
    }
  }

  commitCurrent();

  // Step 3: Merge extracted keys + explicit rawKeysText (explicit box overrides inline extracted)
  const extractedKeysRaw = extractedKeyLines.join(' ').trim();
  const inlineParsedKeys = parseAnswerKeys(extractedKeysRaw);
  const explicitParsedKeys = parseAnswerKeys(rawKeysText);

  const combinedByNumber: Record<number, number> = {
    ...inlineParsedKeys.byNumber,
    ...explicitParsedKeys.byNumber
  };
  const combinedPositional: number[] =
    explicitParsedKeys.positional.length > 0
      ? explicitParsedKeys.positional
      : inlineParsedKeys.positional;

  const anyExactNumberMatched = rawItems.some(
    item => item.questionNumber !== null && combinedByNumber[item.questionNumber] !== undefined
  );

  // Step 4: Build final ParsedBulkQuestion list
  const questions: ParsedBulkQuestion[] = rawItems.map((item, idx) => {
    let resolvedKey: number | null = item.inlineCorrectIndex;

    if (resolvedKey === null) {
      if (item.questionNumber !== null && combinedByNumber[item.questionNumber] !== undefined) {
        resolvedKey = combinedByNumber[item.questionNumber];
      } else if (combinedPositional[idx] !== undefined) {
        resolvedKey = combinedPositional[idx];
      } else if (!anyExactNumberMatched && combinedByNumber[idx + 1] !== undefined) {
        resolvedKey = combinedByNumber[idx + 1];
      }
    }

    if (resolvedKey !== null && resolvedKey >= item.options.length) {
      resolvedKey = null;
    }

    return {
      id: `bulk-${idx}-${item.questionNumber ?? 'x'}`,
      questionNumber: item.questionNumber,
      questionText: smartJoinStemLines(item.questionLines, joinWrapped),
      options: item.options,
      correctIndex: resolvedKey,
      hasKey: resolvedKey !== null,
      explanation: item.explanationLines.join('\n').trim()
    };
  });

  return {
    questions,
    parsedKeysByNumber: combinedByNumber,
    positionalKeys: combinedPositional,
    extractedKeysRaw
  };
}
