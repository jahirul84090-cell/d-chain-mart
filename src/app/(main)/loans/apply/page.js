/**
 * File: app/loans/apply/page.jsx
 *
 * Loan Application Wizard — Production Level
 *
 * Loan Plans:
 *   • 3-Month Plan — 10% flat interest on full product price
 *   • 6-Month Plan — 20% flat interest on full product price
 *
 * Down Payment:
 *   Any positive amount strictly less than product price.
 *   No minimum percentage — full freedom.
 *
 * Steps:
 *   1. Product Review      — auto-loaded from ?slug=
 *   2. Loan Configurator   — plan selector + free down payment slider/input
 *   3. Personal & Nominee  — applicant + guarantor info
 *   4. Document Upload     — NID front/back, selfie, nominee photo via ImageKit
 *   5. Review & Submit     — full summary with plan comparison
 */

"use client";

import { useEffect, useState, useMemo, useCallback, useRef } from "react";
import { useSearchParams } from "next/navigation";
import Image from "next/image";
import Link  from "next/link";

import { Button }    from "@/components/ui/button";
import { Input }     from "@/components/ui/input";
import { Label }     from "@/components/ui/label";
import { Textarea }  from "@/components/ui/textarea";
import { Badge }     from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Progress }  from "@/components/ui/progress";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TooltipProvider, Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import {
  Package, CreditCard, User, IdCard, FileText, CheckCircle2, ChevronLeft,
  ChevronRight, BadgeCheck, Loader2, AlertCircle, Info, ShieldCheck, Clock,
  TrendingUp, Banknote, ReceiptText, Upload, X, Camera, MapPin,
  Phone, UserCheck, CheckCheck, ImageIcon, Zap, Star,
} from "lucide-react";
import { LOAN_PLAN_RATES } from "@/lib/loan-plans";
import { formatBDT } from "@/lib/format";
import { addMonths } from "@/lib/loan-utils";
import { parseOptions } from "@/lib/product-options";

// ─── Constants ────────────────────────────────────────────────────────────────

const STEPS = [
  { id: 1, label: "Product",   icon: Package    },
  { id: 2, label: "Loan Plan", icon: CreditCard },
  { id: 3, label: "Personal",  icon: User       },
  { id: 4, label: "Documents", icon: IdCard     },
  { id: 5, label: "Review",    icon: FileText   },
];

// Look of each plan card, used in order (shortest plan first).
// Every plan shares one quiet treatment; which one is chosen is told by the
// selection state (a filled border and a check), not by which hue a plan was
// handed. accent/badgeCls/textCls/bgCls/headerCls/ringCls keep their old
// names so every call site below needs no further change.
const PLAN_STYLES = [
  {
    badge:     "Best value",
    badgeCls:  "bg-muted text-foreground",
    icon:      Zap,
    accent:    "border-foreground/40",
    headerCls: "",
    textCls:   "text-foreground",
    bgCls:     "bg-muted",
    ringCls:   "ring-foreground/30",
  },
  {
    badge:     "Flexible",
    badgeCls:  "bg-muted text-foreground",
    icon:      Star,
    accent:    "border-foreground/40",
    headerCls: "",
    textCls:   "text-foreground",
    bgCls:     "bg-muted",
    ringCls:   "ring-foreground/30",
  },
];

// Plans come from the loan settings ({ months: flat % }), so staff can change
// them without a code change. LOAN_PLAN_RATES is only the fallback.
function buildPlans(planRates) {
  const rates = planRates && Object.keys(planRates).length ? planRates : LOAN_PLAN_RATES;
  return Object.keys(rates)
    .map(Number)
    .filter((months) => Number.isInteger(months) && months > 0)
    .sort((a, b) => a - b)
    .map((months, index) => {
      const rate = Number(rates[months]);
      const style = PLAN_STYLES[index % PLAN_STYLES.length];
      return {
        ...style,
        badge:       index < PLAN_STYLES.length ? style.badge : `${months} months`,
        months,
        annualRate:  rate,
        label:       `${months}-Month Plan`,
        shortLabel:  `${months}M`,
        description:
          index === 0
            ? `Pay quickly with ${rate}% flat interest on the product price.`
            : `Lower monthly payments with ${rate}% flat interest on the product price.`,
        pros: [`${rate}% flat interest`, "Interest on product price", index === 0 ? `Debt-free in ${months} months` : `${months}-month flexibility`],
      };
    });
}

const JOB_TYPES = [
  "Government Employee", "Private Employee", "Business Owner",
  "Freelancer", "Teacher", "Doctor", "Engineer", "Retired", "Other",
];

const RELATION_TYPES = [
  "Father", "Mother", "Spouse", "Brother", "Sister",
  "Son", "Daughter", "Uncle", "Aunt", "Friend", "Other",
];

const DOC_SLOTS = [
  { key: "nid_front",     label: "NID front",       hint: "Front side of your national ID card", icon: IdCard },
  { key: "nid_back",      label: "NID back",        hint: "Back side of your national ID card",  icon: IdCard },
  { key: "selfie",        label: "Selfie with NID", hint: "Hold your NID beside your face",       icon: Camera },
  { key: "nominee_photo", label: "Nominee photo",   hint: "Clear portrait photo of your nominee", icon: UserCheck },
];

const MAX_BYTES    = 1 * 1024 * 1024;
const ALLOWED_MIME = ["image/jpeg", "image/jpg", "image/png"];

// ─── Helpers ──────────────────────────────────────────────────────────────────

// Same money format as the rest of the site.
const fmt = (n) => formatBDT(n || 0);
const f2   = (n) => parseFloat(parseFloat(n).toFixed(2));
const fmtBytes = (b) => b < 1048576 ? `${(b / 1024).toFixed(0)} KB` : `${(b / 1048576).toFixed(2)} MB`;

function calcFlatLoan(productPrice, downPayment, interestPct, months) {
  const price = Number(productPrice || 0);
  const dp = Number(downPayment || 0);
  const rate = Number(interestPct || 0);
  const tenure = Number(months || 0);

  if (!price || !tenure) {
    return {
      interestAmount: 0,
      totalPayable: 0,
      remainingPayable: 0,
      monthlyEmi: 0,
    };
  }

  const interestAmount = f2(price * (rate / 100));
  const totalPayable = f2(price + interestAmount);
  const remainingPayable = f2(Math.max(0, totalPayable - dp));
  // Same rule as the server: rounded down, the last installment takes the rest.
  const monthlyEmi = Math.floor((remainingPayable * 100) / tenure) / 100;

  return {
    interestAmount,
    totalPayable,
    remainingPayable,
    monthlyEmi,
  };
}

