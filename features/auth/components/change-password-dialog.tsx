"use client";

import { changeAdminPassword } from "@/lib/cms/auth";
import type { Actions } from "@/lib/cms/types";

/** Opens a voluntary Change Password dialog (`POST /api/v1/auth/admin/change-password`). */
export function openChangePasswordDialog(actions: Actions) {
  actions.dialog({
    title: "Change your password",
    body: (
      <p className="muted">
        Choose a new password between 10 and 128 characters. All your other
        signed-in devices will be signed out immediately.
      </p>
    ),
    fields: [
      {
        name: "current_password",
        label: "Current password",
        type: "password",
        required: true,
        placeholder: "Enter your current password",
      },
      {
        name: "new_password",
        label: "New password (10–128 characters)",
        type: "password",
        required: true,
        placeholder: "Choose a strong new password",
      },
      {
        name: "confirm_password",
        label: "Confirm new password",
        type: "password",
        required: true,
        placeholder: "Type the new password again",
      },
    ],
    submitLabel: "Update password",
    submit: async (form) => {
      const current = String(form.get("current_password") ?? "");
      const next = String(form.get("new_password") ?? "");
      const confirm = String(form.get("confirm_password") ?? "");
      if (next.length < 10) throw new Error("Use at least 10 characters.");
      if (next.length > 128) throw new Error("Use at most 128 characters.");
      if (next !== confirm) throw new Error("The new passwords don't match.");
      if (next === current)
        throw new Error(
          "The new password must be different from the current one.",
        );
      await changeAdminPassword(current, next);
      actions.notify(
        "Password updated. Other active sessions have been signed out.",
      );
    },
  });
}
