// The task-type capsule (round 74): tinted pill + the type's icon + label in the
// type colour (lib/tasks/typeStyles.js). No dot — a status chip has the dot.
// No hooks: renders from server and client components alike.

import { ListChecks } from "lucide-react";
import { typeCapsule } from "@/lib/tasks/typeStyles";
import { getTaskType } from "@/lib/tasks/types";

const SIZE = {
  // Round 86: text-caption (12 mobile / 11 tablet+) — Thai never below 12px on mobile.
  xs: { box: "gap-1 px-1.5 py-0.5 text-caption", icon: "size-3" },
  sm: { box: "gap-1 px-2 py-0.5 text-caption", icon: "size-3.5" },
  md: { box: "gap-1.5 px-3 py-1 text-xs", icon: "size-3.5" },
};

export default function TypeCapsule({ type, label, size = "sm", icon = true, className = "" }) {
  const t = getTaskType(type);
  const Icon = t?.icon ?? ListChecks;
  const s = SIZE[size] ?? SIZE.sm;
  return (
    <span className={`inline-flex min-w-0 shrink-0 items-center rounded-full font-semibold ${s.box} ${typeCapsule(type)} ${className}`}>
      {icon && <Icon className={`${s.icon} shrink-0`} aria-hidden="true" />}
      <span className="truncate">{label ?? t?.label ?? type}</span>
    </span>
  );
}