function buildSchedule(remainingPayable, months, firstDueDate) {
  const cents = Math.round(remainingPayable * 100);
  const base = Math.floor(cents / months);
  return Array.from({ length: months }, (_, i) => {
    return {
      no: i + 1,
      date: addMonths(firstDueDate, i),
      // The last installment absorbs the rounding remainder.
      emi: (i === months - 1 ? cents - base * (months - 1) : base) / 100,
    };
  });
}

// ─── Sub-components ───────────────────────────────────────────────────────────

// Same ink-on-border stepper the checkout wizard uses, so a multi-step flow
// reads the same way everywhere on the site.
function StepBar({ current }) {
  return (
    <div className="flex items-center justify-center">
      {STEPS.map((s, idx) => {
        const Icon = s.icon, done = current > s.id, active = current === s.id;
        return (
          <div key={s.id} className="flex items-center">
            <div className="flex flex-col items-center gap-1">
              <div className={`flex size-9 items-center justify-center rounded-full transition-colors ${
                done
                  ? "bg-foreground text-background"
                  : active
                    ? "border border-foreground text-foreground"
                    : "border border-border text-muted-foreground"
              }`}>
                {done ? <CheckCircle2 className="size-4" /> : <Icon className="size-4" />}
              </div>
              <span className={`hidden text-xs sm:block ${
                active ? "font-medium text-foreground" : "text-muted-foreground"
              }`}>{s.label}</span>
            </div>
            {idx < STEPS.length - 1 && (
              <div className={`mx-1 h-px w-5 transition-colors sm:w-9 ${current > s.id ? "bg-foreground" : "bg-border"}`} />
            )}
          </div>
        );
      })}
    </div>
  );
}

// iconCls is still accepted so call sites need no change, but every call now
// passes a neutral class — the icon takes the quiet text role, not its own
// colour.
function SectionCard({ icon: Icon, title, sub, children }) {
  return (
    <div className="overflow-hidden rounded-xl border border-border">
      <div className="flex items-center gap-3 border-b border-border px-5 py-4">
        <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <div>
          <p className="text-[15px] font-medium">{title}</p>
          {sub && <p className="text-sm text-muted-foreground">{sub}</p>}
        </div>
      </div>
      <div className="p-5 sm:p-6">{children}</div>
    </div>
  );
}

