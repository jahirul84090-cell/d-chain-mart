"use client";

import { useState, useEffect, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Loader2, Edit, Trash2, Plus, Tag } from "lucide-react";
import { toast } from "react-toastify";
import { formatBDT, formatDate } from "@/lib/format";

const EMPTY_FORM = {
  id: null,
  code: "",
  type: "PERCENT",
  value: "",
  maxDiscount: "",
  minOrderTotal: "",
  usageLimit: "",
  perUserLimit: "1",
  startsAt: "",
  endsAt: "",
  isActive: true,
};

// <input type="datetime-local"> wants "YYYY-MM-DDTHH:mm" in local time.
function toLocalInput(value) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// What a coupon takes off, in words, for the list.
function describeValue(coupon) {
  if (coupon.type === "FIXED") return `${formatBDT(coupon.value)} off`;
  const cap = coupon.maxDiscount ? `, max ${formatBDT(coupon.maxDiscount)}` : "";
  return `${coupon.value}% off${cap}`;
}

// Why a coupon is not currently usable, or null when it is live.
function inactiveReason(coupon, now = new Date()) {
  if (!coupon.isActive) return "Off";
  if (coupon.startsAt && now < new Date(coupon.startsAt)) return "Scheduled";
  if (coupon.endsAt && now > new Date(coupon.endsAt)) return "Expired";
  if (coupon.usageLimit != null && coupon.usedCount >= coupon.usageLimit) return "Used up";
  return null;
}

