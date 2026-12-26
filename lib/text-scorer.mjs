const PHRASE_SCORES = [
  // Top / Exceptional (8.8-9.5)
  ["nearly instantaneous", 9.2],
  ["nearly infinite", 9.3],
  ["nearly perfect", 9.3],
  ["best-in-class", 9.3],
  ["top-notch", 9.0],
  ["extremely responsive", 9.0],
  ["extremely low", 8.9],
  ["extremely well", 8.9],
  ["incredibly well", 8.9],
  ["remarkably well", 8.9],
  ["exceptionally well", 9.1],
  ["exceptionally", 9.1],
  ["outstandingly", 9.2],
  ["outstanding", 9.2],
  ["phenomenally", 9.2],
  ["phenomenal", 9.2],
  ["exceptional", 9.1],
  ["remarkably", 8.9],
  ["remarkable", 8.9],
  ["fully compatible", 9.0],
  ["incredibly", 8.9],
  ["incredible", 9.0],
  ["fantastically", 9.0],
  ["fantastic", 9.0],
  ["amazingly", 9.0],
  ["amazing", 9.0],
  ["perfectly", 9.2],
  ["perfect", 9.4],
  ["stellar", 9.0],
  ["brilliantly", 8.8],
  ["brilliant", 8.8],
  ["terrific", 8.6],
  ["superbly", 9.1],
  ["superb", 9.1],

  // Strong Positive (7.8-8.7)
  ["removes 24p and 25p judder", 8.8],
  ["removes judder from all", 8.8],
  ["removes judder from most", 8.0],
  ["removes 25p judder", 7.8],
  ["removes 24p judder", 7.8],
  ["no distracting haloing", 8.6],
  ["no noticeable difference", 8.2],
  ["no noticeable overshoot", 8.4],
  ["no noticeable impact", 8.0],
  ["no micro judder", 8.4],
  ["deep, inky blacks", 8.8],
  ["deep and inky", 8.8],
  ["very impressive", 8.7],
  ["crystal-clear", 8.6],
  ["truly shines", 8.7],
  ["excellent job", 8.7],
  ["great job", 8.2],
  ["no blooming", 8.6],
  ["no haloing", 8.6],
  ["no stutter", 8.6],
  ["no difference", 8.2],
  ["no impact", 8.2],
  ["no noticeable", 8.3],
  ["barely any impact", 8.2],
  ["very little stutter", 8.0],
  ["sleek and modern", 7.8],
  ["easily overcomes", 8.2],
  ["won't even notice", 7.8],
  ["performs well", 7.8],
  ["works well", 7.8],
  ["very well", 8.0],
  ["really well", 8.0],
  ["very good", 8.0],
  ["really good", 8.0],
  ["very comfortable", 8.0],
  ["excellently", 8.6],
  ["excellent", 8.6],
  ["impressively", 8.3],
  ["impressive", 8.3],
  ["no blur", 8.5],
  ["vibrant", 7.9],
  ["accurately", 7.8],
  ["accurate", 7.8],
  ["great", 8.0],

  // Positive (6.8-7.6)
  ["relatively little stutter", 7.6],
  ["much less motion blur", 7.6],
  ["barely noticeable", 7.6],
  ["hardly noticeable", 7.6],
  ["not very noticeable", 7.4],
  ["very minor issue", 7.2],
  ["little stutter", 7.5],
  ["good job", 7.5],
  ["very minor", 7.2],
  ["it's minor", 7.0],
  ["few minor", 7.0],
  ["isn't an issue", 7.6],
  ["aren't an issue", 7.6],
  ["not an issue", 7.6],
  ["well-built", 7.5],
  ["comfortable", 7.3],
  ["responsive", 7.4],
  ["capable", 7.2],
  ["solid", 7.4],
  ["good", 7.3],

  // Mild Positive / Neutral-Positive (5.5-6.8)
  ["aren't too inconsistent", 6.2],
  ["not too inconsistent", 6.2],
  ["isn't too inconsistent", 6.2],
  ["just a bit jittery", 5.5],
  ["isn't perfect", 6.2],
  ["aren't perfect", 6.2],
  ["not perfect", 6.2],
  ["reasonably well", 6.8],
  ["fairly well", 6.8],
  ["fairly good", 6.8],
  ["pretty good", 6.8],
  ["decent job", 6.5],
  ["respectable", 6.5],
  ["satisfactory", 5.9],
  ["acceptably", 5.9],
  ["acceptable", 5.9],
  ["isn't as bad", 5.8],
  ["aren't as bad", 5.8],
  ["not as bad", 5.8],
  ["decently", 6.5],
  ["passable", 5.9],
  ["all right", 5.7],
  ["alright", 5.7],
  ["average", 5.5],
  ["adequately", 5.8],
  ["adequate", 5.8],
  ["decent", 6.5],
  ["fair", 5.6],
  ["okay", 5.7],
  ["ok", 5.7],

  // Soft Negative / Mediocre (4.0-5.2)
  ["mixed usage", null],
  ["noticeable stutter", 4.6],
  ["noticeably softer", 5.0],
  ["quite noticeable", 4.5],
  ["still noticeable", 4.8],
  ["not very comfortable", 4.5],
  ["not very impressive", 4.6],
  ["not very accurate", 4.4],
  ["not bright enough", 4.3],
  ["not very bright", 4.2],
  ["not impressive", 4.4],
  ["not the best", 4.9],
  ["not the most", 4.8],
  ["not very good", 4.5],
  ["not very well", 4.4],
  ["not as good", 5.2],
  ["not suitable", 4.0],
  ["aren't ideal", 4.5],
  ["isn't ideal", 4.5],
  ["not ideal", 4.5],
  ["not great", 4.6],
  ["not good", 4.0],
  ["not well", 4.2],
  ["just okay", 5.0],
  ["only okay", 5.0],
  ["visible blurriness", 4.0],
  ["blurriness", 4.2],
  ["blurry", 4.0],
  ["jittery", 4.4],
  ["underwhelming", 4.4],
  ["unremarkable", 4.8],
  ["inconsistently", 4.5],
  ["inconsistent", 4.5],
  ["unimpressive", 4.4],
  ["lackluster", 4.4],
  ["suboptimal", 4.2],
  ["distractingly", 4.3],
  ["distracting", 4.3],
  ["washed out", 4.2],
  ["step down", 4.6],
  ["mediocre", 4.7],
  ["limited", 4.6],
  ["lacking", 4.3],
  ["muffled", 4.2],
  ["muddy", 4.2],
  ["harsh", 4.2],
  ["tinny", 4.0],
  ["so-so", 4.7],
  ["mixed", 5.0],
  ["lacks", 4.4],

  // Negative (2.8-4.1)
  ["unable to remove judder", 3.8],
  ["doesn't get very bright", 3.8],
  ["doesn't remove judder", 3.8],
  ["can't dim precisely", 3.8],
  ["very distracting", 3.6],
  ["makes it worse", 3.4],
  ["below average", 3.9],
  ["disappointingly", 3.7],
  ["disappointing", 3.7],
  ["very blurry", 3.0],
  ["very slow", 3.0],
  ["poor job", 3.4],
  ["bad job", 2.8],
  ["struggles", 3.8],
  ["sub-par", 3.7],
  ["sub par", 3.7],
  ["subpar", 3.7],
  ["weak", 3.8],
  ["poorly", 3.4],
  ["poor", 3.4],

  // Strongly Negative (1.5-2.8)
  ["extremely blurry", 2.4],
  ["extremely slow", 2.5],
  ["terrible job", 2.0],
  ["very poorly", 2.4],
  ["very poor", 2.4],
  ["very bad", 2.2],
  ["terribly", 1.9],
  ["terrible", 1.9],
  ["horribly", 1.8],
  ["horrible", 1.8],
  ["unusable", 1.5],
  ["atrocious", 1.8],
  ["abysmal", 1.6],
  ["dismal", 2.4],
  ["awfully", 2.0],
  ["awful", 2.0],
  ["badly", 2.7],
  ["bad", 2.7],
];

