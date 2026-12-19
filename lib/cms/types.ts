import type { ReactNode } from "react";

export type Row = { id: string; [key: string]: unknown };

/** All 25 backend RBAC permission codes (`backend/app/modules/auth/rbac.py`). */
export type PermCode =
  | "kyc.review"
  | "drivers.manage"
  | "vehicles.manage"
  | "orders.manage"
  | "dispatch.manage"
  | "payments.read"
  | "payments.refund"
  | "payments.manage"
  | "pricing.manage"
  | "support.manage"
  | "audit.read"
  | "payouts.manage"
  | "alerts.manage"
  | "workspace.read"
  | "analytics.read"
  | "customers.manage"
  | "customers.review"
  | "partners.manage"
  | "reports.read"
  | "data.import"
  | "data.export"
  | "marketing.manage"
  | "safety.manage"
  | "app_versions.manage"
  | "staff.manage";

export type AuthUser = {
  id: string;
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  user_type?: string;
  account_status?: string;
  [key: string]: unknown;
};

export type WorkspaceMarket = {
  id: string;
  code: string;
  name: string;
  state: string;
  timezone: string;
  currency: string;
  is_active: boolean;
  country_code?: string;
};

export type WorkspaceContext = {
  user: AuthUser;
  roles: string[];
  permissions: PermCode[];
  markets: WorkspaceMarket[];
  selected_market_id: string | null;
  server_time: string;
};

export type OpsAlert = {
  id: string;
  alert_type: string;
  severity: "CRITICAL" | "WARNING" | "INFO" | string;
  status: "OPEN" | "ACKNOWLEDGED" | "RESOLVED" | string;
  title: string;
  details: Record<string, string> | null;
  related_entity_type: string | null;
  related_entity_id: string | null;
  occurrence_count: number;
  created_at: string;
  last_seen_at: string | null;
  acknowledged_by: string | null;
  acknowledged_at: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  resolution_note: string | null;
};

export type OpsAlertList = {
  items: OpsAlert[];
  next_cursor: string | null;
};

export type AdminActionEntry = {
  id: string;
  admin_user_id: string;
  admin_name?: string | null;
  action_type: string;
  entity_type: string;
  entity_id: string;
  reason: string | null;
  before_state: Record<string, unknown> | null;
  after_state: Record<string, unknown> | null;
  created_at: string;
};

export type AuditEntry = {
  id: string;
  actor_user_id: string | null;
  actor_type: string | null;
  actor_name?: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  correlation_id: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
};

export type PaymentMethodsAdmin = {
  upi_intent: boolean;
  upi_collect: boolean;
  netbanking: boolean;
  wallet: boolean;
  card: boolean;
  version: number;
  updated_at: string | null;
  env_enabled: Record<string, boolean>;
  effective: Record<string, boolean>;
};

export type PaymentOptionAdmin = {
  id: string;
  provider: string;
  kind: "NETBANKING" | "WALLET" | string;
  code: string;
  label: string;
  popular: boolean;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type Order = {
  id: string;
  order_number: string;
  market_id: string;
  status: string;
  status_group: string;
  is_priority?: boolean;
  created_at: string;
  completed_at: string | null;
  customer: {
    id: string;
    customer_number: string;
    display_name: string;
    customer_type: string;
    phone_masked: string;
    phone_full: string;
  };
  route: { pickup_label: string; drop_label: string; stop_count: number };
  vehicle_type: { id: string; code: string; name: string };
  fare: {
    quoted_amount: string;
    final_amount: string | null;
    currency: string;
    priority_amount?: string | null;
    tip_total?: string | null;
  };
  payment: {
    payment_id: string | null;
    method: string;
    timing: string;
    status: string;
    gateway_status: string | null;
    paid_at: string | null;
    refunded_amount: string;
    wallet_part?: string;
    cash_part?: string | null;
    hold_status?: string | null;
  };
  assigned_driver_id: string | null;
  assigned_driver_name?: string | null;
};

export type Page<T> = {
  items: T[];
  next_cursor: string | null;
  total_count: number;
  as_of: string;
};
export type Aggregate<T> = {
  market_id: string;
  from_date: string;
  to_date: string;
  as_of: string;
  currency: string;
  timezone: string;
  data: T;
};
export type Period = { from: string; to: string };
export type Point = {
  date: string;
  amount: string | null;
  bookings_count: number;
  comparison_amount: string | null;
};
export type Dashboard = {
  gross_fare_revenue: string | null;
  revenue_change_percent?: number | null;
  today_date: string;
  today_gross_fare_revenue: string | null;
  bookings_count: number;
  today_bookings_count: number;
  counts_by_group: Record<string, number>;
  today_counts_by_group: Record<string, number>;
  bookings_by_customer_type: Record<string, number>;
  revenue_by_customer_type?: Record<string, string | null>;
  today_revenue_by_customer_type?: Record<string, string | null>;
  revenue_series: Point[];
  rides_by_customer_type_and_group: {
    status_group: string;
    individual_count: number;
    business_count: number;
  }[];
  open_web_enquiries_count: number;
  open_sos_count?: number;
};
export type FormField = {
  name: string;
  label: string;
  type?: string;
  required?: boolean;
  options?: { value: string; label: string }[];
  value?: string;
  min?: string;
  max?: string;
  step?: string;
  placeholder?: string;
  disabled?: boolean;
  /** File inputs only: accepted MIME types, e.g. "image/png,image/jpeg". */
  accept?: string;
};
export type Dialog = {
  title: string;
  body?: ReactNode;
  fields?: FormField[];
  submit?: (data: FormData) => Promise<void>;
  submitLabel?: string;
  secondary?: {
    label: string;
    notice?: string;
    run: (data: FormData) => Promise<void>;
  };
};
export type Actions = {
  notify: (message: string) => void;
  dialog: (value: Dialog) => void;
  inspect: (title: string, path: string) => void;
  refresh: () => void;
};
