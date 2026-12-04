"use server";

// Every export of a "use server" module is a public POST endpoint.
// Export ONLY setFirstPasswordAction; helpers stay module-private.
//
// The one action allowed for a user whose DB doc has mustChangePassword. It acts
// only on the session's own user id. Passwords and hashes are never logged.

import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { AuthError } from "next-auth";
import { auth, signIn } from "@/auth";
import dbConnect from "@/lib/db";
import { BCRYPT_COST, validateNewPassword } from "@/lib/password";
import User from "@/models/User";

const fail = (error) => ({ ok: false, error });
const str = (v) => (typeof v === "string" ? v : "");

// Round 75 — first-login fix. Production showed the Vercel error page on the first
// submit; a retry then looped (/ ↔ /first-login). Confirmed locally: once the new
// password was SAVED but the response with the new session cookie never reached the
// browser, the old session (mustChangePassword: true) stayed, and the next submit
// hit `if (!user.mustChangePassword) redirect("/")` WITHOUT re-issuing the session,
// so the proxy bounced the user back forever. Now:
//   - retry-safe: if the password was already changed, verify the NEW password
//     against the stored hash and re-issue the session (no loop);
//   - one small invocation: signIn(redirect: false) and the CLIENT navigates to "/"
//     with a normal request (no in-action render of the dashboard);
//   - each step logs a tagged error (never passwords) so a failure is visible in
//     the Vercel logs; the page allows maxDuration 60 s (3 bcrypt ops + cold start).
const SESSION_FAILED = "Your password was changed, but signing you in again failed. Please sign in with your new password.";

/** Re-issue the session with the (new) password: authorize() re-reads the DB, so the JWT has mustChangePassword: false. */
async function reissueSession(email, password) {
  try {
    await signIn("credentials", { email, password, redirect: false });
    return null;
  } catch (error) {
    if (error instanceof AuthError) return SESSION_FAILED;
    throw error;
  }
}

export async function setFirstPasswordAction(_prevState, formData) {
  let step = "session";
  try {
    // 1. Identity comes from the session only.
    const session = await auth();
    const userId = session?.user?.id;
    if (!userId || !mongoose.isValidObjectId(userId)) {
      return fail("Your session has expired. Please sign in again.");
    }

    const temporaryPassword = str(formData.get("temporaryPassword"));
    const newPassword = str(formData.get("newPassword"));
    const confirmPassword = str(formData.get("confirmPassword"));
    if (!temporaryPassword || !newPassword || !confirmPassword) {
      return fail("Please fill in all three fields.");
    }

    // 2. Fresh DB read.
    step = "read";
    await dbConnect();
    const user = await User.findById(userId).select("+passwordHash email isActive mustChangePassword");
    if (!user || !user.isActive) return fail("Your account is not available. Please sign in again.");

    // 2b. Already changed (an earlier submit saved it but its response was lost):
    //     re-issue the session with the new password instead of looping.
    if (!user.mustChangePassword) {
      step = "retry";
      const matches = newPassword === confirmPassword && (await bcrypt.compare(newPassword, user.passwordHash));
      if (!matches) return fail("Your password was already changed. Sign out and sign in with your new password.");
      const err = await reissueSession(user.email, newPassword);
      return err ? fail(err) : { ok: true, to: "/" };
    }

    // 3. Verify the temporary password. Deliberately NOT counted toward the
    //    sign-in lockout (the person is already signed in).
    step = "verify";
    const valid = await bcrypt.compare(temporaryPassword, user.passwordHash);
    if (!valid) return fail("Temporary password is incorrect.");

    // 4. Same rules as everywhere else (lib/password.js).
    const invalid = validateNewPassword(newPassword, confirmPassword, {
      label: "New password",
      previous: temporaryPassword,
    });
    if (invalid) return fail(invalid);

    // 5. Save.
    step = "save";
    const passwordHash = await bcrypt.hash(newPassword, BCRYPT_COST);
    await User.updateOne(
      { _id: user._id },
      {
        $set: {
          passwordHash,
          passwordChangedAt: new Date(),
          mustChangePassword: false,
          failedLoginCount: 0,
          lockedUntil: null,
        },
      }
    );

    // 6. Re-issue the session (no client-trusted session update). The client then
    //    navigates to "/" with a normal request carrying the new cookie.
    step = "signin";
    const err = await reissueSession(user.email, newPassword);
    return err ? fail(err) : { ok: true, to: "/" };
  } catch (error) {
    // Never log passwords / hashes — only the step and the error class / message.
    console.error(`[first-login] failed at "${step}": ${error?.name ?? "Error"} ${String(error?.message ?? "").slice(0, 200)}`);
    return fail("Something went wrong while saving your password. Please try again.");
  }
}
