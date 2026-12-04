import AuthScreen from "@/components/auth/AuthScreen";
import FirstLoginForm from "./FirstLoginForm";

export const metadata = {
  title: "Set your new password · 9Expert Studio",
};

// Round 75: the password action does 3 bcrypt operations (cost 12) + a sign-in; give
// a cold invocation room (server actions run with this page's function settings).
export const maxDuration = 60;

export const viewport = {
  viewportFit: "cover",
};

// Outside the (app) shell. proxy.js (auth.config.js `authorized`) only lets signed-in
// users who still have mustChangePassword in their session reach this page; the
// server action re-checks the flag in the DB.
export default function FirstLoginPage() {
  return (
    <AuthScreen>
      <FirstLoginForm />
    </AuthScreen>
  );
}
