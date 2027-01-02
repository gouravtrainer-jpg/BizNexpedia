import { ImageResponse } from "next/og";

export const alt = "BizNexpedia — Knowledge. Discovery. Professional Identity.";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          background: "linear-gradient(135deg, #07152B 0%, #102B59 55%, #173B70 100%)",
          color: "#FFFFFF",
          fontFamily: "Georgia, serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "16px",
          }}
        >
          <div
            style={{
              width: "52px",
              height: "52px",
              borderRadius: "12px",
              background: "#0B1F3A",
              border: "2px solid #D4AF37",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#F2D98B",
              fontSize: "24px",
              fontWeight: 700,
            }}
          >
            BN
          </div>
          <span style={{ fontSize: "34px", fontWeight: 700, letterSpacing: "-0.5px" }}>
            Biz<span style={{ color: "#F2D98B" }}>Nexpedia</span>
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "18px", maxWidth: "960px" }}>
          <span
            style={{
              fontSize: "22px",
              fontFamily: "sans-serif",
              color: "#F2D98B",
              textTransform: "uppercase",
              letterSpacing: "3px",
              fontWeight: 600,
            }}
          >
            India&apos;s Professional Knowledge Encyclopedia
          </span>
          <span style={{ fontSize: "58px", fontWeight: 700, lineHeight: 1.12 }}>
            Knowledge. Discovery. Professional Identity.
          </span>
          <span
            style={{
              fontSize: "24px",
              fontFamily: "sans-serif",
              color: "#CBD5E1",
              lineHeight: 1.4,
            }}
          >
            Individuals · Businesses · Brands · Organisations · Institutions · Doctors
          </span>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderTop: "1px solid rgba(212, 175, 55, 0.35)",
            paddingTop: "22px",
            fontSize: "20px",
            fontFamily: "sans-serif",
            color: "#94A3B8",
          }}
        >
          <span>biznexpedia.com</span>
          <span>Editorially Reviewed &amp; Verified Registry</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
