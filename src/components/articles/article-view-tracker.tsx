"use client";

import { useEffect, useRef } from "react";

export function ArticleViewTracker({ slug }: { slug: string }) {
  const startedAtRef = useRef<number>(Date.now());
  const durationSentRef = useRef(false);

  useEffect(() => {
    startedAtRef.current = Date.now();
    durationSentRef.current = false;

    void fetch(`/api/articles/${encodeURIComponent(slug)}/view`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ readDurationSeconds: 0 }),
    }).catch(() => {});

    function sendReadDuration() {
      if (durationSentRef.current) return;
      const elapsedSec = Math.round((Date.now() - startedAtRef.current) / 1000);
      if (elapsedSec < 5) return;
      durationSentRef.current = true;
      const payload = JSON.stringify({
        readDurationSeconds: Math.min(elapsedSec, 14400),
      });
      if (navigator.sendBeacon) {
        navigator.sendBeacon(
          `/api/articles/${encodeURIComponent(slug)}/view`,
          new Blob([payload], { type: "application/json" })
        );
      }
    }

    window.addEventListener("pagehide", sendReadDuration);
    return () => {
      sendReadDuration();
      window.removeEventListener("pagehide", sendReadDuration);
    };
  }, [slug]);

  return null;
}
