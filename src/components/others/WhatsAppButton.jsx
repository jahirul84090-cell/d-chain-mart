"use client";

import { useEffect, useState } from "react";
import { MessageCircle, X } from "lucide-react";
import { SUPPORT_WHATSAPP } from "@/lib/site";

const STORAGE_KEY = "dchinmart-whatsapp-greeted";

const whatsappHref = `https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent(
  "Hi, I need help with an order on D Chin Mart."
)}`;

// WhatsApp's own green, not the site's accent: this button only works if a
// shopper recognizes it as WhatsApp at a glance, so it borrows that brand
// color on purpose. Sits above the mobile bottom nav (h-14) with headroom
// for the "Click to top" button that only shows on desktop at bottom-24.
export default function WhatsAppButton() {
  // Shown once per browser session, a few seconds after the page settles, so
  // it reads as a greeting rather than a popup that fights the page for
  // attention on every single visit.
  const [showGreeting, setShowGreeting] = useState(false);

  useEffect(() => {
    if (sessionStorage.getItem(STORAGE_KEY)) return;

    const timer = setTimeout(() => {
      setShowGreeting(true);
      sessionStorage.setItem(STORAGE_KEY, "1");
    }, 4000);

    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="fixed bottom-20 right-4 z-50 flex flex-col items-end gap-3 md:bottom-6 md:right-6">
      {showGreeting && (
        <div className="relative w-64 animate-in fade-in slide-in-from-bottom-2 rounded-xl border border-gray-200 bg-white p-3 pr-7 text-sm text-gray-700 shadow-lg duration-300">
          <button
            type="button"
            onClick={() => setShowGreeting(false)}
            aria-label="Dismiss"
            className="absolute right-1.5 top-1.5 rounded-full p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
          >
            <X className="h-3.5 w-3.5" />
          </button>
          Need help choosing or tracking an order? Chat with us on WhatsApp.
        </div>
      )}

      <a
        href={whatsappHref}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Chat with us on WhatsApp"
        title="Chat with us on WhatsApp"
        onMouseEnter={() => setShowGreeting(false)}
        className="group relative flex h-14 w-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-lg outline-offset-2 transition-transform hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#25D366] motion-safe:before:absolute motion-safe:before:inset-0 motion-safe:before:animate-ping motion-safe:before:rounded-full motion-safe:before:bg-[#25D366]/60 motion-safe:before:[animation-duration:2.5s] md:h-12 md:w-12"
      >
        <MessageCircle className="relative h-7 w-7 md:h-6 md:w-6" aria-hidden="true" />
      </a>
    </div>
  );
}
