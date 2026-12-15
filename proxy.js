// Route protection (Next.js 16 `proxy` convention, formerly `middleware`).
// Imports ONLY the DB-free auth config so Mongoose never enters this bundle.
import NextAuth from "next-auth";
import authConfig from "@/auth.config";

const { auth } = NextAuth(authConfig);

export default auth;

export const config = {
  // Skip Auth.js endpoints, cron routes (they check CRON_SECRET themselves), Next
  // internals, the app icon, brand assets and any static file.
  // Round LINE-01: also /api/line/webhook — LINE has no Studio session; the route checks
  // the x-line-signature itself (its only gate).
  // Round 68: also /s/* — temporary public share links (app/s/[token]) open without
  // a Studio session; the page validates the link itself on every request.
  matcher: [
    "/((?!api/auth|api/cron/|api/line/webhook|s/|_next/static|_next/image|icon.png|brand/|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico|txt|xml|css|js|map|woff2?)$).*)",
  ],
};
