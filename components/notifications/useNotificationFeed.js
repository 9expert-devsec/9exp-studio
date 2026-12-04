"use client";

// One feed of the viewer's notifications (round 83) — the bell panel and the
// /notifications page. GET /api/notifications?tab=… returns one page + the counts
// (badge = counts.todo). Real-time: the round-75 live marker (/api/live?scope=
// notifications, ~12 s while the tab is visible, at once on focus / return) calls
// refresh() when anything of the viewer's changed — no reload, no extra service.

import { useCallback, useEffect, useRef, useState } from "react";
import useLiveRefresh from "@/components/live/useLiveRefresh";
import { markAllNotificationsReadAction, markNotificationReadAction } from "@/app/(app)/notifications/actions";

export default function useNotificationFeed(initialTab = "todo") {
  const [tab, setTabState] = useState(initialTab);
  const [items, setItems] = useState([]);
  const [next, setNext] = useState(null);
  const [counts, setCounts] = useState({ todo: 0, all: 0 });
  const [loading, setLoading] = useState(true);
  const tabRef = useRef(tab);
  const ctlRef = useRef(null);

  const load = useCallback(async (which, cursor = "") => {
    ctlRef.current?.abort();
    const ctl = new AbortController();
    ctlRef.current = ctl;
    setLoading(true);
    try {
      const res = await fetch(`/api/notifications?tab=${which}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { cache: "no-store", signal: ctl.signal });
      const j = res.ok ? await res.json() : null;
      if (!j?.ok || which !== tabRef.current) return;
      setCounts(j.counts);
      setItems((cur) => (cursor ? [...cur, ...j.items.filter((x) => !cur.some((c) => c.id === x.id))] : j.items));
      setNext(j.next);
    } catch {
      // aborted / offline: keep what is shown
    } finally {
      if (!ctl.signal.aborted) setLoading(false);
    }
  }, []);

  const refresh = useCallback(() => load(tabRef.current), [load]);
  useEffect(() => {
    load(tabRef.current);
    return () => ctlRef.current?.abort();
  }, [load]);
  useLiveRefresh("notifications", { onChange: refresh, hold: false });

  const setTab = (t) => {
    tabRef.current = t;
    setTabState(t);
    setItems([]);
    setNext(null);
    load(t);
  };
  const loadMore = () => next && load(tabRef.current, next);

  const markRead = async (item) => {
    if (!item.unread) return;
    setItems((cur) => cur.map((x) => (x.id === item.id ? { ...x, unread: false } : x)));
    await markNotificationReadAction(item.id);
    refresh();
  };
  const markAllRead = async () => {
    setItems((cur) => cur.map((x) => ({ ...x, unread: false })));
    await markAllNotificationsReadAction();
    refresh();
  };

  return { tab, setTab, items, next, counts, loading, refresh, loadMore, markRead, markAllRead };
}
