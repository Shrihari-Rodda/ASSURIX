/**
 * Dense editorial tables (spec §3.4) and a DataTable with sort + pagination
 * synced to the URL so deep links and back/forward work (spec §6).
 * Pagination bounds the DOM, so long lists never render unbounded rows.
 */
import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/utils/cn";
import { useUrlParam } from "@/hooks/use-url-state";
import { EmptyState, ErrorPanel, SkeletonTable } from "./feedback";

export interface Column<T> {
  key: string;
  header: React.ReactNode;
  render: (row: T) => React.ReactNode;
  sortValue?: (row: T) => string | number;
  align?: "left" | "right";
  className?: string;
}

export interface DataTableProps<T> {
  data: T[] | undefined;
  columns: Column<T>[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  /** Optional per-row props, e.g. a shared layoutId for the row→drawer morph. */
  rowProps?: (row: T) => React.HTMLAttributes<HTMLTableRowElement>;
  loading?: boolean;
  error?: unknown;
  retry?: () => void;
  errorContext?: string;
  emptyTitle: string;
  emptyDetail?: string;
  pageSize?: number;
  /** Enables URL-synced sort/pagination under this prefix. */
  urlKey?: string;
  defaultSort?: { key: string; dir: "asc" | "desc" };
  ariaLabel: string;
}

type SortState = { key: string; dir: "asc" | "desc" } | null;

function parseSort(value: string): SortState {
  const [key, dir] = value.split(":");
  return key ? { key, dir: dir === "desc" ? "desc" : "asc" } : null;
}

export function DataTable<T>({
  data,
  columns,
  rowKey,
  onRowClick,
  rowProps,
  loading,
  error,
  retry,
  errorContext,
  emptyTitle,
  emptyDetail,
  pageSize = 15,
  urlKey,
  defaultSort,
  ariaLabel,
}: DataTableProps<T>) {
  const sortParam = urlKey ? `${urlKey}Sort` : "__dtSort";
  const pageParam = urlKey ? `${urlKey}Page` : "__dtPage";
  const [urlSort, setUrlSort] = useUrlParam(sortParam, defaultSort ? `${defaultSort.key}:${defaultSort.dir}` : "");
  const [urlPage, setUrlPage] = useUrlParam(pageParam, "0");
  const [localSort, setLocalSort] = useState<SortState>(defaultSort ?? null);
  const [localPage, setLocalPage] = useState(0);

  const sort = urlKey ? parseSort(urlSort) : localSort;
  const requestedPage = urlKey ? Number(urlPage) || 0 : localPage;

  const sorted = useMemo(() => {
    if (!data || !sort) return data ?? [];
    const column = columns.find((c) => c.key === sort.key);
    if (!column?.sortValue) return data;
    const dir = sort.dir === "asc" ? 1 : -1;
    return [...data].sort((a, b) => {
      const va = column.sortValue!(a);
      const vb = column.sortValue!(b);
      if (va < vb) return -dir;
      if (va > vb) return dir;
      return 0;
    });
    // Sorting re-runs only when the active sort changes; columns are static per table.
  }, [data, sort?.key, sort?.dir]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const page = Math.min(requestedPage, totalPages - 1);
  const rows = sorted.slice(page * pageSize, (page + 1) * pageSize);

  const changeSort = (key: string) => {
    const column = columns.find((c) => c.key === key);
    if (!column?.sortValue) return;
    const next: SortState = !sort || sort.key !== key ? { key, dir: "asc" } : sort.dir === "asc" ? { key, dir: "desc" } : null;
    if (urlKey) {
      setUrlSort(next ? `${next.key}:${next.dir}` : "");
      setUrlPage("0");
    } else {
      setLocalSort(next);
      setLocalPage(0);
    }
  };
  const changePage = (next: number) => (urlKey ? setUrlPage(String(next)) : setLocalPage(next));

  if (error) return <ErrorPanel error={error} retry={retry} context={errorContext} />;
  if (loading) return <SkeletonTable rows={Math.min(pageSize, 6)} cols={Math.min(columns.length, 6)} />;
  if (!data || data.length === 0) return <EmptyState title={emptyTitle} detail={emptyDetail} />;

  const pager = sorted.length > pageSize && (
    <div className="flex items-center justify-between border-t border-hairline px-4 py-2.5">
      <span className="font-mono text-2xs text-ink-muted tnum">
        {page * pageSize + 1}–{Math.min((page + 1) * pageSize, sorted.length)} of {sorted.length}
      </span>
      <div className="flex items-center gap-1">
        <button type="button" aria-label="Previous page" disabled={page === 0} onClick={() => changePage(page - 1)} className="rounded-full p-1.5 text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink disabled:opacity-30">
          <ChevronLeft size={14} aria-hidden />
        </button>
        <span className="px-2 font-mono text-2xs text-ink tnum">{page + 1} / {totalPages}</span>
        <button type="button" aria-label="Next page" disabled={page >= totalPages - 1} onClick={() => changePage(page + 1)} className="rounded-full p-1.5 text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink disabled:opacity-30">
          <ChevronRight size={14} aria-hidden />
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left" aria-label={ariaLabel}>
          <thead>
            <tr className="hairline-b">
              {columns.map((c) => {
                const sortable = !!c.sortValue;
                const active = sort?.key === c.key;
                return (
                  <th
                    key={c.key}
                    scope="col"
                    aria-sort={active ? (sort?.dir === "asc" ? "ascending" : "descending") : undefined}
                    className={cn("whitespace-nowrap px-5 py-3.5 micro-label font-normal", c.align === "right" && "text-right")}
                  >
                    {sortable ? (
                      <button type="button" onClick={() => changeSort(c.key)} className={cn("inline-flex items-center gap-1 hover:text-ink", active && "text-ink")}>
                        {c.header}
                        {active && (sort?.dir === "asc" ? <ArrowUp size={11} aria-hidden /> : <ArrowDown size={11} aria-hidden />)}
                      </button>
                    ) : (
                      c.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const clickable = !!onRowClick;
              const key = rowKey(row);
              return (
                <tr
                  key={key}
                  {...(rowProps?.(row) ?? {})}
                  onClick={clickable ? () => onRowClick?.(row) : undefined}
                  onKeyDown={clickable ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onRowClick?.(row); } } : undefined}
                  tabIndex={clickable ? 0 : undefined}
                  className={cn(
                    "hairline-b transition-colors last:border-b-0",
                    clickable && "cursor-pointer hover:bg-white/[0.035] focus-visible:bg-white/[0.05] focus-visible:outline-none",
                  )}
                >
                  {columns.map((c) => (
                    <td key={c.key} className={cn("px-5 py-3.5 text-[13px] text-ink align-middle", c.align === "right" && "text-right tnum", c.className)}>
                      {c.render(row)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {pager}
    </div>
  );
}
