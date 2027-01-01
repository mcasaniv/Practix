import React from 'react';
import katex from 'katex';
import { AREA_EXAM_CONFIGS, ACADEMIC_STRUCTURE } from './constants';
import { Question, AppDatabase, AcademicArea, TargetArea, TopicResult } from './types';

/**
 * Unbiased Fisher-Yates shuffle that returns a new shuffled array.
 */
export function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Safely renders a LaTeX math expression to an HTML string using KaTeX.
 */
export function renderLatexToString(mathStr: string, isBlock: boolean = false): string | null {
  if (!mathStr || !mathStr.trim()) return null;

  // Clean and normalize escaped backslashes commonly found in JSON data or input (e.g., \\frac -> \frac)
  let normalized = mathStr.trim();
  normalized = normalized.replace(/\\\\([a-zA-Z]+|\{|\}|\[|\]|\(|\)|\\|,|;|!|\^|_)/g, '\\$1');

  // Strip outer $, $$, \( \), \[ \] delimiters so KaTeX renders properly in math mode
  if (normalized.startsWith('$$') && normalized.endsWith('$$') && normalized.length > 3) {
    normalized = normalized.slice(2, -2).trim();
  } else if (normalized.startsWith('$') && normalized.endsWith('$') && normalized.length > 1) {
    normalized = normalized.slice(1, -1).trim();
  } else if (normalized.startsWith('\\(') && normalized.endsWith('\\)') && normalized.length > 3) {
    normalized = normalized.slice(2, -2).trim();
  } else if (normalized.startsWith('\\[') && normalized.endsWith('\\]') && normalized.length > 3) {
    normalized = normalized.slice(2, -2).trim();
  }

  try {
    return katex.renderToString(normalized, {
      displayMode: isBlock,
      throwOnError: false,
      output: 'htmlAndMathml'
    });
  } catch {
    try {
      return katex.renderToString(mathStr.trim(), {
        displayMode: isBlock,
        throwOnError: false,
        output: 'html'
      });
    } catch {
      return null;
    }
  }
}

/**
 * Automatically detects raw LaTeX / KaTeX expressions and wraps them in `$`
 * if they are not already enclosed in standard math delimiters ($$, \[, $, \().
 */
const wrapPlainSegment = (segment: string): string => {
  if (!segment || !segment.trim()) return segment;

  // Check if segment contains LaTeX command patterns
  const latexCommandRegex = /\\(?:frac|dfrac|tfrac|sqrt|cdot|times|pm|mp|sum|prod|int|oint|lim|alpha|beta|gamma|delta|epsilon|zeta|eta|theta|iota|kappa|lambda|mu|nu|xi|pi|rho|sigma|tau|upsilon|phi|chi|psi|omega|Delta|Gamma|Theta|Lambda|Xi|Pi|Sigma|Phi|Psi|Omega|partial|nabla|infty|leq|geq|neq|approx|equiv|propto|sim|rightarrow|leftarrow|Rightarrow|Leftarrow|leftrightarrow|to|text|mathbf|mathit|mathrm|mathbb|vec|bar|hat|widehat|widecheck|dot|ddot|over|binom|left|right|begin|end|sin|cos|tan|sec|csc|cot|arcsin|arccos|arctan|log|ln|exp|circ|degree|parallel|perp|angle|in|notin|subset|cup|cap|emptyset|forall|exists|neg|underline|underbar|overline|triangle|cong)\b/i;

  const hasLatexCommands = latexCommandRegex.test(segment) || /\\([a-zA-Z]+)\{/.test(segment);

  if (!hasLatexCommands) {
    // Check if it's a pure short math formula like "x^2 + y^2 = r^2", "E = mc^2", or "H_2O"
    const isPureMathExpr = /^[a-zA-Z0-9\s()+\-*/=^_.,]*[\^_]\{?[a-zA-Z0-9]+\}?[a-zA-Z0-9\s()+\-*/=^_.,]*$/.test(segment.trim()) &&
      !/[¿?¡!]|\b(el|la|los|las|de|en|un|una|es|por|para|con|del|al|si|y|o|hallar|calcular|mide|vale)\b/i.test(segment) &&
      /[\^_=]/.test(segment);

    if (isPureMathExpr) {
      return `$${segment.trim()}$`;
    }
    return segment;
  }

  // Strip LaTeX commands & balanced args to detect whether surrounding text has Spanish prose
  const strippedOfLatex = segment.replace(/\\[a-zA-Z]+(?:\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}|\[[^[\]]*\])*/g, ' ');
  const hasProsePunctuation = /[¿?¡!]/.test(segment);
  const proseWordRegex = /\b(cu[aá]l|qu[eé]|c[oó]mo|d[oó]nde|por qu[eé]|cu[aá]ndo|indica|se[ñn]ala|selecciona|calcula(?:r)?|halla(?:r)?|determina(?:r)?|encuentra|mide|vale|cumple|verifica|sabiendo|siendo|respectivamente|entonces|luego|adem[aá]s|donde|cuando|como|entre|hasta|desde|cada|todo|todos|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|son|es|el|la|los|las|de|del|en|al|un|una|por|para|con|sin|sobre|seg[uú]n|corresponde|funci[oó]n|concepto|definici[oó]n|enunciado|figura|gr[aá]fico|tri[aá]ngulo|cuadril[aá]tero|segmento|recta|[aá]ngulo|si|y|o|e|u|a|se|su|sus|nos|que)\b/i;
  const hasProseWords = proseWordRegex.test(strippedOfLatex);

  if (!hasProsePunctuation && !hasProseWords) {
    // The entire segment is a mathematical expression/formula (e.g. "(\overline{AB}) + (\overline{BC}) = 12")
    return segment.replace(/^(\s*)([\s\S]*?)(\s*)$/, '$1$$$2$$$3');
  }

  // Mixed Spanish prose + raw LaTeX commands -> wrap each LaTeX expression (including optional enclosing parens like (\overline{AB})) in $...$
  const latexAtom = String.raw`(?:\\[a-zA-Z]+(?:\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}|\[[^[\]]*\])*(?:[\^_](?:\{[^{}]+\}|[a-zA-Z0-9]))*)`;
  const latexOrParenAtom = String.raw`(?:\(\s*${latexAtom}(?:\s*[+\-*/=^_]\s*(?:[a-zA-Z0-9_.]+|${latexAtom}))*\s*\)|${latexAtom})`;
  const inlineExprRegex = new RegExp(
    `((?:[a-zA-Z0-9_()^.+\\-*/]+\\s*=\\s*)?${latexOrParenAtom}(?:[\\^_](?:\\{[^{}]+\\}|[a-zA-Z0-9]))*(?:\\s*[+\\-*/=<>≤≥]\\s*(?:[a-zA-Z0-9_.()]+|${latexOrParenAtom}))*)`,
    'g'
  );

  return segment.replace(inlineExprRegex, '$$$1$$');
};

