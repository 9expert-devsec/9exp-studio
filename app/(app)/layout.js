import { Suspense } from "react";
import AppShell from "@/components/shell/AppShell";
import { Toaster } from "@/components/ui/Toast";
import { FullAccessNavItems, MobileAvatarSkeleton, MobileAvatarSlot, MobileUserCardSlot, UserMenuSkeleton, UserMenuSlot } from "@/components/shell/SessionSlots";
import { signOutAction } from "@/lib/session-actions";

// Shell for every signed-in route. proxy.js already requires a session for
// everything except /login, so all routes in this group are protected.
export default function AppLayout({ children }) {
  return (
    <AppShell
      teamSlot={
        <Suspense fallback={null}>
          <FullAccessNavItems />
        </Suspense>
      }
      userMenuSlot={
        <Suspense fallback={<UserMenuSkeleton />}>
          <UserMenuSlot />
        </Suspense>
      }
      // Round 86: the mobile shell (< lg) — top-bar avatar, drawer user card, sign out.
      mobileAvatarSlot={
        <Suspense fallback={<MobileAvatarSkeleton />}>
          <MobileAvatarSlot />
        </Suspense>
      }
      mobileUserSlot={
        <Suspense fallback={null}>
          <MobileUserCardSlot />
        </Suspense>
      }
      signOutAction={signOutAction}
    >
      {children}
      <Toaster />
    </AppShell>
  );
}
