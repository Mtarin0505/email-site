import { ImageResponse } from "next/og";

/** Home-screen icon for iOS (apple-touch-icon). Same mark as app/icon.svg. */
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#111111",
        }}
      >
        <svg width="112" height="112" viewBox="0 0 16 16" fill="none">
          <path d="M2.5 4.5h11v7h-11z" stroke="#ffffff" strokeWidth="1.1" strokeLinejoin="round" />
          <path d="M2.5 5l5.5 4 5.5-4" stroke="#ffffff" strokeWidth="1.1" strokeLinejoin="round" />
        </svg>
      </div>
    ),
    size,
  );
}