export function autoWrapRawLatex(input: string): string {
  if (!input || typeof input !== 'string') return '';
  const text = input.trim();
  if (!text) return '';

  // Split by existing math delimiters ($$...$$, \[...\], $...$, \(...\)) so delimited math stays intact
  // while raw LaTeX outside delimiters (e.g. "Si $x=2$, hallar (\overline{AB})") still gets wrapped.
  const delimiterRegex = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\$[^\$\n]+?\$|\\\([\s\S]+?\\\))/g;
  const parts = text.split(delimiterRegex);

  return parts
    .map((part, idx) => (idx % 2 === 1 ? part : wrapPlainSegment(part)))
    .join('');
}

/**
 * Parses basic HTML tags (<b>, <i>, <u>, <strong>, <em>, <ins>) and LaTeX \underline{...}.
 * Ensures underlined words in exam questions and statements are prominently visible in Practix mode and all themes.
 */
function parseBasicFormatting(plainText: string, keyPrefix: string | number): React.ReactNode[] {
  if (!plainText) return [];

  // Normalize LaTeX \underline{...} and \underbar{...} to <u>...</u>
  let normalized = plainText
    .replace(/\\(?:underline|underbar)\s*\{([^}]+)\}/gi, '<u>$1</u>')
    .replace(/\[u\]([\s\S]*?)\[\/u\]/gi, '<u>$1</u>')
    .replace(/<ins(?:\s+[^>]*)?>/gi, '<u>')
    .replace(/<\/ins>/gi, '</u>')
    .replace(/<span[^>]*style="[^"]*text-decoration\s*:\s*underline[^"]*"[^>]*>([\s\S]*?)<\/span>/gi, '<u>$1</u>')
    .replace(/<span[^>]*class="[^"]*underline[^"]*"[^>]*>([\s\S]*?)<\/span>/gi, '<u>$1</u>')
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');

  // Split by supported HTML tags: <b>, </b>, <i>, </i>, <u>, </u>, <strong>, </strong>, <em>, </em>
  const tagRegex = /(<\/?(?:b|i|u|strong|em)(?:\s+[^>]*)?>)/gi;
  const parts = normalized.split(tagRegex);
  const elements: React.ReactNode[] = [];

  let bold = false;
  let italic = false;
  let underline = false;

  parts.forEach((part, i) => {
    const isClose = /^<\//i.test(part);
    const tagMatch = part.match(/^<\/?([a-z]+)/i);
    const tagName = tagMatch ? tagMatch[1].toLowerCase() : '';

    if (tagName === 'b' || tagName === 'strong') {
      bold = !isClose;
    } else if (tagName === 'i' || tagName === 'em') {
      italic = !isClose;
    } else if (tagName === 'u') {
      underline = !isClose;
    } else if (part) {
      if (underline) {
        let className = 'practix-underlined-text';
        if (bold) className += ' font-bold';
        if (italic) className += ' italic';

        elements.push(
          <u
            key={`${keyPrefix}-fmt-${i}`}
            className={className.trim()}
            title="Palabra subrayada"
          >
            {part}
          </u>
        );
      } else {
        let className = '';
        if (bold) className += ' font-bold';
        if (italic) className += ' italic';

        if (className) {
          elements.push(
            <span key={`${keyPrefix}-fmt-${i}`} className={className.trim()}>
              {part}
            </span>
          );
        } else {
          elements.push(<React.Fragment key={`${keyPrefix}-fmt-${i}`}>{part}</React.Fragment>);
        }
      }
    }
  });

  return elements;
}

/**
 * Renders both LaTeX mathematical formulas ($...$, $$...$$, \[...\], \(...\))
 * and text formatting (bold, italic, underline) cleanly without mutating the real DOM.
 */
