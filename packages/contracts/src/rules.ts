// Roles and permissions, shared by the API (enforcement) and the admin console (navigation).
// No dependencies, so the browser bundle stays small.
export type Role = "owner" | "manager" | "kitchen" | "cashier" | "editor";

export const ROLES: Record<Role, { label: string; note: string }> = {
  owner: { label: "Owner", note: "Full control, staff and access" },
  manager: {
    label: "Manager",
    note: "Runs the restaurant day to day and publishes",
  },
  kitchen: { label: "Kitchen", note: "Order queue, prep stages and stock" },
  cashier: {
    label: "Cashier",
    note: "Orders, billing, refunds, guests and bookings",
  },
  editor: {
    label: "Content editor",
    note: "Menu, offers and content drafts, no publishing",
  },
};
/** Admin areas each role can open. Enforced by the API; the console uses it to build navigation. */
export const ACCESS = {
  dashboard: ["owner", "manager", "kitchen", "cashier", "editor"],
  orders: ["owner", "manager", "kitchen", "cashier"],
  menu: ["owner", "manager", "editor"],
  inventory: ["owner", "manager", "kitchen"],
  offers: ["owner", "manager", "editor"],
  customers: ["owner", "manager", "cashier"],
  bookings: ["owner", "manager", "cashier"],
  reports: ["owner", "manager"],
  publish: ["owner", "manager", "editor"],
  settings: ["owner", "manager"],
  staff: ["owner"],
} as const satisfies Record<string, readonly Role[]>;
/** Sensitive actions. */
export const CAN = {
  publish: ["owner", "manager"],
  refund: ["owner", "manager", "cashier"],
  pause: ["owner", "manager"],
  points: ["owner", "manager"],
  block: ["owner", "manager"],
  purge: ["owner"],
} as const satisfies Record<string, readonly Role[]>;
export type Permission = keyof typeof ACCESS | keyof typeof CAN;
/** Sensitive actions win over areas with the same name (for example "publish"), as in the console. */
export const allowed = (role: Role, p: Permission) =>
  (
    (CAN as Record<string, readonly Role[]>)[p] ||
    (ACCESS as Record<string, readonly Role[]>)[p] ||
    []
  ).includes(role);
/** Whether a role can open an admin area. */
export const canOpen = (role: Role, area: keyof typeof ACCESS) =>
  (ACCESS[area] as readonly Role[]).includes(role);
