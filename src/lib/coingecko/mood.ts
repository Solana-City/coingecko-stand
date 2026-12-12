/**
 * The market mood's look, shared by the stand's panel (React) and the stand
 * building's screen (canvas): one colour ramp, one set of words, one set of
 * gecko faces, so the two never disagree.
 */

export type MoodKey = "extreme_fear" | "fear" | "neutral" | "greed" | "extreme_greed";

export function moodKey(v: number): MoodKey {
  if (v <= 25) return "extreme_fear";
  if (v <= 45) return "fear";
  if (v <= 55) return "neutral";
  if (v <= 75) return "greed";
  return "extreme_greed";
}

export function moodColor(v: number): string {
  if (v <= 25) return "#ff4d4d";
  if (v <= 45) return "#ff8c42";
  if (v <= 55) return "#ffd166";
  if (v <= 75) return "#b7e928";
  return "#14f195";
}

/** The sentiment CoinGecko sent, when it is one we know; otherwise the one the number implies. */
export function moodOf(sentiment: string, value: number): MoodKey {
  return (sentiment in MOOD_WORD ? sentiment : moodKey(value)) as MoodKey;
}

export const MOOD_WORD: Record<MoodKey, string> = {
  extreme_fear: "PANIC",
  fear: "SCARED",
  neutral: "CALM",
  greed: "GREEDY",
  extreme_greed: "EUPHORIC",
};

/** One line on how traders feel. Never a hint about what to do or where prices go. */
export const MOOD_LINE: Record<MoodKey, string> = {
  extreme_fear: "Traders are very scared today.",
  fear: "Traders are nervous today.",
  neutral: "Traders are calm today.",
  greed: "Traders are feeling greedy today.",
  extreme_greed: "Traders are very excited today.",
};

/** The artist's CoinGecko art: the faces of the mood and the stand's icons. */
export const CG_ART = "/assets/coingecko";
export const moodImage = (key: MoodKey) => `${CG_ART}/mood-${key}.png`;
