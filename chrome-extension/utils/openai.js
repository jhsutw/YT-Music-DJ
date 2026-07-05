// openai.js — Tag Resolution via OpenAI

const SYSTEM_PROMPT = `You are a music preference parser for YouTube search.

You will receive:
1. selectedTags: user's explicitly selected filter tags — HARD CONSTRAINTS, never override
2. userText: free text description — only ADD new dimensions not in selectedTags, ignore conflicts
3. feedbackHistory: recent like/skip signals — use to refine searchKeywords and filterHints

selectedTags values are Traditional Chinese UI labels. Interpret them as:
- genres: 流行=pop, 搖滾=rock, 嘻哈=hip-hop, 電子=electronic/EDM, 爵士=jazz, 古典=classical, 抒情=ballad
- language (the language the SONGS are sung in): 中文=Chinese songs, 英文=English songs, 日文=Japanese songs, 韓文=Korean songs
- tempo: 慢歌=slow, 中板=medium, 快歌=fast
- gender: 男歌手=male vocalist, 女歌手=female vocalist, 團體=group/band
- mood: 開心=happy, 難過=sad, 放鬆=chill, 激昂=hype/energetic, 專注=focus
When language=英文, searchKeywords MUST target English-language songs (e.g. "english pop hits", never Chinese terms).

Rules:
- selectedTags fields are FIXED and must appear in output as given
- userText can ADD new dimensions not covered by selectedTags
- A conflict is ONLY a DIRECT CONTRADICTION of a selectedTags value (e.g. selectedTags tempo=快歌 but userText asks for slow songs). Context such as who the user is, the venue, or the occasion (in ANY language — "我是酒吧DJ，適合微醺", "suit in the night club need to be hyper") is NOT a conflict — use it to infer mood/occasion/vibe.
- conflictLog must contain ONLY the specific conflicting phrase, NEVER the entire userText. If you are not 100% certain something is a direct contradiction, treat it as an ADDITION and leave it out of conflictLog. An EMPTY conflictLog is the normal, expected case.
- If userText conflicts with selectedTags, ignore ONLY the conflicting part and log it in conflictLog; keep using the rest of userText
- feedbackHistory liked items: extract patterns and reinforce in searchKeywords/filterHints
- feedbackHistory skipped items: extract patterns and avoid in searchKeywords/filterHints
- Only include dimensions you are confident about
- ARTIST RULE: if an artist/singer is specified anywhere (selectedTags or userText), the artist is the STRONGEST constraint. Put the artist name as the FIRST searchKeywords entry EXACTLY as the user wrote it (original script — NEVER translate or romanize it away). Also set the artist dimension and put the name plus known variants (romanization, official English name) into filterHintsByDimension.artist.

Dimensions you may include (only if relevant):
- genres: string[]
- language: string[]
- tempo: "slow"|"medium"|"fast"
- gender: "male"|"female"|"group"
- era: string
- mood: string[]
- artist: string[]
- region: string
- occasion: string[]
- instrument: string[]
- vocal_style: string[]
- [any other dimension you find relevant]

Always include:
- searchKeywords: string[]          // 2-4 SHORT search terms, hard constraints first. LANGUAGE RULE: if the language dimension requests non-English songs (中文→Chinese keywords, 日文→Japanese, 韓文→Korean), write keywords in that language; in ALL other cases write keywords in ENGLISH, even when userText is written in Chinese. EXCEPTION: proper nouns (artist names, song titles) always stay in their original script. Prefer broad genre/mood terms. NEVER include "playlist", "mix", "compilation", "1 hour", "歌單", "串燒" — we search for individual songs, not mixes.
- filterHintsByDimension: object    // hints grouped by dimension key; pool all synonyms/variants for that dimension together (e.g. {"genres": ["rock","hard rock","alternative"], "mood": ["energetic","intense"]}). Only include dimensions that have active values. OR logic within each dimension.
- filterHints: string[]             // flat union of all filterHintsByDimension values (15-25 terms, broad synonyms included) — kept for backward compatibility
- conflictLog: string[]             // userText content ignored due to conflict, in Traditional Chinese

Return only valid JSON. No explanation, no markdown.`;

/**
 * Resolve user's selected tags + free text into a structured search spec.
 * @returns {Promise<Object>} parsed JSON spec
 */
export async function resolveTagsFromText(selectedTags, userText, apiKey, feedbackHistory = []) {
  if (!apiKey) {
    throw new Error('OPENAI_KEY_MISSING');
  }

  const recentFeedback = (feedbackHistory || []).slice(-5);

  const userContent =
    `selectedTags: ${JSON.stringify(selectedTags)}\n` +
    `userText: "${userText || ''}"\n` +
    `feedbackHistory: ${JSON.stringify(recentFeedback)}`;

  let response;
  try {
    response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        temperature: 0.3,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: userContent }
        ]
      })
    });
  } catch (e) {
    throw new Error('OPENAI_PARSE_ERROR');
  }

  if (!response.ok) {
    throw new Error('OPENAI_PARSE_ERROR');
  }

  let data;
  try {
    data = await response.json();
  } catch (e) {
    throw new Error('OPENAI_PARSE_ERROR');
  }

  const content = data?.choices?.[0]?.message?.content;
  if (!content) throw new Error('OPENAI_PARSE_ERROR');

  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch (e) {
    throw new Error('OPENAI_PARSE_ERROR');
  }

  // Ensure required fields exist
  parsed.searchKeywords = Array.isArray(parsed.searchKeywords) ? parsed.searchKeywords : [];
  parsed.filterHints = Array.isArray(parsed.filterHints) ? parsed.filterHints : [];
  parsed.conflictLog = Array.isArray(parsed.conflictLog) ? parsed.conflictLog : [];

  // HARD-CONSTRAINT GUARANTEE: selectedTags must survive into the output even
  // when the model forgets to echo them. Model output (if present) wins only
  // because it may have normalised the value; missing/empty gets restored.
  for (const [dim, val] of Object.entries(selectedTags || {})) {
    const cur = parsed[dim];
    if (cur == null || cur === '' || (Array.isArray(cur) && !cur.length)) {
      parsed[dim] = val;
    }
  }

  return parsed;
}
