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
  sort_order: number;
  /** Shown first and larger in the customer app. Missing until the backend supports it. */
  is_recommended?: boolean;
  /** False means activating the type is refused until pricing is set up. */
  has_active_pricing: boolean;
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
        value: String(Number(vehicle.max_payload_kg)),
      },
      {
        name: "cargo_length_cm",
        label: "Cargo length (cm)",
        type: "number",
        value: dimension(vehicle.cargo_length_cm),
      },
      {
        name: "cargo_width_cm",
        label: "Cargo width (cm)",
        type: "number",
        value: dimension(vehicle.cargo_width_cm),
      },
      {
        name: "cargo_height_cm",
        label: "Cargo height (cm)",
        type: "number",
        value: dimension(vehicle.cargo_height_cm),
      },
      {
        name: "sort_order",
        label: "Sort order (lowest shows first)",
        required: true,
        type: "number",
        value: String(vehicle.sort_order),
      },
      {
        name: "is_recommended",
        label: "Recommended (shown first and larger in the customer app)",
        options: [
          { value: "no", label: "No" },
          { value: "yes", label: "Yes" },
        ],
        value: vehicle.is_recommended ? "yes" : "no",
      },
    ],
    submitLabel: "Save changes",
    submit: async (form) => {
      const displayName = String(form.get("display_name") || "").trim();
      const payload = Number(form.get("max_payload_kg"));
      const sortOrder = Number(form.get("sort_order"));
      const recommended = form.get("is_recommended") === "yes";
      const backendHasRecommended = "is_recommended" in vehicle;
      if (recommended && !backendHasRecommended)
        throw new Error(
          "The backend cannot save Recommended yet. It is listed in BACKEND_TODO.md.",
        );
      if (!displayName || displayName.length > 100)
        throw new Error("Enter a display name of up to 100 characters.");
      if (!Number.isFinite(payload) || payload <= 0)
        throw new Error("Enter a payload greater than zero.");
      if (!Number.isInteger(sortOrder) || sortOrder < 0)
        throw new Error("Enter a whole sort order of zero or more.");
      const size = (name: string) => {
        const raw = String(form.get(name) || "").trim();
        if (!raw) return null;
        const value = Number(raw);
        if (!Number.isInteger(value) || value <= 0)
          throw new Error("Cargo sizes must be whole centimetres above zero.");
        return value;
      };
      await api(`/admin/vehicle-types/${vehicle.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          display_name: displayName,
          max_payload_kg: payload,
          cargo_length_cm: size("cargo_length_cm"),
          cargo_width_cm: size("cargo_width_cm"),
          cargo_height_cm: size("cargo_height_cm"),
          sort_order: sortOrder,
          ...(backendHasRecommended ? { is_recommended: recommended } : {}),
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
        {activating && !vehicle.has_active_pricing
          ? " This type has no active pricing, so the backend will refuse until pricing is configured."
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
        This creates an active vehicle type visible in the apps. Configure its
        pricing separately before customers book it. Without an image it uses
        the backend default picture.
      </p>
    ),
    fields: [
      { name: "display_name", label: "Display name", required: true },
      {
        name: "code",
        label: "Unique code (uppercase letters, numbers or underscores)",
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
        required: true,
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
      if (!/^[A-Z0-9_]{2,32}$/.test(code))
        throw new Error(
          "Use 2–32 letters, numbers or underscores for the code.",
        );
      if (!displayName || displayName.length > 100)
        throw new Error("Enter a display name of up to 100 characters.");
      if (!Number.isFinite(capacity) || capacity <= 0)
        throw new Error("Enter a payload greater than zero.");
      const image = form.get("image");
      const imageFile = image instanceof File && image.size > 0 ? image : null;
      if (imageFile) assertImageFile(imageFile);
      const created = await post<{ id: string }>("/admin/vehicle-types", {
        code,
        display_name: displayName,
        category: form.get("category"),
        max_payload_kg: capacity,
        requires_commercial_permit:
          form.get("requires_commercial_permit") === "true",
        requires_fitness_certificate:
          form.get("requires_fitness_certificate") === "true",
        is_active: true,
      });
      if (imageFile) {
        try {
          await sendVehicleImage(created.id, imageFile);
        } catch (err) {
          actions.refresh();
          actions.notify(
            `Vehicle type created, but the image upload failed: ${
              err instanceof Error ? err.message : "unknown error"
            }. Use Upload image to retry.`,
          );
          return;
        }
      }
      actions.refresh();
      actions.notify(
        "Vehicle type created. Configure pricing before accepting bookings.",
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
        label: "Market code (e.g. BLR, DEL, BOM)",
        required: true,
      },
      {
        name: "name",
        label: "Market name (e.g. Bengaluru, Delhi NCR)",
        required: true,
      },
      {
        name: "currency",
        label: "Currency",
        required: true,
        value: "INR",
      },
      {
        name: "timezone",
        label: "Timezone",
        required: true,
        value: "Asia/Kolkata",
      },
      {
        name: "country_code",
        label: "Country code",
        required: true,
        value: "IN",
      },
    ],
    submitLabel: "Create market",
    submit: async (form) => {
      const code = String(form.get("code") || "")
        .trim()
        .toUpperCase();
      const name = String(form.get("name") || "").trim();
      const currency = String(form.get("currency") || "INR")
        .trim()
        .toUpperCase();
      const timezone = String(form.get("timezone") || "Asia/Kolkata").trim();
      const country = String(form.get("country_code") || "IN")
        .trim()
        .toUpperCase();

      if (code.length < 2) throw new Error("Enter a valid market code.");
      if (!name) throw new Error("Market name is required.");

      await post("/admin/markets", {
        code,
        name,
        currency,
        timezone,
        country_code: country,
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
