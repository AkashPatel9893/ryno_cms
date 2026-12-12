/** Coerce numeric or Decimal-string coordinates safely. */
export function toCoord(value: unknown): number | null {
  if (value == null || value === "") return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

/** Is the point inside the polygon? Boundary points are [lat, lng], as the zones API sends them. */
export function inside(
  lat: number | string,
  lng: number | string,
  boundary: [number | string, number | string][],
) {
  const latNum = toCoord(lat);
  const lngNum = toCoord(lng);
  if (latNum == null || lngNum == null || boundary.length < 3) return false;
  let hit = false;
  for (let i = 0, j = boundary.length - 1; i < boundary.length; j = i++) {
    const yi = Number(boundary[i][0]);
    const xi = Number(boundary[i][1]);
    const yj = Number(boundary[j][0]);
    const xj = Number(boundary[j][1]);
    if (
      !Number.isFinite(yi) ||
      !Number.isFinite(xi) ||
      !Number.isFinite(yj) ||
      !Number.isFinite(xj)
    )
      continue;
    if (
      yi > latNum !== yj > latNum &&
      lngNum < ((xj - xi) * (latNum - yi)) / (yj - yi) + xi
    )
      hit = !hit;
  }
  return hit;
}

type Positioned = {
  status: "FREE" | "ON_DELIVERY";
  position: { lat: number | string; lng: number | string } | null;
};

/** Online and free drivers inside each zone, by zone id. A driver in two overlapping zones counts in both. */
export function driversByZone(
  zones: { id: string; boundary: [number | string, number | string][] }[],
  drivers: Positioned[],
) {
  const counts = new Map<string, { online: number; free: number }>();
  for (const z of zones) {
    const c = { online: 0, free: 0 };
    if (z.boundary.length >= 3)
      for (const d of drivers)
        if (d.position && inside(d.position.lat, d.position.lng, z.boundary)) {
          c.online += 1;
          if (d.status === "FREE") c.free += 1;
        }
    counts.set(z.id, c);
  }
  return counts;
}
