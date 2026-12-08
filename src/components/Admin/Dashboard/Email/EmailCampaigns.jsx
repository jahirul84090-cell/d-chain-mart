"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, Loader2, Mail, Send, Users } from "lucide-react";
import { toast } from "react-toastify";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import AdminPageHeader from "@/components/Admin/Dashboard/AdminPageHeader";
import { ConfirmDialog } from "@/components/Admin/Dashboard/AdminListParts";
import { formatDate } from "@/lib/format";

const SUBJECT_MAX = 200;
const BODY_MAX = 8000;

const STATUS_TONE = {
  SENT: "text-emerald-700",
  SENDING: "text-blue-700",
  FAILED: "text-red-600",
  DRAFT: "text-gray-500 dark:text-gray-400",
};

const STATUS_LABEL = {
  SENT: "Sent",
  SENDING: "Sending",
  FAILED: "Failed",
  DRAFT: "Draft",
};

export default function EmailCampaigns() {
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [audience, setAudience] = useState("all");

  const [audiences, setAudiences] = useState([]);
  const [counts, setCounts] = useState({});
  const [unsubscribed, setUnsubscribed] = useState(0);

  const [campaigns, setCampaigns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [testing, setTesting] = useState(false);
  const [sending, setSending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [live, setLive] = useState(null);
  const pollRef = useRef(null);

  const recipientCount = counts[audience] ?? 0;

  const loadAudiences = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/campaigns/audience");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not count the audience");
      setAudiences(data.audiences || []);
      setCounts(data.counts || {});
      setUnsubscribed(data.unsubscribed || 0);
    } catch (e) {
      toast.error(e.message);
    }
  }, []);

  const loadCampaigns = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/campaigns");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not load past campaigns");
      setCampaigns(data.campaigns || []);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAudiences();
    loadCampaigns();
  }, [loadAudiences, loadCampaigns]);

  // While a send is running, follow it so the page shows real progress
  // instead of leaving the sender wondering.
  useEffect(() => {
    if (!live?.id) return undefined;
    const tick = async () => {
      try {
        const res = await fetch(`/api/admin/campaigns/${live.id}`);
        const data = await res.json();
        if (!res.ok) return;
        setLive(data.campaign);
        if (data.campaign.status !== "SENDING") {
          loadCampaigns();
          loadAudiences();
          if (data.campaign.status === "SENT") {
            toast.success(
              `Sent to ${data.campaign.sentCount} of ${data.campaign.totalCount}`
            );
          }
        }
      } catch {
        // A failed poll is not worth a message; the next one may work.
      }
    };
    pollRef.current = setInterval(tick, 2500);
    tick();
    return () => clearInterval(pollRef.current);
  }, [live?.id, live?.status, loadCampaigns, loadAudiences]);

  const sendTest = async () => {
    setTesting(true);
    try {
      const res = await fetch("/api/admin/campaigns/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject, body }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not send the test");
      toast.success(`Test sent to ${data.sentTo}`);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setTesting(false);
    }
  };

  const confirmSend = async () => {
    setSending(true);
    try {
      const res = await fetch("/api/admin/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject, body, audience }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not start the campaign");

      setConfirming(false);
      setLive({
        id: data.campaign.id,
        subject,
        status: "SENDING",
        totalCount: data.campaign.totalCount,
        sentCount: 0,
        failedCount: 0,
      });
      setSubject("");
      setBody("");
      loadCampaigns();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSending(false);
    }
  };

  const ready = subject.trim() && body.trim() && recipientCount > 0;
  const audienceName =
    audiences.find((item) => item.value === audience)?.label || audience;

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <AdminPageHeader
        title="Email customers"
        description="Write to your customers about an offer or an announcement"
      />

      {/* A send in progress */}
      {live && (
        <Alert>
          <Mail className="size-4" aria-hidden="true" />
          <AlertDescription className="flex flex-wrap items-center gap-x-2 tabular-nums">
            <span className="font-medium text-gray-900 dark:text-gray-100">{live.subject}</span>
            <span className="text-gray-500 dark:text-gray-400">
              {live.status === "SENDING" ? "sending" : STATUS_LABEL[live.status]} ·{" "}
              {live.sentCount} of {live.totalCount} sent
              {live.failedCount > 0 ? ` · ${live.failedCount} failed` : ""}
            </span>
            {live.status === "SENDING" && (
              <Loader2 className="size-4 animate-spin text-gray-400 dark:text-gray-500" aria-hidden="true" />
            )}
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* The message */}
        <div className="lg:col-span-2">
          <section className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900">
            <div className="border-b border-gray-100 dark:border-gray-800 px-5 py-4">
              <h2 className="text-sm font-medium text-gray-900 dark:text-gray-100">Message</h2>
            </div>
            <div className="space-y-4 p-5">
              <div className="space-y-2">
                <div className="flex items-baseline justify-between gap-4">
                  <Label htmlFor="subject">Subject</Label>
                  <span className="text-xs tabular-nums text-gray-500 dark:text-gray-400">
                    {subject.length}/{SUBJECT_MAX}
                  </span>
                </div>
                <Input
                  id="subject"
                  value={subject}
                  maxLength={SUBJECT_MAX}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="10% off every charger this week"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-baseline justify-between gap-4">
                  <Label htmlFor="body">Message</Label>
                  <span className="text-xs tabular-nums text-gray-500 dark:text-gray-400">
                    {body.length}/{BODY_MAX}
                  </span>
                </div>
                <Textarea
                  id="body"
                  value={body}
                  maxLength={BODY_MAX}
                  onChange={(e) => setBody(e.target.value)}
                  rows={12}
                  placeholder={
                    "Write the email as you would say it.\n\nA blank line starts a new paragraph. Links like https://dchinmart.com are turned into links automatically.\n\nThe customer's name and the unsubscribe line are added for you."
                  }
                />
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  Plain text only. Each customer is greeted by name, and an
                  unsubscribe link is added to every copy
                </p>
              </div>
            </div>
          </section>
        </div>

        {/* Who it goes to */}
        <section className="h-fit rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900">
          <div className="border-b border-gray-100 dark:border-gray-800 px-5 py-4">
            <h2 className="text-sm font-medium text-gray-900 dark:text-gray-100">Who gets it</h2>
          </div>
          <div className="space-y-5 p-5">
            <div className="space-y-2">
              <Label htmlFor="audience">Audience</Label>
              <Select value={audience} onValueChange={setAudience}>
                <SelectTrigger id="audience">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {audiences.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {audiences.find((item) => item.value === audience)?.description}
              </p>
            </div>

            <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60 p-4">
              <div className="flex items-center gap-2">
                <Users className="size-4 text-gray-500 dark:text-gray-400" aria-hidden="true" />
                <span className="text-xl font-semibold tabular-nums text-gray-900 dark:text-gray-100">
                  {recipientCount}
                </span>
                <span className="text-sm text-gray-500 dark:text-gray-400">
                  {recipientCount === 1 ? "customer" : "customers"}
                </span>
              </div>
              {unsubscribed > 0 && (
                <p className="mt-2 text-xs tabular-nums text-gray-500 dark:text-gray-400">
                  {unsubscribed} unsubscribed and will not be emailed
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Button
                variant="outline"
                className="w-full gap-2"
                onClick={sendTest}
                disabled={!subject.trim() || !body.trim() || testing}
              >
                {testing ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Mail className="size-4" aria-hidden="true" />
                )}
                Send a test to myself
              </Button>
              <Button
                className="w-full gap-2"
                onClick={() => setConfirming(true)}
                disabled={!ready || sending || live?.status === "SENDING"}
              >
                <Send className="size-4" aria-hidden="true" />
                Send to {recipientCount}
              </Button>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Send a test first. An email cannot be taken back once it has gone
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* What has gone out before */}
      <section className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900">
        <div className="border-b border-gray-100 dark:border-gray-800 px-5 py-4">
          <h2 className="text-sm font-medium text-gray-900 dark:text-gray-100">Sent before</h2>
        </div>
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="size-6 animate-spin text-gray-400 dark:text-gray-500" aria-hidden="true" />
          </div>
        ) : campaigns.length === 0 ? (
          <p className="px-5 py-16 text-center text-sm text-gray-500 dark:text-gray-400">
            No campaigns yet
          </p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-gray-50 dark:bg-gray-800/60 hover:bg-gray-50 hover:dark:bg-gray-800/60">
                  <TableHead>Subject</TableHead>
                  <TableHead>Audience</TableHead>
                  <TableHead className="text-right">Sent</TableHead>
                  <TableHead className="text-right">Failed</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Sent by</TableHead>
                  <TableHead>When</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {campaigns.map((campaign) => (
                  <TableRow key={campaign.id} className="hover:bg-gray-50/70 hover:dark:bg-gray-800/70">
                    <TableCell className="max-w-[18rem] truncate font-medium text-gray-900 dark:text-gray-100">
                      {campaign.subject}
                    </TableCell>
                    <TableCell className="text-sm text-gray-500 dark:text-gray-400">
                      {campaign.audience}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-gray-900 dark:text-gray-100">
                      {campaign.sentCount} / {campaign.totalCount}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-gray-500 dark:text-gray-400">
                      {campaign.failedCount || "—"}
                    </TableCell>
                    <TableCell
                      className={`text-sm ${STATUS_TONE[campaign.status] || "text-gray-500 dark:text-gray-400"}`}
                    >
                      {STATUS_LABEL[campaign.status] || campaign.status}
                    </TableCell>
                    <TableCell className="text-sm text-gray-500 dark:text-gray-400">
                      {campaign.createdByName || "—"}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-sm tabular-nums text-gray-500 dark:text-gray-400">
                      {formatDate(campaign.createdAt, { withTime: true })}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={confirming}
        title={`Send to ${recipientCount} ${recipientCount === 1 ? "customer" : "customers"}?`}
        description={`"${subject}" goes to ${audienceName.toLowerCase()}. Email cannot be recalled once it has been sent.`}
        confirmLabel={sending ? "Sending" : "Send it"}
        busy={sending}
        onConfirm={confirmSend}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}