// Longest phrases first so negations/modifiers ("not good", "very poor", "just okay")
// consume spans before shorter substrings ("good", "poor", "okay").
function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const COMPILED_PHRASES = [...PHRASE_SCORES]
  .sort((a, b) => b[0].length - a[0].length)
  .map(([phrase, score]) => ({
    phrase,
    score,
    regex: new RegExp(`\\b${escapeRegex(phrase)}\\b`, "gi"),
  }));

const ENTITY_MAP = {
  "&amp;": "&",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
  "&nbsp;": " ",
  "&lt;": "<",
  "&gt;": ">",
};

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

function mean(values) {
  if (!values.length) return null;
  let sum = 0;
  for (const v of values) sum += v;
  return sum / values.length;
}

export function stripHtmlToText(html) {
  if (!html || typeof html !== "string") return "";
  return html
    .replace(/<\/(?:p|li|div|h[1-6]|tr|ul|ol)\s*>/gi, " ")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&(amp|quot|apos|nbsp|lt|gt|#39);/gi, (match) => {
      return ENTITY_MAP[match.toLowerCase()] ?? match;
    })
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function getScoreTier(score) {
  if (typeof score !== "number" || !Number.isFinite(score)) {
    return { label: null, level: null };
  }
  if (score >= 8.5) return { label: "Excellent", level: "high" };
  if (score >= 7.5) return { label: "Great", level: "high" };
  if (score >= 6.8) return { label: "Good", level: "high" };
  if (score >= 6.0) return { label: "Decent", level: "mid" };
  if (score >= 5.0) return { label: "Okay", level: "mid" };
  if (score >= 4.0) return { label: "Mediocre", level: "low" };
  if (score >= 3.0) return { label: "Poor", level: "low" };
  return { label: "Bad", level: "low" };
}

