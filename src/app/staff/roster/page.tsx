// app/admin/roster/page.tsx
"use client";

import React, { useEffect, useMemo, useState, useCallback, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { db } from "@/config/firebase";
import {
  addDoc,
  collection,
  deleteDoc,
  doc as fsDoc,
  getDocs,
  query,
  updateDoc,
  where,
  Timestamp,
  writeBatch,
  orderBy,
} from "firebase/firestore";

/* =========================
 * Types
 * ========================= */
type UserLite = { id: string; fullName: string; department?: string; site?: string };
type DayOfWeek = 1 | 2 | 3 | 4 | 5 | 6 | 7; // 1=Mon..7=Sun
// CHỈ 3 CA
type TimeSlot = "Sáng" | "Chiều" | "Tối";

/** 1 dòng ca (không id) trong một nhóm */
type Entry = {
  dayOfWeek: DayOfWeek;
  timeSlot: TimeSlot;
  startTime: string; // "08:00"
  endTime: string;   // "16:00"
};

/** Document: 1 nhóm = nhiều dòng */
type ShiftPatternGroup = {
  id: string;
  department: string;
  site?: string;
  staffIds: string[];
  entries: Entry[];
};

/** Áp dụng lịch ra ngày */
type ShiftInstance = {
  id: string;
  date: string;
  timeSlot: TimeSlot;
  startAt: Timestamp;
  endAt: Timestamp;
  department: string;
  site?: string;
  staffIds: string[];
  groupId: string;   // ổn định, để xoá/cập nhật theo nhóm
  entryKey: string;  // ví dụ "2-Sáng"
};

/* =========================
 * Helpers
 * ========================= */
const DOW_LABEL: Record<number, string> = {
  1: "Thứ 2", 2: "Thứ 3", 3: "Thứ 4", 4: "Thứ 5", 5: "Thứ 6", 6: "Thứ 7", 7: "Chủ nhật",
};
const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);

// DÙNG LOCAL TIME
const dateToISO = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const isoToDate = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};
const weekday1_7 = (d: Date) => ((d.getDay() || 7) as DayOfWeek);
const toMinute = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return (h || 0) * 60 + (m || 0); };
const overlap = (aS: number, aE: number, bS: number, bE: number) => Math.max(aS, bS) < Math.min(aE, bE);

const chunk = <T,>(arr: T[], size = 450) => {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
};

// Ca qua đêm: nếu end <= start → end +1 ngày
const rangeToTimestamps = (isoDate: string, start: string, end: string) => {
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  const base = isoToDate(isoDate);
  const s = new Date(base); s.setHours(sh || 0, sm || 0, 0, 0);
  const e = new Date(base); e.setHours(eh || 0, em || 0, 0, 0);
  if (e <= s) e.setDate(e.getDate() + 1);
  return { startAt: Timestamp.fromDate(s), endAt: Timestamp.fromDate(e) };
};

// Kiểm tra chồng giờ trong cùng scope (PB+site+Thứ)
const entryHasConflict = (
  current: { department: string; site?: string } & Entry,
  others: ({ department: string; site?: string } & Entry)[]
) => {
  const sameScope = others.filter(
    (x) =>
      x.department === current.department &&
      (x.site || "") === (current.site || "") &&
      x.dayOfWeek === current.dayOfWeek
  );

  const aS = toMinute(current.startTime);
  const aE = toMinute(current.endTime);
  const aOvernight = aE <= aS;

  return sameScope.some((x) => {
    const bS = toMinute(x.startTime);
    const bE = toMinute(x.endTime);
    const bOvernight = bE <= bS;

    const norm = (s: number, e: number) => (e > s ? [[s, e]] : [[s, 1440], [0, e]]);
    const A = aOvernight ? norm(aS, aE) : [[aS, aE]];
    const B = bOvernight ? norm(bS, bE) : [[bS, bE]];

    return A.some(([s1, e1]) => B.some(([s2, e2]) => overlap(s1, e1, s2, e2)));
  });
};

// ID ổn định
const makeShiftId = (iso: string, groupId: string, dayOfWeek: DayOfWeek, slot: TimeSlot) =>
  `${iso}_${groupId}_${dayOfWeek}_${slot}`;

// ƯỚC TÍNH SỐ CA
const countDowBetween = (fromISO: string, toISO: string, dow: DayOfWeek) => {
  const from = isoToDate(fromISO), to = isoToDate(toISO);
  if (to < from) return 0;
  let c = 0;
  for (let d = new Date(from); d <= to; d.setDate(d.getDate() + 1)) {
    if (weekday1_7(d) === dow) c++;
  }
  return c;
};
const estimateInstances = (entries: Entry[], fromISO: string, toISO: string) =>
  entries.reduce((sum, e) => sum + countDowBetween(fromISO, toISO, e.dayOfWeek), 0);

