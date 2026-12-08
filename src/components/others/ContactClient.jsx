"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import {
  Phone,
  Mail,
  MapPin,
  Send,
  Facebook,
  MessageCircle,
  Loader2,
  ExternalLink,
  Clock,
  Truck,
  RotateCcw,
  CreditCard,
  HelpCircle,
} from "lucide-react";
import { toast } from "react-toastify";
import {
  BUSINESS_ADDRESS_LINE,
  SITE_NAME,
  SOCIAL_LINKS,
  SUPPORT_EMAIL,
  SUPPORT_PHONE,
  SUPPORT_PHONE_DISPLAY,
  SUPPORT_WHATSAPP,
} from "@/lib/site";

export default function ContactClient() {
  const CONTACT = useMemo(
    () => ({
      brand: SITE_NAME,
      tagline: "Online Shopping & EMI Marketplace in Bangladesh",
      addressLine1: BUSINESS_ADDRESS_LINE,
      addressLine2: "Customer Support: 10:00 AM – 10:00 PM",
      phoneDisplay: SUPPORT_PHONE_DISPLAY,
      phoneRaw: SUPPORT_PHONE,
      email: SUPPORT_EMAIL,
      whatsappRaw: SUPPORT_WHATSAPP, // digits only for wa.me links
      facebookUrl: SOCIAL_LINKS.facebook,
      mapLink: "https://maps.google.com/?q=D+Chin+Mart+Dinajpur",
      mapEmbedUrl:
        "https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d449.9511441598357!2d88.61325374339755!3d25.551392961410816!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x39fb4f00436dab21%3A0x8406adda3a8d896b!2sD%20Chin%20Mart!5e0!3m2!1sen!2sbd!4v1779440147909!5m2!1sen!2sbd",
    }),
    []
  );

  const [loading, setLoading] = useState(false);
  // Spam trap: hidden from people, filled in by bots.
  const [honeypot, setHoneypot] = useState("");
  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    subject: "",
    message: "",
  });

  const onChange = (e) => {
    setForm((prev) => ({
      ...prev,
      [e.target.name]: e.target.value,
    }));
  };

  const isValidEmail = (email) =>
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

  const onSubmit = async (e) => {
    e.preventDefault();

    if (!form.name.trim()) {
      return toast.error("Please enter your full name");
    }

    if (!isValidEmail(form.email)) {
      return toast.error("Please enter a valid email address");
    }

    if (!form.subject.trim()) {
      return toast.error("Please enter a subject");
    }

    if (form.message.trim().length < 10) {
      return toast.error("Message should be at least 10 characters");
    }

    try {
      setLoading(true);

      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, website: honeypot }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Could not send your message");
      }

      toast.success("Message sent — we reply within 24 hours");

      setForm({
        name: "",
        email: "",
        phone: "",
        subject: "",
        message: "",
      });
    } catch (error) {
      toast.error(error.message || "Could not send your message, please try again");
    } finally {
      setLoading(false);
    }
  };

  const quickSupport = [
    {
      title: "Order support",
      description: "Help with an order, delivery or payment",
      icon: Truck,
    },
    {
      title: "Return help",
      description: "Questions about a return, exchange or refund",
      icon: RotateCcw,
    },
    {
      title: "EMI assistance",
      description: "Help with EMI or instalment products",
      icon: CreditCard,
    },
    {
      title: "Product query",
      description: "Ask before buying mobiles, laptops or electronics",
      icon: HelpCircle,
    },
  ];

  const required = <span className="text-muted-foreground">*</span>;

  return (
    <div className="bg-background text-foreground">
      {/* Page header */}
      <div className="border-b border-border">
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
          <h1 className="text-2xl font-medium tracking-[-0.01em] sm:text-[28px]">
            Contact {CONTACT.brand}
          </h1>

          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
            Questions about an order, delivery, a return or EMI — the support
            team answers between 10:00 AM and 10:00 PM
          </p>

          <div className="mt-5 flex flex-wrap gap-2">
            <Button asChild variant="outline" className="h-10 gap-2 text-sm font-medium">
              <a
                href={`https://wa.me/${CONTACT.whatsappRaw}`}
                target="_blank"
                rel="noreferrer"
              >
                <MessageCircle className="size-4 text-muted-foreground" />
                WhatsApp
              </a>
            </Button>

            <Button asChild variant="outline" className="h-10 gap-2 text-sm font-medium">
              <a href={`tel:${CONTACT.phoneRaw}`}>
                <Phone className="size-4 text-muted-foreground" />
                Call
              </a>
            </Button>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {/* What support covers. One panel, not four look-alike cards. */}
        <div className="grid grid-cols-1 divide-y divide-border overflow-hidden rounded-xl border border-border sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4">
          {quickSupport.map((item, index) => {
            const Icon = item.icon;

            return (
              <div
                key={item.title}
                className={`p-5 ${
                  index > 0 ? "lg:border-l lg:border-border" : ""
                } ${index === 1 ? "sm:border-l sm:border-border" : ""} ${
                  index === 3 ? "sm:border-l sm:border-border" : ""
                } ${index >= 2 ? "sm:border-t sm:border-border lg:border-t-0" : ""}`}
              >
                <Icon className="size-4 text-muted-foreground" aria-hidden="true" />

                <h2 className="mt-3 text-[15px] font-medium">{item.title}</h2>

                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                  {item.description}
                </p>
              </div>
            );
          })}
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-5 lg:items-start">
          {/* Contact details */}
          <div className="lg:col-span-2">
            <div className="rounded-xl border border-border p-5 sm:p-6">
              <h2 className="text-base font-medium">Contact information</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Quick ways to reach the support team
              </p>

              <div className="mt-5 space-y-5">
                <div className="flex items-start gap-3">
                  <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium">Address</p>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      {CONTACT.addressLine1}
                    </p>
                  </div>
                </div>

                <Separator />

                <div className="flex items-start gap-3">
                  <Clock className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium">Support hours</p>
                    <p className="mt-0.5 text-sm tabular-nums text-muted-foreground">
                      10:00 AM – 10:00 PM
                    </p>
                  </div>
                </div>

                <Separator />

                <div>
                  <p className="text-sm font-medium">Quick actions</p>

                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <Button asChild variant="outline" className="h-10 justify-start gap-2 text-sm font-normal">
                      <a href={`tel:${CONTACT.phoneRaw}`}>
                        <Phone className="size-4 text-muted-foreground" />
                        Call
                      </a>
                    </Button>

                    <Button asChild variant="outline" className="h-10 justify-start gap-2 text-sm font-normal">
                      <a href={`mailto:${CONTACT.email}`}>
                        <Mail className="size-4 text-muted-foreground" />
                        Email
                      </a>
                    </Button>

                    <Button asChild variant="outline" className="h-10 justify-start gap-2 text-sm font-normal">
                      <a
                        href={`https://wa.me/${CONTACT.whatsappRaw}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <MessageCircle className="size-4 text-muted-foreground" />
                        WhatsApp
                      </a>
                    </Button>
                  </div>

                  <div className="mt-3 space-y-2 rounded-md bg-muted p-4 text-sm">
                    <p className="flex items-center gap-3">
                      <Phone className="size-4 shrink-0 text-muted-foreground" />
                      <a
                        href={`tel:${CONTACT.phoneRaw}`}
                        className="tabular-nums transition-colors hover:text-primary"
                      >
                        {CONTACT.phoneDisplay}
                      </a>
                    </p>

                    <p className="flex items-center gap-3">
                      <Mail className="size-4 shrink-0 text-muted-foreground" />
                      <a
                        href={`mailto:${CONTACT.email}`}
                        className="transition-colors hover:text-primary"
                      >
                        {CONTACT.email}
                      </a>
                    </p>
                  </div>
                </div>

                <Separator />

                <div>
                  <p className="text-sm font-medium">Social</p>

                  <a
                    href={CONTACT.facebookUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
                  >
                    <Facebook className="size-4" />
                    Facebook page
                    <ExternalLink className="size-3.5" />
                  </a>
                </div>
              </div>
            </div>

          </div>

          {/* Message form */}
          <div className="lg:col-span-3">
            <div className="rounded-xl border border-border p-5 sm:p-6">
              <h2 className="text-base font-medium">Send a message</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                We usually reply within 24 hours
              </p>

              <form onSubmit={onSubmit} className="mt-6 space-y-5">
                <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
                  <label>
                    Website
                    <input
                      type="text"
                      tabIndex={-1}
                      autoComplete="off"
                      value={honeypot}
                      onChange={(e) => setHoneypot(e.target.value)}
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="name">Full name {required}</Label>
                    <Input
                      id="name"
                      name="name"
                      placeholder="Your full name"
                      value={form.name}
                      onChange={onChange}
                      autoComplete="name"
                      className="h-10 rounded-md"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="email">Email {required}</Label>
                    <Input
                      id="email"
                      name="email"
                      type="email"
                      placeholder="your@email.com"
                      value={form.email}
                      onChange={onChange}
                      autoComplete="email"
                      className="h-10 rounded-md"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="phone">Phone</Label>
                    <Input
                      id="phone"
                      name="phone"
                      placeholder="+8801XXXXXXXXX"
                      value={form.phone}
                      onChange={onChange}
                      autoComplete="tel"
                      className="h-10 rounded-md tabular-nums"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="subject">Subject {required}</Label>
                    <Input
                      id="subject"
                      name="subject"
                      placeholder="Order, delivery, EMI"
                      value={form.subject}
                      onChange={onChange}
                      className="h-10 rounded-md"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="message">Message {required}</Label>
                  <Textarea
                    id="message"
                    name="message"
                    rows={7}
                    placeholder="What can we help with"
                    value={form.message}
                    onChange={onChange}
                    className="rounded-md"
                  />

                  <p className="text-[13px] text-muted-foreground">
                    Including your order ID or phone number gets a faster reply
                  </p>
                </div>

                <Button
                  type="submit"
                  className="h-11 w-full gap-2 text-sm font-medium"
                  disabled={loading}
                >
                  {loading ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Sending
                    </>
                  ) : (
                    <>
                      <Send className="size-4" />
                      Send message
                    </>
                  )}
                </Button>

                <p className="border-t border-border pt-4 text-[13px] leading-relaxed text-muted-foreground">
                  Your information is used only to respond to your message and
                  provide customer support.
                </p>
              </form>
            </div>
          </div>
        </div>

        {/* The map is the richest true thing on this page: a real shop in
            Dinajpur. Full width, so neither column is left with a gap. */}
        <div
          id="find-us"
          className="mt-6 scroll-mt-28 overflow-hidden rounded-xl border border-border"
        >
          <div className="p-5 sm:p-6">
            <h2 className="text-base font-medium">Find us</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {CONTACT.addressLine1}
              {" · "}
              <a
                href={CONTACT.mapLink}
                target="_blank"
                rel="noopener noreferrer"
                className="text-foreground underline underline-offset-2 transition-colors hover:text-primary"
              >
                Open in Google Maps
              </a>
            </p>
          </div>

          <iframe
            title="D Chin Mart on Google Maps"
            src={CONTACT.mapEmbedUrl}
            className="h-80 w-full border-0 border-t border-border"
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
        </div>

        <div className="mt-6 rounded-xl border border-border p-5 sm:p-6">
          <h2 className="text-base font-medium">
            Contact {CONTACT.brand} Bangladesh
          </h2>

          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground">
            D Chin Mart customer support helps shoppers with product questions,
            order tracking, delivery updates, return requests, payment support
            and EMI-related inquiries. Contact us before placing an order if you
            need product information or instalment guidance.
          </p>

          <div className="mt-5 flex flex-wrap gap-2">
            <Button asChild variant="outline" className="h-10 text-sm font-medium">
              <Link href="/allproducts">Browse products</Link>
            </Button>

            <Button asChild variant="outline" className="h-10 text-sm font-medium">
              <Link href="/faq">Read the FAQ</Link>
            </Button>

            <Button asChild variant="outline" className="h-10 text-sm font-medium">
              <Link href="/emi-policy">How EMI works</Link>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
