"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  CheckCircle2,
  Copy,
  Check,
  Info,
  Truck,
  Banknote,
  CreditCard,
  AlertCircle,
} from "lucide-react";
import { toast } from "react-toastify";

export default function PaymentMethods({
  paymentMethods,
  selectedPaymentMethodId,
  setSelectedPaymentMethodId,
  transactionNumbers,
  setTransactionNumbers,
}) {
  const [copiedId, setCopiedId] = useState(null);

  const handleCopy = (accountNumber, id) => {
    navigator.clipboard.writeText(accountNumber);
    setCopiedId(id);
    toast.success("Account number copied!");
    setTimeout(() => setCopiedId(null), 2000);
  };

  const manualPayments = paymentMethods.filter(
    (m) => !m.isCashOnDelivery && m.accountNumber && m.isActive,
  );
  const codPayments = paymentMethods.filter((m) => m.isCashOnDelivery && m.isActive);

  if (!paymentMethods.length) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 rounded-md border border-dashed border-border py-10">
        <AlertCircle className="size-5 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">No payment methods available</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* ── Manual / Mobile Banking ── */}
      {manualPayments.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Banknote className="size-4 text-muted-foreground" />
            <span className="text-[13px] font-medium">Mobile banking</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {manualPayments.map((method) => {
              const isSelected = selectedPaymentMethodId === method.id;
              const txnNumber = transactionNumbers[method.id] || "";

              return (
                <div key={method.id} className="flex flex-col">
                  {/* Selectable card */}
                  <button
                    type="button"
                    onClick={() => setSelectedPaymentMethodId(method.id)}
                    className={[
                      "w-full cursor-pointer rounded-md border px-4 py-3.5 text-left transition-colors",
                      isSelected
                        ? "border-foreground/30 bg-muted"
                        : "border-border hover:bg-muted/50",
                    ].join(" ")}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={[
                            "flex size-9 shrink-0 items-center justify-center rounded-md border border-border bg-background",
                          ].join(" ")}
                        >
                          <CreditCard
                            className={[
                              "size-4 text-muted-foreground",
                            ].join(" ")}
                          />
                        </div>
                        <div className="min-w-0">
                          <p
                            className={[
                              "truncate text-sm font-medium",
                            ].join(" ")}
                          >
                            {method.name}
                          </p>
                          <p
                            className={[
                              "text-xs text-muted-foreground",
                            ].join(" ")}
                          >
                            Transfer, then confirm
                          </p>
                        </div>
                      </div>
                      <div
                        className={[
                          "flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors",
                          isSelected ? "border-foreground" : "border-border",
                        ].join(" ")}
                      >
                        {isSelected && (
                          <div className="size-2.5 rounded-full bg-foreground" />
                        )}
                      </div>
                    </div>
                  </button>

                  {/* Expanded details — only when selected */}
                  {isSelected && (
                    <div className="mt-2 space-y-4 rounded-md border border-border p-4">
                      {/* Account number row */}
                      <div>
                        <p className="mb-2 text-[13px] font-medium">Account number</p>
                        <div className="flex items-center gap-2">
                          <div className="flex h-10 flex-1 items-center rounded-md border border-border bg-muted px-3">
                            <span className="font-mono text-sm tabular-nums">
                              {method.accountNumber}
                            </span>
                          </div>
                          <Button
                            size="sm"
                            variant="outline"
                            className="size-10 shrink-0 rounded-md p-0 transition-colors"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCopy(method.accountNumber, method.id);
                            }}
                          >
                            {copiedId === method.id ? (
                              <Check className="size-4" />
                            ) : (
                              <Copy className="size-4 text-muted-foreground" />
                            )}
                          </Button>
                        </div>
                      </div>

                      {/* Transaction number input */}
                      <div>
                        <p className="mb-2 text-[13px] font-medium">Transaction number</p>
                        <Input
                          placeholder="e.g. TXN123456789"
                          value={txnNumber}
                          onChange={(e) =>
                            setTransactionNumbers({
                              ...transactionNumbers,
                              [method.id]: e.target.value,
                            })
                          }
                          className="h-10 rounded-md font-mono text-sm tabular-nums"
                        />
                        {!txnNumber && (
                          <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                            <AlertCircle className="size-3.5" />
                            Required to confirm your order
                          </p>
                        )}
                      </div>

                      {/* Instructions link */}
                      {method.instructions && (
                        <Dialog>
                          <DialogTrigger asChild>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="-ml-1 h-8 gap-1.5 rounded-md px-2 text-xs text-muted-foreground hover:text-foreground"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <Info className="size-3.5" />
                              View payment instructions
                            </Button>
                          </DialogTrigger>
                          <DialogContent className="sm:max-w-md">
                            <DialogHeader>
                              <DialogTitle className="text-base font-medium">
                                {method.name} instructions
                              </DialogTitle>
                            </DialogHeader>
                            <div className="mt-2 rounded-md border border-border p-4">
                              <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                                {method.instructions}
                              </p>
                            </div>
                          </DialogContent>
                        </Dialog>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Divider between sections */}
      {manualPayments.length > 0 && codPayments.length > 0 && (
        <div className="flex items-center gap-3">
          <div className="h-px flex-1 bg-border" />
          <span className="text-xs text-muted-foreground">or</span>
          <div className="h-px flex-1 bg-border" />
        </div>
      )}

      {/* ── Cash on Delivery ── */}
      {codPayments.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <Truck className="size-4 text-muted-foreground" />
            <span className="text-[13px] font-medium">Cash on delivery</span>
          </div>

          <div className="space-y-3">
            {codPayments.map((method) => {
              const isSelected = selectedPaymentMethodId === method.id;
              return (
                <button
                  key={method.id}
                  type="button"
                  onClick={() => setSelectedPaymentMethodId(method.id)}
                  className={[
                    "w-full cursor-pointer rounded-md border px-4 py-3.5 text-left transition-colors",
                    isSelected
                      ? "border-foreground/30 bg-muted"
                      : "border-border hover:bg-muted/50",
                  ].join(" ")}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div
                        className={[
                          "flex size-9 shrink-0 items-center justify-center rounded-md border border-border bg-background",
                        ].join(" ")}
                      >
                        <Truck
                          className={[
                            "size-4 text-muted-foreground",
                          ].join(" ")}
                        />
                      </div>
                      <div>
                        <p
                          className={[
                            "text-sm font-medium",
                          ].join(" ")}
                        >
                          {method.name}
                        </p>
                        <p
                          className={[
                            "text-xs text-muted-foreground",
                          ].join(" ")}
                        >
                          Pay directly to the delivery person
                        </p>
                      </div>
                    </div>
                    <div
                      className={[
                        "flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors",
                        isSelected ? "border-foreground" : "border-border",
                      ].join(" ")}
                    >
                      {isSelected && (
                        <div className="size-2.5 rounded-full bg-foreground" />
                      )}
                    </div>
                  </div>

                  {isSelected && (
                    <div className="mt-3 border-t border-border pt-3">
                      <p className="flex items-center gap-2 text-xs text-muted-foreground">
                        <CheckCircle2 className="size-3.5" />
                        No advance payment required
                      </p>
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
