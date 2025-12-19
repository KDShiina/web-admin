import { NextResponse } from "next/server";
import { adminDb } from "@/config/firebaseAdmin";

const MODEL = process.env.GEMINI_MODEL || "gemini-1.5-flash-latest";

async function callGemini(
  model: string,
  contents: any[],
  apiKey: string,
  version: "v1" | "v1beta" = "v1"
) {
  const endpoint = `https://generativelanguage.googleapis.com/${version}/models/${model}:generateContent?key=${apiKey}`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contents }),
  });
  const data = await res.json().catch(() => ({}));
  return { res, data } as const;
}

export async function POST(req: Request) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "Missing GEMINI_API_KEY in environment" },
        { status: 500 }
      );
    }
    const body = await req.json().catch(() => ({}));
    const prompt: string = (body?.prompt || "").toString();
    const history: Array<{ role: "user" | "model"; content: string }> = Array.isArray(body?.history)
      ? body.history
      : [];
    const useData = !!body?.useData;
    const capsFromBody = {
      maxPerSection: Number(body?.caps?.maxPerSection) || undefined,
      maxTotalChars: Number(body?.caps?.maxTotalChars) || undefined,
      maxDocsFetch: Number(body?.caps?.maxDocsFetch) || undefined,
    } as Partial<ContextCaps>;

    if (!prompt.trim() && history.length === 0) {
      return NextResponse.json({ error: "Missing prompt" }, { status: 400 });
    }

    // Convert history to Gemini content format
    const contents: any[] = [];
    history.forEach((m) => {
      contents.push({
        role: m.role === "user" ? "user" : "model",
        parts: [{ text: m.content || "" }],
      });
    });

    // Optional: fetch Firestore context to ground the answer
    let contextText = "";
    if (useData) {
      contextText = await buildContextFromFirestore(prompt, capsFromBody);
      if (contextText) {
        contents.push({
          role: "user",
          parts: [{ text: `Ngữ cảnh từ cơ sở dữ liệu (tóm tắt):\n${contextText}` }],
        });
      }
    }

    // Add latest user prompt
    contents.push({ role: "user", parts: [{ text: prompt }] });

    // Try models with fallbacks
    const tryModels = [
      MODEL,
      "gemini-1.5-flash-latest",
      "gemini-1.5-pro-latest",
      "gemini-1.0-pro",
      "gemini-pro",
    ];
    let text = "";
    let lastError: any = null;

    for (const m of tryModels) {
      // Try v1 first
      let { res, data } = await callGemini(m, contents, apiKey, "v1");
      if (res.ok) {
        text =
          data?.candidates?.[0]?.content?.parts?.map((p: any) => p?.text)?.join("") ||
          data?.candidates?.[0]?.content?.parts?.[0]?.text ||
          "";
        if (text) break;
      } else {
        lastError = data?.error?.message || data?.message || `Gemini error (${res.status})`;
        // Fallback to v1beta
        const { res: res2, data: data2 } = await callGemini(m, contents, apiKey, "v1beta");
        if (res2.ok) {
          text =
            data2?.candidates?.[0]?.content?.parts?.map((p: any) => p?.text)?.join("") ||
            data2?.candidates?.[0]?.content?.parts?.[0]?.text ||
            "";
          if (text) break;
        } else {
          lastError = data2?.error?.message || data2?.message || `Gemini error (${res2.status})`;
        }
      }
    }

    if (!text) {
      return NextResponse.json({ error: lastError || "No response from Gemini" }, { status: 502 });
    }
    return NextResponse.json({ text });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Unexpected error" }, { status: 500 });
  }
}

/**
 * Build a compact, ordered, capped context from Firestore.
 * - Prioritizes sections (users first).
 * - Caps lines per section and total characters to avoid truncation issues.
 * - Logs errors per section (not swallowed silently).
 */
type ContextCaps = {
  maxPerSection: number;
  maxTotalChars: number;
  maxDocsFetch: number;
  maxPerCollection: number;
  maxCharsPerItem: number;
};

