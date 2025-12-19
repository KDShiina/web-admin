import { redirect } from "next/navigation";
import { fromBase64Url } from "@/lib/obfuscate";

export default async function GoPage({ searchParams }: { searchParams: Promise<{ t?: string | string[] }> }) {
  const sp = await searchParams;
  const raw = sp?.t;
  const token = Array.isArray(raw) ? (raw[0] || "") : (raw || "");
  let url = "/";
  try {
    const decoded = token ? fromBase64Url(token) : "/";
    url = decoded.startsWith("/") ? decoded : "/";
  } catch {
    url = "/";
  }
  redirect(url);
}
