// app/staff/schedule/page.tsx
"use client";

import React, { useMemo, useState, useEffect, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import { db } from "@/config/firebase";
import {
  collection,
  getDocs,
  query,
  where,
  orderBy,
  Timestamp,
} from "firebase/firestore";
import { getAuth, onAuthStateChanged } from "firebase/auth";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

/** ===== Types ===== */
type TimeSlot = "Sáng" | "Chiều" | "Tối" | "Đêm";
type ShiftInstance = {
  id: string;
  date: string; // "YYYY-MM-DD"
  timeSlot: TimeSlot;
  startAt: Timestamp;
  endAt: Timestamp;
  department: string;
  site?: string;
  staffIds: string[];
};
type UserLite = { id: string; fullName: string };

/** ===== Utils ===== */
const VN_DOW: Record<number, string> = {
  1: "Thứ 2",
  2: "Thứ 3",
  3: "Thứ 4",
  4: "Thứ 5",
  5: "Thứ 6",
  6: "Thứ 7",
  7: "CN",
};
const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
const dateToISO = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const startOfWeekMonday = (d: Date) => {
  const x = new Date(d);
  const day = x.getDay(); // 0..6, 0=CN
  const diff = day === 0 ? -6 : 1 - day;
  x.setDate(x.getDate() + diff);
  x.setHours(0, 0, 0, 0);
  return x;
};
const addDays = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
const timeOf = (ts?: Timestamp) => {
  if (!ts) return "";
  const dt = ts.toDate();
  return `${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
};

const slotOrder: TimeSlot[] = ["Sáng", "Chiều", "Tối", "Đêm"];
const slotColor: Record<TimeSlot, string> = {
  Sáng: "bg-amber-50 border-amber-200 text-amber-700",
  Chiều: "bg-sky-50 border-sky-200 text-sky-700",
  Tối: "bg-violet-50 border-violet-200 text-violet-700",
  Đêm: "bg-gray-50 border-gray-200 text-gray-700",
};
const slotRange: Record<TimeSlot, string> = {
  Sáng: "06:00–12:00",
  Chiều: "12:00–18:00",
  Tối: "18:00–22:00",
  Đêm: "22:00–06:00",
};

// Fallback từ collection cũ `shifts`
const guessSlot = (d: Date): TimeSlot => {
  const h = d.getHours();
  if (h >= 6 && h < 12) return "Sáng";
  if (h >= 12 && h < 18) return "Chiều";
  if (h >= 18 && h < 22) return "Tối";
  return "Đêm";
};

/** ===== Page ===== */
export default function StaffSchedulePage() {
  const sp = useSearchParams();

  // Phạm vi lọc
  const MODE = (sp.get("mode") || "all") as "mine" | "dept" | "all";
  const DEPARTMENT = sp.get("department") || "";

  // UID: ưu tiên ?uid=..., nếu không có thì lấy từ Firebase Auth
  const [uid, setUid] = useState<string | null>(sp.get("uid"));
  useEffect(() => {
    if (uid) return;
    const unsub = onAuthStateChanged(getAuth(), (user) =>
      setUid(user?.uid || null)
    );
    return () => unsub();
  }, [uid]);

  // Tuần đang xem
  const [weekStart, setWeekStart] = useState<Date>(() =>
    startOfWeekMonday(new Date())
  );
  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)),
    [weekStart]
  );
  const rangeISO = useMemo(() => {
    const startISO = dateToISO(weekDays[0]);
    const endISO = dateToISO(weekDays[6]);
    return { startISO, endISO };
  }, [weekDays]);

  // Data
  const [loading, setLoading] = useState(false);
  const [shifts, setShifts] = useState<ShiftInstance[]>([]);
  const [usersMap, setUsersMap] = useState<Record<string, UserLite>>({});
  const [selected, setSelected] = useState<ShiftInstance | null>(null);
  const [error, setError] = useState<string | null>(null);

  /** Load users map */
  const loadUsers = useCallback(async () => {
    const snap = await getDocs(collection(db, "users"));
    const map: Record<string, UserLite> = {};
    snap.docs.forEach((d) => {
      const u = d.data() as any;
      const fullName: string = u?.fullName || u?.name || u?.displayName || "";
      if (fullName) map[d.id] = { id: d.id, fullName };
    });
    setUsersMap(map);
  }, []);

  /** Tên hiển thị fallback */
  const displayNameOf = useCallback(
    (id: string) => {
      if (!id) return "—";
      if (usersMap[id]?.fullName) return usersMap[id].fullName;
      const auth = getAuth();
      if (auth.currentUser?.uid === id && auth.currentUser.displayName) {
        return auth.currentUser.displayName;
      }
      return id.length > 8 ? `${id.slice(0, 6)}…` : id;
    },
    [usersMap]
  );

  /** Load shifts theo tuần — ưu tiên shiftInstances, fallback shifts */
  const loadShifts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const base = collection(db, "shiftInstances");

      if (MODE === "mine" && !uid) {
        setShifts([]);
        return;
      }

      let snap;
      try {
        if (MODE === "mine" && uid) {
          snap = await getDocs(
            query(
              base,
              where("date", ">=", rangeISO.startISO),
              where("date", "<=", rangeISO.endISO),
              where("staffIds", "array-contains", uid),
              orderBy("date", "asc")
            )
          );
        } else if (MODE === "dept" && DEPARTMENT) {
          snap = await getDocs(
            query(
              base,
              where("date", ">=", rangeISO.startISO),
              where("date", "<=", rangeISO.endISO),
              where("department", "==", DEPARTMENT),
              orderBy("date", "asc")
            )
          );
        } else {
          snap = await getDocs(
            query(
              base,
              where("date", ">=", rangeISO.startISO),
              where("date", "<=", rangeISO.endISO),
              orderBy("date", "asc")
            )
          );
        }
      } catch {
        // Fallback thiếu index
        if (MODE === "mine" && uid) {
          snap = await getDocs(query(base, where("staffIds", "array-contains", uid)));
        } else if (MODE === "dept" && DEPARTMENT) {
          snap = await getDocs(query(base, where("department", "==", DEPARTMENT)));
        } else {
          snap = await getDocs(base);
        }
      }

      let data: ShiftInstance[] = (snap?.docs || []).map((d) => ({
        id: d.id,
        ...(d.data() as any),
      }));

      const inWeek = (x: ShiftInstance) =>
        x.date >= rangeISO.startISO && x.date <= rangeISO.endISO;

      if (MODE === "mine" && uid) {
        data = data.filter((x) => x.staffIds?.includes(uid) && inWeek(x));
      } else if (MODE === "dept" && DEPARTMENT) {
        data = data.filter((x) => x.department === DEPARTMENT && inWeek(x));
      } else {
        data = data.filter(inWeek);
      }

      if (data.length === 0) {
        try {
          // Fallback sang collection cũ `shifts`
          const oldBase = collection(db, "shifts");
          let oldSnap;
          if (MODE === "mine" && uid) {
            oldSnap = await getDocs(query(oldBase, where("staffIds", "array-contains", uid)));
          } else if (MODE === "dept" && DEPARTMENT) {
            oldSnap = await getDocs(query(oldBase, where("department", "==", DEPARTMENT)));
          } else {
            oldSnap = await getDocs(oldBase);
          }
          const allOld = oldSnap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
          const filteredOld = allOld.filter((x) => {
            const st: Date | undefined = x.startAt?.toDate?.();
            if (!st) return false;
            const startBoundary = new Date(rangeISO.startISO + "T00:00:00");
            const endBoundary = new Date(rangeISO.endISO + "T23:59:59.999");
            return st >= startBoundary && st <= endBoundary;
          });
          data = filteredOld.map((x) => {
            const st: Date = x.startAt.toDate();
            return {
              id: x.id,
              date: dateToISO(st),
              timeSlot: guessSlot(st),
              startAt: x.startAt,
              endAt: x.endAt,
              department: x.department || "",
              site: x.site || x.location || "",
              staffIds: Array.isArray(x.staffIds) ? x.staffIds : [],
            } as ShiftInstance;
          });
        } catch {}
      }

      data.sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        const s = slotOrder.indexOf(a.timeSlot) - slotOrder.indexOf(b.timeSlot);
        if (s !== 0) return s;
        const at = a.startAt?.toMillis?.() || 0;
        const bt = b.startAt?.toMillis?.() || 0;
        return at - bt;
      });

      setShifts(data);
    } catch (e: any) {
      setError(e?.message || "Không thể tải lịch làm việc.");
    } finally {
      setLoading(false);
    }
  }, [uid, MODE, DEPARTMENT, rangeISO.startISO, rangeISO.endISO]);

  useEffect(() => { loadUsers(); }, [loadUsers]);
  useEffect(() => { loadShifts(); }, [loadShifts]);

  /** Dữ liệu TKB: map[date][slot] = Shift[] */
  const dataByDateSlot = useMemo(() => {
    const map: Record<string, Record<TimeSlot, ShiftInstance[]>> = {};
    for (const s of shifts) {
      (map[s.date] ||= {} as any);
      (map[s.date][s.timeSlot] ||= []).push(s);
    }
    Object.values(map).forEach((slotMap) => {
      slotOrder.forEach((slot) => {
        (slotMap[slot] ||= []).sort(
          (a, b) =>
            (a.startAt?.toMillis?.() || 0) - (b.startAt?.toMillis?.() || 0)
        );
      });
    });
    return map;
  }, [shifts]);

  /** Điều hướng tuần */
  const goPrevWeek = () => setWeekStart((d) => addDays(d, -7));
  const goNextWeek = () => setWeekStart((d) => addDays(d, 7));
  const goToday = () => setWeekStart(startOfWeekMonday(new Date()));

  /** Helper tên */
  const displayNames = (ids: string[], limit = 4) => {
    const arr = ids.map((id) => {
      const name = displayNameOf(id);
      return MODE === "mine" && uid && id === uid ? `${name} (tôi)` : name;
    });
    if (arr.length <= limit) return arr.join(", ");
    return `${arr.slice(0, limit).join(", ")} +${arr.length - limit}`;
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* ===== PRINT CSS: CHỈ IN #tkb-print, ẨN MỌI MENU/HEADER KHÁC ===== */}
      <style jsx global>{`
        @media print {
          @page { size: A4 landscape; margin: 10mm; }
          body * { visibility: hidden !important; }
          #tkb-print, #tkb-print * { visibility: visible !important; }
          #tkb-print { position: absolute; left: 0; top: 0; width: 100%; }
          #tkb-print .sticky { position: static !important; }
          #tkb-print .overflow-auto { overflow: visible !important; }
          [role="dialog"], .radix-portal { display: none !important; }
        }
      `}</style>

      {/* Header (sẽ không in vì đã ẩn mọi thứ ngoài #tkb-print) */}
      <header className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold">
            Lịch làm việc (TKB)
            {MODE === "mine" && uid ? (
              <span className="ml-2 text-base font-medium text-gray-700">— {displayNameOf(uid)}</span>
            ) : MODE === "dept" && DEPARTMENT ? (
              <span className="ml-2 text-base font-medium text-gray-700">— {DEPARTMENT}</span>
            ) : (
              <span className="ml-2 text-base font-medium text-gray-700">— Tất cả</span>
            )}
          </h1>
          <p className="text-sm text-gray-600">
            Tuần: <b>{dateToISO(weekDays[0])}</b> → <b>{dateToISO(weekDays[6])}</b>
            {loading && <span className="ml-2 text-gray-500 animate-pulse">Đang tải…</span>}
            {error && <span className="ml-2 text-red-600">Lỗi: {error}</span>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={dateToISO(weekStart)}
            onChange={(e) => setWeekStart(startOfWeekMonday(new Date(e.target.value)))}
            className="px-3 py-2 border rounded-md"
            title="Chọn ngày bất kỳ để nhảy tới tuần đó"
          />
          <button onClick={goPrevWeek} className="px-3 py-2 border rounded-md hover:bg-gray-50">◀ Tuần trước</button>
          <button onClick={goToday} className="px-3 py-2 border rounded-md hover:bg-gray-50">Hôm nay</button>
          <button onClick={goNextWeek} className="px-3 py-2 border rounded-md hover:bg-gray-50">Tuần sau ▶</button>
          <button
            onClick={() => window.print()}
            className="ml-2 px-4 py-2 rounded-md bg-green-600 text-white hover:bg-green-700"
            title="In TKB tuần này (A4 ngang)"
          >
            🖨️ In lịch
          </button>
        </div>
      </header>

      {/* ===== VÙNG TKB: CHỈ VÙNG NÀY SẼ ĐƯỢC IN ===== */}
      <section id="tkb-print" className="bg-white border rounded-lg overflow-auto">
        <div className="min-w-[900px]">
          {/* Header: ô "Ca" + 7 ngày */}
          <div className="grid grid-cols-8 bg-white border-b rounded-t-lg">
            <div className="p-3 font-semibold border-r text-gray-600">Ca</div>
            {weekDays.map((d, i) => {
              const iso = dateToISO(d);
              const dow = (d.getDay() === 0 ? 7 : d.getDay()) as 1|2|3|4|5|6|7;
              const isToday = dateToISO(new Date()) === iso;
              return (
                <div key={i} className={`p-3 border-r last:border-r-0 ${isToday ? "bg-blue-50" : ""}`}>
                  <div className="text-sm text-gray-500">{VN_DOW[dow]}</div>
                  <div className="font-semibold">{iso}</div>
                </div>
              );
            })}
          </div>

          {/* Body: 4 hàng ca x 7 cột */}
          {slotOrder.map((slot) => (
            <div key={slot} className="grid grid-cols-8 border-b last:border-b-0">
              {/* Cột trái: nhãn ca */}
              <div className="p-3 border-r">
                <div className="text-sm font-semibold">{slot}</div>
                <div className="text-xs text-gray-500">{slotRange[slot]}</div>
              </div>

              {/* 7 cột ngày */}
              {weekDays.map((d, i) => {
                const iso = dateToISO(d);
                const inCell = dataByDateSlot[iso]?.[slot] || [];
                return (
                  <div key={i} className="p-2 border-r last:border-r-0 min-h-[100px]">
                    {inCell.length === 0 ? (
                      <div className="text-xs text-gray-300">—</div>
                    ) : (
                      <ul className="space-y-2">
                        {inCell.map((s) => {
                          const color =
                            slotColor[s.timeSlot] || "bg-gray-50 border-gray-200 text-gray-700";
                          return (
                            <Dialog
                              key={s.id}
                              open={selected?.id === s.id}
                              onOpenChange={(open) => setSelected(open ? s : null)}
                            >
                              <DialogTrigger asChild>
                                <li
                                  className={`border rounded-md px-2 py-2 cursor-pointer hover:bg-white/60 transition ${color}`}
                                  title={`${slot} • ${timeOf(s.startAt)}-${timeOf(s.endAt)}${s.site ? ` • ${s.site}` : ""}`}
                                >
                                  <div className="text-xs font-semibold whitespace-normal leading-snug">
                                    {(s.department || "—")} — {displayNames(s.staffIds)}
                                  </div>
                                  <div className="text-[11px] whitespace-normal leading-tight">
                                    Khu vực: {s.site || "—"}
                                  </div>
                                  <div className="text-[11px] text-gray-600 leading-tight">
                                    {timeOf(s.startAt)}–{timeOf(s.endAt)}
                                  </div>
                                </li>
                              </DialogTrigger>

                              {/* Dialog chi tiết — sẽ bị ẩn khi in bởi CSS @media print */}
                              <DialogContent className="max-w-md">
                                <DialogTitle className="text-base">
                                  {s.department || "—"} — {slot}
                                </DialogTitle>
                                <DialogDescription asChild>
                                  <div className="space-y-2 text-sm">
                                    <div><span className="text-gray-500">Ngày:</span> <b>{s.date}</b></div>
                                    <div><span className="text-gray-500">Giờ:</span> <b>{timeOf(s.startAt)}–{timeOf(s.endAt)}</b></div>
                                    <div><span className="text-gray-500">Khu vực:</span> <b>{s.site || "—"}</b></div>
                                    <div>
                                      <span className="text-gray-500">Nhân sự:</span>
                                      <div className="mt-1 flex flex-wrap gap-1">
                                        {s.staffIds.map((id) => (
                                          <span key={id} className="inline-flex items-center rounded-full border px-2 py-0.5 text-xs border-gray-200 bg-gray-50">
                                            {displayNameOf(id)}
                                          </span>
                                        ))}
                                      </div>
                                    </div>
                                  </div>
                                </DialogDescription>
                                <div className="mt-4 flex justify-end">
                                  <Button variant="outline" onClick={() => setSelected(null)}>Đóng</Button>
                                </div>
                              </DialogContent>
                            </Dialog>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </section>

      {/* Gợi ý URL */}
      <section className="text-xs text-gray-500">
        Lọc: <code>?mode=all</code> / <code>?mode=mine</code> / <code>?mode=dept&amp;department=Phòng%20Bảo%20Vệ</code>. Có thể kèm <code>?uid=abc</code>.
      </section>
    </div>
  );
}
