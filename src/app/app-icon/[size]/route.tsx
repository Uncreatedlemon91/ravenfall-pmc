import { ImageResponse } from "next/og";
import { markPaths } from "@/components/mark";

const sizes = [96, 192, 512];

// The installed app's icons (manifest.ts) and the push notification icon.
export async function GET(_req: Request, { params }: RouteContext<"/app-icon/[size]">) {
  const size = Number((await params).size);
  if (!sizes.includes(size)) return new Response("Not found", { status: 404 });
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#1b1c1f" }}>
        <svg viewBox="0 0 32 32" width={size * 0.62} height={size * 0.62}>
          {markPaths.map((d) => (
            <path key={d} fill="#f07a1a" d={d} />
          ))}
        </svg>
      </div>
    ),
    { width: size, height: size, headers: { "Cache-Control": "public, max-age=86400, immutable" } },
  );
}
