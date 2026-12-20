import { ImageResponse } from "next/og";
import { markPaths } from "@/components/mark";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#1b1c1f" }}>
        <svg viewBox="0 0 32 32" width="120" height="120">
          {markPaths.map((d) => (
            <path key={d} fill="#f07a1a" d={d} />
          ))}
        </svg>
      </div>
    ),
    size,
  );
}
