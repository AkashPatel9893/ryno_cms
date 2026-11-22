"use client";
import {
  api,
  post,
  RequestError,
  type Actions,
  type Row,
} from "@/lib/cms/client";

const GSTIN = /^[0-9]{2}[A-Z0-9]{10}[0-9A-Z]{3}$/;

export function createBusinessAccountDialog(actions: Actions) {
  actions.dialog({
    title: "Create B2B Commercial Account",
    body: (
      <p className="muted">
        Create a commercial billing profile for an existing BUSINESS customer.
      </p>
    ),
    fields: [
      {
        name: "customer_id",
        label: "Customer ID (UUID)",
        required: true,
      },
      {
        name: "display_name",
        label: "Company / Display Name",
        required: true,
      },
      {
        name: "account_code",
        label: "Account Code (e.g. ACME_CORP)",
        required: true,
      },
      {
        name: "payment_terms",
        label: "Payment Terms",
        required: true,
        options: [
          { value: "PREPAID", label: "Prepaid (Immediate settlement)" },
          { value: "NET_15", label: "Net 15 days" },
          { value: "NET_30", label: "Net 30 days" },
        ],
      },
    ],
    submitLabel: "Create account",
    submit: async (form) => {
      const customerId = String(form.get("customer_id") || "").trim();
      const displayName = String(form.get("display_name") || "").trim();
      const accountCode = String(form.get("account_code") || "")
        .trim()
        .toUpperCase();
      const terms = String(form.get("payment_terms") || "PREPAID");

      if (!customerId) throw new Error("Customer ID is required.");
      if (!displayName) throw new Error("Company name is required.");
      if (!accountCode) throw new Error("Account code is required.");

      await post("/admin/business-accounts", {
        customer_id: customerId,
        display_name: displayName,
        account_code: accountCode,
        payment_terms: terms,
      });
      actions.refresh();
      actions.notify(`B2B account ${displayName} created.`);
    },
  });
}

export function editBusinessAccountDialog(actions: Actions, account: Row) {
  actions.dialog({
    title: `Edit B2B Account · ${account.display_name}`,
    fields: [
      {
        name: "display_name",
        label: "Display Name",
        required: true,
        value: String(account.display_name || ""),
      },
      {
        name: "payment_terms",
        label: "Payment Terms",
        required: true,
        options: [
          { value: "PREPAID", label: "Prepaid" },
          { value: "NET_15", label: "Net 15" },
          { value: "NET_30", label: "Net 30" },
        ],
        value: String(account.payment_terms || "PREPAID"),
      },
      {
        name: "credit_limit",
        label: "Credit limit (₹, empty = none)",
        type: "number",
        min: "0",
        value:
          account.credit_limit == null
            ? ""
            : String(Number(account.credit_limit)),
      },
      {
        name: "gstin",
        label: "GSTIN (empty = none)",
        value: account.gstin == null ? "" : String(account.gstin),
      },
      {
        name: "reason",
        label: "Reason for change",
        required: true,
        value: "Commercial terms update",
      },
    ],
    submitLabel: "Save changes",
    submit: async (form) => {
      const displayName = String(form.get("display_name") || "").trim();
      const terms = String(form.get("payment_terms") || "PREPAID");
      const reason = String(form.get("reason") || "").trim();
      const credit = String(form.get("credit_limit") || "").trim();
      const gstin = String(form.get("gstin") || "")
        .trim()
        .toUpperCase();
      if (credit && !(Number(credit) >= 0))
        throw new Error("Credit limit must be 0 or more.");
      if (gstin && !GSTIN.test(gstin))
        throw new Error("GSTIN must be 15 characters, like 29ABCDE1234F1Z5.");

      try {
        await api(`/admin/business-accounts/${account.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            display_name: displayName,
            payment_terms: terms,
            credit_limit: credit ? Number(credit).toFixed(2) : null,
            gstin: gstin || null,
            reason,
            ...(typeof account.version === "number"
              ? { version: account.version }
              : {}),
          }),
        });
      } catch (error) {
        if (error instanceof RequestError && error.code === "INVALID_GSTIN")
          throw new Error("The backend says this GSTIN isn't valid.");
        throw error;
      }
      actions.refresh();
      actions.notify("B2B account updated.");
    },
  });
}

export function triageWebEnquiryDialog(actions: Actions, enquiry: Row) {
  actions.dialog({
    title: `Triage Enquiry · ${enquiry.contact_name}`,
    body: (
      <p className="muted">
        Update status, assign owner, and record follow-up notes for this contact
        inquiry.
      </p>
    ),
    fields: [
      {
        name: "status",
        label: "Enquiry status",
        required: true,
        options: [
          { value: "NEW", label: "New" },
          { value: "ASSIGNED", label: "Assigned" },
          { value: "FOLLOW_UP", label: "Follow-up Needed" },
          { value: "RESOLVED", label: "Resolved" },
          { value: "SPAM", label: "Spam" },
        ],
        value: String(enquiry.status || "NEW"),
      },
      {
        name: "note",
        label: "Triage note",
        required: false,
      },
      {
        name: "reason",
        label: "Reason for status change",
        required: true,
        value: "Admin triage from CMS",
      },
    ],
    submitLabel: "Save update",
    submit: async (form) => {
      const status = String(form.get("status") || "NEW");
      const note = String(form.get("note") || "").trim();
      const reason = String(form.get("reason") || "Admin triage");

      await api(`/admin/web-enquiries/${enquiry.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status,
          ...(note ? { note } : {}),
          reason,
        }),
      });
      actions.refresh();
      actions.notify("Web enquiry updated.");
    },
  });
}
