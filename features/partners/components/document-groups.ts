import { label, vehicleName } from "@/lib/cms/format";
import type { Document, DriverReview } from "./driver-verification";

export type DocumentGroup = {
  key: string;
  title: string;
  sub?: string;
  documents: Document[];
};

/**
 * The driver's own papers first, then one group per vehicle, so a fleet owner's vehicles are never mixed.
 * Vehicles without a driver are not in `review.vehicles`, so we label them from the PR #33
 * `registration_number` and `vehicle_type_code` fields on their documents when present.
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
    const docReg = documents.find(
      (d) => d.registration_number,
    )?.registration_number;
    const docType = documents.find(
      (d) => d.vehicle_type_code,
    )?.vehicle_type_code;
    if (vehicle) {
      const nameOrType =
        vehicleName(vehicle.make, vehicle.model) ||
        (vehicle.vehicle_type_code
          ? label(vehicle.vehicle_type_code)
          : docType
            ? label(docType)
            : undefined);
      groups.push({
        key: id,
        title: vehicle.registration_number,
        sub: nameOrType || undefined,
        documents,
      });
    } else if (docReg) {
      groups.push({
        key: id,
        title: docReg,
        sub: docType
          ? label(docType)
          : id === "unknown"
            ? undefined
            : `ID ${id.slice(0, 8)}`,
        documents,
      });
    } else {
      unnamed += 1;
      groups.push({
        key: id,
        title: `Vehicle ${unnamed} without a driver`,
        sub: docType
          ? label(docType)
          : id === "unknown"
            ? undefined
            : `ID ${id.slice(0, 8)}`,
        documents,
      });
    }
  }
  return groups;
}
