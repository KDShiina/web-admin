import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
// Decode Base64-URL token without Node Buffer to be Edge-compatible
function fromBase64UrlEdge(token: string): string {
  const b64 = token.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  // Prefer Web atob/TextDecoder; fallback to Buffer in dev Node
  try {
    // @ts-ignore
    const atobFn: (s: string) => string = (globalThis as any).atob;
    if (typeof atobFn === "function") {
      const bin = atobFn(padded);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new TextDecoder().decode(bytes);
    }
  } catch {}
  // Node fallback (dev)
  try {
    // @ts-ignore
    return Buffer.from(padded, "base64").toString("utf8");
  } catch {
    return "/";
  }
}

export function middleware(req: NextRequest) {
  const url = req.nextUrl;
  if (url.pathname === "/go") {
    const t = url.searchParams.get("t") || "";
    try {
      const decoded = t ? fromBase64UrlEdge(t) : "/";
      // Chỉ cho phép route nội bộ, tránh open-redirect
      if (decoded.startsWith("/") && !decoded.startsWith("/go")) {
        const target = new URL(decoded, url.origin);
        return NextResponse.rewrite(target);
      }
    } catch {
      // fallthrough → về trang chủ
    }
    return NextResponse.rewrite(new URL("/", url.origin));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/go"],
};
