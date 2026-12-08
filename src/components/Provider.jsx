"use client";

import React from "react";
import { SessionProvider } from "next-auth/react";
import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import { ThemeProvider } from "./theme-provider";

const Provider = ({ children }) => {
  // The admin dashboard is fully token-based and themes correctly, but the
  // storefront still has ~438 hardcoded light utilities across 35 files.
  // Following the OS theme would break the shop for every dark-mode visitor,
  // so dark stays opt-in via the toggle until those are converted. Switch to
  // defaultTheme="system" + enableSystem once they are.
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="light"
      enableSystem={false}
      disableTransitionOnChange
    >
      <SessionProvider>
        <ToastContainer
        position="top-right"
        autoClose={3000}
        hideProgressBar={false}
        newestOnTop={false}
        closeOnClick
        pauseOnHover
        draggable
          theme="colored"
        />
        {children}
      </SessionProvider>
    </ThemeProvider>
  );
};

export default Provider;
