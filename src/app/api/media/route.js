// app/api/media/route.js
//
// RETIRED — this whole directory should be deleted (`git rm -r
// src/app/api/media`). Kept as a stub only so anything still pointing at it
// gets a clear answer rather than a 404 from a missing file.
//
// It was a copy of /api/upload with the database write commented out and a
// console.log left in its place: it uploaded files to ImageKit, logged the
// results, and returned { message: "done" } without recording anything. No
// caller in src/ ever referenced it.
//
// Use /api/upload — same validation, SUPER_ADMIN guarded on both GET and POST,
// and it actually persists to the Media table.

import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    {
      error: "This endpoint has been removed. Use /api/upload.",
      code: "GONE",
    },
    { status: 410 }
  );
}
