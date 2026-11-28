/** Is the point inside the polygon? Boundary points are [lat, lng], as the zones API sends them. */
export function inside(lat: number, lng: number, boundary: [number, number][]) {
  let hit = false;
  for (let i = 0, j = boundary.length - 1; i < boundary.length; j = i++) {
    const [yi, xi] = boundary[i];
    const [yj, xj] = boundary[j];
    if (
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi
    )
      hit = !hit;
  }
  return hit;
}

type Positioned = {
  status: "FREE" | "ON_DELIVERY";
  position: { lat: number; lng: number } | null;
};

/** Online and free drivers inside each zone, by zone id. A driver in two overlapping zones counts in both. */
export function driversByZone(
  zones: { id: string; boundary: [number, number][] }[],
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
