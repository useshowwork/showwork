import { isAdminEmail } from "@/lib/admin";
import { permissions, type Capability } from "./catalog";
export function rights(email: string): Capability[] {
  if (!isAdminEmail(email)) return [];
  try {
    const roles = JSON.parse(process.env.INTELLIGENCE_ACCESS || "{}")[
      email.toLowerCase()
    ];
    return Array.isArray(roles) && roles.includes("view")
      ? permissions.filter((p) => roles.includes(p))
      : [];
  } catch {
    return [];
  }
}