export function renderMathAndHtml(rawText: string): React.ReactNode {
  if (!rawText) return "";

  // Auto-wrap raw LaTeX commands and standalone formulas in math delimiters
  const text = autoWrapRawLatex(rawText);

  // Regex to detect LaTeX formula delimiters:
  // 1: $$...$$ (Display)
  // 2: \[...\] (Display)
  // 3: $...$ (Inline)
  // 4: \(...\) (Inline)
  const mathRegex = /(?:\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\$([^\$\n]+?)\$|\\\(([\s\S]+?)\\\))/g;

  const result: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let partIdx = 0;

  while ((match = mathRegex.exec(text)) !== null) {
    const matchIndex = match.index;

    // Text prior to the math formula
    if (matchIndex > lastIndex) {
      const plainText = text.substring(lastIndex, matchIndex);
      result.push(
        <React.Fragment key={`txt-${partIdx++}`}>
          {parseBasicFormatting(plainText, partIdx)}
        </React.Fragment>
      );
    }

    // Determine formula content and display mode
    const displayBlock = match[1] !== undefined ? match[1] : match[2];
    const inlineMath = match[3] !== undefined ? match[3] : match[4];

    if (displayBlock !== undefined) {
      const html = renderLatexToString(displayBlock, true);
      if (html) {
        result.push(
          <span
            key={`math-block-${partIdx++}`}
            className="katex-display-container my-3 block overflow-x-auto text-center py-1 select-text"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      } else {
        result.push(
          <span key={`raw-block-${partIdx++}`} className="font-mono text-sm text-amber-500 my-1 block text-center">
            {match[0]}
          </span>
        );
      }
    } else if (inlineMath !== undefined) {
      const html = renderLatexToString(inlineMath, false);
      if (html) {
        result.push(
          <span
            key={`math-inline-${partIdx++}`}
            className="katex-inline-container inline-block align-middle px-0.5 select-text"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      } else {
        result.push(
          <span key={`raw-inline-${partIdx++}`} className="font-mono text-sm text-amber-500">
            {match[0]}
          </span>
        );
      }
    }

    lastIndex = mathRegex.lastIndex;
  }

  // Trailing text
  if (lastIndex < text.length) {
    const remainingText = text.substring(lastIndex);
    result.push(
      <React.Fragment key={`txt-end-${partIdx}`}>
        {parseBasicFormatting(remainingText, partIdx)}
      </React.Fragment>
    );
  }

  return <>{result}</>;
}

export function parseHTMLTags(text: string): React.ReactNode {
  if (!text) return "";
  return renderMathAndHtml(text);
}

export function getQuestionWeek(q: { week?: number; topic?: string }): number | undefined {
  if (typeof q.week === 'number' && !isNaN(q.week) && q.week > 0) {
    return q.week;
  }
  if (q.topic) {
    const match = q.topic.match(/(?:semana|sem|s)\s*0*(\d+)/i);
    if (match && match[1]) {
      const num = parseInt(match[1], 10);
      if (!isNaN(num) && num > 0) return num;
    }
  }
  return undefined;
}

export function getQuestionProcess(q: { process?: string }): string {
  if (q && q.process && typeof q.process === 'string' && q.process.trim()) {
    return q.process.trim();
  }
  return 'Ceprunsa I Fase 2027';
}

/**
 * Dynamically retrieves all available processes from the questions database,
 * intelligently sorted from newest year (2027, 2026, 2025, 2017...) down,
 * followed by special exams and custom decks.
 */
export function getAvailableProcesses(questions: { process?: string }[] = []): string[] {
  const set = new Set<string>();
  
  // Base current processes
  set.add('Ceprunsa I Fase 2027');
  set.add('Ceprunsa II Fase 2027');
  set.add('Ceprequintos 2027');
  
  // Add any processes present in questions
  questions.forEach(q => {
    const p = getQuestionProcess(q);
    if (p) set.add(p);
  });

  return Array.from(set).sort((a, b) => {
    // Put "Mazo Propio" at the end
    const aIsCustom = a.toLowerCase().includes('propio') || a.toLowerCase().includes('sin cepre');
    const bIsCustom = b.toLowerCase().includes('propio') || b.toLowerCase().includes('sin cepre');
    if (aIsCustom && !bIsCustom) return 1;
    if (!aIsCustom && bIsCustom) return -1;

    // Extract years if present
    const yearA = a.match(/\b(19\d\d|20\d\d)\b/);
    const yearB = b.match(/\b(19\d\d|20\d\d)\b/);
    if (yearA && yearB) {
      const yA = parseInt(yearA[1], 10);
      const yB = parseInt(yearB[1], 10);
      if (yA !== yB) return yB - yA; // Newest first
    }
    if (yearA && !yearB) return -1;
    if (!yearA && yearB) return 1;

    return a.localeCompare(b);
  });
}

/**
 * Returns a concise, readable short name for display on buttons and badges.
 */
export function getProcessShortName(processName?: string): string {
  if (!processName) return 'General';
  const trimmed = processName.trim();
  
  if (trimmed.toLowerCase().includes('propio') || trimmed.toLowerCase().includes('sin cepre') || trimmed.toLowerCase().includes('personalizado')) {
    return 'Mazo Propio';
  }
  if (trimmed.toLowerCase().includes('ceprequintos') || trimmed.toLowerCase().includes('quintos')) {
    const yearMatch = trimmed.match(/\b\d{4}\b/);
    return yearMatch ? `Quintos ${yearMatch[0]}` : 'Ceprequintos';
  }
  
  // Replace long "Ceprunsa" prefix if year is visible
  let short = trimmed.replace(/^Ceprunsa\s+/i, '');
  return short;
}

export function getProcessBadgeStyle(processName?: string): { bg: string; text: string; border: string; icon: string } {
  const p = processName ? processName.toLowerCase() : '';

  // Custom decks (Sin Cepre)
  if (p.includes('propio') || p.includes('personalizado') || p.includes('sin cepre') || p.includes('libre')) {
    return {
      bg: 'bg-purple-50 dark:bg-purple-950/60',
      text: 'text-purple-700 dark:text-purple-300',
      border: 'border-purple-200 dark:border-purple-800',
      icon: ''
    };
  }

  // 2026 processes
  if (p.includes('2026')) {
    if (p.includes('ii fase') || p.includes('2 fase') || p.includes('segunda')) {
      return {
        bg: 'bg-teal-50 dark:bg-teal-950/60',
        text: 'text-teal-700 dark:text-teal-300',
        border: 'border-teal-200 dark:border-teal-800',
        icon: ''
      };
    }
    return {
      bg: 'bg-cyan-50 dark:bg-cyan-950/60',
      text: 'text-cyan-700 dark:text-cyan-300',
      border: 'border-cyan-200 dark:border-cyan-800',
      icon: ''
    };
  }

  // 2025 processes
  if (p.includes('2025')) {
    return {
      bg: 'bg-emerald-50 dark:bg-emerald-950/60',
      text: 'text-emerald-700 dark:text-emerald-300',
      border: 'border-emerald-200 dark:border-emerald-800',
      icon: ''
    };
  }

  // 2024 processes
  if (p.includes('2024')) {
    return {
      bg: 'bg-sky-50 dark:bg-sky-950/60',
      text: 'text-sky-700 dark:text-sky-300',
      border: 'border-sky-200 dark:border-sky-800',
      icon: ''
    };
  }

  // 2017 or historical processes
  if (p.includes('2017') || p.includes('anterior') || p.includes('historico') || /\b(201\d|202[0-3])\b/.test(p)) {
    return {
      bg: 'bg-amber-50 dark:bg-amber-950/60',
      text: 'text-amber-800 dark:text-amber-300',
      border: 'border-amber-200 dark:border-amber-800',
      icon: ''
    };
  }

  // II Fase 2027
  if (p.includes('ii fase') || p.includes('2 fase') || p.includes('segunda')) {
    return {
      bg: 'bg-emerald-50 dark:bg-emerald-950/60',
      text: 'text-emerald-700 dark:text-emerald-300',
      border: 'border-emerald-200 dark:border-emerald-800',
      icon: ''
    };
  }

  // Ceprequintos 2027
  if (p.includes('ceprequintos') || p.includes('quintos') || p.includes('5tos')) {
    return {
      bg: 'bg-amber-50 dark:bg-amber-950/60',
      text: 'text-amber-700 dark:text-amber-300',
      border: 'border-amber-200 dark:border-amber-800',
      icon: ''
    };
  }

  // Default or Ceprunsa I Fase 2027
  return {
    bg: 'bg-blue-50 dark:bg-blue-950/60',
    text: 'text-blue-700 dark:text-blue-300',
    border: 'border-blue-200 dark:border-blue-800',
    icon: ''
  };
}

/**
 * Formats question statements:
 * - Renders mathematical formulas ($...$, $$...$$) and HTML tags.
 * - Extracts and removes markdown images (![alt](url)) from inside the text so they
 *   are ALWAYS rendered cleanly below (después de) the statement text.
 */
export function formatQuestionText(text: string): React.ReactNode {
  if (!text) return "";

  // 1. Extract all markdown images: ![alt](url)
  const imgRegex = /!\[(.*?)\]\((.*?)\)/g;
  const extractedImages: { alt: string; url: string }[] = [];
  let match: RegExpExecArray | null;

  while ((match = imgRegex.exec(text)) !== null) {
    if (match[2] && match[2].trim()) {
      extractedImages.push({
        alt: match[1] || 'Ilustración del enunciado',
        url: match[2].trim()
      });
    }
  }

  // 2. Remove markdown image tags from the text so text flows cleanly without embedded images
  const textWithoutImages = text.replace(imgRegex, '').trim();

  const renderedContent = renderMathAndHtml(textWithoutImages || text);

  // If no images were inside the text, just return the formatted text
  if (extractedImages.length === 0) {
    return renderedContent;
  }

  // If there are images, render text first and images ALWAYS below (después) del enunciado
  return (
    <div className="space-y-3">
      <div className="leading-relaxed">
        {renderedContent}
      </div>
      <div className="flex flex-col items-center gap-3 pt-2">
        {extractedImages.map((img, i) => (
          <img
            key={`md-img-${i}`}
            src={img.url}
            alt={img.alt}
            className="my-2 max-w-full h-auto rounded-2xl shadow-md border border-gray-200 dark:border-slate-800 max-h-[350px] object-contain mx-auto block bg-white dark:bg-slate-950/60 p-1"
            referrerPolicy="no-referrer"
          />
        ))}
      </div>
    </div>
  );
}

/**
 * Returns the effective academic subject for a question.
 * If the question is an official exam (course === 'Exámenes' or subject === 'Simulacros Oficiales'),
 * it returns targetSubject if present, otherwise returns subject.
 */
export function getEffectiveQuestionSubject(q: Question): string {
  if (q.targetSubject && q.targetSubject.trim()) {
    return q.targetSubject.trim();
  }
  return q.subject;
}

/**
 * Normalizes subject names so legacy variants like "Historia del Perú" and
 * "Historia Universal" resolve transparently to the unified "Historia" subject.
 */
export function normalizeSubjectName(subject?: string): string {
  const trimmed = (subject || '').trim();
  if (!trimmed) return '';
  const lower = trimmed
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (
    lower === 'historia' ||
    lower === 'historia del peru' ||
    lower === 'historia peruana' ||
    lower === 'historia universal'
  ) {
    return 'Historia';
  }
  return trimmed;
}

/**
 * Compares two subject names accounting for unified legacy variants (e.g. Historia).
 */
export function matchesSubject(a?: string, b?: string): boolean {
  if (!a || !b) return false;
  return normalizeSubjectName(a).toLowerCase() === normalizeSubjectName(b).toLowerCase();
}

/**
 * Retrieves a topic result for a subject and topic, merging or falling back to
 * legacy keys (e.g. "Historia del Perú|..." or "Historia Universal|...") when
 * viewing the unified "Historia" subject.
 */
export function getTopicResultForSubject(
  results: Record<string, TopicResult> | undefined,
  subjectName: string,
  topicName: string
): TopicResult | undefined {
  if (!results) return undefined;
  const norm = normalizeSubjectName(subjectName);
  const candidateSubjects =
    norm === 'Historia'
      ? ['Historia', 'Historia del Perú', 'Historia del Peru', 'Historia Peruana', 'Historia Universal']
      : [subjectName];

  const seenKeys = new Set<string>();
  const matches: TopicResult[] = [];
  for (const subj of candidateSubjects) {
    const key = `${subj}|${topicName}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      const res = results[key];
      if (res && res.total > 0) {
        matches.push(res);
      }
    }
  }

  if (matches.length === 0) {
    return results[`${norm}|${topicName}`] || results[`${subjectName}|${topicName}`];
  }
  if (matches.length === 1) return matches[0];

  const canonical = results[`${norm}|${topicName}`];
  if (canonical && canonical.total > 0) {
    return canonical;
  }

  const sortedByLatest = [...matches].sort((a, b) => (b.lastPracticedAt || 0) - (a.lastPracticedAt || 0));
  const latest = sortedByLatest[0];
  const combinedScore = matches.reduce((sum, m) => sum + m.score, 0);
  const combinedTotal = matches.reduce((sum, m) => sum + m.total, 0);
  return {
    score: combinedScore,
    total: combinedTotal,
    timesPracticed: matches.reduce((sum, m) => sum + (m.timesPracticed ?? (m.total > 0 ? 1 : 0)), 0),
    classicPracticesCount: matches.reduce((sum, m) => sum + (m.classicPracticesCount ?? 0), 0),
    gamePracticesCount: matches.reduce((sum, m) => sum + (m.gamePracticesCount ?? 0), 0),
    lastPracticedAt: latest.lastPracticedAt,
    bestScore: matches.reduce((sum, m) => sum + (m.bestScore ?? m.score), 0),
    history: matches.flatMap(m => m.history || []).sort((a, b) => a.date - b.date)
  };
}

/**
 * Returns the official score weight for a given academic subject and admission area.
 */
export function getOfficialSubjectWeight(
  subject: string,
  area: 'Biomédicas' | 'Ingenierías' | 'Sociales' = 'Biomédicas'
): number {
  const config = AREA_EXAM_CONFIGS[area] || AREA_EXAM_CONFIGS['Biomédicas'];
  const normSubject = normalizeSubjectName(subject);
  for (const [catName, cat] of Object.entries(config)) {
    if (cat.subjects.some(s => matchesSubject(s, normSubject)) || matchesSubject(catName, normSubject)) {
      return cat.weight;
    }
  }
  return 1.25;
}

export interface ExamSubjectScoreBreakdown {
  subject: string;
  correct: number;
  total: number;
  earnedPoints: number;
  maxPoints: number;
}

export interface ExamScoreSummary {
  earnedPoints: number;
  maxPoints: number;
  estimatedScore100: number;
  isFullScale100: boolean;
  correctCount: number;
  totalQuestions: number;
  accuracyPercent: number;
  areaLabel: string;
  subjectBreakdown: ExamSubjectScoreBreakdown[];
}

export function isExamCourseContext(params: {
  courseName?: string;
  subjectName?: string;
  questions?: Question[];
}): boolean {
  const { courseName, subjectName, questions = [] } = params;
  if (
    courseName === 'Exámenes' ||
    subjectName === 'Simulacros Oficiales' ||
    subjectName === 'Exámenes Simulacros'
  ) {
    return true;
  }
  return questions.some(
    (q) =>
      Boolean(q) &&
      (q.course === 'Exámenes' ||
        q.subject === 'Simulacros Oficiales' ||
        q.subject === 'Exámenes Simulacros' ||
        (typeof q.weight === 'number' && q.weight > 0))
  );
}

export function getExamQuestionWeight(
  q: Question,
  fallbackArea: string = 'Biomédicas'
): number {
  if (typeof q.weight === 'number' && q.weight > 0 && !Number.isNaN(q.weight)) {
    return q.weight;
  }
  let resolvedArea: 'Biomédicas' | 'Ingenierías' | 'Sociales' =
    fallbackArea === 'Ingenierías' || fallbackArea === 'Sociales' ? fallbackArea : 'Biomédicas';
  if (q.area === 'Biomédicas' || q.area === 'Ingenierías' || q.area === 'Sociales') {
    resolvedArea = q.area;
  } else if (Array.isArray(q.areas) && q.areas.length === 1) {
    const first = q.areas[0];
    if (first === 'Biomédicas' || first === 'Ingenierías' || first === 'Sociales') {
      resolvedArea = first;
    }
  }
  const subj = q.targetSubject || q.subject;
  return getOfficialSubjectWeight(subj, resolvedArea);
}

export function calculateExamScoreSummary(
  questions: Question[],
  answers: Record<string, number>,
  fallbackArea: string = 'Biomédicas'
): ExamScoreSummary {
  const safeFallbackArea: 'Biomédicas' | 'Ingenierías' | 'Sociales' =
    fallbackArea === 'Ingenierías' || fallbackArea === 'Sociales' ? fallbackArea : 'Biomédicas';
  const validQuestions = (questions || []).filter((q): q is Question => Boolean(q));
  let earnedPoints = 0;
  let maxPoints = 0;
  let correctCount = 0;
  const breakdownMap = new Map<string, ExamSubjectScoreBreakdown>();
  const specificAreas = new Set<'Biomédicas' | 'Ingenierías' | 'Sociales'>();

  validQuestions.forEach((q) => {
    const w = getExamQuestionWeight(q, safeFallbackArea);
    const isCorrect = Boolean(q.id && answers[q.id] === q.correctIndex);

    maxPoints += w;
    if (isCorrect) {
      earnedPoints += w;
      correctCount += 1;
    }

    if (q.area === 'Biomédicas' || q.area === 'Ingenierías' || q.area === 'Sociales') {
      specificAreas.add(q.area);
    }

    const subjLabel = normalizeSubjectName(q.targetSubject || q.subject || 'General');
    const existing = breakdownMap.get(subjLabel) || {
      subject: subjLabel,
      correct: 0,
      total: 0,
      earnedPoints: 0,
      maxPoints: 0
    };
    existing.total += 1;
    existing.maxPoints += w;
    if (isCorrect) {
      existing.correct += 1;
      existing.earnedPoints += w;
    }
    breakdownMap.set(subjLabel, existing);
  });

  const totalQuestions = validQuestions.length;
  const estimatedScore100 = maxPoints > 0 ? (earnedPoints / maxPoints) * 100 : 0;
  const accuracyPercent = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;
  const isFullScale100 = maxPoints >= 99.5 && maxPoints <= 100.5;
  const areaLabel =
    specificAreas.size === 1
      ? Array.from(specificAreas)[0]
      : specificAreas.size > 1
      ? 'Multicarrera'
      : safeFallbackArea;

  return {
    earnedPoints,
    maxPoints,
    estimatedScore100,
    isFullScale100,
    correctCount,
    totalQuestions,
    accuracyPercent,
    areaLabel,
    subjectBreakdown: Array.from(breakdownMap.values())
  };
}

export const ALL_ACADEMIC_SUBJECTS: string[] = [
  'Aritmética',
  'Álgebra',
  'Geometría',
  'Trigonometría',
  'Física',
  'Química',
  'Biología',
  'Lenguaje',
  'Literatura',
  'Historia',
  'Geografía',
  'Cívica',
  'Psicología',
  'Filosofía',
  'Razonamiento Matemático',
  'Razonamiento Verbal',
  'Raz. Lógico',
  'Comprensión Lectora',
  'Inglés',
  'Inglés Lectura'
];

export const ACADEMIC_AREAS: AcademicArea[] = ['Biomédicas', 'Ingenierías', 'Sociales', 'Todas'];

/**
 * Returns the assigned area for a question. Defaults to 'Biomédicas' for legacy questions.
 */
export function getQuestionArea(q: Question): AcademicArea {
  if (Array.isArray(q.areas) && q.areas.length > 0) {
    if (q.areas.length >= 3) return 'Todas';
    return q.areas[0];
  }
  if (q.area === 'Biomédicas' || q.area === 'Ingenierías' || q.area === 'Sociales' || q.area === 'Todas') {
    return q.area;
  }
  return 'Biomédicas'; // Default for pre-existing questions as specified by user
}

/**
 * Returns all areas where a question applies (can be 1, 2, or 3 areas).
 */
export function getQuestionAreas(q: Question): TargetArea[] {
  if (Array.isArray(q.areas) && q.areas.length > 0) {
    const valid = q.areas.filter(a => a === 'Biomédicas' || a === 'Ingenierías' || a === 'Sociales');
    if (valid.length > 0) return valid;
  }
  if (q.area === 'Todas') {
    return ['Biomédicas', 'Ingenierías', 'Sociales'];
  }
  if (q.area === 'Ingenierías') return ['Ingenierías'];
  if (q.area === 'Sociales') return ['Sociales'];
  return ['Biomédicas'];
}

/**
 * Checks if a question matches a selected filter area.
 * Questions tagged as 'Todas' or belonging to multiple areas match any target area they include.
 */
export function matchesQuestionArea(q: Question, targetArea: TargetArea | 'ALL' | AcademicArea): boolean {
  if (targetArea === 'ALL' || targetArea === 'Todas') return true;
  const qAreas = getQuestionAreas(q);
  return qAreas.includes(targetArea as TargetArea);
}

/**
 * Visual styling and iconography for admission areas.
 */
export function getAreaBadgeStyle(area?: string) {
  switch (area) {
    case 'Biomédicas':
      return {
        bg: 'bg-emerald-50 dark:bg-emerald-950/60',
        text: 'text-emerald-700 dark:text-emerald-300',
        border: 'border-emerald-200 dark:border-emerald-800',
        dot: 'bg-emerald-500',
        icon: '🧬',
        name: 'Biomédicas'
      };
    case 'Ingenierías':
      return {
        bg: 'bg-blue-50 dark:bg-blue-950/60',
        text: 'text-blue-700 dark:text-blue-300',
        border: 'border-blue-200 dark:border-blue-800',
        dot: 'bg-blue-500',
        icon: '⚙️',
        name: 'Ingenierías'
      };
    case 'Sociales':
      return {
        bg: 'bg-purple-50 dark:bg-purple-950/60',
        text: 'text-purple-700 dark:text-purple-300',
        border: 'border-purple-200 dark:border-purple-800',
        dot: 'bg-purple-500',
        icon: '⚖️',
        name: 'Sociales'
      };
    case 'Todas':
    default:
      return {
        bg: 'bg-amber-50 dark:bg-amber-950/60',
        text: 'text-amber-700 dark:text-amber-300',
        border: 'border-amber-200 dark:border-amber-800',
        dot: 'bg-amber-500',
        icon: '🌐',
        name: 'Todas las áreas'
      };
  }
}

/**
 * Normalizes any question object regardless of key order, property aliases
 * (Spanish/English), or missing optional fields.
 */
export function normalizeQuestionObject(item: any): Question | null {
  if (!item || typeof item !== 'object') return null;

  const questionText = (
    item.questionText ??
    item.pregunta ??
    item.enunciado ??
    item.q ??
    item.texto ??
    ''
  ).toString().trim();

  // Resolve options
  let rawOptions = item.options ?? item.opciones ?? item.alternativas ?? item.respuestas;
  let options: string[] = [];
  if (Array.isArray(rawOptions)) {
    options = rawOptions.map(o => (o !== null && o !== undefined ? o.toString().trim() : ''));
  } else if (item.A !== undefined || item.a !== undefined) {
    options = [
      (item.A ?? item.a ?? '').toString().trim(),
      (item.B ?? item.b ?? '').toString().trim(),
      (item.C ?? item.c ?? '').toString().trim(),
      (item.D ?? item.d ?? '').toString().trim(),
      (item.E ?? item.e ?? '').toString().trim()
    ].filter(Boolean);
  }

  if (!questionText || options.length < 2) return null;

  // Resolve correctIndex
  let correctIndex = 0;
  const rawCorrect = item.correctIndex ?? item.clave ?? item.respuesta ?? item.correcta ?? item.rpta;
  if (typeof rawCorrect === 'number') {
    correctIndex = rawCorrect;
  } else if (typeof rawCorrect === 'string') {
    const trimmed = rawCorrect.trim().toUpperCase();
    if (['A', 'B', 'C', 'D', 'E'].includes(trimmed)) {
      correctIndex = trimmed.charCodeAt(0) - 65;
    } else if (!isNaN(parseInt(trimmed, 10))) {
      const num = parseInt(trimmed, 10);
      correctIndex = num >= 1 && num <= 5 ? num - 1 : num;
    }
  }

  // Resolve subject & course
  let subject = normalizeSubjectName((item.subject ?? item.materia ?? '').toString().trim());
  let course = (item.course ?? item.curso ?? '').toString().trim();

  // If subject is known in ACADEMIC_STRUCTURE, infer course if missing
  if (!course && subject) {
    const found = ACADEMIC_STRUCTURE.find(c => c.subjects.some(s => s.toLowerCase() === subject.toLowerCase()));
    if (found) {
      course = found.name;
      const normSubj = found.subjects.find(s => s.toLowerCase() === subject.toLowerCase());
      if (normSubj) subject = normSubj;
    }
  }

  // Fallbacks
  if (!course) course = 'Ciencias';
  if (!subject) subject = 'General';

  const topic = (item.topic ?? item.tema ?? 'General').toString().trim();
  const explanation = (
    item.explanation ??
    item.explicacion ??
    item.solucion ??
    item.solucionario ??
    item.resolucion ??
    ''
  ).toString().trim();

  const process = (
    item.process ??
    item.proceso ??
    item.fase ??
    item.cepre ??
    'Ceprunsa I Fase 2027'
  ).toString().trim();

  let week: number | undefined = undefined;
  const rawWeek = item.week ?? item.semana;
  if (rawWeek !== undefined && rawWeek !== null && rawWeek !== '') {
    const parsedWeek = Number(rawWeek);
    if (!isNaN(parsedWeek)) week = parsedWeek;
  }

  return {
    id: item.id && typeof item.id === 'string' && item.id.trim() ? item.id.trim() : crypto.randomUUID(),
    course,
    subject,
    topic,
    questionText,
    options,
    correctIndex: Math.max(0, Math.min(correctIndex, options.length - 1)),
    explanation,
    process,
    week,
    order: typeof item.order === 'number' ? item.order : 999,
    createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
    imageUrl: item.imageUrl || item.imagen || undefined,
    readingTextId: item.readingTextId || undefined,
    optionsImageUrls: item.optionsImageUrls || undefined,
    explanationImageUrl: item.explanationImageUrl || undefined,
    targetSubject: item.targetSubject || undefined,
    areas: (() => {
      if (Array.isArray(item.areas) && item.areas.length > 0) {
        return item.areas.map((a: any) => {
          const str = String(a).toLowerCase();
          if (str.includes('biomed') || str.includes('bioméd')) return 'Biomédicas';
          if (str.includes('ingenier') || str.includes('ing')) return 'Ingenierías';
          if (str.includes('social') || str.includes('soc')) return 'Sociales';
          return null;
        }).filter(Boolean) as any;
      }
      return undefined;
    })(),
    area: (() => {
      const raw = item.area ?? item.areaPostulacion ?? item.areaAdmision ?? item.practicaArea;
      if (typeof raw === 'string') {
        const lower = raw.trim().toLowerCase();
        if (lower.includes('bioméd') || lower.includes('biomed')) return 'Biomédicas';
        if (lower.includes('ingenier') || lower.includes('ing')) return 'Ingenierías';
        if (lower.includes('social') || lower.includes('soc')) return 'Sociales';
        if (lower.includes('tod') || lower.includes('comun') || lower.includes('común')) return 'Todas';
      }
      return item.area || 'Biomédicas';
    })(),
    weight: item.weight ? Number(item.weight) : undefined
  };
}

export interface ImportResult {
  database: AppDatabase;
  importedCount: number;
  mode: 'REPLACE_ALL' | 'MERGED_QUESTIONS';
}

/**
 * Universal JSON parser that handles:
 * - Questions with properties in ANY order
 * - Raw arrays: [ {...}, {...} ]
 * - Full database backup objects: { questions: [...], results: {...} }
 * - Question collections: { questions: [...] } or { preguntas: [...] }
 * - Un-bracketed object lists: { ... }, { ... }
 * - JSON Lines (one JSON per line)
 */
export function parseAndNormalizeImport(
  jsonStrOrObj: any,
  currentDb: AppDatabase
): ImportResult {
  let parsed: any = jsonStrOrObj;

  if (typeof jsonStrOrObj === 'string') {
    let text = jsonStrOrObj.trim();
    if (!text) {
      throw new Error("El contenido del archivo JSON está vacío.");
    }

    try {
      parsed = JSON.parse(text);
    } catch (e1) {
      // 1. Try wrapping un-bracketed list with [ ... ]
      if ((text.startsWith('{') && text.endsWith('}')) || text.includes('},\n{') || text.includes('},\r\n{') || text.includes('},{')) {
        try {
          parsed = JSON.parse(`[${text.replace(/,\s*$/, '')}]`);
        } catch {
          // Continue to JSON Lines fallback
        }
      }

      // 2. Try JSON Lines (one object per line)
      if (!parsed) {
        const lineObjects: any[] = [];
        const lines = text.split('\n');
        for (const line of lines) {
          const l = line.trim();
          if (!l) continue;
          try {
            const obj = JSON.parse(l.replace(/,\s*$/, ''));
            if (obj && typeof obj === 'object') lineObjects.push(obj);
          } catch {
            // ignore non-json line
          }
        }
        if (lineObjects.length > 0) {
          parsed = lineObjects;
        } else {
          throw new Error("Formato de JSON inválido. Verifica que sea un JSON válido o una lista de preguntas entre [ ... ].");
        }
      }
    }
  }

  // Case 1: Raw array of questions [ { ... }, { ... } ]
  if (Array.isArray(parsed)) {
    const validQuestions = parsed.map(normalizeQuestionObject).filter(Boolean) as Question[];
    if (validQuestions.length === 0) {
      throw new Error("No se encontraron preguntas válidas en el archivo JSON.");
    }

    // Merge into current database (avoid duplicate ids or update existing)
    const existingMap = new Map((currentDb.questions || []).map(q => [q.id, q]));
    validQuestions.forEach(q => existingMap.set(q.id, q));

    return {
      database: {
        ...currentDb,
        questions: Array.from(existingMap.values())
      },
      importedCount: validQuestions.length,
      mode: 'MERGED_QUESTIONS'
    };
  }

  // Case 2: Object containing an array under questions, preguntas, data, items
  if (parsed && typeof parsed === 'object') {
    const rawList = parsed.questions || parsed.preguntas || parsed.data || parsed.items;
    if (Array.isArray(rawList)) {
      const validQuestions = rawList.map(normalizeQuestionObject).filter(Boolean) as Question[];
      
      // If it's a full backup object (has results, flashcards, or readingTexts)
      if (parsed.results !== undefined || parsed.flashcards !== undefined || parsed.readingTexts !== undefined) {
        return {
          database: {
            ...currentDb,
            ...parsed,
            questions: validQuestions
          },
          importedCount: validQuestions.length,
          mode: 'REPLACE_ALL'
        };
      } else {
        // It's a question pack object: merge with current database
        const existingMap = new Map((currentDb.questions || []).map(q => [q.id, q]));
        validQuestions.forEach(q => existingMap.set(q.id, q));
        return {
          database: {
            ...currentDb,
            questions: Array.from(existingMap.values())
          },
          importedCount: validQuestions.length,
          mode: 'MERGED_QUESTIONS'
        };
      }
    }

    // Case 3: A single question object: { "course": ..., "questionText": ... }
    const singleQ = normalizeQuestionObject(parsed);
    if (singleQ) {
      const existingMap = new Map((currentDb.questions || []).map(q => [q.id, q]));
      existingMap.set(singleQ.id, singleQ);
      return {
        database: {
          ...currentDb,
          questions: Array.from(existingMap.values())
        },
        importedCount: 1,
        mode: 'MERGED_QUESTIONS'
      };
    }
  }

  throw new Error("Formato de JSON no reconocido como banco de preguntas ni copia de seguridad.");
}

/**
 * Detects if a token is a fraction (LaTeX \frac{a}{b}, simple division "5/2" or unicode "½").
 */
export const parseFractionToken = (text: string): { numerator: string; denominator: string } | null => {
  if (!text) return null;
  const trimmed = text.trim();

  // Case 1: Simple LaTeX \frac{num}{den} without nested LaTeX commands/subscripts/superscripts
  const fracMatch = /^\\frac\{([^{}]+)\}\{([^{}]+)\}$/.exec(trimmed);
  if (fracMatch) {
    const num = fracMatch[1].trim();
    const den = fracMatch[2].trim();
    if (!/[\\^_${}]/.test(num) && !/[\\^_${}]/.test(den)) {
      return { numerator: num, denominator: den };
    }
    return null;
  }

  // Case 2: Unicode fractions
  const unicodeMap: Record<string, [string, string]> = {
    '½': ['1', '2'],
    '⅓': ['1', '3'],
    '¼': ['1', '4'],
    '¾': ['3', '4'],
    '⅔': ['2', '3'],
    '⅕': ['1', '5'],
    '⅖': ['2', '5'],
    '⅗': ['3', '5'],
    '⅘': ['4', '5'],
    '⅙': ['1', '6'],
    '⅚': ['5', '6'],
    '⅛': ['1', '8'],
    '⅜': ['3', '8'],
    '⅝': ['5', '8'],
    '⅞': ['7', '8'],
  };
  if (unicodeMap[trimmed]) {
    const [num, den] = unicodeMap[trimmed];
    return { numerator: num, denominator: den };
  }

  // Case 3: Simple division A/B (e.g. "5/2", "1/2", "3/4", "v/t", "m/s", "(a+b)/2")
  // Avoid matching entire equations or LaTeX expressions containing '=' or '$' or '\' or space-padded operators
  if (/[=$\\<>]/.test(trimmed) || /\s[+\-*·×÷]\s/.test(trimmed)) {
    return null;
  }
  const slashParts = trimmed.split('/');
  if (slashParts.length === 2 && slashParts[0].trim().length > 0 && slashParts[1].trim().length > 0) {
    return { numerator: slashParts[0].trim(), denominator: slashParts[1].trim() };
  }

  return null;
};

/**
 * Visual token renderer for formula blocks:
 * Renders fractions vertically with numerator over denominator and horizontal vinculum bar,
 * and renders LaTeX/KaTeX expressions (including $x_2$, \widehat{abc}, \frac, etc.).
 */
export const FormulaTokenRenderer: React.FC<{
  text: string;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}> = ({ text, className = '', size = 'md' }) => {
  const frac = parseFractionToken(text);

  if (frac) {
    const numSize = size === 'sm' ? 'text-[10px]' : size === 'lg' ? 'text-xs sm:text-sm' : 'text-[11px] sm:text-xs';
    const denSize = size === 'sm' ? 'text-[10px]' : size === 'lg' ? 'text-xs sm:text-sm' : 'text-[11px] sm:text-xs';
    const minW = size === 'sm' ? 'min-w-[12px]' : 'min-w-[16px]';

    return (
      <span className={`inline-flex flex-col items-center justify-center align-middle text-center mx-0.5 leading-none select-none font-mono ${className}`}>
        <span className={`${numSize} font-bold px-1 border-b-[1.5px] border-current pb-0.5 w-full text-center ${minW}`}>
          {frac.numerator}
        </span>
        <span className={`${denSize} font-bold px-1 pt-0.5 w-full text-center ${minW}`}>
          {frac.denominator}
        </span>
      </span>
    );
  }

  const trimmed = text.trim();
  const dollarCount = (trimmed.match(/\$/g) || []).length;

  // Multi-span math like "$x_2$ + $y_1$" or mixed text/math -> use renderMathAndHtml
  if (dollarCount > 2 || (dollarCount >= 1 && !(trimmed.startsWith('$') && trimmed.endsWith('$')))) {
    return <span className={`inline-block align-middle select-none ${className}`}>{renderMathAndHtml(trimmed)}</span>;
  }

  // Render LaTeX if contains LaTeX backslash commands, superscripts, subscripts, braces, or math $ delimiters
  if (trimmed.includes('\\') || trimmed.includes('^') || trimmed.includes('_') || trimmed.includes('$') || trimmed.includes('{')) {
    const html = renderLatexToString(trimmed);
    if (html) {
      return <span className={`inline-block align-middle select-none ${className}`} dangerouslySetInnerHTML={{ __html: html }} />;
    }
  }

  return <span className={className}>{text}</span>;
};