async function buildContextFromFirestore(queryText: string, caps?: Partial<ContextCaps>): Promise<string> {
  const q = (queryText || "").toLowerCase();

  // --- Tunables ---
  const MAX_PER_SECTION = caps?.maxPerSection ?? 5;       // tối đa dòng/section (sau lọc)
  const MAX_TOTAL_CHARS = caps?.maxTotalChars ?? 6000;    // tổng ký tự toàn bộ context
  const MAX_DOCS_FETCH = caps?.maxDocsFetch ?? 50;        // fetch limit/collection
  const MAX_PER_COLLECTION = caps?.maxPerCollection ?? 200; // tránh fetch quá sâu
  const MAX_CHARS_PER_ITEM = caps?.maxCharsPerItem ?? 240;  // cắt bớt chuỗi dài

  // Thứ tự ưu tiên section (users đứng đầu để đảm bảo luôn xuất hiện)
  const SECTION_ORDER: Array<keyof Sections> = [
    "users",
    "households",
    "invoices",
    "incidents",
    "feedback",
    "notifications",
    "parkingCards",
    "shiftPatterns",
    "shiftInstances",
    "tasks",
  ];

  // ---------- helpers ----------
  const toDate = (v: any): Date | undefined => {
    try {
      if (!v) return undefined;
      if (typeof v?.toDate === "function") return v.toDate(); // Firestore Timestamp
      if (typeof v === "number") return new Date(v);          // millis
      if (typeof v === "string") {
        const d = new Date(v);
        return isNaN(+d) ? undefined : d;
      }
      return undefined;
    } catch {
      return undefined;
    }
  };

  const fmtDate = (v: any) => {
    const d = toDate(v);
    return d ? d.toLocaleString("vi-VN") : "-";
  };

  const sliceText = (s: any, max = MAX_CHARS_PER_ITEM) => {
    const t = String(s ?? "");
    return t.length > max ? `${t.slice(0, max)}…` : t;
  };

  const maskPhone = (s?: string) => {
    if (!s) return "-";
    const d = s.replace(/\D/g, "");
    if (d.length < 7) return s;
    return s.slice(0, s.length - 7) + "***" + s.slice(s.length - 4);
  };

  const maskId = (s?: string) => {
    if (!s) return "-";
    if (s.length <= 6) return "***";
    return s.slice(0, 2) + "******" + s.slice(-2);
  };

  // Lưu kết quả tạm theo section
  type Sections = {
    users: string[];
    households: string[];
    invoices: string[];
    incidents: string[];
    feedback: string[];
    notifications: string[];
    parkingCards: string[];
    shiftPatterns: string[];
    shiftInstances: string[];
    tasks: string[];
  };

  const sections: Sections = {
    users: [],
    households: [],
    invoices: [],
    incidents: [],
    feedback: [],
    notifications: [],
    parkingCards: [],
    shiftPatterns: [],
    shiftInstances: [],
    tasks: [],
  };

  // ---------- users ----------
  try {
    const snap = await adminDb.collection("users").limit(Math.min(MAX_DOCS_FETCH, MAX_PER_COLLECTION)).get();
    const arr = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
    const matched = arr.filter((u) =>
      String(u.name || "").toLowerCase().includes(q) ||
      String(u.email || "").toLowerCase().includes(q) ||
      String(u.phone || "").includes(q) ||
      String(u.citizenId || "").includes(q) ||
      String(u.householdId || "").toLowerCase().includes(q)
    );
    const picked = (matched.length ? matched : arr).slice(0, MAX_PER_SECTION);
    picked.forEach((u) => {
      sections.users.push(
        `Người dùng #${u.id}: ${sliceText(u.name || "-")} • Email ${sliceText(u.email || "-")} • ` +
          `SĐT ${maskPhone(u.phone)} • CCCD ${maskId(u.citizenId)} • ` +
          `Căn hộ(Hộ) ${u.householdId || "-"} • Vai trò ${u.role || "-"}`
      );
    });
  } catch (e) {
    console.error("[buildContext] users error:", e);
  }

  // ---------- households ----------
  try {
    const snap = await adminDb.collection("households").limit(Math.min(MAX_DOCS_FETCH, MAX_PER_COLLECTION)).get();
    const arr = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
    const matched = arr.filter(
      (h) =>
        String(h.apartment || "").toLowerCase().includes(q) ||
        String(h.block || "").toLowerCase().includes(q) ||
        String(h.headId || "").toLowerCase().includes(q)
    );
    const picked = (matched.length ? matched : arr).slice(0, MAX_PER_SECTION);
    picked.forEach((h) => {
      sections.households.push(
        `Hộ #${h.id}: Block ${h.block || "-"} • Căn ${h.apartment || "-"} • ` +
          `Chủ hộ ${h.headId || "-"} • Diện tích ${h.area ?? "-"} m² • Tầng ${h.floor || "-"} • ` +
          `ĐK: ${sliceText(h.registrationDate)} • Trạng thái: ${h.status || "-"}`
      );
    });
  } catch (e) {
    console.error("[buildContext] households error:", e);
  }

  // ---------- invoices ----------
try {
  // Helper: linh hoạt orderBy -> fallback nếu lỗi
  const getInvoicesSnap = async () => {
    try {
      return await adminDb
        .collection("invoices")
        .orderBy("createdAt", "desc")
        .limit(MAX_DOCS_FETCH)
        .get();
    } catch (e) {
      console.error("[buildContext] invoices orderBy(createdAt) failed, fallback without orderBy:", e);
      return await adminDb.collection("invoices").limit(MAX_DOCS_FETCH).get();
    }
  };

  const snap = await getInvoicesSnap();
  const arr = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })).slice(0, MAX_PER_COLLECTION);

  // Chuẩn hóa số
  const toNum = (v: any) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
  };

  // Suy luận status nếu thiếu
  const inferStatus = (x: any) => {
    if (x?.status) return x.status;
    const total = toNum(x?.total) ?? 0;
    const paid = Array.isArray(x?.payments)
      ? x.payments.reduce((s: number, p: any) => s + (toNum(p?.amount) ?? 0), 0)
      : 0;
    if (paid >= total && total > 0) return "PAID";
    if (paid > 0 && paid < total) return "PARTIAL";
    return "UNPAID";
  };

  // Lọc theo q nếu người dùng đang tìm theo id/căn/tháng
  const matched = arr.filter(
    (x) =>
      String(x.id || "").toLowerCase().includes(q) ||
      String(x.apartment || "").toLowerCase().includes(q) ||
      String(x.month || "").toLowerCase().includes(q)
  );

  const picked = (matched.length ? matched : arr).slice(0, MAX_PER_SECTION);

  picked.forEach((x) => {
    const subtotal = toNum(x.subtotal);
    const total = toNum(x.total);
    const discount = toNum(x.discount);
    const lateFee = toNum(x.lateFee);

    const paymentsCount = Array.isArray(x.payments) ? x.payments.length : 0;
    const paidAtTxt = x?.paidAt ? fmtDate(x.paidAt) : "-";
    const status = inferStatus(x);

    sections.invoices.push(
      `Hóa đơn #${x.id}: Căn ${x.apartment || "-"} • Tháng ${x.month || "-"} • ` +
        `Subtotal ${subtotal?.toLocaleString("vi-VN") ?? "-"} • ` +
        `Giảm ${discount?.toLocaleString("vi-VN") ?? "-"} • ` +
        `Phạt ${lateFee?.toLocaleString("vi-VN") ?? "0"} • ` +
        `Tổng ${total?.toLocaleString("vi-VN") ?? "-"} • ` +
        `Hạn: ${x.dueDate || "-"} • Trạng thái: ${status} • ` +
        `Thanh toán: ${paymentsCount} lần • Đã trả lúc: ${paidAtTxt} • ` +
        `Tạo: ${fmtDate(x.createdAt)} • Cập nhật: ${fmtDate(x.updatedAt)}`
    );
  });
} catch (e) {
  console.error("[buildContext] invoices error:", e);
}


  // ---------- incidents ----------
  try {
    const snap = await adminDb
      .collection("incidents")
      .orderBy("createdAt", "desc")
      .limit(MAX_DOCS_FETCH)
      .get();
    const arr = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
    const matched = arr.filter(
      (i) =>
        String(i.title || "").toLowerCase().includes(q) ||
        String(i.description || "").toLowerCase().includes(q)
    );
    const picked = (matched.length ? matched : arr).slice(0, MAX_PER_SECTION);
    picked.forEach((i) => {
      sections.incidents.push(
        `Sự cố #${i.id}: ${i.title || "(không tiêu đề)"} • ${sliceText(i.description, 80)} • ` +
          `Trạng thái: ${i.status || "-"} • Tạo: ${fmtDate(i.createdAt)} • Cập nhật: ${fmtDate(i.updatedAt)}`
      );
    });
  } catch (e) {
    console.error("[buildContext] incidents error:", e);
  }

  // ---------- feedback ----------
  try {
    const snap = await adminDb
      .collection("feedback")
      .orderBy("createdAt", "desc")
      .limit(MAX_DOCS_FETCH)
      .get();
    const arr = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
    const matched = arr.filter((i) => String(i.message || "").toLowerCase().includes(q));
    const picked = (matched.length ? matched : arr).slice(0, MAX_PER_SECTION); // tăng theo cấu hình
    picked.forEach((i) => {
      sections.feedback.push(
        `Góp ý #${i.id}: ${sliceText(i.message)} • Ẩn danh: ${i.anonymous ? "có" : "không"} • ` +
          `Trạng thái: ${i.status || "-"} • Tạo: ${fmtDate(i.createdAt)} • Cập nhật: ${fmtDate(i.updatedAt)}`
      );
    });
  } catch (e) {
    console.error("[buildContext] feedback error:", e);
  }

  // ---------- notifications ----------
  try {
    const snap = await adminDb
      .collection("notifications")
      .orderBy("createdAt", "desc")
      .limit(MAX_DOCS_FETCH)
      .get();
    const arr = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
    const matched = arr.filter(
      (n) =>
        String(n.title || "").toLowerCase().includes(q) ||
        String(n.message || "").toLowerCase().includes(q)
    );
    const picked = (matched.length ? matched : arr).slice(0, MAX_PER_SECTION);
    picked.forEach((n) => {
      sections.notifications.push(
        `Thông báo #${n.id}: ${sliceText(n.title || n.message)} • Đối tượng: ${n.audience || "-"} • ` +
          `Đã xuất bản: ${n.published ? "có" : "không"} • Lịch: ${fmtDate(n.scheduledAt)} • ` +
          `Tạo: ${fmtDate(n.createdAt)} • Xuất bản: ${fmtDate(n.publishedAt)}`
      );
    });
  } catch (e) {
    console.error("[buildContext] notifications error:", e);
  }

  // ---------- parkingCards ----------
  try {
    const snap =
      (await adminDb.collection("parkingCards").orderBy("createdAt", "desc").limit(MAX_DOCS_FETCH).get().catch(async () => {
        return await adminDb.collection("parkingCards").limit(MAX_DOCS_FETCH).get();
      })) || null;
    if (snap) {
      const arr = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
      const matched = arr.filter(
        (p) =>
          String(p.apartment || "").toLowerCase().includes(q) ||
          String(p.householdId || "").toLowerCase().includes(q) ||
          String(p?.vehicles?.[0]?.plateNumber || "").toLowerCase().includes(q)
      );
      const picked = (matched.length ? matched : arr).slice(0, MAX_PER_SECTION);
      picked.forEach((p) => {
        const v = Array.isArray(p.vehicles) ? p.vehicles[0] : undefined;
        sections.parkingCards.push(
          `Thẻ xe #${p.id}: Hộ ${p.householdId || "-"} • Biển ${v?.plateNumber || "-"} • ` +
            `Loại ${v?.vehicleType || "-"} • Trạng thái ${p.status || v?.status || "-"}`
        );
      });
    }
  } catch (e) {
    console.error("[buildContext] parkingCards error:", e);
  }

  // ---------- shiftPatterns ----------
  try {
    const snap = await adminDb.collection("shiftPatterns").orderBy("department", "asc").limit(MAX_DOCS_FETCH).get();
    const arr = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
    const matched = arr.filter(
      (s) => String(s.department || "").toLowerCase().includes(q) || String(s.site || "").toLowerCase().includes(q)
    );
    const picked = (matched.length ? matched : arr).slice(0, MAX_PER_SECTION);
    picked.forEach((s) => {
      const entries = Array.isArray(s.entries) ? s.entries : [];
      const sample = entries.slice(0, 2).map((e: any) => `${e.timeSlot || ""} ${e.startTime || ""}-${e.endTime || ""}`).join("; ");
      sections.shiftPatterns.push(
        `Mẫu ca #${s.id}: ${s.department || "-"} • Site ${s.site || "-"} • Staff: ${(Array.isArray(s.staffIds) ? s.staffIds.length : 0) || 0} • Lịch: ${sample || "-"}`
      );
    });
  } catch (e) {
    console.error("[buildContext] shiftPatterns error:", e);
  }

  // ---------- shiftInstances ----------
  try {
    const snap = await adminDb.collection("shiftInstances").orderBy("date", "desc").limit(MAX_DOCS_FETCH).get();
    const arr = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
    const matched = arr.filter(
      (s) =>
        String(s.department || "").toLowerCase().includes(q) ||
        String(s.site || "").toLowerCase().includes(q) ||
        String((Array.isArray(s.staffIds) ? s.staffIds.join(",") : "")).toLowerCase().includes(q)
    );
    const picked = (matched.length ? matched : arr).slice(0, MAX_PER_SECTION);
    picked.forEach((s) => {
      sections.shiftInstances.push(
        `Ca trực #${s.id}: ${s.department || "-"} • Site ${s.site || "-"} • Ngày ${s.date || "-"} • ` +
          `Khung giờ ${s.entryKey || s.timeSlot || "-"} • Bắt đầu ${fmtDate(s.startAt)} • Kết thúc ${fmtDate(s.endAt)} • ` +
          `NV: ${Array.isArray(s.staffIds) ? s.staffIds.length : 0}`
      );
    });
  } catch (e) {
    console.error("[buildContext] shiftInstances error:", e);
  }

  // ---------- tasks ----------
  try {
    const snap = await adminDb.collection("tasks").orderBy("title", "asc").limit(MAX_DOCS_FETCH).get().catch(async () => {
      return await adminDb.collection("tasks").limit(MAX_DOCS_FETCH).get();
    });
    const arr = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
    const matched = arr.filter(
      (t) => String(t.title || "").toLowerCase().includes(q) || String(t.description || "").toLowerCase().includes(q)
    );
    const picked = (matched.length ? matched : arr).slice(0, MAX_PER_SECTION);
    picked.forEach((t) => {
      sections.tasks.push(
        `Task #${t.id}: ${t.title || "(không tiêu đề)"} • ${sliceText(t.description, 60)} • ` +
          `BĐ: ${t.startDate || "-"} • Hạn: ${t.dueDate || "-"} • ` +
          `Giao cho: ${Array.isArray(t.assignedStaffIds) ? t.assignedStaffIds.join(",") : "-"}`
      );
    });
  } catch (e) {
    console.error("[buildContext] tasks error:", e);
  }

  // ---------- compose with caps ----------
  let out = "";
  const sep = (label: string) => `\n— ${label} —`;

  const LABELS: Record<keyof Sections, string> = {
    users: "Người dùng",
    households: "Hộ gia đình",
    invoices: "Hóa đơn",
    incidents: "Sự cố",
    feedback: "Góp ý",
    notifications: "Thông báo",
    parkingCards: "Thẻ xe",
    shiftPatterns: "Mẫu ca",
    shiftInstances: "Ca trực",
    tasks: "Tác vụ",
  };

  for (const key of SECTION_ORDER) {
    const lines = sections[key];
    if (!lines.length) continue;

    const header = sep(LABELS[key]);
    if (out.length + header.length > MAX_TOTAL_CHARS) break;
    out += (out ? "\n" : "") + header;

    for (const line of lines.slice(0, MAX_PER_SECTION)) {
      if (out.length + 1 + line.length > MAX_TOTAL_CHARS) {
        // hết quota ký tự
        return out;
      }
      out += "\n" + line;
    }
  }

  return out;
}
