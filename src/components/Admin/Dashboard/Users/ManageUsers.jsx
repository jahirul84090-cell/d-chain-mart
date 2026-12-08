"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { toast } from "react-toastify";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  SquareArrowOutUpRight,
  Trash,
  UserX,
  Users,
  WifiOff,
} from "lucide-react";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { useDebounce } from "@/lib/useDebounce";

const PAGE_SIZE = 10;

/** Mirrors the Role enum in prisma/schema.prisma. */
const ROLES = [
  { value: "USER", label: "User" },
  { value: "ADMIN", label: "Admin" },
  { value: "SUPER_ADMIN", label: "Super Admin" },
];

const ROLE_LABELS = Object.fromEntries(
  ROLES.map(({ value, label }) => [value, label])
);

const TABLE_COLUMNS = ["Name", "Email", "Role", "Member since", "Actions"];

/** Pinned locale — `toLocaleDateString(undefined)` reads differently per browser. */
function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
}

function RoleBadge({ role }) {
  const styles = {
    SUPER_ADMIN:
      "bg-indigo-50 text-indigo-700 ring-indigo-200 dark:bg-indigo-400/10 dark:text-indigo-300 dark:ring-indigo-400/25",
    ADMIN:
      "bg-blue-50 text-blue-700 ring-blue-200 dark:bg-blue-400/10 dark:text-blue-300 dark:ring-blue-400/25",
    USER: "bg-muted text-muted-foreground ring-border",
  };

  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${
        styles[role] ?? styles.USER
      }`}
    >
      {role === "SUPER_ADMIN" ? <ShieldCheck className="h-3 w-3" /> : null}
      {ROLE_LABELS[role] ?? role}
    </span>
  );
}

function StateBlock({ icon: Icon, title, description, children, tone = "muted" }) {
  const tones = {
    muted: "text-muted-foreground/40",
    danger: "text-red-500/60",
  };

  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-16 text-center">
      <Icon className={`h-12 w-12 ${tones[tone]}`} />
      <div>
        <p className="text-sm font-semibold text-foreground">{title}</p>
        <p className="mx-auto mt-1 max-w-sm text-xs text-muted-foreground">
          {description}
        </p>
      </div>
      {children}
    </div>
  );
}

function PageBtn({ onClick, disabled, label, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground shadow-sm transition-all hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40"
    >
      {children}
    </button>
  );
}

export default function UserManager() {
  const router = useRouter();
  const { data: session, status: sessionStatus } = useSession();

  const [users, setUsers] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);

  const [isInitialLoad, setIsInitialLoad] = useState(true);
  const [isRefetching, setIsRefetching] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const debouncedSearch = useDebounce(search, 500);

  const [pendingAction, setPendingAction] = useState(null);
  const [isWorking, setIsWorking] = useState(false);

  const currentUserId = session?.user?.id;
  const isSuperAdmin = session?.user?.role === "SUPER_ADMIN";
  // Controls stay disabled until the session resolves, rather than rendering
  // enabled and then failing on the identity check.
  const sessionReady = sessionStatus === "authenticated";

  const hasActiveFilters = Boolean(debouncedSearch) || roleFilter !== "ALL";

  const clearFilters = useCallback(() => {
    setSearch("");
    setRoleFilter("ALL");
  }, []);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, roleFilter]);

  const hasRows = users.length > 0;

  useEffect(() => {
    const controller = new AbortController();

    async function fetchUsers() {
      setLoadError(null);
      if (hasRows) setIsRefetching(true);
      else setIsInitialLoad(true);

      try {
        const params = new URLSearchParams({
          page: String(page),
          role: roleFilter,
        });
        if (debouncedSearch) params.set("search", debouncedSearch);

        const res = await fetch(`/api/admin/users?${params}`, {
          signal: controller.signal,
        });

        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || `Request failed (${res.status})`);
        }

        const data = await res.json();

        setUsers(Array.isArray(data.users) ? data.users : []);
        setTotal(Number(data.total) || 0);
        setTotalPages(Math.max(Number(data.totalPages) || 1, 1));
      } catch (error) {
        if (error.name === "AbortError") return;
        // A failure now says so. Previously it toasted and left the table
        // reading "No users found", which is a different situation entirely.
        setLoadError(error.message || "Something went wrong.");
        setUsers([]);
        setTotal(0);
      } finally {
        if (!controller.signal.aborted) {
          setIsInitialLoad(false);
          setIsRefetching(false);
        }
      }
    }

    fetchUsers();
    return () => controller.abort();
    // `hasRows` only chooses skeleton-vs-dim and must not retrigger the fetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, debouncedSearch, roleFilter, reloadToken]);

  // ── Actions ────────────────────────────────────────────────────────────────

  const requestRoleChange = useCallback(
    (user, targetRole) => {
      if (targetRole === user.role) return;

      // `session.user.id` was read without a guard here while the render used
      // `session?.user?.id`, so acting before the session resolved threw.
      if (!currentUserId || currentUserId === user.id) {
        toast.error("You cannot change your own role.");
        return;
      }

      setPendingAction({ kind: "role", user, targetRole });
    },
    [currentUserId]
  );

  const requestDelete = useCallback(
    (user) => {
      if (!currentUserId || currentUserId === user.id) {
        toast.error("You cannot delete your own account.");
        return;
      }

      setPendingAction({ kind: "delete", user });
    },
    [currentUserId]
  );

  const runPendingAction = useCallback(async () => {
    if (!pendingAction) return;
    const { kind, user, targetRole } = pendingAction;

    setIsWorking(true);

    try {
      const res = await fetch("/api/admin/users", {
        method: kind === "role" ? "PATCH" : "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          kind === "role"
            ? { userId: user.id, role: targetRole }
            : { userId: user.id }
        ),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(
          body.error ||
            (kind === "role"
              ? "Failed to update the role."
              : "Failed to delete the user.")
        );
      }

      toast.success(
        kind === "role"
          ? `${user.name || user.email} is now ${ROLE_LABELS[targetRole]}.`
          : "User deleted."
      );

      // Refetched rather than patched locally: both actions change what belongs
      // on this page of a filtered, paginated list.
      setReloadToken((token) => token + 1);
    } catch (error) {
      console.error("User action failed:", error);
      toast.error(error.message);
    } finally {
      setIsWorking(false);
      setPendingAction(null);
    }
  }, [pendingAction]);

  // ── Derived ────────────────────────────────────────────────────────────────

  const pageNumbers = useMemo(() => {
    const windowSize = 7;
    if (totalPages <= windowSize) {
      return Array.from({ length: totalPages }, (_, index) => index + 1);
    }

    const pages = new Set([1, totalPages, page]);
    pages.add(Math.max(1, page - 1));
    pages.add(Math.min(totalPages, page + 1));

    const sorted = [...pages].sort((a, b) => a - b);
    const withGaps = [];

    sorted.forEach((value, index) => {
      if (index > 0 && value - sorted[index - 1] > 1) withGaps.push("gap");
      withGaps.push(value);
    });

    return withGaps;
  }, [page, totalPages]);

  const rangeStart = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(page * PAGE_SIZE, total);
  const isBusy = isInitialLoad || isRefetching;

  const emptyState = hasActiveFilters ? (
    <StateBlock
      icon={Search}
      title="No users match these filters"
      description="Try a different role, or search for another name or email."
    >
      <button
        type="button"
        onClick={clearFilters}
        className="mt-1 inline-flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground shadow-sm transition-all hover:bg-muted"
      >
        <RotateCcw className="h-3 w-3" />
        Clear filters
      </button>
    </StateBlock>
  ) : (
    <StateBlock
      icon={UserX}
      title="No users yet"
      description="Registered customers will appear here."
    />
  );

  return (
    <div className="min-h-screen bg-background p-4 sm:p-6">
      <div className="mx-auto max-w-6xl space-y-5">
        {/* ── Header ── */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 shadow-md">
              <Users className="h-5 w-5 text-white" />
            </span>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-foreground">
                User Management
              </h1>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {isInitialLoad
                  ? "Loading users…"
                  : `${total.toLocaleString("en-BD")} ${
                      total === 1 ? "user" : "users"
                    }${hasActiveFilters ? " matching filters" : ""}`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setReloadToken((token) => token + 1)}
            disabled={isBusy}
            className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground shadow-sm transition-all hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isBusy ? "animate-spin" : ""}`}
            />
            Refresh
          </button>
        </div>

        {/* Role edits are Super Admin only, and the controls are disabled for
            everyone else — said once here rather than leaving the reader to
            infer it from greyed-out inputs. */}
        {sessionReady && !isSuperAdmin ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 dark:border-amber-400/25 dark:bg-amber-400/10">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
            <p className="text-xs text-amber-800 dark:text-amber-200">
              You can view accounts but not change roles or delete them. Those
              actions require a Super Admin.
            </p>
          </div>
        ) : null}

        {/* ── Filters ── */}
        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search by name or email…"
                aria-label="Search users"
                className="h-10 rounded-xl border-border bg-card pl-9 text-sm shadow-sm"
              />
            </div>

            <Select value={roleFilter} onValueChange={setRoleFilter}>
              <SelectTrigger
                aria-label="Filter by role"
                className="h-10 w-full rounded-xl border-border bg-card text-sm shadow-sm sm:w-48"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All roles</SelectItem>
                {ROLES.map(({ value, label }) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {hasActiveFilters ? (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <RotateCcw className="h-3 w-3" />
                Clear
              </button>
            ) : null}
          </div>
        </div>

        {/* ── Table ── */}
        <div className="relative overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          {isRefetching ? (
            <div
              role="status"
              aria-label="Refreshing users"
              className="absolute inset-x-0 top-0 z-10 h-0.5 animate-pulse bg-indigo-500"
            />
          ) : null}

          {loadError ? (
            <StateBlock
              icon={WifiOff}
              tone="danger"
              title="Could not load users"
              description={loadError}
            >
              <button
                type="button"
                onClick={() => setReloadToken((token) => token + 1)}
                className="mt-1 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition-all hover:bg-indigo-700"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Try again
              </button>
            </StateBlock>
          ) : (
            <>
              <div
                className={`overflow-x-auto ${
                  isRefetching ? "opacity-60 transition-opacity" : ""
                }`}
                aria-busy={isBusy}
              >
                <Table>
                  <TableHeader>
                    <TableRow className="border-b border-border bg-muted/60 hover:bg-muted/60">
                      {TABLE_COLUMNS.map((column) => (
                        <TableHead
                          key={column}
                          className={`whitespace-nowrap px-4 py-3 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground ${
                            column === "Actions" ? "text-right" : "text-left"
                          }`}
                        >
                          {column}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {isInitialLoad ? (
                      Array.from({ length: PAGE_SIZE }).map((_, rowIndex) => (
                        <TableRow
                          key={rowIndex}
                          className="border-b border-border"
                        >
                          <TableCell className="px-4 py-3.5">
                            <div className="flex items-center gap-3">
                              <Skeleton className="h-9 w-9 rounded-full" />
                              <Skeleton className="h-4 w-28" />
                            </div>
                          </TableCell>
                          <TableCell className="px-4 py-3.5">
                            <Skeleton className="h-4 w-44" />
                          </TableCell>
                          <TableCell className="px-4 py-3.5">
                            <Skeleton className="h-5 w-20 rounded-full" />
                          </TableCell>
                          <TableCell className="px-4 py-3.5">
                            <Skeleton className="h-4 w-24" />
                          </TableCell>
                          <TableCell className="px-4 py-3.5">
                            <div className="flex justify-end gap-2">
                              <Skeleton className="h-8 w-8 rounded-lg" />
                              <Skeleton className="h-8 w-20 rounded-lg" />
                            </div>
                          </TableCell>
                        </TableRow>
                      ))
                    ) : users.length > 0 ? (
                      users.map((user) => {
                        const isSelf = currentUserId === user.id;
                        const canManage = sessionReady && isSuperAdmin && !isSelf;

                        return (
                          <TableRow
                            key={user.id}
                            className="border-b border-border transition-colors last:border-0 hover:bg-accent/50"
                          >
                            <TableCell className="px-4 py-3">
                              <div className="flex items-center gap-3">
                                <Avatar className="h-9 w-9">
                                  {user.image ? (
                                    <AvatarImage
                                      src={user.image}
                                      alt={user.name || user.email}
                                    />
                                  ) : null}
                                  <AvatarFallback className="bg-muted text-xs font-semibold text-muted-foreground">
                                    {(user.name || user.email || "?")
                                      .slice(0, 2)
                                      .toUpperCase()}
                                  </AvatarFallback>
                                </Avatar>
                                <div className="min-w-0">
                                  {/* A null name used to render an empty cell. */}
                                  <p className="truncate font-medium text-foreground">
                                    {user.name || (
                                      <span className="italic text-muted-foreground">
                                        No name
                                      </span>
                                    )}
                                  </p>
                                  {isSelf ? (
                                    <p className="text-[10px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                                      You
                                    </p>
                                  ) : null}
                                </div>
                              </div>
                            </TableCell>

                            <TableCell className="max-w-[240px] px-4 py-3">
                              <span className="block truncate text-sm text-muted-foreground">
                                {user.email}
                              </span>
                            </TableCell>

                            <TableCell className="px-4 py-3">
                              {canManage ? (
                                <Select
                                  value={user.role}
                                  onValueChange={(value) =>
                                    requestRoleChange(user, value)
                                  }
                                >
                                  <SelectTrigger
                                    aria-label={`Role for ${user.name || user.email}`}
                                    className="h-9 w-[140px] rounded-lg border-border bg-card text-sm"
                                  >
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {ROLES.map(({ value, label }) => (
                                      <SelectItem key={value} value={value}>
                                        {label}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              ) : (
                                // Read-only accounts show a badge instead of a
                                // dead dropdown, so it reads as information
                                // rather than a broken control.
                                <RoleBadge role={user.role} />
                              )}
                            </TableCell>

                            <TableCell className="whitespace-nowrap px-4 py-3 text-sm tabular-nums text-muted-foreground">
                              {formatDate(user.createdAt)}
                            </TableCell>

                            <TableCell className="px-4 py-3">
                              <div className="flex items-center justify-end gap-2">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="icon"
                                  onClick={() =>
                                    router.push(`/dashboard/users/${user.id}`)
                                  }
                                  aria-label={`View ${user.name || user.email}`}
                                  className="h-8 w-8 rounded-lg border-border"
                                >
                                  <SquareArrowOutUpRight className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => requestDelete(user)}
                                  disabled={!canManage}
                                  aria-label={`Delete ${user.name || user.email}`}
                                  className="rounded-lg border-red-300 bg-card text-red-600 hover:bg-red-50 disabled:opacity-40 dark:border-red-400/30 dark:hover:bg-red-400/10 dark:hover:text-red-300"
                                >
                                  <Trash className="mr-1 h-3.5 w-3.5" />
                                  Delete
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })
                    ) : (
                      <TableRow className="hover:bg-transparent">
                        <TableCell
                          colSpan={TABLE_COLUMNS.length}
                          className="p-0"
                        >
                          {emptyState}
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>

              {/* ── Pagination ── */}
              {users.length > 0 || isInitialLoad ? (
                <div className="flex flex-col gap-3 border-t border-border bg-muted/40 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="text-xs text-muted-foreground">
                    {isInitialLoad ? (
                      <Skeleton className="h-3 w-40" />
                    ) : (
                      <p>
                        Showing{" "}
                        <span className="font-semibold tabular-nums text-foreground">
                          {rangeStart}–{rangeEnd}
                        </span>{" "}
                        of{" "}
                        <span className="font-semibold tabular-nums text-foreground">
                          {total.toLocaleString("en-BD")}
                        </span>
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <PageBtn
                      onClick={() => setPage(1)}
                      disabled={page === 1 || isBusy}
                      label="First page"
                    >
                      <ChevronsLeft className="h-3.5 w-3.5" />
                    </PageBtn>
                    <PageBtn
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      disabled={page === 1 || isBusy}
                      label="Previous page"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </PageBtn>

                    {pageNumbers.map((value, index) =>
                      value === "gap" ? (
                        <span
                          key={`gap-${index}`}
                          aria-hidden="true"
                          className="px-1 text-xs text-muted-foreground"
                        >
                          …
                        </span>
                      ) : (
                        <button
                          key={value}
                          type="button"
                          onClick={() => setPage(value)}
                          disabled={isBusy}
                          aria-current={value === page ? "page" : undefined}
                          className={`inline-flex h-8 min-w-8 items-center justify-center rounded-lg border px-2 text-xs font-semibold tabular-nums shadow-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${
                            value === page
                              ? "border-indigo-600 bg-indigo-600 text-white"
                              : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
                          }`}
                        >
                          {value}
                        </button>
                      )
                    )}

                    <PageBtn
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      disabled={page >= totalPages || isBusy}
                      label="Next page"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </PageBtn>
                    <PageBtn
                      onClick={() => setPage(totalPages)}
                      disabled={page >= totalPages || isBusy}
                      label="Last page"
                    >
                      <ChevronsRight className="h-3.5 w-3.5" />
                    </PageBtn>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>

      {/* ── One dialog for both actions ── */}
      <Dialog
        open={Boolean(pendingAction)}
        onOpenChange={(open) => {
          if (!open && !isWorking) setPendingAction(null);
        }}
      >
        <DialogContent className="rounded-2xl">
          {pendingAction?.kind === "delete" ? (
            <>
              <DialogHeader>
                <DialogTitle>Delete this account?</DialogTitle>
                <DialogDescription>
                  This permanently removes{" "}
                  <strong className="text-foreground">
                    {pendingAction.user.name || pendingAction.user.email}
                  </strong>{" "}
                  along with their reviews and saved addresses. It cannot be
                  undone. Accounts with orders, loans or inventory attached
                  cannot be deleted.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setPendingAction(null)}
                  disabled={isWorking}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  onClick={runPendingAction}
                  disabled={isWorking}
                >
                  {isWorking ? "Deleting…" : "Delete permanently"}
                </Button>
              </DialogFooter>
            </>
          ) : pendingAction?.kind === "role" ? (
            <>
              <DialogHeader>
                <DialogTitle>Change this user&apos;s role?</DialogTitle>
                {/* The previous copy wrapped the roles in markdown asterisks,
                    which JSX renders literally — admins saw "from **USER** to
                    **ADMIN**". */}
                <DialogDescription>
                  <strong className="text-foreground">
                    {pendingAction.user.name || pendingAction.user.email}
                  </strong>{" "}
                  will move from{" "}
                  <strong className="text-foreground">
                    {ROLE_LABELS[pendingAction.user.role] ??
                      pendingAction.user.role}
                  </strong>{" "}
                  to{" "}
                  <strong className="text-foreground">
                    {ROLE_LABELS[pendingAction.targetRole] ??
                      pendingAction.targetRole}
                  </strong>
                  .
                  {pendingAction.targetRole === "SUPER_ADMIN"
                    ? " A Super Admin has full access to the dashboard, including orders, products and other users."
                    : ""}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setPendingAction(null)}
                  disabled={isWorking}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  onClick={runPendingAction}
                  disabled={isWorking}
                >
                  {isWorking ? "Updating…" : "Confirm change"}
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