function findPhraseMatches(sentence) {
  const occupied = new Uint8Array(sentence.length);
  const matches = [];

  for (const entry of COMPILED_PHRASES) {
    entry.regex.lastIndex = 0;
    let m;
    while ((m = entry.regex.exec(sentence)) !== null) {
      const start = m.index;
      const end = start + m[0].length;
      let overlaps = false;
      for (let i = start; i < end; i += 1) {
        if (occupied[i]) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;
      for (let i = start; i < end; i += 1) {
        occupied[i] = 1;
      }
      if (entry.score !== null) {
        matches.push({
          index: start,
          phrase: entry.phrase,
          score: entry.score,
        });
      }
    }
  }

  matches.sort((a, b) => a.index - b.index);
  return matches;
}

export function scoreReviewText(htmlOrText) {
  const plain = stripHtmlToText(htmlOrText);
  if (!plain) {
    return { score: null, label: null, level: null, matchedTerms: [] };
  }

  let sentences = plain.split(/(?<=[.!?])\s+/).filter(Boolean);
  while (sentences.length > 1 && /^note:/i.test(sentences[0])) {
    sentences = sentences.slice(1);
  }

  const perSentence = sentences.map((s) => findPhraseMatches(s));
  let leadIndex = 0;
  if (perSentence[0]?.length === 0 && perSentence[1]?.length > 0) {
    leadIndex = 1;
  }

  const leadMatches = perSentence[leadIndex] || [];
  const bodyMatches = [];
  for (let i = 0; i < perSentence.length; i += 1) {
    if (i === leadIndex) continue;
    bodyMatches.push(...perSentence[i]);
  }

  const allMatches = [...leadMatches, ...bodyMatches];
  if (allMatches.length === 0) {
    return { score: null, label: null, level: null, matchedTerms: [] };
  }

  let raw;
  if (leadMatches.length > 0 && bodyMatches.length > 0) {
    const leadAvg = mean(leadMatches.map((m) => m.score));
    const bodyAvg = mean(bodyMatches.map((m) => m.score));
    raw = leadAvg + clamp((bodyAvg - leadAvg) * 0.25, -1.0, 1.0);
  } else {
    raw = mean(allMatches.map((m) => m.score));
  }

  const score = round1(clamp(raw, 1.0, 9.8));
  const { label, level } = getScoreTier(score);

  const seen = new Set();
  const matchedTerms = [];
  for (const m of allMatches) {
    if (seen.has(m.phrase)) continue;
    seen.add(m.phrase);
    matchedTerms.push(m.phrase);
    if (matchedTerms.length >= 6) break;
  }

  return { score, label, level, matchedTerms };
}

export function computeOverallRating({
  usageScores = [],
  performanceScores = [],
  categories = [],
} = {}) {
  const activeUsage = usageScores.filter(
    (s) => !s?.isUnscored && typeof s?.effectiveScore === "number"
  );
  const activePerf = performanceScores.filter(
    (s) => !s?.isUnscored && typeof s?.effectiveScore === "number"
  );

  const usageFallback = activeUsage.length
    ? activeUsage
    : usageScores.filter((s) => typeof s?.effectiveScore === "number");
  const perfFallback = activePerf.length
    ? activePerf
    : performanceScores.filter((s) => typeof s?.effectiveScore === "number");

  const usageAvgRaw = mean(usageFallback.map((s) => s.effectiveScore));
  const perfAvgRaw = mean(perfFallback.map((s) => s.effectiveScore));
  const usageAverage = usageAvgRaw !== null ? round1(usageAvgRaw) : null;
  const performanceAverage = perfAvgRaw !== null ? round1(perfAvgRaw) : null;

  let score = null;
  let isEstimated = false;
  let sectionsScored = 0;

  if (usageAverage !== null && performanceAverage !== null) {
    score = round1(usageAverage * 0.55 + performanceAverage * 0.45);
    sectionsScored = usageFallback.length + perfFallback.length;
    isEstimated =
      usageFallback.some((s) => s.isEstimated) ||
      perfFallback.some((s) => s.isEstimated);
  } else if (usageAverage !== null) {
    score = usageAverage;
    sectionsScored = usageFallback.length;
    isEstimated = usageFallback.some((s) => s.isEstimated);
  } else if (performanceAverage !== null) {
    score = performanceAverage;
    sectionsScored = perfFallback.length;
    isEstimated = perfFallback.some((s) => s.isEstimated);
  } else {
    const catEntries = (categories || []).filter(
      (c) => typeof c?.effectiveScore === "number" || typeof c?.estimatedScore === "number"
    );
    if (catEntries.length > 0) {
      const catAvg = mean(
        catEntries.map((c) =>
          typeof c.effectiveScore === "number" ? c.effectiveScore : c.estimatedScore
        )
      );
      score = catAvg !== null ? round1(catAvg) : null;
      sectionsScored = catEntries.length;
      isEstimated = catEntries.some((c) => c.isEstimated !== false);
    }
  }

  const { label, level } = getScoreTier(score);
  return {
    score,
    label,
    level,
    isEstimated: score !== null ? isEstimated : false,
    usageAverage,
    performanceAverage,
    sectionsScored,
  };
}
