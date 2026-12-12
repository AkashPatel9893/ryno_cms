"use client";
import { api, post, type Actions } from "@/lib/cms/client";

export type VehicleType = {
  id: string;
  code: string;
  display_name: string;
  category: string;
  max_payload_kg: string | number;
  image_url: string | null;
  is_active: boolean;
  requires_commercial_permit: boolean;
  requires_fitness_certificate: boolean;
  cargo_length_cm: number | null;
  cargo_width_cm: number | null;
  cargo_height_cm: number | null;
  sort_order: number | null;
  /** False means activating the type is refused until pricing is set up. Absent on public `/vehicle-types`. */
  has_active_pricing?: boolean;
};

const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];

function assertImageFile(file: File) {
  if (!IMAGE_TYPES.includes(file.type))
    throw new Error("Choose a PNG, JPEG or WEBP image.");
  if (file.size > IMAGE_MAX_BYTES)
    throw new Error("Choose an image up to 5 MB.");
}

function sendVehicleImage(vehicleTypeId: string, file: File) {
  const form = new FormData();
  form.set("file", file);
  return api(`/admin/vehicle-types/${vehicleTypeId}/image`, {
    method: "POST",
    body: form,
  });
}

function parseOptionalCargoCm(form: FormData, name: string): number | null {
  const raw = String(form.get(name) || "").trim();
  if (!raw) return null;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0)
    throw new Error("Cargo dimensions must be whole centimetres above zero.");
  return value;
}