/** ===== Khung giờ VN mặc định theo Ca + nút nhanh Hành chính ===== */
const VN_SHIFT_DEFAULTS: Record<TimeSlot, { start: string; end: string }> = {
  Sáng: { start: "06:00", end: "14:00" },
  Chiều: { start: "14:00", end: "22:00" },
  Tối: { start: "22:00", end: "06:00" }, // qua đêm
};
const HanhChinh = { start: "08:00", end: "17:00" };

/* =========================
 * Simple Virtual List (no deps)
 * ========================= */
type SimpleVirtualListProps<T> = {
  items: T[];
  itemHeight: number;
  height: number;
  overscan?: number;
  renderItem: (item: T, index: number) => React.ReactNode;
};

function SimpleVirtualList<T>({ items, itemHeight, height, overscan = 6, renderItem }: SimpleVirtualListProps<T>) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const startIndex = Math.max(0, Math.floor(scrollTop / itemHeight) - overscan);
  const endIndex = Math.min(items.length - 1, Math.floor((scrollTop + height) / itemHeight) + overscan);
  const offsetY = startIndex * itemHeight;
  const slice = items.slice(startIndex, endIndex + 1);

  return (
    <div
      ref={ref}
      style={{ height, overflowY: "auto" }}
      onScroll={(e) => setScrollTop((e.target as HTMLDivElement).scrollTop)}
      className="rounded-lg border border-brand bg-brand-surface"
    >
      <div style={{ height: items.length * itemHeight, position: "relative" }}>
        <div style={{ position: "absolute", top: 0, left: 0, right: 0, transform: `translateY(${offsetY}px)` }}>
          {slice.map((item, i) => {
            const idx = startIndex + i;
            return (
              <div key={idx} style={{ height: itemHeight }} className="border-b last:border-b-0">
                {renderItem(item, idx)}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* =========================
 * Page
 * ========================= */
export default function RosterAdminPage() {
  const sp = useSearchParams();
  const depFromQuery = sp.get("department")?.trim() || "";

  // Phòng ban & site
  const [departments, setDepartments] = useState<string[]>([]);
  const [selectedDepartment, setSelectedDepartment] = useState<string>("");
  const lockedDepartment = !!depFromQuery;

  const [sites, setSites] = useState<string[]>([]);
  const [siteFilter, setSiteFilter] = useState<string>("");

  // Users & Pattern Groups
  const [users, setUsers] = useState<UserLite[]>([]);
  const [groups, setGroups] = useState<ShiftPatternGroup[]>([]);
  const [searchUser, setSearchUser] = useState("");

  // Form: 1 nhóm (nhiều dòng entries)
  const [openForm, setOpenForm] = useState(false);
  const [editing, setEditing] = useState<ShiftPatternGroup | null>(null);
  const [form, setForm] = useState<{ department: string; site?: string; staffIds: string[] }>({
    department: "",
    site: "",
    staffIds: [],
  });

  // DÒNG MẶC ĐỊNH: Sáng 06–14
  const [entries, setEntries] = useState<Entry[]>([
    { dayOfWeek: 1, timeSlot: "Sáng", startTime: VN_SHIFT_DEFAULTS.Sáng.start, endTime: VN_SHIFT_DEFAULTS.Sáng.end },
  ]);

  // Khoảng ngày áp dụng
  const [applyFrom, setApplyFrom] = useState<string>(() => dateToISO(new Date()));
  const [applyTo, setApplyTo] = useState<string>(() => { const d = new Date(); d.setDate(d.getDate() + 7); return dateToISO(d); });
  const [busyApply, setBusyApply] = useState(false);

  // Lock body scroll when modal open
  useEffect(() => {
    if (!openForm) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [openForm]);

  /* ===== Loaders ===== */
  const loadDepartments = useCallback(async () => {
    const snap = await getDocs(collection(db, "users"));
    const setDep = new Set<string>();
    snap.docs.forEach((d) => { const u = d.data() as any; if (u?.department) setDep.add(String(u.department)); });
    const list = Array.from(setDep).sort((a, b) => a.localeCompare(b));
    setDepartments(list);
    setSelectedDepartment((prev) => prev || depFromQuery || list[0] || "");
  }, [depFromQuery]);

  const loadUsers = useCallback(async (dep: string) => {
    if (!dep) { setUsers([]); return; }
    const qUsers = query(collection(db, "users"), where("department", "==", dep));
    const snap = await getDocs(qUsers);
    const list: UserLite[] = snap.docs
      .map((d) => { const x = d.data() as any; return { id: d.id, fullName: x.fullName || "", department: x.department || "", site: x.site || "" }; })
      .filter((u) => u.fullName);
    list.sort((a, b) => a.fullName.localeCompare(b.fullName));
    setUsers(list);
  }, []);

  /** Đọc collection shiftPatterns: hỗ trợ doc cũ (entries có thể chứa "Đêm" → map sang "Tối") */
  const normalizeEntry = (en: any): Entry => {
    let slot: TimeSlot =
      en.timeSlot === "Đêm" ? "Tối" :
      (["Sáng", "Chiều", "Tối"] as const).includes(en.timeSlot) ? en.timeSlot : "Sáng";

    // nếu người dùng giữ slot nhưng giờ rỗng → set theo mặc định VN
    const def = VN_SHIFT_DEFAULTS[slot];
    const startTime = en.startTime || def.start;
    const endTime = en.endTime || def.end;
    return {
      dayOfWeek: Number(en.dayOfWeek) as DayOfWeek,
      timeSlot: slot,
      startTime,
      endTime,
    };
  };

  const loadGroups = useCallback(async (dep: string) => {
    if (!dep) { setGroups([]); setSites([]); return; }
    const qPat = query(collection(db, "shiftPatterns"), where("department", "==", dep));
    const snap = await getDocs(qPat);

    const list: ShiftPatternGroup[] = snap.docs.map((d) => {
      const raw: any = d.data();
      const entries: Entry[] = Array.isArray(raw?.entries)
        ? raw.entries.map(normalizeEntry)
        : [normalizeEntry({
            dayOfWeek: raw.dayOfWeek,
            timeSlot: raw.timeSlot,
            startTime: raw.startTime,
            endTime: raw.endTime,
          })];

      return {
        id: d.id,
        department: raw.department,
        site: raw.site || "",
        staffIds: raw.staffIds || [],
        entries,
      };
    });

    // sort: theo site, rồi theo Thứ/giờ của entry đầu tiên
    list.sort((a, b) => {
      const s = (a.site || "").localeCompare(b.site || "");
      if (s !== 0) return s;
      const a0 = a.entries[0], b0 = b.entries[0];
      return (a0?.dayOfWeek || 0) - (b0?.dayOfWeek || 0) || (a0?.startTime || "").localeCompare(b0?.startTime || "");
    });

    setGroups(list);

    // build site list
    const setSite = new Set<string>();
    list.forEach((g) => g.site && setSite.add(g.site));
    users.forEach((u) => u.site && setSite.add(u.site));
    setSites(Array.from(setSite).sort((a, b) => a.localeCompare(b)));
  }, [users]);

  useEffect(() => { loadDepartments(); }, [loadDepartments]);
  useEffect(() => { if (selectedDepartment) loadUsers(selectedDepartment); }, [selectedDepartment, loadUsers]);
  useEffect(() => { if (selectedDepartment) loadGroups(selectedDepartment); }, [selectedDepartment, loadGroups]);

  /* ===== Derived ===== */
  const usersFiltered = useMemo(() => {
    let arr = users;
    if (siteFilter) arr = arr.filter((u) => (u.site || "") === siteFilter);
    if (!searchUser) return arr;
    const q = searchUser.toLowerCase();
    return arr.filter((u) => u.fullName.toLowerCase().includes(q));
  }, [users, searchUser, siteFilter]);

  const groupsFiltered = useMemo(() => {
    let arr = groups.filter((g) => g.department === selectedDepartment);
    if (siteFilter) arr = arr.filter((g) => (g.site || "") === siteFilter);
    return arr;
  }, [groups, selectedDepartment, siteFilter]);

  const selectedDates = useMemo(() => {
    if (!applyFrom || !applyTo) return [] as string[];
    const start = isoToDate(applyFrom), end = isoToDate(applyTo);
    if (end < start) return [];
    const res: string[] = [];
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) res.push(dateToISO(new Date(d)));
    return res;
  }, [applyFrom, applyTo]);

  // Cho danh sách nhân viên
  const selectedSet = useMemo(() => new Set(form.staffIds), [form.staffIds]);
  const toggleStaff = useCallback((id: string) => {
    setForm((f) => {
      const s = new Set(f.staffIds);
      s.has(id) ? s.delete(id) : s.add(id);
      return { ...f, staffIds: Array.from(s) };
    });
  }, []);

  /* ===== Entry Helpers ===== */
  const addEntry = () => setEntries((e) => [
    ...e,
    { dayOfWeek: 1, timeSlot: "Sáng", startTime: VN_SHIFT_DEFAULTS.Sáng.start, endTime: VN_SHIFT_DEFAULTS.Sáng.end },
  ]);

  const removeEntry = (idx: number) => setEntries((e) => e.filter((_, i) => i !== idx));

  const cloneEntry = (idx: number) => setEntries((e) => { const it = e[idx]; return [...e.slice(0, idx + 1), { ...it }, ...e.slice(idx + 1)]; });

  // Khi đổi Ca → tự set giờ theo khung VN
  const setSlotAndDefaults = (idx: number, slot: TimeSlot) => {
    const def = VN_SHIFT_DEFAULTS[slot];
    setEntries((e) =>
      e.map((row, i) =>
        i === idx ? { ...row, timeSlot: slot, startTime: def.start, endTime: def.end } : row
      )
    );
  };

  // Nút nhanh: Hành chính 08–17
  const setHanhChinh = (idx: number) => {
    setEntries((e) => e.map((row, i) => (i === idx ? { ...row, startTime: HanhChinh.start, endTime: HanhChinh.end } : row)));
  };

  const updateEntryTime = (idx: number, key: "startTime" | "endTime", value: string) =>
    setEntries((e) => e.map((row, i) => (i === idx ? { ...row, [key]: value } : row)));

  const updateEntryDay = (idx: number, value: DayOfWeek) =>
    setEntries((e) => e.map((row, i) => (i === idx ? { ...row, dayOfWeek: value } : row)));

  // Expand tất cả entries của các nhóm khác để check conflict
  const expandOtherEntries = (exceptId?: string) => {
    const out: ({ department: string; site?: string } & Entry)[] = [];
    groups.forEach((g) => {
      if (exceptId && g.id === exceptId) return;
      (g.entries || []).forEach((en) => out.push({ department: g.department, site: g.site || "", ...en }));
    });
    return out;
  };

  const validateConflicts = (currents: ({ department: string; site?: string } & Entry)[], exceptId?: string) => {
    const others = expandOtherEntries(exceptId);
    // cũng cần check giữa chính currents với nhau
    const selfOthers: typeof others = [];
    for (const c of currents) {
      if (entryHasConflict(c, others.concat(selfOthers))) return { ok: false, conflict: c };
      selfOthers.push(c);
    }
    return { ok: true as const };
  };

  /* ===== Handlers ===== */
  const openNew = () => {
    if (!selectedDepartment) { alert("Hãy chọn phòng ban trước."); return; }
    setEditing(null);
    setForm({ department: selectedDepartment, site: siteFilter || "", staffIds: [] });
    setEntries([{ dayOfWeek: 1, timeSlot: "Sáng", startTime: VN_SHIFT_DEFAULTS.Sáng.start, endTime: VN_SHIFT_DEFAULTS.Sáng.end }]);
    setApplyFrom(dateToISO(new Date()));
    const d = new Date(); d.setDate(d.getDate() + 7); setApplyTo(dateToISO(d));
    setOpenForm(true);
  };

  const openEdit = (g: ShiftPatternGroup) => {
    setEditing(g);
    setForm({ department: g.department, site: g.site || "", staffIds: g.staffIds || [] });
    setEntries(g.entries?.length ? g.entries.map(normalizeEntry) : [{ dayOfWeek: 1, timeSlot: "Sáng", startTime: VN_SHIFT_DEFAULTS.Sáng.start, endTime: VN_SHIFT_DEFAULTS.Sáng.end }]);
    setApplyFrom(dateToISO(new Date()));
    const d = new Date(); d.setDate(d.getDate() + 7); setApplyTo(dateToISO(d));
    setOpenForm(true);
  };

  const cloneGroup = (g: ShiftPatternGroup) => {
    setEditing(null);
    setForm({ department: g.department, site: g.site || "", staffIds: g.staffIds || [] });
    setEntries(g.entries?.map((x) => normalizeEntry({ ...x })) || []);
    setOpenForm(true);
  };

  const savePatternOnly = async () => {
    if (!form.department) return alert("Thiếu phòng ban.");
    if (entries.length === 0) return alert("Thêm ít nhất 1 dòng ca.");
    if (entries.some((e) => !e.startTime || !e.endTime)) return alert("Thiếu giờ bắt đầu/kết thúc.");

    const currents = entries.map((en) => ({ ...en, department: form.department, site: form.site || "" }));
    const valid = validateConflicts(currents, editing?.id);
    if (!valid.ok) {
      const c = (valid as any).conflict as ({ department: string; site?: string } & Entry);
      return alert(`Bị chồng giờ: ${DOW_LABEL[c.dayOfWeek]} • ${c.timeSlot} ${c.startTime}-${c.endTime}`);
    }

    try {
      if (editing) {
        await updateDoc(fsDoc(db, "shiftPatterns", editing.id), {
          department: form.department,
          site: form.site || "",
          staffIds: form.staffIds,
          entries,
        });
      } else {
        await addDoc(collection(db, "shiftPatterns"), {
          department: form.department,
          site: form.site || "",
          staffIds: form.staffIds,
          entries,
        });
      }
      await loadGroups(selectedDepartment);
      setOpenForm(false);
      setEditing(null);
    } catch (e: any) {
      console.error(e); alert(e.message || "Lỗi lưu mẫu.");
    }
  };

  // ===== Upsert shiftInstances với cleanup; ID ổn định theo date+groupId+dayOfWeek+slot =====
  const saveAndApply = async () => {
    if (!form.department) return alert("Thiếu phòng ban.");
    if (entries.length === 0) return alert("Thêm ít nhất 1 dòng ca.");
    if (form.staffIds.length === 0) return alert("Chọn ít nhất 1 nhân viên.");
    if (entries.some((e) => !e.startTime || !e.endTime)) return alert("Thiếu giờ bắt đầu/kết thúc.");
    if (selectedDates.length === 0) return alert("Khoảng ngày áp dụng chưa hợp lệ.");

    const currents = entries.map((en) => ({ ...en, department: form.department, site: form.site || "" }));
    const valid = validateConflicts(currents, editing?.id);
    if (!valid.ok) {
      const c = (valid as any).conflict as ({ department: string; site?: string } & Entry);
      return alert(`Bị chồng giờ: ${DOW_LABEL[c.dayOfWeek]} • ${c.timeSlot} ${c.startTime}-${c.endTime}`);
    }

    setBusyApply(true);
    try {
      // 1) Lưu/ cập nhật pattern group
      let groupId = editing?.id as string | undefined;
      const payload = {
        department: form.department,
        site: form.site || "",
        staffIds: form.staffIds,
        entries,
      };
      if (groupId) {
        await updateDoc(fsDoc(db, "shiftPatterns", groupId), payload);
      } else {
        const newRef = await addDoc(collection(db, "shiftPatterns"), payload);
        groupId = newRef.id;
      }
      await loadGroups(selectedDepartment);

      // 2) Dựng danh sách mục tiêu
      const docs: { id: string; data: Omit<ShiftInstance, "id"> }[] = [];
      for (const en of entries) {
        for (const iso of selectedDates) {
          const dow = weekday1_7(isoToDate(iso));
          if (dow !== en.dayOfWeek) continue;
          const id = makeShiftId(iso, groupId!, en.dayOfWeek, en.timeSlot);
          const { startAt, endAt } = rangeToTimestamps(iso, en.startTime, en.endTime);

          docs.push({
            id,
            data: {
              date: iso,
              timeSlot: en.timeSlot,
              startAt,
              endAt,
              department: form.department,
              site: form.site || "",
              staffIds: form.staffIds,
              groupId: groupId!,
              entryKey: `${en.dayOfWeek}-${en.timeSlot}`,
            },
          });
        }
      }

      // 3) Lấy các instance hiện có của nhóm trong khoảng ngày để xoá những cái không còn
      const base = collection(db, "shiftInstances");
      const startISO = applyFrom;
      const endISO = applyTo;
      let existSnap;
      try {
        existSnap = await getDocs(
          query(
            base,
            where("groupId", "==", groupId),
            where("date", ">=", startISO),
            where("date", "<=", endISO),
            orderBy("date", "asc")
          )
        );
      } catch {
        // Fallback thiếu index
        try {
          existSnap = await getDocs(query(base, where("groupId", "==", groupId)));
        } catch {
          existSnap = await getDocs(
            query(
              base,
              where("date", ">=", startISO),
              where("date", "<=", endISO),
              orderBy("date", "asc")
            )
          );
        }
      }

      const existing = existSnap.docs.filter((d) => (d.data() as any).groupId === groupId);
      const existingIds = new Set(existing.map((d) => d.id));
      const targetIds = new Set(docs.map((d) => d.id));
      const toDelete = [...existingIds].filter((id) => !targetIds.has(id));

      // 4) Xoá những instance cũ không còn
      for (const bunch of chunk(toDelete, 450)) {
        const batch = writeBatch(db);
        bunch.forEach((id) => batch.delete(fsDoc(db, "shiftInstances", id)));
        await batch.commit();
      }

      // 5) Upsert các instance mục tiêu
      for (const bunch of chunk(docs, 450)) {
        const batch = writeBatch(db);
        bunch.forEach(({ id, data }) => batch.set(fsDoc(db, "shiftInstances", id), data, { merge: true }));
        await batch.commit();
      }

      alert(`Đã lưu nhóm & áp dụng ${docs.length} ca (đồng bộ/ghi đè ca cũ).`);
      setOpenForm(false);
      setEditing(null);
    } catch (e: any) {
      console.error(e);
      alert(e.message || "Lỗi áp dụng lịch.");
    } finally {
      setBusyApply(false);
    }
  };

  const removeGroup = async (g: ShiftPatternGroup) => {
    if (!confirm(`Xóa nhóm ca ở ${g.site ? `site ${g.site}` : "site chung"}?`)) return;
    await deleteDoc(fsDoc(db, "shiftPatterns", g.id));
    await loadGroups(selectedDepartment);
  };

  /* =========================
   * Render
   * ========================= */
  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6 bg-brand-surface min-h-screen">
      {/* Header */}
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Quản lý phân ca</h1>
          <p className="text-sm text-brand-muted">
            Mỗi <b>nhóm</b> gồm: Phòng ban / Site / Nhân viên (chips) / <b>nhiều dòng ca</b> bên trong.
          </p>
        </div>
        <button
          onClick={openNew}
          className="px-4 py-2 rounded-lg shadow-md hover:shadow-lg transition-all"
          style={{ backgroundColor: "var(--brand-action)", color: "var(--brand-action-foreground)" }}
        >
          + Thêm nhóm ca
        </button>
      </header>

      {/* Bộ lọc */}
      <section className="bg-brand-surface border border-brand rounded-lg p-4 space-y-3">
        <div className="flex items-center gap-3 flex-wrap">
          <label className="text-sm text-brand-muted">Phòng ban:</label>
          {lockedDepartment ? (
            <span className="px-3 py-2 rounded-md bg-brand-surface text-sm border border-brand">{depFromQuery}</span>
          ) : (
            <select
              value={selectedDepartment}
              onChange={(e) => { setSelectedDepartment(e.target.value); setSiteFilter(""); }}
              className="px-3 py-2 border border-brand rounded-md min-w-[220px] bg-brand-surface text-brand-ink"
            >
              <option value="">-- Chọn phòng ban --</option>
              {departments.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          )}

          <label className="text-sm text-brand-muted ml-4">Site:</label>
          <select
            value={siteFilter}
            onChange={(e) => setSiteFilter(e.target.value)}
            className="px-3 py-2 border border-brand rounded-md min-w-[180px] bg-brand-surface text-brand-ink"
            disabled={!selectedDepartment}
          >
            <option value="">Tất cả</option>
            {sites.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>

          <span className="text-xs text-brand-muted">
            {lockedDepartment ? "Đang khóa theo quyền/đường dẫn." : "Bạn có thể đổi phòng ban để xem/xếp ca."}
          </span>
        </div>
      </section>

      {/* Danh sách nhóm */}
      <section className="bg-brand-surface border border-brand rounded-lg p-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-semibold">
              Nhóm ca ({selectedDepartment || "—"}) {siteFilter ? `• Site: ${siteFilter}` : ""}
            </h2>
            <button
              onClick={openNew}
              className="px-4 py-2 rounded-lg shadow-md hover:shadow-lg transition-all"
              style={{ backgroundColor: "var(--brand-action)", color: "var(--brand-action-foreground)" }}
            >
              + Thêm nhóm ca
            </button>
          </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {groupsFiltered.map((g) => (
            <div key={g.id} className="border border-brand rounded-lg p-4 hover:shadow-md bg-brand-surface transition-shadow">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm text-brand-muted">
                    PB: {g.department} {g.site ? `• Khu: ${g.site}` : ""}
                  </div>

                  {/* Chips nhân viên */}
                  <div className="mt-2">
                    <div className="text-xs text-brand-muted mb-1">Nhân viên:</div>
                    <div className="flex flex-wrap gap-2">
                      {(g.staffIds || []).map((id) => {
                        const u = users.find((x) => x.id === id);
                        return (
                          <span key={id} className="px-2 py-0.5 rounded-full bg-brand-surface border border-brand text-xs">
                            {u?.fullName || id}
                          </span>
                        );
                      })}
                      {(!g.staffIds || g.staffIds.length === 0) && (
                        <span className="text-xs text-brand-muted">Chưa có</span>
                      )}
                    </div>
                  </div>

                  {/* Bảng dòng ca */}
                  <div className="mt-3 rounded-md border border-brand overflow-hidden">
                    <div className="grid grid-cols-12 bg-brand-surface text-xs font-medium text-brand-muted border-b border-brand">
                      <div className="col-span-4 p-2">Thứ</div>
                      <div className="col-span-3 p-2">Ca</div>
                      <div className="col-span-2 p-2">Bắt đầu</div>
                      <div className="col-span-3 p-2">Kết thúc</div>
                    </div>
                    {g.entries
                      .slice()
                      .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime))
                      .map((en, i) => (
                        <div key={i} className="grid grid-cols-12 items-center border-b last:border-b-0 text-sm">
                          <div className="col-span-4 p-2">{DOW_LABEL[en.dayOfWeek]}</div>
                          <div className="col-span-3 p-2">{en.timeSlot}</div>
                          <div className="col-span-2 p-2">{en.startTime}</div>
                          <div className="col-span-3 p-2">{en.endTime}</div>
                        </div>
                      ))}
                  </div>
                </div>

                <div className="shrink-0 flex flex-col gap-2">
                  <button
                    onClick={() => openEdit(g)}
                    className="px-3 py-1.5 rounded-md border border-brand hover:shadow-sm transition-all"
                    style={{ backgroundColor: "var(--brand-action)", color: "var(--brand-action-foreground)" }}
                  >
                    Sửa
                  </button>
                  <button
                    onClick={() => cloneGroup(g)}
                    className="px-3 py-1.5 rounded-md border border-brand hover:shadow-sm transition-all"
                    style={{ backgroundColor: "var(--brand-action)", color: "var(--brand-action-foreground)" }}
                    title="Nhân bản nhóm"
                  >
                    Nhân bản
                  </button>
                  <button
                    onClick={() => removeGroup(g)}
                    className="px-3 py-1.5 rounded-md border border-brand hover:shadow-sm transition-all"
                    style={{ backgroundColor: "var(--brand-action)", color: "var(--brand-action-foreground)" }}
                  >
                    Xóa
                  </button>
                </div>
              </div>
            </div>
          ))}
          {groupsFiltered.length === 0 && <p className="text-brand-muted">Chưa có nhóm ca cho bộ lọc hiện tại.</p>}
        </div>
      </section>

      {/* Modal: Thêm/Sửa NHÓM ca */}
      {openForm && (
        <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" onKeyDown={(e) => { if (e.key === "Escape") setOpenForm(false); }}>
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpenForm(false)} />
          <div className="relative h-full w-full p-4 grid place-items-center">
            <div className="bg-brand-surface w-full max-w-5xl rounded-xl shadow-xl max-h-[90vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
              {/* Header */}
              <div className="px-6 py-4 border-b border-brand sticky top-0 bg-brand-surface z-10 flex items-center justify-between">
                <h3 className="text-lg font-semibold">{editing ? "Sửa nhóm ca" : "Thêm nhóm ca"}</h3>
                <button onClick={() => setOpenForm(false)} className="text-brand-muted hover:text-brand-ink">✕</button>
              </div>

              {/* Body */}
              <div className="px-6 py-4 overflow-y-auto">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <div className="md:col-span-2">
                    <label className="text-sm text-gray-600">Phòng ban</label>
                    <input value={form.department} readOnly className="px-3 py-2 border rounded-md w-full bg-gray-50" />
                  </div>

                  <div className="md:col-span-2">
                    <label className="text-sm text-gray-600">Khu vực (site)</label>
                    <input
                      value={form.site}
                      onChange={(e) => setForm((f) => ({ ...f, site: e.target.value }))}
                      placeholder="Block A / Bãi xe / Sảnh..."
                      className="px-3 py-2 border rounded-md w-full"
                    />
                  </div>

                  {/* Khoảng ngày áp dụng */}
                  <div className="md:col-span-4 border-t pt-4">
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                      <div>
                        <label className="text-sm text-gray-600">Từ ngày</label>
                        <input type="date" value={applyFrom} onChange={(e) => setApplyFrom(e.target.value)} className="px-3 py-2 border rounded-md w-full" />
                      </div>
                      <div>
                        <label className="text-sm text-gray-600">Đến ngày</label>
                        <input type="date" value={applyTo} onChange={(e) => setApplyTo(e.target.value)} className="px-3 py-2 border rounded-md w-full" />
                      </div>
                      <div className="md:col-span-2 flex items-end">
                        <span className="text-xs text-gray-500">
                          Khoảng ngày dùng cho <b>Lưu & Áp dụng lịch</b>.
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Bảng nhiều dòng: Thứ / Ca / Bắt đầu / Kết thúc */}
                  <div className="md:col-span-4 mt-4">
                    <div className="flex items-center justify-between mb-2">
                      <label className="text-sm font-medium text-gray-700">Cấu hình ca (nhiều dòng)</label>
                      <button onClick={addEntry} className="px-3 py-1.5 border rounded-md hover:bg-gray-50 text-sm">+ Thêm dòng</button>
                    </div>

                    <div className="rounded-lg border overflow-hidden">
                      <div className="grid grid-cols-12 bg-gray-50 text-xs font-medium text-gray-600 border-b">
                        <div className="col-span-3 p-2">Thứ</div>
                        <div className="col-span-3 p-2">Ca</div>
                        <div className="col-span-2 p-2">Bắt đầu</div>
                        <div className="col-span-2 p-2">Kết thúc</div>
                        <div className="col-span-2 p-2 text-right">Thao tác</div>
                      </div>

                      {entries.map((en, idx) => (
                        <div key={idx} className="grid grid-cols-12 items-center border-b last:border-b-0">
                          <div className="col-span-3 p-2">
                            <select
                              value={en.dayOfWeek}
                              onChange={(e) => updateEntryDay(idx, Number(e.target.value) as DayOfWeek)}
                              className="px-3 py-2 border rounded-md w-full"
                            >
                              {[1,2,3,4,5,6,7].map((d) => <option key={d} value={d}>{DOW_LABEL[d]}</option>)}
                            </select>
                          </div>
                          <div className="col-span-3 p-2">
                            <select
                              value={en.timeSlot}
                              onChange={(e) => setSlotAndDefaults(idx, e.target.value as TimeSlot)}
                              className="px-3 py-2 border rounded-md w-full"
                            >
                              {(["Sáng","Chiều","Tối"] as TimeSlot[]).map((s) => <option key={s} value={s}>{s}</option>)}
                            </select>
                            <div className="mt-1">
                              <button
                                type="button"
                                onClick={() => setHanhChinh(idx)}
                                className="text-[11px] px-2 py-0.5 border rounded hover:bg-gray-50"
                                title="Đặt nhanh giờ Hành chính 08:00–17:00"
                              >
                                HC 08–17
                              </button>
                            </div>
                          </div>
                          <div className="col-span-2 p-2">
                            <input
                              type="time"
                              value={en.startTime}
                              onChange={(e) => updateEntryTime(idx, "startTime", e.target.value)}
                              className="px-3 py-2 border rounded-md w-full"
                            />
                          </div>
                          <div className="col-span-2 p-2">
                            <input
                              type="time"
                              value={en.endTime}
                              onChange={(e) => updateEntryTime(idx, "endTime", e.target.value)}
                              className="px-3 py-2 border rounded-md w-full"
                            />
                          </div>
                          <div className="col-span-2 p-2 flex justify-end gap-2">
                            <button onClick={() => cloneEntry(idx)} className="px-2 py-1 border rounded hover:bg-gray-50 text-xs">Nhân bản</button>
                            <button onClick={() => removeEntry(idx)} className="px-2 py-1 border rounded hover:bg-red-50 text-xs text-red-600">Xóa</button>
                          </div>
                        </div>
                      ))}
                      {entries.length === 0 && <div className="p-3 text-sm text-gray-500">Chưa có dòng nào. Nhấn “Thêm dòng”.</div>}
                    </div>

                    <div className="text-xs text-gray-500 mt-2">
                      Khi đổi <b>Ca</b> sẽ tự đặt giờ theo khung VN: Sáng 06–14, Chiều 14–22, Tối 22–06. Có thể bấm <b>HC 08–17</b> để đặt giờ hành chính.
                    </div>
                  </div>

                  {/* Nhân viên trong nhóm — Virtual list */}
                  <div className="md:col-span-4 mt-4">
                    <div className="flex items-center justify-between mb-2">
                      <label className="text-sm font-medium text-gray-700">Nhân viên trong nhóm</label>
                      <div className="flex items-center gap-2">
                        <input placeholder="Tìm nhân viên..." value={searchUser} onChange={(e) => setSearchUser(e.target.value)} className="px-3 py-2 border rounded-md w-56" />
                        <button onClick={() => setForm((f) => ({ ...f, staffIds: usersFiltered.map((u) => u.id) }))} className="px-3 py-1.5 border rounded-md hover:bg-gray-50 text-sm">Chọn tất cả</button>
                        <button onClick={() => setForm((f) => ({ ...f, staffIds: [] }))} className="px-3 py-1.5 border rounded-md hover:bg-gray-50 text-sm">Bỏ chọn</button>
                      </div>
                    </div>

                    <SimpleVirtualList
                      items={usersFiltered}
                      itemHeight={56}
                      height={320}
                      overscan={8}
                      renderItem={(u) => {
                        const selected = selectedSet.has(u.id);
                        return (
                          <div
                            className={`flex items-center justify-between gap-3 px-3 py-2 cursor-pointer ${selected ? "bg-blue-50/60" : "hover:bg-gray-50"}`}
                            onClick={() => toggleStaff(u.id)}
                            role="button"
                            aria-pressed={selected}
                            title={u.fullName}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-8 h-8 rounded-full bg-gray-200 flex items-center justify-center text-xs font-semibold text-gray-600 shrink-0">
                                {u.fullName?.[0]?.toUpperCase() || "?"}
                              </div>
                              <div className="min-w-0">
                                <div className="text-sm font-medium truncate">{u.fullName}</div>
                                <div className="text-xs text-gray-500 truncate">
                                  {u.department || "—"} {u.site ? `• ${u.site}` : ""}
                                </div>
                              </div>
                            </div>
                            <input type="checkbox" readOnly checked={selected} className="w-4 h-4 shrink-0" />
                          </div>
                        );
                      }}
                    />
                    {usersFiltered.length === 0 && (
                      <div className="px-3 py-3 text-sm text-gray-500 border rounded-lg mt-2">Không tìm thấy nhân viên.</div>
                    )}
                  </div>
                </div>
              </div>

              {/* Footer */}
            <div className="px-6 py-4 border-t border-brand sticky bottom-0 bg-brand-surface z-10 flex flex-wrap items-center justify-end gap-2">
                <div className="mr-auto text-xs text-gray-500">
                  Dự kiến tạo/cập nhật: <b>{estimateInstances(entries, applyFrom, applyTo)}</b> ca.
                </div>
                <button onClick={() => setOpenForm(false)} className="px-4 py-2 rounded-md border">Hủy</button>
                <button onClick={savePatternOnly} className="px-4 py-2 rounded-md border hover:bg-gray-50">Lưu mẫu</button>
                <button onClick={saveAndApply} disabled={busyApply} className="px-4 py-2 rounded-md bg-green-600 text-white hover:bg-green-700 disabled:opacity-50">
                  {busyApply ? "Đang áp dụng..." : "Lưu & Áp dụng lịch"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
