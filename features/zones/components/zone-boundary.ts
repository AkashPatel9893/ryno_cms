export const MAX_BOUNDARY_POINTS = 500;

export function roundCoord(value: number): number {
  return Number(value.toFixed(6));
}

/** Formats `[lat, lng][]` pairs into one `"latitude, longitude"` line per vertex. */
export function formatBoundary(points: [number, number][]): string {
  return points
    .map(([lat, lng]) => `${roundCoord(lat)}, ${roundCoord(lng)}`)
    .join("\n");
}

/** Lenient parser used for live map preview while the user types or pastes coordinates. */
export function extractValidPoints(text: string): [number, number][] {
  const result: [number, number][] = [];
  for (const rawLine of text.split(/\n|;/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const parts = line.split(/[,\s]+/).map(Number);
    if (parts.length !== 2) continue;
    const [lat, lng] = parts;
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      Math.abs(lat) > 90 ||
      Math.abs(lng) > 180
    ) {
      continue;
    }
    result.push([lat, lng]);
    if (result.length >= MAX_BOUNDARY_POINTS) break;
  }
  return result;
}

/** Strict validator: `"12.97, 77.59"` per line (lat, lng), between 3 and 500 points. */
export function parseBoundary(text: string): [number, number][] | string {
  const points = text
    .split(/\n|;/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.split(/[,\s]+/).map(Number));
  if (points.length < 3) return "Add at least three points.";
  if (points.length > MAX_BOUNDARY_POINTS)
    return `Use at most ${MAX_BOUNDARY_POINTS} points.`;
  for (const [i, p] of points.entries()) {
    const [lat, lng] = p;
    if (
      p.length !== 2 ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      Math.abs(lat) > 90 ||
      Math.abs(lng) > 180
    )
      return `Point ${i + 1} isn't "latitude, longitude".`;
  }
  return points as [number, number][];
}