export function editVehicleTypeDialog(actions: Actions, vehicle: VehicleType) {
  const dimension = (value: number | null) =>
    value == null ? "" : String(value);
  actions.dialog({
    title: `Edit ${vehicle.display_name}`,
    body: (
      <p>
        Changes show in the customer and driver apps straight away. The code,
        category and permit rules cannot be changed here.
      </p>
    ),
    fields: [
      {
        name: "display_name",
        label: "Display name",
        required: true,
        value: vehicle.display_name,
      },
      {
        name: "max_payload_kg",
        label: "Maximum payload (kg)",
        required: true,
        type: "number",
        min: "0.01",
        value: String(Number(vehicle.max_payload_kg)),
      },
      {
        name: "cargo_length_cm",
        label: "Cargo length (cm, optional)",
        type: "number",
        min: "1",
        step: "1",
        value: dimension(vehicle.cargo_length_cm),
      },
      {
        name: "cargo_width_cm",
        label: "Cargo width (cm, optional)",
        type: "number",
        min: "1",
        step: "1",
        value: dimension(vehicle.cargo_width_cm),
      },
      {
        name: "cargo_height_cm",
        label: "Cargo height (cm, optional)",
        type: "number",
        min: "1",
        step: "1",
        value: dimension(vehicle.cargo_height_cm),
      },
      {
        name: "sort_order",
        label: "Sort order (lowest shows first)",
        required: true,
        type: "number",
        step: "1",
        value: String(vehicle.sort_order ?? 0),
      },
    ],
    submitLabel: "Save changes",
    submit: async (form) => {
      const displayName = String(form.get("display_name") || "").trim();
      const payload = Number(form.get("max_payload_kg"));
      const sortOrder = Number(form.get("sort_order"));
      if (!displayName || displayName.length > 100)
        throw new Error("Enter a display name of up to 100 characters.");
      if (!Number.isFinite(payload) || payload <= 0)
        throw new Error("Enter a payload greater than zero.");
      if (!Number.isInteger(sortOrder))
        throw new Error("Enter a whole number for sort order.");
      await api(`/admin/vehicle-types/${vehicle.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          display_name: displayName,
          max_payload_kg: payload,
          cargo_length_cm: parseOptionalCargoCm(form, "cargo_length_cm"),
          cargo_width_cm: parseOptionalCargoCm(form, "cargo_width_cm"),
          cargo_height_cm: parseOptionalCargoCm(form, "cargo_height_cm"),
          sort_order: sortOrder,
        }),
      });
      actions.refresh();
      actions.notify(`${displayName} updated.`);
    },
  });
}

export function toggleVehicleTypeDialog(
  actions: Actions,
  vehicle: VehicleType,
) {
  const activating = !vehicle.is_active;
  actions.dialog({
    title: `${activating ? "Activate" : "Deactivate"} ${vehicle.display_name}`,
    body: (
      <p>
        {activating
          ? "Customers will see this vehicle type and drivers can be matched to it."
          : "Customers will no longer see this vehicle type. Existing bookings are not affected."}
        {activating && vehicle.has_active_pricing === false
          ? " This type has no active market-level pricing, so the backend will refuse until pricing is configured."
          : ""}
      </p>
    ),
    submitLabel: activating ? "Activate" : "Deactivate",
    submit: async () => {
      await post(
        `/admin/vehicle-types/${vehicle.id}/${activating ? "activate" : "deactivate"}`,
      );
      actions.refresh();
      actions.notify(
        `${vehicle.display_name} ${activating ? "activated" : "deactivated"}.`,
      );
    },
  });
}

export function createVehicleTypeDialog(actions: Actions) {
  actions.dialog({
    title: "Add vehicle type",
    body: (
      <p>
        Creates an inactive vehicle type so unpriced vehicles never go live
        immediately. Configure a market-level fare card on Pricing, then
        activate it here. Without an image it uses the backend default picture.
      </p>
    ),
    fields: [
      { name: "display_name", label: "Display name", required: true },
      {
        name: "code",
        label: "Unique code (2–32 uppercase letters, numbers or underscores)",
        required: true,
      },
      {
        name: "category",
        label: "Category",
        options: [
          "TWO_WHEELER",
          "THREE_WHEELER",
          "MINI_TRUCK",
          "PICKUP_TRUCK",
          "LARGE_TRUCK",
        ].map((value) => ({ value, label: value.replaceAll("_", " ") })),
      },
      {
        name: "max_payload_kg",
        label: "Maximum payload (kg)",
        type: "number",
        min: "0.01",
        required: true,
      },
      {
        name: "cargo_length_cm",
        label: "Cargo length (cm, optional)",
        type: "number",
        min: "1",
        step: "1",
      },
      {
        name: "cargo_width_cm",
        label: "Cargo width (cm, optional)",
        type: "number",
        min: "1",
        step: "1",
      },
      {
        name: "cargo_height_cm",
        label: "Cargo height (cm, optional)",
        type: "number",
        min: "1",
        step: "1",
      },
      {
        name: "sort_order",
        label: "Sort order (lowest shows first)",
        type: "number",
        step: "1",
        value: "0",
      },
      {
        name: "requires_commercial_permit",
        label: "Commercial permit required?",
        options: [
          { value: "false", label: "No" },
          { value: "true", label: "Yes" },
        ],
      },
      {
        name: "requires_fitness_certificate",
        label: "Fitness certificate required?",
        options: [
          { value: "false", label: "No" },
          { value: "true", label: "Yes" },
        ],
      },
      {
        name: "image",
        label: "Image (optional, PNG, JPEG or WEBP up to 5 MB)",
        type: "file",
        accept: IMAGE_TYPES.join(","),
      },
    ],
    submitLabel: "Create vehicle type",
    submit: async (form) => {
      const code = String(form.get("code") || "")
        .trim()
        .toUpperCase();
      const displayName = String(form.get("display_name") || "").trim();
      const capacity = Number(form.get("max_payload_kg"));
      const sortRaw = String(form.get("sort_order") || "0").trim();
      const sortOrder = sortRaw === "" ? 0 : Number(sortRaw);
      if (!/^[A-Z0-9_]{2,32}$/.test(code))
        throw new Error(
          "Use 2–32 letters, numbers or underscores for the code.",
        );
      if (!displayName || displayName.length > 100)
        throw new Error("Enter a display name of up to 100 characters.");
      if (!Number.isFinite(capacity) || capacity <= 0)
        throw new Error("Enter a payload greater than zero.");
      if (!Number.isInteger(sortOrder))
        throw new Error("Sort order must be a whole number.");
      const cargoLength = parseOptionalCargoCm(form, "cargo_length_cm");
      const cargoWidth = parseOptionalCargoCm(form, "cargo_width_cm");
      const cargoHeight = parseOptionalCargoCm(form, "cargo_height_cm");
      const image = form.get("image");
      const imageFile = image instanceof File && image.size > 0 ? image : null;
      if (imageFile) assertImageFile(imageFile);
      const created = await post<{ id: string }>("/admin/vehicle-types", {
        code,
        display_name: displayName,
        category: form.get("category"),
        max_payload_kg: capacity,
        cargo_length_cm: cargoLength,
        cargo_width_cm: cargoWidth,
        cargo_height_cm: cargoHeight,
        sort_order: sortOrder,
        requires_commercial_permit:
          form.get("requires_commercial_permit") === "true",
        requires_fitness_certificate:
          form.get("requires_fitness_certificate") === "true",
        is_active: false,
      });
      if (imageFile) {
        try {
          await sendVehicleImage(created.id, imageFile);
        } catch (err) {
          actions.refresh();
          actions.notify(
            `Vehicle type created (inactive), but the image upload failed: ${
              err instanceof Error ? err.message : "unknown error"
            }. Use Upload image to retry.`,
          );
          return;
        }
      }
      actions.refresh();
      actions.notify(
        "Vehicle type created as inactive. Configure a market fare card on Pricing, then activate it.",
      );
    },
  });
}

export function createMarketDialog(actions: Actions) {
  actions.dialog({
    title: "Add Operating Market",
    body: (
      <p className="muted">
        Define a new geographical market for service operations and fare rules.
      </p>
    ),
    fields: [
      {
        name: "code",
        label: "Market code (2–16 chars: A–Z, 0–9, _, e.g. BLR, DEL, BOM)",
        required: true,
        placeholder: "BLR",
      },
      {
        name: "name",
        label: "Market name (e.g. Bengaluru, Delhi NCR)",
        required: true,
        placeholder: "Bengaluru",
      },
      {
        name: "state",
        label: "State (e.g. Karnataka, Maharashtra)",
        required: true,
        placeholder: "Karnataka",
      },
      {
        name: "currency",
        label: "Currency (3-letter ISO code)",
        required: true,
        value: "INR",
        placeholder: "INR",
      },
      {
        name: "timezone",
        label: "Timezone",
        required: true,
        value: "Asia/Kolkata",
      },
    ],
    submitLabel: "Create market",
    submit: async (form) => {
      const code = String(form.get("code") || "")
        .trim()
        .toUpperCase();
      const name = String(form.get("name") || "").trim();
      const state = String(form.get("state") || "").trim();
      const currency = String(form.get("currency") || "INR")
        .trim()
        .toUpperCase();
      const timezone = String(form.get("timezone") || "Asia/Kolkata").trim();

      if (!/^[A-Z0-9_]{2,16}$/.test(code))
        throw new Error(
          "Market code must be 2–16 uppercase letters, numbers, or underscores.",
        );
      if (!name || name.length > 100)
        throw new Error("Market name is required (1–100 characters).");
      if (!state || state.length > 100)
        throw new Error("State is required (1–100 characters).");
      if (!/^[A-Z]{3}$/.test(currency))
        throw new Error(
          "Currency must be a 3-letter uppercase code (e.g. INR).",
        );
      if (!timezone) throw new Error("Timezone is required.");

      await post("/admin/markets", {
        code,
        name,
        state,
        currency,
        timezone,
      });
      actions.refresh();
      actions.notify(`Market ${name} (${code}) created.`);
    },
  });
}

/** Opens the file picker, then uploads the picture for a vehicle type (PNG, JPEG or WEBP, up to 5 MB). */
export function uploadVehicleTypeImage(actions: Actions, vehicle: VehicleType) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = IMAGE_TYPES.join(",");
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      assertImageFile(file);
      await sendVehicleImage(vehicle.id, file);
      actions.refresh();
      actions.notify(`${vehicle.display_name} image updated.`);
    } catch (err) {
      actions.notify(
        err instanceof Error ? err.message : "Failed to upload the image.",
      );
    }
  };
  input.click();
}

/** Removes the uploaded picture; the backend then serves its default image for this type. */
export function removeVehicleTypeImageDialog(
  actions: Actions,
  vehicle: VehicleType,
) {
  actions.dialog({
    title: `Remove image for ${vehicle.display_name}`,
    body: (
      <p>
        The uploaded picture is deleted and the app default image is shown for
        this vehicle type instead.
      </p>
    ),
    submitLabel: "Remove image",
    submit: async () => {
      await api(`/admin/vehicle-types/${vehicle.id}/image`, {
        method: "DELETE",
      });
      actions.refresh();
      actions.notify(`${vehicle.display_name} image removed.`);
    },
  });
}
