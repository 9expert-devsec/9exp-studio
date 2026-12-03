// Report platforms (round 68). YouTube is live; TikTok and Facebook Reels are
// placeholders until their connections land (TikTok waits on its developer-app
// sandbox). The /reports platform tab bar (?platform=) and the integrations page's
// "เร็วๆ นี้" cards both read this list.
//   key     URL value (?platform=key)
//   icon    react-icons brand icon; color = the brand colour (`darkColor` when the
//           brand colour is black, so the mark stays visible in dark theme)
//   status  "live" | "coming"

import { SiFacebook, SiTiktok, SiYoutube } from "react-icons/si";

export const PLATFORMS = [
  { key: "youtube", label: "YouTube", icon: SiYoutube, color: "#FF0000", status: "live" },
  { key: "tiktok", label: "TikTok", icon: SiTiktok, color: "#000000", darkColor: "#ffffff", status: "coming" },
  { key: "facebook-reels", label: "Facebook Reels", icon: SiFacebook, color: "#0866FF", status: "coming" },
];

export const DEFAULT_PLATFORM = "youtube";
export const PLATFORM_KEYS = PLATFORMS.map((p) => p.key);
export const getPlatform = (key) => PLATFORMS.find((p) => p.key === key) ?? null;
