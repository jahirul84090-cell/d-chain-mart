"use client";

import { useEffect, useState } from "react";
import { Loader2, Plus, Settings, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const NUMBER_FIELDS = [
  { key: "minDownPaymentPct", label: "Minimum down payment (%)", hint: "0 = any amount" },
  { key: "firstEmiDelayDays", label: "First installment after (days)", hint: "Counted from the loan start date" },
  { key: "gracePeriodDays", label: "Grace period (days)", hint: "Days after the due date before it is overdue" },
  { key: "lateFee", label: "Late fee (৳)", hint: "Added once when an installment becomes overdue" },
  { key: "downPaymentWindowHours", label: "Down payment window (hours)", hint: "Unpaid approvals are cancelled after this" },
];

/**
 * Staff settings for EMI loans: plans and rates, fees, time limits and the
 * payment instructions customers see. Changes apply to new applications.
 */
export default function LoanSettingsDialog() {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [values, setValues] = useState({});
  const [plans, setPlans] = useState([]);
  const [instructions, setInstructions] = useState("");

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setError("");
    setSaved(false);
    fetch("/api/admin/loans/settings", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Could not load the settings."))))
      .then((data) => {
        if (!active) return;
        const s = data.settings || {};
        setValues(Object.fromEntries(NUMBER_FIELDS.map((f) => [f.key, String(s[f.key] ?? "")])));
        setPlans(
          Object.entries(data.planRates || {})
            .map(([months, rate]) => ({ months: String(months), rate: String(rate) }))
            .sort((a, b) => Number(a.months) - Number(b.months))
        );
        setInstructions(s.paymentInstructions || "");
      })
      .catch((e) => active && setError(e.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [open]);

  const updatePlan = (index, field, value) =>
    setPlans((current) => current.map((p, i) => (i === index ? { ...p, [field]: value } : p)));

  const save = async () => {
    setError("");
    setSaved(false);

    const planRates = {};
    for (const plan of plans) {
      const months = Number(plan.months);
      const rate = Number(plan.rate);
      if (!Number.isInteger(months) || months < 1 || months > 36) {
        return setError("Each plan needs a length of 1 to 36 whole months.");
      }
      if (!Number.isFinite(rate) || rate < 0 || rate > 100 || plan.rate === "") {
        return setError("Each plan needs an interest rate between 0 and 100%.");
      }
      if (planRates[months] !== undefined) return setError(`There are two ${months}-month plans.`);
      planRates[months] = rate;
    }
    if (!Object.keys(planRates).length) return setError("Add at least one plan.");

    setSaving(true);
    try {
      const res = await fetch("/api/admin/loans/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planRates,
          paymentInstructions: instructions,
          ...Object.fromEntries(NUMBER_FIELDS.map((f) => [f.key, Number(values[f.key])])),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not save the settings.");
      setSaved(true);
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)} className="gap-1.5 text-xs">
        <Settings className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Settings</span>
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>EMI loan settings</DialogTitle>
            <DialogDescription>
              Changes apply to new applications. Existing loans keep the terms they were created with.
            </DialogDescription>
          </DialogHeader>

          {loading ? (
            <div className="flex justify-center py-10">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <div className="space-y-5">
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Plans (flat interest on the product price)</Label>
                {plans.map((plan, index) => (
                  <div key={index} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2">
                    <div className="relative">
                      <Input
                        type="number"
                        min={1}
                        max={36}
                        value={plan.months}
                        onChange={(e) => updatePlan(index, "months", e.target.value)}
                        aria-label="Plan length in months"
                        className="h-9 pr-16 text-sm"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">months</span>
                    </div>
                    <div className="relative">
                      <Input
                        type="number"
                        min={0}
                        max={100}
                        step="0.5"
                        value={plan.rate}
                        onChange={(e) => updatePlan(index, "rate", e.target.value)}
                        aria-label="Interest rate in percent"
                        className="h-9 pr-8 text-sm"
                      />
                      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">%</span>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setPlans((current) => current.filter((_, i) => i !== index))}
                      disabled={plans.length <= 1}
                      aria-label="Remove plan"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="gap-1.5 text-xs"
                  onClick={() => setPlans((current) => [...current, { months: "", rate: "" }])}
                  disabled={plans.length >= 12}
                >
                  <Plus className="h-3.5 w-3.5" /> Add plan
                </Button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {NUMBER_FIELDS.map((field) => (
                  <div key={field.key} className="space-y-1">
                    <Label htmlFor={`loan-${field.key}`} className="text-xs">{field.label}</Label>
                    <Input
                      id={`loan-${field.key}`}
                      type="number"
                      min={0}
                      value={values[field.key] ?? ""}
                      onChange={(e) => setValues((v) => ({ ...v, [field.key]: e.target.value }))}
                      className="h-9 text-sm"
                    />
                    <p className="text-[10px] text-muted-foreground">{field.hint}</p>
                  </div>
                ))}
              </div>

              <div className="space-y-1">
                <Label htmlFor="loan-instructions" className="text-xs">Payment instructions shown to customers</Label>
                <Textarea
                  id="loan-instructions"
                  rows={4}
                  maxLength={2000}
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  placeholder={"e.g.\nbKash (Send Money): 01XXXXXXXXX\nNagad: 01XXXXXXXXX\nOr pay in cash at our shop."}
                  className="text-sm"
                />
              </div>

              {error && (
                <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>
              )}
              {saved && (
                <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700">Settings saved.</p>
              )}
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>Close</Button>
            <Button type="button" size="sm" onClick={save} disabled={saving || loading} className="gap-1.5">
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save settings
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