// A stat is a label and a figure: no per-tile colour, no icon fighting for
// attention. cls is still accepted so call sites need no change.
function MetricTile({ label, value, sub, icon: Icon }) {
  return (
    <div className="rounded-md border border-border p-3.5">
      <div className="flex items-start justify-between gap-1">
        <div>
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="mt-0.5 text-lg font-medium leading-none tabular-nums">{value}</p>
          {sub && <p className="mt-1 text-xs text-muted-foreground">{sub}</p>}
        </div>
        {Icon && <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
      </div>
    </div>
  );
}

function ScheduleTable({ rows }) {
  return (
    <div className="overflow-hidden rounded-md border border-border">
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-border">
              {["#", "Due date", "EMI"].map((h) => (
                <th key={h} className="whitespace-nowrap px-3 py-2.5 text-left font-medium text-muted-foreground">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.no} className="border-b border-border last:border-0">
                <td className="px-3 py-2.5 tabular-nums text-muted-foreground">{r.no}</td>
                <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">{r.date.toLocaleDateString("en-BD", { day: "2-digit", month: "short", year: "numeric" })}</td>
                <td className="px-3 py-2.5 font-medium tabular-nums">{fmt(Math.round(r.emi))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── DocSlot component ────────────────────────────────────────────────────────

function DocSlot({ slot, uploaded, onUpload, onRemove }) {
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [err,  setErr]  = useState("");
  const [pct,  setPct]  = useState(0);
  const Icon = slot.icon;
  const done = !!uploaded?.url;

  const pick = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErr(""); setPct(0);

    if (!ALLOWED_MIME.includes(file.type)) { setErr("Only JPG or PNG images are accepted."); e.target.value = ""; return; }
    if (file.size > MAX_BYTES) { setErr(`File too large (${fmtBytes(file.size)}). Max 1 MB.`); e.target.value = ""; return; }

    setBusy(true);
    const ticker = setInterval(() => setPct((p) => Math.min(p + 12, 85)), 150);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("documentType", slot.key);
      const res  = await fetch("/api/loans/upload", { method: "POST", body: form });
      const data = await res.json();
      clearInterval(ticker); setPct(100);
      if (!res.ok) { setErr(data.error || "Upload failed. Please try again."); return; }
      onUpload(slot.key, { url: data.url, fileId: data.fileId, preview: URL.createObjectURL(file) });
    } catch { setErr("Network error. Please try again."); }
    finally { clearInterval(ticker); setBusy(false); e.target.value = ""; }
  };

  return (
    <div className={`overflow-hidden rounded-xl border transition-colors ${done ? "border-foreground/30" : "border-dashed border-border"}`}>
      <input ref={inputRef} type="file" accept="image/jpeg,image/jpg,image/png" className="hidden" onChange={pick} disabled={busy} />

      {/* Header */}
      <div className={`flex items-center justify-between border-b px-4 py-3 ${done ? "border-border bg-muted" : "border-border"}`}>
        <div className="flex items-center gap-2">
          <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="text-[13px] font-medium">{slot.label}</span>
        </div>
        {done && (
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <CheckCheck className="size-3.5" />Done
          </span>
        )}
      </div>

      {/* Body */}
      <div className="space-y-2.5 p-3">
        {done && uploaded?.preview ? (
          <div className="relative">
            <div className="relative h-32 w-full overflow-hidden rounded-md border border-border bg-muted">
              <Image src={uploaded.preview} alt={slot.label} fill className="object-contain p-2" sizes="160px" unoptimized />
            </div>
            <button type="button"
              onClick={() => { setErr(""); setPct(0); onRemove(slot.key); }}
              aria-label={`Remove ${slot.label}`}
              className="absolute right-2 top-2 flex size-7 items-center justify-center rounded-full border border-border bg-background/90 text-muted-foreground transition-colors hover:text-destructive">
              <X className="size-3.5" />
            </button>
          </div>
        ) : (
          <div onClick={() => !busy && inputRef.current?.click()}
            className={`flex h-28 cursor-pointer flex-col items-center justify-center gap-2 rounded-md border border-dashed border-border transition-colors hover:bg-muted/50 ${busy ? "cursor-wait opacity-60" : ""}`}>
            {busy
              ? <Loader2 className="size-5 animate-spin text-muted-foreground" />
              : <><Upload className="size-4 text-muted-foreground" /><p className="text-xs text-muted-foreground">Click to upload</p></>}
          </div>
        )}

        {busy && (
          <div className="space-y-1">
            <Progress value={pct} className="h-1.5" />
            <p className="text-center text-xs tabular-nums text-muted-foreground">Uploading {pct}%</p>
          </div>
        )}

        <p className="text-xs leading-relaxed text-muted-foreground">{slot.hint}</p>

        <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
          <span>JPG or PNG</span>
          <span>Max 1 MB</span>
        </div>

        {err && (
          <div className="flex items-start gap-1.5 rounded-md border border-border px-2.5 py-2">
            <AlertCircle className="mt-0.5 size-3.5 shrink-0 text-destructive" />
            <p className="text-xs text-destructive">{err}</p>
          </div>
        )}

        <Button type="button" variant="outline" size="sm" className="h-8 w-full text-xs"
          onClick={() => inputRef.current?.click()} disabled={busy}>
          <Upload className="mr-1.5 size-3.5" />{done ? "Re-upload" : "Select photo"}
        </Button>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function ApplyLoanPage() {
  const searchParams = useSearchParams();
  const slug = searchParams.get("slug") || "";

  // ── Wizard ──
  const [step,      setStep]      = useState(1);
  const [loading,   setLoading]   = useState(false);
  const [error,     setError]     = useState("");
  const [success,   setSuccess]   = useState(false);
  const [submitted, setSubmitted] = useState(null);

  // ── Product & settings ──
  const [product,       setProduct]       = useState(null);
  const [productBusy,   setProductBusy]   = useState(true);
  const [settingsReady, setSettingsReady] = useState(false);
  const [sysSettings,   setSysSettings]   = useState({ firstEmiDelayDays: 30, gracePeriodDays: 3, lateFee: 100, minDownPaymentPct: 0, downPaymentWindowHours: 48 });
  const [planRates,     setPlanRates]     = useState(LOAN_PLAN_RATES);
  const LOAN_PLANS = useMemo(() => buildPlans(planRates), [planRates]);

  // ── Step 1: Variant (only for products that have sizes / colours) ──
  const [selectedSize,  setSelectedSize]  = useState("");
  const [selectedColor, setSelectedColor] = useState("");
  const sizeOptions  = useMemo(() => parseOptions(product?.availableSizes), [product]);
  const colorOptions = useMemo(() => parseOptions(product?.availableColors), [product]);

  // ── Step 2: Loan configurator ──
  const [selectedMonths, setSelectedMonths] = useState(null);
  const selectedPlan = LOAN_PLANS.find((p) => p.months === selectedMonths) || LOAN_PLANS[0];
  const setSelectedPlan = (p) => setSelectedMonths(p?.months ?? null);
  const [downPayment,  setDownPayment]  = useState("");             // free amount
  const [showSchedule, setShowSchedule] = useState(false);

  // ── Step 3: Personal info ──
  const [applicantName,    setApplicantName]    = useState("");
  const [applicantAddress, setApplicantAddress] = useState("");
  const [nidNumber,        setNidNumber]        = useState("");
  const [monthlyIncome,    setMonthlyIncome]    = useState("");
  const [jobType,          setJobType]          = useState("");
  const [customerNote,     setCustomerNote]     = useState("");
  // Nominee
  const [nomineeName,     setNomineeName]     = useState("");
  const [nomineeRelation, setNomineeRelation] = useState("");
  const [nomineePhone,    setNomineePhone]    = useState("");
  const [nomineeAddress,  setNomineeAddress]  = useState("");

  // ── Step 4: Documents ──
  const [docs, setDocs] = useState({});

  // ── Derived ──
  const price      = product ? Number(product.price || 0) : 0;
  const dp         = parseFloat(downPayment) || 0;
  const minDown    = Math.max(1, Math.ceil((price * (sysSettings.minDownPaymentPct || 0)) / 100));
  const loanAmount = Math.max(0, f2(price - dp));
  const plan       = selectedPlan;
  const loanCalc = useMemo(
    () => calcFlatLoan(price, dp, plan.annualRate, plan.months),
    [price, dp, plan]
  );
  const emi = loanCalc.monthlyEmi;
  const totalPayable = loanCalc.totalPayable;
  const totalInterest = loanCalc.interestAmount;
  const remainingPayable = loanCalc.remainingPayable;
  const dpPct         = price > 0 ? f2((dp / price) * 100) : 0;
  const income        = Number(monthlyIncome) || 0;
  const emiRatio      = income > 0 && emi > 0 ? emi / income : 0;
  const allDocs       = DOC_SLOTS.every((s) => docs[s.key]?.url);
  const docsCount     = DOC_SLOTS.filter((s) => docs[s.key]?.url).length;

  // First due date preview
  const firstDueDate = useMemo(() => {
    const d = new Date(); d.setDate(d.getDate() + sysSettings.firstEmiDelayDays);
    return d;
  }, [sysSettings.firstEmiDelayDays]);

  const schedule = useMemo(
    () => remainingPayable > 0 ? buildSchedule(remainingPayable, plan.months, firstDueDate) : [],
    [remainingPayable, plan.months, firstDueDate]
  );

  // ── Effects ──
  useEffect(() => {
    fetch("/api/loans/settings").then((r) => r.json()).then((d) => {
      if (d?.settings) setSysSettings({ firstEmiDelayDays: d.settings.firstEmiDelayDays, gracePeriodDays: d.settings.gracePeriodDays, lateFee: d.settings.lateFee, minDownPaymentPct: Number(d.settings.minDownPaymentPct) || 0, downPaymentWindowHours: Number(d.settings.downPaymentWindowHours) || 48 });
      if (d?.planRates && Object.keys(d.planRates).length) setPlanRates(d.planRates);
    }).catch(() => {}).finally(() => setSettingsReady(true));
  }, []);

  useEffect(() => {
    if (!settingsReady) return;
    // Opened without a product (e.g. from a menu link): stop loading and show
    // the "choose a product" message instead of spinning forever.
    if (!slug) { setProductBusy(false); return; }
    setProductBusy(true);
    fetch(`/api/admin/product/slug/${encodeURIComponent(slug)}`)
      .then((r) => r.json())
      .then((d) => { if (d?.product) setProduct(d.product); else setError(d?.message || "Product not found."); })
      .catch(() => setError("Failed to load product."))
      .finally(() => setProductBusy(false));
  }, [slug, settingsReady]);

  const handleDocUpload = useCallback((key, data) => setDocs((p) => ({ ...p, [key]: data })), []);
  const handleDocRemove = useCallback((key) => setDocs((p) => { const n = { ...p }; delete n[key]; return n; }), []);

  // ── Validation ──
  const validate = useCallback(() => {
    setError("");
    if (step === 1) {
      if (!product) return setError("Product not loaded."), false;
      if (Number(product.stockAmount || 0) <= 0) return setError("This product is out of stock."), false;
      if (sizeOptions.length && !selectedSize) return setError("Please select a size."), false;
      if (colorOptions.length && !selectedColor) return setError("Please select a colour."), false;
    }
    if (step === 2) {
      if (!downPayment || dp <= 0) return setError("Please enter your down payment amount."), false;
      if (dp < minDown) return setError(`Minimum down payment is ${fmt(minDown)} (${sysSettings.minDownPaymentPct}% of the price).`), false;
      if (dp >= price) return setError("Down payment must be less than the product price."), false;
      if (loanAmount <= 0) return setError("Loan amount must be greater than zero."), false;
    }
    if (step === 3) {
      if (!applicantName.trim() || applicantName.trim().length < 3) return setError("Full name must be at least 3 characters."), false;
      if (!applicantAddress.trim() || applicantAddress.trim().length < 10) return setError("Address must be at least 10 characters."), false;
      if (!nidNumber.trim()) return setError("NID number is required."), false;
      if (!/^\d{10}$|^\d{17}$/.test(nidNumber.trim())) return setError("NID must be exactly 10 or 17 digits."), false;
      if (!monthlyIncome || Number(monthlyIncome) <= 0) return setError("Monthly income is required."), false;
      if (!jobType) return setError("Please select employment type."), false;
      if (!nomineeName.trim() || nomineeName.trim().length < 3) return setError("Nominee name must be at least 3 characters."), false;
      if (!nomineeRelation) return setError("Nominee relation is required."), false;
      if (!nomineePhone.trim() || !/^01[3-9]\d{8}$/.test(nomineePhone.trim())) return setError("Nominee phone must be a valid BD number (01XXXXXXXXX)."), false;
      if (!nomineeAddress.trim() || nomineeAddress.trim().length < 10) return setError("Nominee address must be at least 10 characters."), false;
    }
    if (step === 4) {
      const missing = DOC_SLOTS.filter((s) => !docs[s.key]?.url).map((s) => s.label);
      if (missing.length) return setError(`Please upload: ${missing.join(", ")}.`), false;
    }
    return true;
  }, [sizeOptions, selectedSize, colorOptions, selectedColor, step, product, dp, minDown, sysSettings.minDownPaymentPct, price, loanAmount, downPayment, applicantName, applicantAddress, nidNumber, monthlyIncome, jobType, nomineeName, nomineeRelation, nomineePhone, nomineeAddress, docs]);

  const next = () => { if (validate()) setStep((s) => s + 1); };
  const prev = () => { setError(""); setStep((s) => s - 1); };

  // ── Submit ──
  const submit = async () => {
    if (!validate()) return;
    setLoading(true); setError("");
    try {
      const res = await fetch("/api/loans/apply", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: product.id,
          ...(sizeOptions.length && { selectedSize }),
          ...(colorOptions.length && { selectedColor }),
          downPayment: dp,
          tenureMonths: plan.months,
          nidNumber: nidNumber.trim(),
          monthlyIncome: Number(monthlyIncome),
          jobType,
          customerNote: customerNote.trim() || undefined,
          applicantName: applicantName.trim(),
          applicantAddress: applicantAddress.trim(),
          nomineeName: nomineeName.trim(),
          nomineeRelation,
          nomineePhone: nomineePhone.trim(),
          nomineeAddress: nomineeAddress.trim(),
          documents: DOC_SLOTS.map((s) => ({
            type: s.key, url: docs[s.key].url,
            fileId: docs[s.key].fileId || "", title: s.label,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) return setError(data?.error || "Submission failed.");
      setSubmitted(data.loan); setSuccess(true);
    } catch { setError("Network error. Please try again."); }
    finally { setLoading(false); }
  };

  const initBusy = !settingsReady || productBusy;

  // ── Comparison: both plans at current dp ──
  const planComparison = useMemo(() => {
    if (!price || !dp || dp >= price) return null;
    return LOAN_PLANS.map((p) => {
      const calc = calcFlatLoan(price, dp, p.annualRate, p.months);
      return {
        ...p,
        emi: calc.monthlyEmi,
        totalPayable: calc.totalPayable,
        totalInterest: calc.interestAmount,
      };
    });
  }, [price, dp, LOAN_PLANS]);

  // ─────────────────────────────────────────────────────────────────────────
  // SUCCESS SCREEN
  // ─────────────────────────────────────────────────────────────────────────

  if (success && submitted) return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-md overflow-hidden rounded-xl border border-border">
        <div className="bg-primary px-8 py-10 text-center text-primary-foreground">
          <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-primary-foreground/15">
            <BadgeCheck className="size-6" />
          </div>
          <h2 className="text-xl font-medium">Application submitted</h2>
          <p className="mt-1.5 text-sm text-primary-foreground/80">We will review it and contact you within 24 to 48 hours</p>
        </div>
        <div className="space-y-4 p-6">
          <div className="rounded-md bg-muted p-4 space-y-2 text-sm">
            {[
              ["Application ID",  `#${submitted.id?.slice(-8).toUpperCase()}`],
              ["Product",          submitted.productName],
              ["Product Price",    fmt(submitted.productPrice)],
              ["Down Payment",     fmt(submitted.downPayment)],
              ["Loan Amount",      fmt(submitted.loanAmount)],
              ["Plan",             `${submitted.tenureMonths}-Month @ ${submitted.interestRate}% Flat`],
              ["Monthly EMI",      fmt(Math.round(submitted.monthlyEmi))],
              ["Total Payable",    fmt(submitted.totalPayable)],
              ["Status",           "Pending Review"],
            ].map(([k, v]) => (
              <div key={k} className="flex items-center justify-between border-b pb-1.5 last:border-0 last:pb-0">
                <span className="text-muted-foreground">{k}</span>
                <span className="max-w-[55%] truncate text-right font-medium tabular-nums">{v}</span>
              </div>
            ))}
          </div>
          <div className="flex items-start gap-2.5 rounded-md border border-border p-3.5">
            <Clock className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <p className="text-xs leading-relaxed text-muted-foreground">
              Upon approval, your down payment of <strong>{fmt(submitted.downPayment)}</strong> must be paid within <strong>{sysSettings.downPaymentWindowHours} hours</strong> to activate the loan.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <Button asChild className="w-full">
              <Link href={`/loans/details/${submitted.id}`}>View application</Link>
            </Button>
            <Button variant="outline" asChild className="w-full"><Link href="/">Back to home</Link></Button>
          </div>
        </div>
      </div>
    </div>
  );

  // ─────────────────────────────────────────────────────────────────────────
  // WIZARD
  // ─────────────────────────────────────────────────────────────────────────

  return (
    <TooltipProvider>
      <div className="min-h-screen bg-background px-4 py-8">
        <div className="mx-auto max-w-2xl space-y-6">

          {/* Header */}
          <div className="space-y-2 text-center">
            <h1 className="text-2xl font-medium tracking-[-0.01em] sm:text-[28px]">Buy now, pay later</h1>
            <p className="text-sm text-muted-foreground">Choose {LOAN_PLANS.map((p) => p.months).join(" or ")} months, a flexible down payment, and quick approval</p>
          </div>

          <StepBar current={step} />

          {/* Progress bar */}
          <div className="h-1 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-foreground transition-[width] duration-300" style={{ width: `${(step / STEPS.length) * 100}%` }} />
          </div>

          {/* Error */}
          {error && (
            <Alert variant="destructive">
              <AlertCircle className="size-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {/* ══════════════════════════════════════════════════════════════
              STEP 1 — PRODUCT REVIEW
          ══════════════════════════════════════════════════════════════ */}
          {step === 1 && (
            <SectionCard icon={Package} title="Selected product" sub="Review the product you are financing">
              {initBusy ? (
                <div className="flex flex-col items-center justify-center gap-3 py-14">
                  <Loader2 className="size-5 animate-spin text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">Loading product</p>
                </div>
              ) : !product ? (
                <div className="space-y-3">
                  <Alert variant="destructive"><AlertCircle className="size-4" /><AlertDescription>{slug ? "Product not found, please apply from the product page" : "Choose a product first — open any product and tap Buy with EMI"}</AlertDescription></Alert>
                  <Button variant="outline" asChild className="w-full"><Link href="/allproducts">Browse products</Link></Button>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Product card: the photo is the one rich thing here. */}
                  <div className="flex items-start gap-4 rounded-md border border-border p-4">
                    {product.mainImage && (
                      <div className="relative size-20 shrink-0 overflow-hidden rounded-md border border-border bg-muted">
                        <Image src={product.mainImage} alt={product.name} fill className="object-contain p-1.5" sizes="80px" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-[15px] font-medium leading-snug">{product.name}</p>
                      {product.category?.name && <Badge variant="secondary" className="mt-1.5 text-xs font-normal">{product.category.name}</Badge>}
                      <p className="mt-2 text-2xl font-medium tabular-nums">{fmt(price)}</p>
                      {Number(product.stockAmount || 0) <= 0 && <p className="mt-1 text-sm text-destructive">Sold out</p>}
                    </div>
                  </div>

                  {/* Variant: needed so we deliver the right size / colour */}
                  {(sizeOptions.length > 0 || colorOptions.length > 0) && (
                    <div className="grid gap-4 sm:grid-cols-2">
                      {sizeOptions.length > 0 && (
                        <div className="space-y-1.5">
                          <Label>Size <span className="text-muted-foreground">*</span></Label>
                          <Select value={selectedSize} onValueChange={setSelectedSize}>
                            <SelectTrigger><SelectValue placeholder="Select size" /></SelectTrigger>
                            <SelectContent>
                              {sizeOptions.map((size) => <SelectItem key={size} value={size}>{size}</SelectItem>)}
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                      {colorOptions.length > 0 && (
                        <div className="space-y-1.5">
                          <Label>Colour <span className="text-muted-foreground">*</span></Label>
                          <Select value={selectedColor} onValueChange={setSelectedColor}>
                            <SelectTrigger><SelectValue placeholder="Select colour" /></SelectTrigger>
                            <SelectContent>
                              {colorOptions.map((color) => <SelectItem key={color} value={color}>{color}</SelectItem>)}
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Plan overview: both plans share one quiet card, so only
                      the numbers tell them apart. */}
                  <div className="grid grid-cols-2 divide-x divide-border overflow-hidden rounded-md border border-border">
                    {LOAN_PLANS.map((p) => {
                      const Icon = p.icon;
                      return (
                        <div key={p.months} className="p-4">
                          <div className="mb-3 flex items-center gap-2">
                            <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                            <span className="text-sm font-medium">{p.label}</span>
                          </div>
                          <p className="text-2xl font-medium tabular-nums">{p.annualRate}%</p>
                          <p className="mt-0.5 text-xs text-muted-foreground">flat interest</p>
                          <span className="mt-2 inline-block text-xs text-muted-foreground">{p.badge}</span>
                        </div>
                      );
                    })}
                  </div>

                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Choose your down payment in the next step. You will upload NID photos and a nominee photo in step 4.
                  </p>
                </div>
              )}
            </SectionCard>
          )}

          {/* ══════════════════════════════════════════════════════════════
              STEP 2 — LOAN CONFIGURATOR
          ══════════════════════════════════════════════════════════════ */}
          {step === 2 && product && (
            <div className="space-y-4">
              {/* Product mini-bar */}
              <div className="flex items-center gap-3 rounded-md border border-border p-3">
                {product.mainImage && <div className="relative size-11 shrink-0 overflow-hidden rounded-md border border-border bg-muted"><Image src={product.mainImage} alt="" fill className="object-contain p-1" sizes="44px" /></div>}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{product.name}</p>
                  <p className="text-xs text-muted-foreground">Price <span className="font-medium tabular-nums text-foreground">{fmt(price)}</span></p>
                </div>
              </div>

              {/* Plan selector: the selected card is a surface step, not a
                  different hue per plan. */}
              <div>
                <p className="mb-3 text-[13px] font-medium">Choose your plan</p>
                <div className="grid grid-cols-2 gap-3">
                  {LOAN_PLANS.map((p) => {
                    const Icon = p.icon;
                    const sel  = selectedPlan.months === p.months;
                    const previewEmi = loanAmount > 0 ? calcFlatLoan(price, dp, p.annualRate, p.months).monthlyEmi : 0;
                    return (
                      <button key={p.months} type="button" onClick={() => setSelectedPlan(p)}
                        className={`relative rounded-md border p-4 text-left transition-colors ${
                          sel ? "border-foreground/40 bg-muted" : "border-border hover:bg-muted/50"
                        }`}>
                        {sel && (
                          <div className="absolute right-3 top-3 flex items-center gap-1 text-xs text-muted-foreground">
                            <CheckCircle2 className="size-3.5" />Selected
                          </div>
                        )}
                        <div className="mb-3 flex items-center gap-2">
                          <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                          <div>
                            <p className="text-sm font-medium">{p.label}</p>
                            <span className="text-xs text-muted-foreground">{p.badge}</span>
                          </div>
                        </div>
                        <div className="space-y-1.5">
                          <div className="flex justify-between text-xs">
                            <span className="text-muted-foreground">Interest rate</span>
                            <span className="font-medium tabular-nums">{p.annualRate}% flat</span>
                          </div>
                          {loanAmount > 0 && (
                            <div className="flex justify-between text-xs">
                              <span className="text-muted-foreground">Monthly EMI</span>
                              <span className="font-medium tabular-nums">{fmt(Math.round(previewEmi))}</span>
                            </div>
                          )}
                          <div className="flex justify-between text-xs">
                            <span className="text-muted-foreground">Duration</span>
                            <span className="tabular-nums">{p.months} months</span>
                          </div>
                        </div>
                        <ul className="mt-3 space-y-1">
                          {p.pros.map((pro) => (
                            <li key={pro} className="flex items-start gap-1.5 text-xs text-muted-foreground">
                              <CheckCircle2 className="mt-0.5 size-3 shrink-0" />
                              {pro}
                            </li>
                          ))}
                        </ul>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Down payment — free input */}
              <SectionCard icon={Banknote} title="Down payment" sub={sysSettings.minDownPaymentPct > 0 ? `Minimum ${sysSettings.minDownPaymentPct}% of the price` : "Choose how much to pay upfront"}>
                <div className="space-y-5">
                  <div className="space-y-3">
                    <div className="flex items-end justify-between gap-3">
                      <div>
                        <Label className="text-sm font-medium">Enter down payment</Label>
                        <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">From {fmt(minDown)} to {fmt(price - 1)}</p>
                      </div>
                      <div className="text-right">
                        {dp > 0 && <p className="text-xs tabular-nums text-muted-foreground">{dpPct.toFixed(1)}% of price</p>}
                      </div>
                    </div>
                    <div className="relative">
                      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-base text-muted-foreground">৳</span>
                      <Input
                        type="number"
                        value={downPayment}
                        onChange={(e) => setDownPayment(e.target.value)}
                        className="h-14 pl-8 text-xl font-medium tabular-nums"
                        placeholder="0"
                        min={minDown}
                        max={price - 1}
                        aria-label="Down payment amount"
                      />
                    </div>

                    {/* Quick percentage buttons */}
                    <div className="space-y-1.5">
                      <p className="text-xs text-muted-foreground">Quick select</p>
                      <div className="flex flex-wrap gap-2">
                        {[10, 20, 30, 50, 70].filter((pct) => pct >= sysSettings.minDownPaymentPct).map((pct) => {
                          const amt = Math.round(price * pct / 100);
                          const active = dp === amt;
                          return (
                            <button key={pct} type="button"
                              onClick={() => setDownPayment(String(amt))}
                              className={`rounded-md border px-3 py-1.5 text-xs font-medium tabular-nums transition-colors ${
                                active
                                  ? "border-foreground bg-foreground text-background"
                                  : "border-border hover:bg-muted"
                              }`}>
                              {pct}% <span className="opacity-70">({fmt(amt)})</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Visual split bar: the down payment share, in one neutral
                      ramp — the number tells the story, not a gradient. */}
                  {dp > 0 && dp < price && (
                    <div className="space-y-1.5">
                      <div className="flex h-2 overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full bg-foreground transition-[width] duration-300"
                          style={{ width: `${Math.min(100, dpPct)}%` }} />
                      </div>
                      <div className="flex justify-between text-xs tabular-nums text-muted-foreground">
                        <span>Down {fmt(dp)} · {dpPct.toFixed(0)}%</span>
                        <span>Loan {fmt(loanAmount)}</span>
                      </div>
                    </div>
                  )}

                  {/* Live EMI metrics */}
                  {dp > 0 && dp < price && loanAmount > 0 && (
                    <>
                      <Separator />
                      <div className="space-y-3">
                        <p className="text-[13px] font-medium">
                          {plan.label} · {plan.annualRate}% flat
                        </p>
                        <div className="grid grid-cols-2 gap-3">
                          <MetricTile label="Monthly EMI" value={fmt(Math.round(emi))} sub={`for ${plan.months} months`} icon={CreditCard} />
                          <MetricTile label="Loan amount" value={fmt(loanAmount)} sub="principal" icon={Banknote} />
                          <MetricTile label="Total interest" value={fmt(Math.round(totalInterest))} sub="flat on product price" icon={TrendingUp} />
                          <MetricTile label="Total payable" value={fmt(Math.round(totalPayable))} sub="product + interest" icon={ReceiptText} />
                        </div>
                      </div>

                      {/* Plan comparison */}
                      {planComparison && (
                        <>
                          <Separator />
                          <div>
                            <p className="mb-2.5 text-[13px] font-medium">Plan comparison</p>
                            <div className="overflow-hidden rounded-md border border-border">
                              <table className="w-full text-xs">
                                <thead>
                                  <tr className="border-b border-border">
                                    <th className="px-3 py-2.5 text-left font-medium text-muted-foreground">Plan</th>
                                    <th className="px-3 py-2.5 text-right font-medium text-muted-foreground">Rate</th>
                                    <th className="px-3 py-2.5 text-right font-medium text-muted-foreground">Monthly EMI</th>
                                    <th className="px-3 py-2.5 text-right font-medium text-muted-foreground">Total interest</th>
                                    <th className="px-3 py-2.5 text-right font-medium text-muted-foreground">Total pay</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {planComparison.map((p) => {
                                    const sel = selectedPlan.months === p.months;
                                    return (
                                      <tr key={p.months} onClick={() => setSelectedPlan(LOAN_PLANS.find((x) => x.months === p.months))}
                                        className={`cursor-pointer border-b border-border transition-colors last:border-0 ${sel ? "bg-muted" : "hover:bg-muted/50"}`}>
                                        <td className="px-3 py-2.5">
                                          <span className="font-medium">{p.shortLabel}</span>
                                          {sel && <span className="ml-1.5 text-muted-foreground">· selected</span>}
                                        </td>
                                        <td className="px-3 py-2.5 text-right tabular-nums">{p.annualRate}%</td>
                                        <td className="px-3 py-2.5 text-right font-medium tabular-nums">{fmt(Math.round(p.emi))}</td>
                                        <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">{fmt(Math.round(p.totalInterest))}</td>
                                        <td className="px-3 py-2.5 text-right tabular-nums">{fmt(Math.round(p.totalPayable))}</td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                            <p className="mt-1.5 text-xs text-muted-foreground">Click a row to switch plan</p>
                          </div>
                        </>
                      )}

                      {/* Repayment schedule toggle */}
                      <div>
                        <button type="button" onClick={() => setShowSchedule((v) => !v)}
                          className="flex w-full items-center justify-between rounded-md border border-border px-4 py-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted">
                          <span className="flex items-center gap-2"><ReceiptText className="size-4 text-muted-foreground" />Repayment schedule ({plan.months} installments)</span>
                          {showSchedule
                            ? <ChevronRight className="size-4 rotate-90 text-muted-foreground transition-transform" />
                            : <ChevronRight className="size-4 text-muted-foreground" />}
                        </button>
                        {showSchedule && schedule.length > 0 && <div className="mt-3"><ScheduleTable rows={schedule} /></div>}
                      </div>
                    </>
                  )}
                </div>
              </SectionCard>
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════════
              STEP 3 — PERSONAL + NOMINEE
          ══════════════════════════════════════════════════════════════ */}
          {step === 3 && (
            <div className="space-y-4">
              {/* Applicant */}
              <SectionCard icon={User} title="Applicant information" sub="Your personal details for verification">
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Full name (as on NID) <span className="text-muted-foreground">*</span></Label>
                    <Input value={applicantName} onChange={(e) => setApplicantName(e.target.value)} placeholder="e.g. Md. Jahirul Islam" className="font-medium" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Current address <span className="text-muted-foreground">*</span></Label>
                    <div className="relative">
                      <MapPin className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
                      <Textarea value={applicantAddress} onChange={(e) => setApplicantAddress(e.target.value)} placeholder="House, Road, Area, District" rows={2} className="resize-none pl-9 text-sm" />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label className="text-xs text-muted-foreground">NID number <span className="text-muted-foreground">*</span></Label>
                      <Input value={nidNumber} onChange={(e) => setNidNumber(e.target.value.replace(/\D/g, ""))} placeholder="10 or 17 digits" maxLength={17} className="font-mono tracking-widest" />
                      <p className="text-xs tabular-nums text-muted-foreground">
                        {nidNumber.length}/17{(nidNumber.length === 10 || nidNumber.length === 17) ? " — valid" : ""}
                      </p>
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs text-muted-foreground">Monthly income (৳) <span className="text-muted-foreground">*</span></Label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">৳</span>
                        <Input type="number" value={monthlyIncome} onChange={(e) => setMonthlyIncome(e.target.value)} className="pl-7 tabular-nums" placeholder="e.g. 25000" min={0} />
                      </div>
                      {emiRatio > 0 && (
                        <p className={`text-xs tabular-nums ${emiRatio > 0.5 ? "text-destructive" : "text-muted-foreground"}`}>
                          EMI is {(emiRatio * 100).toFixed(0)}% of income — {emiRatio > 0.5 ? "very high" : emiRatio > 0.35 ? "moderate" : "healthy"}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Employment type <span className="text-muted-foreground">*</span></Label>
                    <Select value={jobType} onValueChange={setJobType}>
                      <SelectTrigger><SelectValue placeholder="Select type" /></SelectTrigger>
                      <SelectContent>{JOB_TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Additional note <span className="ml-1 font-normal text-muted-foreground">(optional)</span></Label>
                    <Textarea value={customerNote} onChange={(e) => setCustomerNote(e.target.value)} placeholder="Anything you would like us to know" rows={2} maxLength={500} className="resize-none text-sm" />
                    <p className="text-right text-xs text-muted-foreground">{customerNote.length}/500</p>
                  </div>
                </div>
              </SectionCard>

              {/* Nominee */}
              <SectionCard icon={UserCheck} title="Nominee or guarantor" sub="Emergency contact if you are unreachable">
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label className="text-xs text-muted-foreground">Nominee full name <span className="text-muted-foreground">*</span></Label>
                      <Input value={nomineeName} onChange={(e) => setNomineeName(e.target.value)} placeholder="e.g. Fatema Begum" className="font-medium" />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs text-muted-foreground">Relation <span className="text-muted-foreground">*</span></Label>
                      <Select value={nomineeRelation} onValueChange={setNomineeRelation}>
                        <SelectTrigger><SelectValue placeholder="Select relation" /></SelectTrigger>
                        <SelectContent>{RELATION_TYPES.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Nominee phone <span className="text-muted-foreground">*</span></Label>
                    <div className="relative">
                      <Phone className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                      <Input value={nomineePhone} onChange={(e) => setNomineePhone(e.target.value.replace(/\D/g, ""))} placeholder="01XXXXXXXXX" maxLength={11} className="pl-9 font-mono tracking-wider" />
                    </div>
                    {nomineePhone.length === 11 && (
                      <p className={`text-xs ${/^01[3-9]\d{8}$/.test(nomineePhone) ? "text-muted-foreground" : "text-destructive"}`}>
                        {/^01[3-9]\d{8}$/.test(nomineePhone) ? "Valid BD number" : "Not a valid number"}
                      </p>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">Nominee address <span className="text-muted-foreground">*</span></Label>
                    <div className="relative">
                      <MapPin className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
                      <Textarea value={nomineeAddress} onChange={(e) => setNomineeAddress(e.target.value)} placeholder="House, Road, Area, District" rows={2} className="resize-none pl-9 text-sm" />
                    </div>
                  </div>
                  <div className="flex items-start gap-3 rounded-md border border-border p-3.5">
                    <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Nominee is only contacted if we cannot reach you, and their photo is uploaded in the next step.
                    </p>
                  </div>
                </div>
              </SectionCard>

              <div className="flex items-start gap-3 rounded-md border border-border p-3.5">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Your NID number is stored encrypted and your documents are kept private, used only to assess your application.
                </p>
              </div>
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════════
              STEP 4 — DOCUMENT UPLOAD
          ══════════════════════════════════════════════════════════════ */}
          {step === 4 && (
            <SectionCard icon={IdCard} title="Upload documents" sub="All 4 documents are required for identity verification">
              <div className="space-y-4">
                {/* Progress */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-muted-foreground">Upload progress</span>
                    <span className="tabular-nums text-muted-foreground">{docsCount} / {DOC_SLOTS.length} uploaded</span>
                  </div>
                  <Progress value={(docsCount / DOC_SLOTS.length) * 100} className="h-1.5" />
                  {allDocs && (
                    <p className="text-center text-xs text-muted-foreground">
                      All documents uploaded, you are ready to proceed
                    </p>
                  )}
                </div>

                {/* 2x2 grid */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {DOC_SLOTS.map((slot) => (
                    <DocSlot key={slot.key} slot={slot} uploaded={docs[slot.key]} onUpload={handleDocUpload} onRemove={handleDocRemove} />
                  ))}
                </div>

                {/* Tips */}
                <div className="rounded-md border border-border p-4">
                  <p className="mb-2.5 text-[13px] font-medium">Photo tips for faster approval</p>
                  <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-muted-foreground marker:text-border">
                    <li>All NID text must be clearly readable, avoid glare and shadows</li>
                    <li>Selfie: face and NID both fully visible, good lighting</li>
                    <li>Nominee photo: clear portrait or passport-size, face visible</li>
                    <li>Each file: JPG or PNG format, maximum 1 MB per image</li>
                  </ul>
                </div>
              </div>
            </SectionCard>
          )}

          {/* ══════════════════════════════════════════════════════════════
              STEP 5 — REVIEW & SUBMIT
          ══════════════════════════════════════════════════════════════ */}
          {step === 5 && product && (
            <div className="space-y-4">
              {/* The monthly figure is the one number that matters here. */}
              <div className="overflow-hidden rounded-xl border border-border p-6">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs text-muted-foreground">{plan.label} · {plan.annualRate}% flat</p>
                    <p className="mt-1 text-3xl font-medium tabular-nums">{fmt(Math.round(emi))}<span className="ml-1.5 text-sm font-normal text-muted-foreground">/month</span></p>
                  </div>
                  <span className="text-xs text-muted-foreground">{plan.badge}</span>
                </div>
                <div className="mt-4 grid grid-cols-4 gap-3 border-t border-border pt-4">
                  {[
                    ["Down paid",  fmt(dp)],
                    ["Loan amt",   fmt(loanAmount)],
                    ["Tenure",     `${plan.months}M`],
                    ["Total pay",  fmt(Math.round(totalPayable))],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <p className="text-xs text-muted-foreground">{k}</p>
                      <p className="mt-0.5 text-sm font-medium tabular-nums">{v}</p>
                    </div>
                  ))}
                </div>
              </div>

              <SectionCard icon={FileText} title="Review and confirm" sub="Verify all details before submitting">
                <div className="divide-y">

                  {/* Product */}
                  <div className="pb-4">
                    <p className="mb-3 text-[13px] font-medium">Product</p>
                    <div className="flex items-center gap-3 rounded-md border border-border p-3">
                      {product.mainImage && <div className="relative size-12 shrink-0 overflow-hidden rounded-md border border-border bg-muted"><Image src={product.mainImage} alt="" fill className="object-contain p-1" sizes="48px" /></div>}
                      <div className="min-w-0"><p className="truncate text-sm font-medium">{product.name}</p><p className="text-base font-medium tabular-nums">{fmt(price)}</p></div>
                    </div>
                  </div>

                  {/* Loan */}
                  <div className="py-4">
                    <p className="mb-3 text-[13px] font-medium">Loan details</p>
                    <div className="divide-y divide-border">
                      {[
                        ["Product price",   fmt(price),                    ""],
                        ["Down payment",    fmt(dp),                       "font-medium"],
                        ["Loan amount",     fmt(loanAmount),               "font-medium"],
                        ["Plan",            `${plan.label} · ${plan.annualRate}% flat`, "font-medium"],
                        ["Monthly EMI",     fmt(Math.round(emi)),          "font-medium"],
                        ["Total interest",  fmt(Math.round(totalInterest)),""],
                        ["Total payable",   fmt(Math.round(totalPayable)), "font-medium"],
                      ].map(([k, v, cls]) => (
                        <div key={k} className="flex items-center justify-between py-2.5 text-sm">
                          <span className="text-muted-foreground">{k}</span>
                          <span className={`tabular-nums ${cls}`}>{v}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Applicant */}
                  <div className="py-4">
                    <p className="mb-3 text-[13px] font-medium">Applicant</p>
                    <div className="divide-y divide-border">
                      {[["Name",applicantName],["Address",applicantAddress],["NID",nidNumber],["Income",fmt(Number(monthlyIncome))],["Job",jobType]].map(([k,v])=>(
                        <div key={k} className="flex items-start justify-between gap-4 py-2 text-sm">
                          <span className="shrink-0 text-muted-foreground">{k}</span>
                          <span className="text-right font-medium tabular-nums">{v}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Nominee */}
                  <div className="py-4">
                    <p className="mb-3 text-[13px] font-medium">Nominee</p>
                    <div className="divide-y divide-border">
                      {[["Name",nomineeName],["Relation",nomineeRelation],["Phone",nomineePhone],["Address",nomineeAddress]].map(([k,v])=>(
                        <div key={k} className="flex items-start justify-between gap-4 py-2 text-sm">
                          <span className="shrink-0 text-muted-foreground">{k}</span>
                          <span className="text-right font-medium tabular-nums">{v}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Documents */}
                  <div className="py-4">
                    <p className="mb-3 text-[13px] font-medium">Documents ({docsCount}/{DOC_SLOTS.length})</p>
                    <div className="grid grid-cols-4 gap-2">
                      {DOC_SLOTS.map((slot) => {
                        const doc = docs[slot.key];
                        return (
                          <div key={slot.key} className="overflow-hidden rounded-md border border-border">
                            {doc?.preview
                              ? <div className="relative h-20 w-full bg-muted"><Image src={doc.preview} alt={slot.label} fill className="object-contain p-1" sizes="160px" unoptimized /></div>
                              : <div className="flex h-20 items-center justify-center bg-muted"><ImageIcon className="size-5 text-muted-foreground" /></div>}
                            <div className="flex items-center gap-1 px-1.5 py-1">
                              {doc?.url && <CheckCheck className="size-3 shrink-0 text-muted-foreground" />}
                              <p className="truncate text-[10px] text-muted-foreground">{slot.label}</p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {customerNote && (
                    <div className="py-4">
                      <p className="mb-2 text-[13px] font-medium">Note</p>
                      <p className="rounded-md bg-muted p-3 text-sm text-muted-foreground">{customerNote}</p>
                    </div>
                  )}

                  {/* Disclaimer */}
                  <div className="pt-4">
                    <div className="flex items-start gap-3 rounded-md border border-border p-3.5">
                      <Clock className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        By submitting, you agree to our loan terms. Upon approval, the down payment of <strong className="text-foreground">{fmt(dp)}</strong> must be paid within <strong className="text-foreground">{sysSettings.downPaymentWindowHours} hours</strong> to activate the loan — if it is not paid in time, the application is cancelled automatically.
                      </p>
                    </div>
                  </div>
                </div>
              </SectionCard>
            </div>
          )}

          {/* Navigation */}
          <div className="flex items-center justify-between gap-3 pb-6">
            <Button variant="outline" onClick={prev} disabled={step === 1 || loading} className="gap-2">
              <ChevronLeft className="size-4" />Back
            </Button>
            {step < STEPS.length ? (
              <Button onClick={next} disabled={initBusy} className="gap-2 px-6">
                Continue <ChevronRight className="size-4" />
              </Button>
            ) : (
              <Button onClick={submit} disabled={loading} className="gap-2 px-8">
                {loading ? <><Loader2 className="size-4 animate-spin" />Submitting</> : <><BadgeCheck className="size-4" />Submit application</>}
              </Button>
            )}
          </div>

          <p className="pb-2 text-center text-xs tabular-nums text-muted-foreground">Step {step} of {STEPS.length} · {STEPS[step - 1].label}</p>
        </div>
      </div>
    </TooltipProvider>
  );
}