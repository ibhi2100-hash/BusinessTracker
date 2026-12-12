
import type {
  TenantStatus,
} from "../types/tenant.types";

const statusMap: Record<
  TenantStatus,
  { label: string; className: string }
> = {
  ACTIVE: { label: "Active", className: "bg-green-100 text-green-800" },
  TRIAL: { label: "Trial", className: "bg-blue-100 text-blue-800" },
  SUSPENDED: { label: "Suspended", className: "bg-red-100 text-red-800" },
  PENDING: { label: "Pending", className: "bg-yellow-100 text-yellow-800" },
  CANCELLED: { label: "Cancelled", className: "bg-red-100 text-red-800" },
};

export function TenantStatusBadge({
  status,
}: {
  status: TenantStatus;
}) {
  const config = statusMap[status];

  return (
    <span className={`inline-flex items-center rounded-full px-2 py-1 text-xs font-medium ${config.className}`}>
      {config.label}
    </span>
  );
}
