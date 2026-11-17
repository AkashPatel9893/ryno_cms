"use client";
import { api, label, post } from "@/lib/cms/client";
import { type ScreenProps } from "@/components/cms/screen-utils";

export function uploadCreativeAsset(actions: ScreenProps["actions"]) {
  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = "image/png,image/jpeg,image/webp";
  fileInput.onchange = async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      actions.notify("Choose an image file up to 5 MB.");
      return;
    }
    const form = new FormData();
    form.set("file", file);
    form.set("name", file.name.replace(/\.[^/.]+$/, ""));
    try {
      await api("/admin/creative-assets", {
        method: "POST",
        body: form,
      });
      actions.refresh();
      actions.notify("Creative asset uploaded.");
    } catch (err) {
      actions.notify(
        err instanceof Error ? err.message : "Failed to upload asset.",
      );
    }
  };
  fileInput.click();
}

export function campaignDialog(actions: ScreenProps["actions"]) {
  actions.dialog({
    title: "Create campaign",
    fields: [
      { name: "title", label: "Campaign name", required: true },
      {
        name: "audience",
        label: "Audience",
        options: [
          { value: "CUSTOMER", label: "Customers" },
          { value: "DRIVER", label: "Riders" },
        ],
      },
      {
        name: "format",
        label: "Format",
        options: ["HOME_BANNER", "TESTIMONIAL", "POPUP", "INCENTIVE"].map(
          (value) => ({ value, label: label(value) }),
        ),
      },
      { name: "description", label: "Description", required: true },
      { name: "start_at", label: "Start date", type: "date", required: true },
      {
        name: "end_at",
        label: "End date (exclusive)",
        type: "date",
        required: true,
      },
    ],
    submitLabel: "Create draft",
    submit: async (form) => {
      await post("/admin/campaigns", {
        title: form.get("title"),
        audience: form.get("audience"),
        format: form.get("format"),
        description: form.get("description"),
        start_at: `${form.get("start_at")}T00:00:00+05:30`,
        end_at: `${form.get("end_at")}T00:00:00+05:30`,
      });
      actions.refresh();
      actions.notify("Campaign draft created. Publish it when ready.");
    },
  });
}
