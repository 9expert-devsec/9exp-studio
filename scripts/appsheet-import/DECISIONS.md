# AppSheet → Studio import — decisions

Approved on 2026-12-10. AppSheet stops being used for posting that day; the import is a
one-time snapshot (no sync). Plan and dry-run: rounds 96–97. Import: round 98 (staging copy
first, then production). Image upload: round 99.

| # | Decision | Where it lives |
|---|---|---|
| D1 | AppSheet people with no Studio account (13) → INACTIVE Studio accounts at import (`isActive: false`, random unusable password, `legacy: { source: "appsheet", sheet: "Users", id: <email> }`). They can't sign in; tasks keep a real assignee. A bare name with no email stays in `legacy.unmatchedPeople`. | `plan.mjs` (`accountsToCreate`), `transform.mjs` |
| D2 | Folder ID collisions → Studio wins: the AppSheet row is not imported; posts that reference the ID link to the Studio task. Round 98A: a live Studio task of the SAME type whose TITLE starts with the ID (Studio clips have no Folder ID, e.g. "2611-007Y Claude Code …") counts too — 2 clips at the 10 Dec 2026 backup. | `plan.mjs` (`titleLegacyId`) |
| D3 | Archive posts → ONE Content per month ("Posts 2025-09") inside each "Archive · Posts <year>" project. | `transform.mjs` (`postsContentName`) |
| D4 | Clip `VDO Type` → kept in `legacy.raw` only (no new option list); shown in Task Detail "ข้อมูลเดิมจาก AppSheet". | `transform.mjs`, `lib/archive/legacyView.js` |
| D5 | Required fields left blank on archive items (archive is read-only, so edit validation never runs). | — |
| D6 | Videos NOT uploaded (keep the file location); every image → Cloudinary (round 99). | — |
| D7 | Accept round 96's ID repairs (`id_fixes.csv`). | `transform.mjs` (`normalizeStockId`) |
| D8 | Article legacy code shown as a badge "AppSheet 1511-006A", not in the title. | `lib/archive/scope.js` (`legacyBadge`) |
| D9 | Drive zip part `-001` is re-downloaded before round 99. | — |
| D10 | Graphic `2606-011G` (blank status) → เสร็จสมบูรณ์. | `transform.mjs` (`STATUS_OVERRIDES`) |
| D11 | Keep the option aliases: บรรยากาศอบรม → บรรยากาศ, กิจกรรมภายใน → ภายใน, กิจกรรมนอกสถานที่ → Event, ปกคลิป YouTube → Thumbnail, LINE = Line, Catalog, Print → Printing, FB VDO → FB Video, FB Reels A. → FB Reels. | `transform.mjs` |
| D12 | PublishingPlan posts NOT published and scheduled for today (10 Dec 2026, Bangkok) or later → imported as LIVE standalone posts (normal Post Management, `archive: false`); every other post → archive. | `transform.mjs` (`isLivePost`) |

Archive data never mixes with live work: archive Projects / Contents / Tasks carry
`archive: true` and are read-only and hidden from work-tracking views — see
`lib/archive/scope.js` (round 97).
