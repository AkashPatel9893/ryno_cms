import { vehicleName } from "@/lib/cms/format";
import type { Document, DriverReview } from "./driver-verification";

export type DocumentGroup = {
  key: string;
  title: string;
  sub?: string;
  documents: Document[];
};

/**
 * The driver's own papers first, then one group per vehicle, so a fleet owner's vehicles are never mixed.
 * Vehicles without a driver are not in `review.vehicles`, so only their documents name them; those are
 * numbered until the backend sends their registration number.
 */
export function documentGroups(
  review: Pick<DriverReview, "documents" | "vehicle_documents" | "vehicles">,
): DocumentGroup[] {
  const groups: DocumentGroup[] = [];
  if (review.documents.length > 0)
    groups.push({
      key: "driver",
      title: "Driver's documents",
      documents: review.documents,
    });

  const byVehicle = new Map<string, Document[]>();
  for (const doc of review.vehicle_documents) {
    const id = doc.vehicle_id ?? "unknown";
    byVehicle.set(id, [...(byVehicle.get(id) ?? []), doc]);
  }
  let unnamed = 0;
  // Vehicles with a driver (named) first, then the owner's vehicles without one.
  const entries = [...byVehicle].sort(
    ([a], [b]) =>
      Number(!review.vehicles.some((v) => v.id === a)) -
      Number(!review.vehicles.some((v) => v.id === b)),
  );
  for (const [id, documents] of entries) {
    const vehicle = review.vehicles.find((v) => v.id === id);
    if (vehicle) {
      groups.push({
        key: id,
        title: vehicle.registration_number,
        sub: vehicleName(vehicle.make, vehicle.model) || undefined,
        documents,
      });
    } else {
      unnamed += 1;
      groups.push({
        key: id,
        title: `Vehicle ${unnamed} without a driver`,
        sub: id === "unknown" ? undefined : `ID ${id.slice(0, 8)}`,
        documents,
      });
    }
  }
  return groups;
}
