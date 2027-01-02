import { ImageResponse } from "next/og";

export const size = {
  width: 32,
  height: 32,
};

export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "linear-gradient(135deg, #0B1F3A 0%, #173B70 100%)",
          borderRadius: "7px",
          border: "2px solid #D4AF37",
          color: "#F2D98B",
          fontSize: 16,
          fontWeight: 700,
          fontFamily: "Georgia, serif",
          letterSpacing: "-0.5px",
        }}
      >
        BN
      </div>
    ),
    { ...size }
  );
}
