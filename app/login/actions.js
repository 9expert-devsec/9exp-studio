"use server";

import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { signIn } from "@/auth";
import dbConnect from "@/lib/db";
import User from "@/models/User";

const GENERIC_ERROR = "Invalid email or password.";

// Round 82 — first-login fix (root cause). This used to sign in with
// redirectTo: "/" for everyone. For an account that must change its password the
// proxy then bounced "/" to /first-login, so the form rendered while the browser
// URL stayed "/" — and its server action POSTed to "/", where the proxy answered
// with a redirect to the /first-login HTML page instead of an action response:
// "An unexpected response was received from the server" → "This page couldn't
// load". Now the action sends the person straight to where they belong, so the
// URL always matches the page (and every later action posts to the right path).
export async function loginAction(_prevState, formData) {
  const email = formData.get("email");
  const password = formData.get("password");

  try {
    // Sets the session cookie; throws AuthError on bad credentials.
    await signIn("credentials", { email, password, redirect: false });
  } catch (error) {
    // CredentialsSignin extends AuthError. Same message for wrong password,
    // unknown email, locked or inactive account.
    if (error instanceof AuthError) {
      return { error: GENERIC_ERROR };
    }
    throw error;
  }

  // Credentials were just verified by authorize(); read the flag the same way
  // (trimmed, lower-cased email) — it is also what the new session carries.
  await dbConnect();
  const user = await User.findOne({ email: String(email ?? "").trim().toLowerCase() }).select("mustChangePassword").lean();
  redirect(user?.mustChangePassword ? "/first-login" : "/");
}
