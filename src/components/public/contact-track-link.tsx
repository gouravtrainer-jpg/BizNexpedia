"use client";

export function ContactTrackLink({
  profileId,
  href,
  isPreview,
  className,
  target,
  rel,
  children,
}: {
  profileId: string;
  href: string;
  isPreview?: boolean;
  className?: string;
  target?: string;
  rel?: string;
  children: React.ReactNode;
}) {
  function handleClick() {
    if (isPreview) return;
    fetch("/api/analytics/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ profileId, eventType: "contact_click" }),
      keepalive: true,
    }).catch(() => {});
  }

  return (
    <a
      href={href}
      target={target}
      rel={rel}
      onClick={handleClick}
      className={className}
    >
      {children}
    </a>
  );
}
