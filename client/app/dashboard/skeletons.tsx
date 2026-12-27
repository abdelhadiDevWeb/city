"use client";

import { card } from "./ui";

/**
 * Base pulsing skeleton block
 */
export function SkeletonBox({ className = "h-4 w-full" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-xl bg-stone-200/70 ${className}`}
    />
  );
}

/**
 * Page Header Skeleton matching PageHeader in ui.tsx
 */
export function SkeletonHeader({
  titleWidth = "w-64",
  subtitleWidth = "w-96",
  hasActions = true,
}: {
  titleWidth?: string;
  subtitleWidth?: string;
  hasActions?: boolean;
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="space-y-2">
        <div className="flex items-center gap-2.5">
          <SkeletonBox className="h-6 w-6 rounded-lg" />
          <SkeletonBox className={`h-7 ${titleWidth}`} />
        </div>
        <SkeletonBox className={`h-4 ${subtitleWidth}`} />
      </div>
      {hasActions && (
        <div className="flex flex-wrap items-center gap-2">
          <SkeletonBox className="h-9 w-28 rounded-xl" />
          <SkeletonBox className="h-9 w-36 rounded-xl" />
        </div>
      )}
    </div>
  );
}

/**
 * Top 4 Executive KPI Hero Cards Skeleton
 */
export function SkeletonKpiGrid({ count = 4 }: { count?: number }) {
  return (
    <div className={`grid gap-4 sm:grid-cols-2 ${count === 3 ? "lg:grid-cols-3" : "xl:grid-cols-4"}`}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className={`${card} p-5 space-y-3`}>
          <div className="flex items-center justify-between gap-3">
            <SkeletonBox className="h-3 w-28" />
            <SkeletonBox className="h-8 w-8 rounded-lg" />
          </div>
          <SkeletonBox className="h-8 w-36" />
          <div className="border-t border-stone-100 pt-2 flex items-center justify-between">
            <SkeletonBox className="h-3 w-20" />
            <SkeletonBox className="h-3 w-16" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Tab Navigation Skeleton matching Tabs in ui.tsx
 */
export function SkeletonTabs({ count = 4 }: { count?: number }) {
  return (
    <div className="flex gap-2 overflow-x-auto pb-1">
      {Array.from({ length: count }).map((_, i) => (
        <SkeletonBox key={i} className="h-9 w-32 rounded-xl shrink-0" />
      ))}
    </div>
  );
}

/**
 * Data Table Skeleton matching DataTable in ui.tsx
 */
export function SkeletonTable({
  columns = 5,
  rows = 5,
  hasToolbar = true,
}: {
  columns?: number;
  rows?: number;
  hasToolbar?: boolean;
}) {
  return (
    <div className={`${card} overflow-hidden`}>
      {hasToolbar && (
        <div className="border-b border-stone-200/80 p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between bg-white">
          <SkeletonBox className="h-9 w-full sm:w-64 rounded-xl" />
          <div className="flex items-center gap-2">
            <SkeletonBox className="h-9 w-28 rounded-xl" />
            <SkeletonBox className="h-9 w-28 rounded-xl" />
          </div>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-stone-200/80 bg-stone-50/60">
              {Array.from({ length: columns }).map((_, i) => (
                <th key={i} className="px-4 py-3.5">
                  <SkeletonBox className="h-3 w-20" />
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100 bg-white">
            {Array.from({ length: rows }).map((_, r) => (
              <tr key={r}>
                {Array.from({ length: columns }).map((_, c) => (
                  <td key={c} className="px-4 py-3.5">
                    {c === 0 ? (
                      <div className="flex items-center gap-2.5">
                        <SkeletonBox className="h-8 w-8 rounded-full shrink-0" />
                        <div className="space-y-1.5 flex-1">
                          <SkeletonBox className="h-3.5 w-28" />
                          <SkeletonBox className="h-2.5 w-16" />
                        </div>
                      </div>
                    ) : c === columns - 1 ? (
                      <div className="flex justify-end gap-1.5">
                        <SkeletonBox className="h-7 w-16 rounded-lg" />
                      </div>
                    ) : (
                      <SkeletonBox className="h-3.5 w-24" />
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="border-t border-stone-100 p-3 flex items-center justify-between text-xs text-stone-500 bg-stone-50/30">
        <SkeletonBox className="h-3 w-32" />
        <SkeletonBox className="h-3 w-24" />
      </div>
    </div>
  );
}

/**
 * Full Dashboard Skeleton (used by /dashboard/loading.tsx)
 */
export function SkeletonDashboard() {
  return (
    <div className="space-y-6">
      <SkeletonHeader titleWidth="w-56" subtitleWidth="w-64" />
      <div className="grid items-start gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <SkeletonBox className="h-44 w-full" />
          <SkeletonBox className="h-96 w-full" />
        </div>
        <div className="space-y-6">
          <SkeletonBox className="h-64 w-full" />
          <SkeletonBox className="h-80 w-full" />
        </div>
      </div>
    </div>
  );
}

/**
 * Finances Page Skeleton
 */
export function SkeletonFinancesPage() {
  return (
    <div className="space-y-6">
      <SkeletonHeader titleWidth="w-72" subtitleWidth="w-[32rem]" />
      <SkeletonKpiGrid count={4} />
      <SkeletonTabs count={5} />
      <SkeletonTable columns={6} rows={6} />
    </div>
  );
}

/**
 * Residences Page Skeleton
 */
export function SkeletonResidencesPage() {
  return (
    <div className="space-y-6">
      <SkeletonHeader titleWidth="w-64" subtitleWidth="w-96" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className={`${card} p-5 space-y-3`}>
            <div className="flex items-center justify-between">
              <SkeletonBox className="h-5 w-32" />
              <SkeletonBox className="h-6 w-20 rounded-full" />
            </div>
            <SkeletonBox className="h-4 w-48" />
            <SkeletonBox className="h-2 w-full rounded-full" />
          </div>
        ))}
      </div>
      <SkeletonTabs count={2} />
      <SkeletonTable columns={5} rows={5} />
    </div>
  );
}

/**
 * Residents Page Skeleton
 */
export function SkeletonResidentsPage() {
  return (
    <div className="space-y-6">
      <SkeletonHeader titleWidth="w-64" subtitleWidth="w-96" />
      <div className="grid gap-4 sm:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className={`${card} p-4 space-y-2`}>
            <SkeletonBox className="h-3 w-24" />
            <SkeletonBox className="h-6 w-32" />
          </div>
        ))}
      </div>
      <SkeletonTable columns={5} rows={6} />
    </div>
  );
}

/**
 * Maintenance Page Skeleton
 */
export function SkeletonMaintenancePage() {
  return (
    <div className="space-y-6">
      <SkeletonHeader titleWidth="w-64" subtitleWidth="w-96" />
      <SkeletonKpiGrid count={3} />
      <SkeletonTabs count={3} />
      <SkeletonTable columns={5} rows={5} />
    </div>
  );
}

/**
 * Simple Generic Page Skeleton
 */
export function SkeletonGenericPage({
  titleWidth = "w-64",
  tableColumns = 4,
}: {
  titleWidth?: string;
  tableColumns?: number;
}) {
  return (
    <div className="space-y-6">
      <SkeletonHeader titleWidth={titleWidth} />
      <SkeletonTable columns={tableColumns} rows={5} />
    </div>
  );
}

