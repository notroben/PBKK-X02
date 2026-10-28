/** A whole number followed by a unit: s(econds), m(inutes), h(ours) or d(ays). */
export const DURATION_PATTERN = /^[1-9]\d*[smhd]$/;

const SECONDS_PER_UNIT = { s: 1, m: 60, h: 3_600, d: 86_400 } as const;

/** Turns the lifetimes written in `.env` ("15m", "7d") into seconds. */
export function durationToSeconds(text: string): number {
  if (!DURATION_PATTERN.test(text)) {
    throw new Error(
      `"${text}" is not a duration: write a whole number and then s, m, h or d, for example 15m`,
    );
  }
  const unit = text.slice(-1) as keyof typeof SECONDS_PER_UNIT;
  return Number(text.slice(0, -1)) * SECONDS_PER_UNIT[unit];
}