export default function AdminCouponsPage() {
  const [coupons, setCoupons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const fetchCoupons = async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/coupons", { credentials: "include" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Failed to load coupons.");
      setCoupons(data.coupons || []);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCoupons();
  }, []);

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setDialogOpen(true);
  };

  const openEdit = (coupon) => {
    setForm({
      id: coupon.id,
      code: coupon.code,
      type: coupon.type,
      value: String(coupon.value),
      maxDiscount: coupon.maxDiscount == null ? "" : String(coupon.maxDiscount),
      minOrderTotal: coupon.minOrderTotal ? String(coupon.minOrderTotal) : "",
      usageLimit: coupon.usageLimit == null ? "" : String(coupon.usageLimit),
      perUserLimit: String(coupon.perUserLimit),
      startsAt: toLocalInput(coupon.startsAt),
      endsAt: toLocalInput(coupon.endsAt),
      isActive: coupon.isActive,
    });
    setDialogOpen(true);
  };

  const change = (field) => (e) => {
    const value = e.target.type === "checkbox" ? e.target.checked : e.target.value;
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      const response = await fetch("/api/admin/coupons", {
        method: form.id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          ...form,
          // Empty strings mean "not set"; the API reads null/"" as unlimited.
          maxDiscount: form.type === "PERCENT" ? form.maxDiscount : "",
          startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : null,
          endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : null,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Could not save the coupon.");
      toast.success(form.id ? "Coupon updated" : "Coupon created");
      setDialogOpen(false);
      setForm(EMPTY_FORM);
      fetchCoupons();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const toggleActive = async (coupon) => {
    // Optimistic: the switch should feel instant, and it is one boolean.
    const next = !coupon.isActive;
    setCoupons((prev) =>
      prev.map((c) => (c.id === coupon.id ? { ...c, isActive: next } : c))
    );
    try {
      const response = await fetch("/api/admin/coupons", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ id: coupon.id, isActive: next }),
      });
      if (!response.ok) throw new Error("Could not change that coupon.");
    } catch (error) {
      setCoupons((prev) =>
        prev.map((c) => (c.id === coupon.id ? { ...c, isActive: coupon.isActive } : c))
      );
      toast.error(error.message);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || isDeleting) return;
    setIsDeleting(true);
    try {
      const response = await fetch("/api/admin/coupons", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ id: deleteTarget.id }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Could not delete the coupon.");
      // A used coupon is deactivated instead, and the API says so.
      toast.success(data.message || "Coupon deleted");
      setDeleteTarget(null);
      fetchCoupons();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setIsDeleting(false);
    }
  };

  const liveCount = useMemo(
    () => coupons.filter((c) => inactiveReason(c) === null).length,
    [coupons]
  );

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-medium">Coupons</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Discount codes for regular checkout. EMI and loan orders do not accept coupons.
          </p>
        </div>
        <Button onClick={openCreate} className="gap-2">
          <Plus className="size-4" /> New coupon
        </Button>
      </div>

      <Card className="rounded-xl border-border shadow-none">
        <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-border">
          <CardTitle className="text-[15px] font-medium">All coupons</CardTitle>
          <span className="text-sm tabular-nums text-muted-foreground">
            {liveCount} live of {coupons.length}
          </span>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
              <Loader2 className="size-5 animate-spin" />
              <span className="text-sm">Loading coupons</span>
            </div>
          ) : coupons.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
              <div className="flex size-12 items-center justify-center rounded-full bg-muted">
                <Tag className="size-5 text-muted-foreground" />
              </div>
              <p className="text-sm text-muted-foreground">
                No coupons yet. Create one to start running a promotion.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Code</TableHead>
                    <TableHead>Discount</TableHead>
                    <TableHead>Minimum</TableHead>
                    <TableHead className="text-right">Used</TableHead>
                    <TableHead>Window</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {coupons.map((coupon) => {
                    const reason = inactiveReason(coupon);
                    return (
                      <TableRow key={coupon.id}>
                        <TableCell className="font-medium">{coupon.code}</TableCell>
                        <TableCell className="text-muted-foreground">
                          {describeValue(coupon)}
                        </TableCell>
                        <TableCell className="tabular-nums text-muted-foreground">
                          {coupon.minOrderTotal ? formatBDT(coupon.minOrderTotal) : "—"}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-muted-foreground">
                          {coupon.usedCount}
                          {coupon.usageLimit != null ? ` / ${coupon.usageLimit}` : ""}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {coupon.startsAt || coupon.endsAt ? (
                            <span className="text-xs">
                              {coupon.startsAt ? formatDate(coupon.startsAt) : "Any time"}
                              {" – "}
                              {coupon.endsAt ? formatDate(coupon.endsAt) : "No end"}
                            </span>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell>
                          {reason ? (
                            <span className="text-xs text-muted-foreground">{reason}</span>
                          ) : (
                            <span className="text-xs font-medium">Live</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => toggleActive(coupon)}
                              className="text-xs text-muted-foreground hover:text-foreground"
                            >
                              {coupon.isActive ? "Turn off" : "Turn on"}
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => openEdit(coupon)}
                              aria-label={`Edit ${coupon.code}`}
                            >
                              <Edit className="size-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => setDeleteTarget(coupon)}
                              aria-label={`Delete ${coupon.code}`}
                              className="text-muted-foreground hover:text-destructive"
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Create / edit */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        {/* On a phone the grids below collapse to one column, making this form
            taller than the viewport, so it has to scroll inside the dialog.
            dvh, not vh, so the mobile browser's chrome is accounted for. */}
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>{form.id ? "Edit coupon" : "New coupon"}</DialogTitle>
            <DialogDescription>
              Customers type this code at checkout. It comes off the items, never the delivery fee.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="code">Code</Label>
                <Input
                  id="code"
                  value={form.code}
                  onChange={change("code")}
                  placeholder="EID25"
                  maxLength={32}
                  autoComplete="off"
                  spellCheck={false}
                  className="uppercase"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="type">Type</Label>
                <select
                  id="type"
                  value={form.type}
                  onChange={change("type")}
                  className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm focus:border-ring focus:outline-none"
                >
                  <option value="PERCENT">Percentage off</option>
                  <option value="FIXED">Fixed amount off</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="value">
                  {form.type === "PERCENT" ? "Percentage" : "Amount off"}
                </Label>
                <Input
                  id="value"
                  type="number"
                  min="0"
                  step={form.type === "PERCENT" ? "1" : "0.01"}
                  max={form.type === "PERCENT" ? "100" : undefined}
                  value={form.value}
                  onChange={change("value")}
                  placeholder={form.type === "PERCENT" ? "10" : "500"}
                  required
                />
              </div>
              {form.type === "PERCENT" && (
                <div className="space-y-1.5">
                  <Label htmlFor="maxDiscount">Maximum discount</Label>
                  <Input
                    id="maxDiscount"
                    type="number"
                    min="0"
                    step="0.01"
                    value={form.maxDiscount}
                    onChange={change("maxDiscount")}
                    placeholder="No cap"
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="minOrderTotal">Minimum order</Label>
                <Input
                  id="minOrderTotal"
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.minOrderTotal}
                  onChange={change("minOrderTotal")}
                  placeholder="None"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="usageLimit">Total uses</Label>
                <Input
                  id="usageLimit"
                  type="number"
                  min="1"
                  step="1"
                  value={form.usageLimit}
                  onChange={change("usageLimit")}
                  placeholder="Unlimited"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="perUserLimit">Per customer</Label>
                <Input
                  id="perUserLimit"
                  type="number"
                  min="1"
                  step="1"
                  value={form.perUserLimit}
                  onChange={change("perUserLimit")}
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="startsAt">Starts</Label>
                <Input
                  id="startsAt"
                  type="datetime-local"
                  value={form.startsAt}
                  onChange={change("startsAt")}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="endsAt">Ends</Label>
                <Input
                  id="endsAt"
                  type="datetime-local"
                  value={form.endsAt}
                  onChange={change("endsAt")}
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={change("isActive")}
                className="size-4 rounded border-border"
              />
              Active
            </label>

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting} className="gap-2">
                {isSubmitting && <Loader2 className="size-4 animate-spin" />}
                {form.id ? "Save changes" : "Create coupon"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <Dialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Delete {deleteTarget?.code}?</DialogTitle>
            <DialogDescription>
              {deleteTarget?.usedCount
                ? `This coupon has been used ${deleteTarget.usedCount} ${deleteTarget.usedCount === 1 ? "time" : "times"}, so it will be turned off instead of deleted and the past orders keep their discount.`
                : "This coupon has never been used, so it will be removed permanently. This cannot be undone."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              disabled={isDeleting}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={isDeleting}
              className="gap-2"
            >
              {isDeleting && <Loader2 className="size-4 animate-spin" />}
              {deleteTarget?.usedCount ? "Turn off" : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
