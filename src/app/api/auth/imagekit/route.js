// app/api/auth/imagekit/route.js
//
// RETIRED — this whole directory should be deleted (`git rm -r
// src/app/api/auth/imagekit`). It is kept only as a stub because the route was
// live in production and a 410 is a clearer answer to anything still calling it
// than a 404 from a missing file.
//
// What it used to do: return imagekit.getAuthenticationParameters() — the
// token/signature/expire triple that authorises a direct browser upload to the
// store's ImageKit account.
//
// Why that was a hole: it sits under /api/auth, which src/middleware.js
// whitelists as a public prefix for the NextAuth handshake, so the endpoint was
// reachable with no session. Anyone could mint an upload signature and push
// arbitrary files into the store's media account and CDN domain, unmetered.
//
// Nothing in src/ ever called it — client-side direct upload was never wired
// up. Server-side uploads go through /api/upload (SUPER_ADMIN) and
// /api/loans/upload (authenticated, validated), both of which keep
// IMAGEKIT_PRIVATE_KEY on the server where it belongs.
//
// If browser-direct upload is ever wanted, the endpoint must (a) live outside
// /api/auth, (b) require a session, and (c) constrain the signature to a folder
// scoped to the caller.

import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json(
    {
      error: "This endpoint has been removed.",
      code: "GONE",
    },
    { status: 410 }
  );
}
