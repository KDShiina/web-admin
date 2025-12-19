"use client";

import React, { useEffect, useMemo, useState, useCallback } from "react";
import { getAuth } from "firebase/auth";
import {
  collection,
  query,
  where,
  getDocs,
  onSnapshot,
  orderBy,
  runTransaction,
  doc as fsDoc,
  updateDoc,
  addDoc,
  Timestamp,
} from "firebase/firestore";
import { db } from "@/config/firebase";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

import {
  Calendar as CalendarIcon,
  Clock,
  AlertTriangle,
  ShieldCheck,
  ListChecks,
  CheckCircle2,
  PlayCircle,
  Siren,
  Users,
  Plus,
} from "lucide-react";

/* =========================
 * Types
 * ========================= */
type ShiftInstance = {
  id: string;
  date: string; // "YYYY-MM-DD"
  timeSlot?: string; // "Sáng|Chiều|Tối|Đêm"
  department?: string;
  site?: string;
  startAt?: any; // Timestamp
  endAt?: any;   // Timestamp
  staffIds?: string[];
};

type Task = {
  id: string;
  shiftId: string;
  date: string; // "YYYY-MM-DD"
  title: string;
  description?: string;
  priority?: number; // 1..3
  kind: "fixed" | "emergency";
  assignedStaffIds: string[];
  completedStaffIds: string[];
  status: "todo" | "doing" | "done" | "blocked";
  createdAt?: any; // Timestamp/Date
  claimedBy?: string;
  claimedAt?: any;
  dueAt?: any; // Timestamp/Date
};

type StaffLite = { id: string; fullName: string };

type ViewFilter = "all" | "mine" | "unassigned" | "todo" | "doing" | "done" | "overdue";

/* =========================
 * Helpers
 * ========================= */
const todayStr = () => new Date().toISOString().slice(0, 10);
const chunk = <T,>(arr: T[], size = 10) => {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
};
const isOverdue = (t: Task) => {
  if (!t.dueAt || t.status === "done") return false;
  const d =
    (t.dueAt as any).seconds != null
      ? new Date((t.dueAt as any).seconds * 1000)
      : new Date(t.dueAt as any);
  return Date.now() > d.getTime();
};
const formatTime = (ts?: any) => {
  if (!ts) return "";
  const d = ts.seconds ? new Date(ts.seconds * 1000) : new Date(ts);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};

/* =========================
 * Page
 * ========================= */
export default function StaffTasksPage() {
  const auth = getAuth();
  const uid = auth.currentUser?.uid || null;

  // Ngày & ca đang xem
  const [selectedDate, setSelectedDate] = useState<string>(todayStr());
  const [shifts, setShifts] = useState<ShiftInstance[]>([]);
  const [selectedShiftId, setSelectedShiftId] = useState<string>("all");

  // Nhiệm vụ realtime theo ca
  const [tasks, setTasks] = useState<Task[]>([]);
  const [tabKind, setTabKind] = useState<"all" | "fixed" | "emergency">("all");
  const [viewFilter, setViewFilter] = useState<ViewFilter>("all");

  // Dialog tạo khẩn cấp + chọn nhân viên theo ca
  const [openAdd, setOpenAdd] = useState(false);
  const [newEmergency, setNewEmergency] = useState({
    title: "",
    description: "",
    shiftId: "",
    dueMinutes: 15,
    priority: 3 as 1 | 2 | 3,
    assignedStaffIds: [] as string[],
  });
  const [staffInShift, setStaffInShift] = useState<StaffLite[]>([]);
  const [loadingStaff, setLoadingStaff] = useState(false);

  /* ===== Load ca theo ngày của user ===== */
  const loadShifts = useCallback(async () => {
    if (!uid) return;
    const qShifts = query(
      collection(db, "shiftInstances"),
      where("date", "==", selectedDate),
      where("staffIds", "array-contains", uid)
    );
    const snap = await getDocs(qShifts);
    const data: ShiftInstance[] = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as any),
    }));
    setShifts(data);
    // nếu ca đang chọn không còn trong ngày này → quay về "all"
    setSelectedShiftId((prev) =>
      prev === "all" || data.some((s) => s.id === prev) ? prev : "all"
    );
  }, [uid, selectedDate]);

  useEffect(() => {
    loadShifts();
  }, [loadShifts]);

  /* ===== Subscribe tasks theo shiftIds (realtime) ===== */
  useEffect(() => {
    let unsubs: Array<() => void> = [];
    const ids = selectedShiftId === "all" ? shifts.map((s) => s.id) : [selectedShiftId];

    if (ids.length === 0) {
      setTasks([]);
      return;
    }

    const col = collection(db, "tasks");
    const batches = chunk(ids, 10);

    batches.forEach((idChunk) => {
      const qTasks = query(col, where("shiftId", "in", idChunk), orderBy("priority", "desc"));
      const unsub = onSnapshot(qTasks, (snap) => {
        setTasks((prev) => {
          // loại task thuộc các shift trong chunk rồi nạp lại
          const remain = prev.filter((t) => !idChunk.includes(t.shiftId));
          const next = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as Task[];
          return [...remain, ...next].sort((a, b) => (b.priority || 0) - (a.priority || 0));
        });
      });
      unsubs.push(unsub);
    });

    return () => unsubs.forEach((u) => u());
  }, [shifts, selectedShiftId]);

  /* ===== Khi chọn ca trong Dialog → load staff của ca đó ===== */
  useEffect(() => {
    const sid = newEmergency.shiftId;
    if (!sid) {
      setStaffInShift([]);
      return;
    }
    const shift = shifts.find((s) => s.id === sid);
    const ids = shift?.staffIds || [];
    if (ids.length === 0) {
      setStaffInShift([]);
      return;
    }
    const load = async () => {
      setLoadingStaff(true);
      try {
        const chunks = chunk(ids, 10);
        const out: StaffLite[] = [];
        for (const c of chunks) {
          const qUsers = query(
            collection(db, "users"),
            where("__name__", "in", c)
          );
          const snap = await getDocs(qUsers);
          out.push(
            ...snap.docs.map((d) => ({
              id: d.id,
              fullName: ((d.data() as any).fullName || "").toString(),
            }))
          );
        }
        // sắp xếp alpha cho dễ nhìn
        out.sort((a, b) => a.fullName.localeCompare(b.fullName));
        setStaffInShift(out);
      } finally {
        setLoadingStaff(false);
      }
    };
    load();
  }, [newEmergency.shiftId, shifts]);

  /* ===== Derived ===== */
  const myId = uid;
  const filteredByKind = useMemo(
    () => (tabKind === "all" ? tasks : tasks.filter((t) => t.kind === tabKind)),
    [tasks, tabKind]
  );

  const filtered = useMemo(() => {
    return filteredByKind.filter((t) => {
      if (viewFilter === "all") return true;
      if (viewFilter === "mine") return !!myId && (t.assignedStaffIds || []).includes(myId);
      if (viewFilter === "unassigned") return (t.assignedStaffIds || []).length === 0;
      if (viewFilter === "todo") return t.status === "todo";
      if (viewFilter === "doing") return t.status === "doing";
      if (viewFilter === "done") return t.status === "done";
      if (viewFilter === "overdue") return isOverdue(t);
      return true;
    });
  }, [filteredByKind, viewFilter, myId]);

  const stats = useMemo(() => {
    const total = tasks.length;
    const fixed = tasks.filter((t) => t.kind === "fixed").length;
    const emergency = tasks.filter((t) => t.kind === "emergency").length;
    const mine = myId ? tasks.filter((t) => t.assignedStaffIds?.includes(myId)).length : 0;
    const overdue = tasks.filter((t) => isOverdue(t)).length;
    return { total, fixed, emergency, mine, overdue };
  }, [tasks, myId]);

  /* ===== Actions ===== */
  const claimTask = async (taskId: string) => {
    if (!myId) return alert("Bạn chưa đăng nhập");
    const ref = fsDoc(db, "tasks", taskId);
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) throw new Error("Task không tồn tại");
        const t = snap.data() as Task;
        if (t.kind !== "emergency") throw new Error("Chỉ claim nhiệm vụ khẩn cấp");
        if (t.claimedBy) throw new Error("Nhiệm vụ đã có người nhận");

        const assigned = new Set([...(t.assignedStaffIds || []), myId]);
        tx.update(ref, {
          claimedBy: myId,
          claimedAt: Timestamp.now(),
          assignedStaffIds: Array.from(assigned),
          status: "doing",
        });
      });
    } catch (e: any) {
      alert(e.message || "Claim thất bại");
    }
  };

  const startTask = async (taskId: string) => {
    try {
      await updateDoc(fsDoc(db, "tasks", taskId), { status: "doing" });
    } catch (e: any) {
      alert(e.message);
    }
  };

  const completeTask = async (taskId: string) => {
    if (!myId) return;
    const ref = fsDoc(db, "tasks", taskId);
    try {
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) throw new Error("Task không tồn tại");
        const t = snap.data() as Task;
        const completed = new Set([...(t.completedStaffIds || []), myId]);
        tx.update(ref, {
          completedStaffIds: Array.from(completed),
          status: "done",
        });
      });
    } catch (e: any) {
      alert(e.message || "Hoàn thành thất bại");
    }
  };

  const createEmergency = async () => {
    const sid = newEmergency.shiftId || (selectedShiftId !== "all" ? selectedShiftId : "");
    if (!newEmergency.title) return alert("Nhập tiêu đề");
    if (!sid) return alert("Chọn ca cho nhiệm vụ");

    const shift = shifts.find((s) => s.id === sid);
    const due = new Date(Date.now() + (Number(newEmergency.dueMinutes) || 0) * 60 * 1000);

    try {
      await addDoc(collection(db, "tasks"), {
        title: newEmergency.title,
        description: newEmergency.description || "",
        shiftId: sid,
        date: shift?.date || selectedDate,
        department: shift?.department || null,
        site: shift?.site || null,
        timeSlot: shift?.timeSlot || null,
        kind: "emergency",
        priority: newEmergency.priority,
        assignedStaffIds: newEmergency.assignedStaffIds || [],
        completedStaffIds: [],
        status: "todo",
        createdAt: Timestamp.now(),
        dueAt: Timestamp.fromDate(due),
      });
      // Reset form
      setOpenAdd(false);
      setNewEmergency({
        title: "",
        description: "",
        shiftId: "",
        dueMinutes: 15,
        priority: 3,
        assignedStaffIds: [],
      });
      setStaffInShift([]);
    } catch (e: any) {
      alert(e.message || "Tạo nhiệm vụ khẩn cấp thất bại");
    }
  };

  /* ===== UI ===== */
  const TaskCard: React.FC<{ t: Task }> = ({ t }) => {
    const mine = !!myId && (t.assignedStaffIds || []).includes(myId);
    const overdue = isOverdue(t);

    return (
      <div className="border rounded-lg p-4 bg-white hover:shadow-sm transition-shadow">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              {t.kind === "emergency" ? (
                <Badge variant="destructive" className="gap-1">
                  <Siren className="w-3 h-3" /> Khẩn cấp
                </Badge>
              ) : (
                <Badge className="gap-1" variant="secondary">
                  <ShieldCheck className="w-3 h-3" /> Cố định
                </Badge>
              )}
              {typeof t.priority === "number" && <Badge variant="outline">P{t.priority}</Badge>}
              {mine && <Badge>của tôi</Badge>}
              {overdue && (
                <Badge variant="destructive" className="gap-1">
                  <AlertTriangle className="w-3 h-3" /> Quá hạn
                </Badge>
              )}
            </div>

            <h3 className="font-semibold mt-2 truncate">{t.title}</h3>
            {t.description && (
              <p className="text-sm text-gray-600 mt-1 whitespace-pre-wrap">{t.description}</p>
            )}

            <div className="flex gap-4 text-xs text-gray-500 mt-2 flex-wrap">
              {t.createdAt && (
                <span className="flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  Tạo: {formatTime(t.createdAt)}
                </span>
              )}
              {t.dueAt && (
                <span className="flex items-center gap-1">
                  <CalendarIcon className="w-3 h-3" />
                  Hạn: {formatTime(t.dueAt)}
                </span>
              )}
            </div>
          </div>

          <div className="shrink-0 flex flex-col gap-2">
            {t.kind === "emergency" && !t.claimedBy && (
              <Button size="sm" onClick={() => claimTask(t.id)} className="gap-1">
                <PlayCircle className="w-4 h-4" />
                Nhận xử lý
              </Button>
            )}
            {t.status === "todo" && (
              <Button size="sm" variant="outline" onClick={() => startTask(t.id)} className="gap-1">
                <PlayCircle className="w-4 h-4" />
                Bắt đầu
              </Button>
            )}
            {t.status !== "done" && (
              <Button size="sm" variant="default" onClick={() => completeTask(t.id)} className="gap-1">
                <CheckCircle2 className="w-4 h-4" />
                Hoàn thành
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="p-6 space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Nhiệm vụ theo ca</h1>
          <p className="text-sm text-gray-600">Chọn ngày → chọn ca → xem & xử lý (cố định + khẩn cấp)</p>
        </div>

        <Dialog open={openAdd} onOpenChange={setOpenAdd}>
          <DialogTrigger asChild>
            <Button className="gap-2">
              <Plus className="w-4 h-4" />
              Tạo khẩn cấp
            </Button>
          </DialogTrigger>
          <DialogContent className="bg-white p-6 rounded-lg max-w-2xl">
            <DialogTitle>Tạo nhiệm vụ khẩn cấp</DialogTitle>
            <DialogDescription>Đẩy nhiệm vụ khẩn cấp vào ca đang trực</DialogDescription>

            <div className="grid gap-3 mt-4">
              <Input
                placeholder="Tiêu đề"
                value={newEmergency.title}
                onChange={(e) => setNewEmergency((s) => ({ ...s, title: e.target.value }))}
              />
              <Input
                placeholder="Mô tả (không bắt buộc)"
                value={newEmergency.description}
                onChange={(e) => setNewEmergency((s) => ({ ...s, description: e.target.value }))}
              />

              {/* Chọn ca + ưu tiên + hạn (phút) */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                <select
                  value={newEmergency.shiftId || (selectedShiftId !== "all" ? selectedShiftId : "")}
                  onChange={(e) =>
                    setNewEmergency((s) => ({
                      ...s,
                      shiftId: e.target.value,
                      assignedStaffIds: [], // đổi ca → reset chọn nhân viên
                    }))
                  }
                  className="px-3 py-2 border rounded-md"
                >
                  <option value="">-- Chọn ca --</option>
                  {shifts.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.timeSlot || "Ca"} • {s.department || s.site || "—"} • {s.date}
                    </option>
                  ))}
                </select>

                <select
                  value={newEmergency.priority}
                  onChange={(e) =>
                    setNewEmergency((s) => ({ ...s, priority: Number(e.target.value) as 1 | 2 | 3 }))
                  }
                  className="px-3 py-2 border rounded-md"
                >
                  <option value="3">Ưu tiên P3</option>
                  <option value="2">Ưu tiên P2</option>
                  <option value="1">Ưu tiên P1</option>
                </select>

                <div className="flex items-center gap-2">
                  <label className="text-sm text-gray-600">Hạn (phút):</label>
                  <Input
                    type="number"
                    min={5}
                    value={newEmergency.dueMinutes}
                    onChange={(e) =>
                      setNewEmergency((s) => ({ ...s, dueMinutes: Number(e.target.value || 0) }))
                    }
                  />
                </div>
              </div>

              {/* Chọn nhân viên theo ca */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-medium">
                    Phân công nhân viên {newEmergency.shiftId ? `(ca đã chọn)` : ""}
                  </label>
                  <div className="text-xs text-gray-500">
                    {loadingStaff
                      ? "Đang tải nhân viên..."
                      : `${newEmergency.assignedStaffIds.length} đã chọn`}
                  </div>
                </div>
                <div className="h-48 border rounded-md p-2 overflow-y-auto">
                  {!newEmergency.shiftId ? (
                    <p className="text-sm text-gray-500">Hãy chọn ca trước.</p>
                  ) : staffInShift.length === 0 ? (
                    <p className="text-sm text-gray-500">Ca này chưa có nhân viên.</p>
                  ) : (
                    staffInShift.map((s) => {
                      const selected = newEmergency.assignedStaffIds.includes(s.id);
                      return (
                        <div
                          key={s.id}
                          className={`flex items-center gap-3 px-3 py-2 rounded-md cursor-pointer hover:bg-gray-50 ${
                            selected ? "bg-blue-50 border border-blue-200" : ""
                          }`}
                          onClick={() =>
                            setNewEmergency((prev) => {
                              const set = new Set(prev.assignedStaffIds);
                              selected ? set.delete(s.id) : set.add(s.id);
                              return { ...prev, assignedStaffIds: Array.from(set) };
                            })
                          }
                        >
                          <input type="checkbox" checked={selected} readOnly />
                          <span className="text-sm">{s.fullName || s.id}</span>
                        </div>
                      );
                    })
                  )}
                </div>
                <p className="text-xs text-gray-500">
                  * Có thể để trống để cho phép nhân viên <b>Claim</b> nhiệm vụ.
                </p>
              </div>

              <Button onClick={createEmergency} className="w-full">
                Tạo nhiệm vụ khẩn cấp
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {/* Bộ lọc ngày/ca + tabs */}
      <div className="bg-white border rounded-lg p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="flex items-center gap-2">
            <CalendarIcon className="w-4 h-4 text-gray-500" />
            <Input type="date" value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} />
          </div>

          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-gray-500" />
            <select
              value={selectedShiftId}
              onChange={(e) => setSelectedShiftId(e.target.value)}
              className="px-3 py-2 border rounded-md w-full"
            >
              <option value="all">Tất cả ca trong ngày</option>
              {shifts.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.timeSlot || "Ca"} • {s.department || s.site || "—"} •{" "}
                  {s.startAt ? formatTime(s.startAt) : ""}–{s.endAt ? formatTime(s.endAt) : ""}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-gray-500" />
            <select
              value={viewFilter}
              onChange={(e) => setViewFilter(e.target.value as ViewFilter)}
              className="px-3 py-2 border rounded-md w-full"
            >
              <option value="all">Tất cả</option>
              <option value="mine">Của tôi</option>
              <option value="unassigned">Chưa phân công</option>
              <option value="todo">Chưa bắt đầu</option>
              <option value="doing">Đang làm</option>
              <option value="done">Đã xong</option>
              <option value="overdue">Quá hạn</option>
            </select>
          </div>
        </div>

        <Tabs value={tabKind} onValueChange={(v) => setTabKind(v as any)} className="mt-2">
          <TabsList>
            <TabsTrigger value="all" className="gap-1">
              <ListChecks className="w-4 h-4" /> Tất cả ({stats.total})
            </TabsTrigger>
            <TabsTrigger value="fixed" className="gap-1">
              <ShieldCheck className="w-4 h-4" /> Cố định ({stats.fixed})
            </TabsTrigger>
            <TabsTrigger value="emergency" className="gap-1">
              <Siren className="w-4 h-4" /> Khẩn cấp ({stats.emergency})
            </TabsTrigger>
          </TabsList>
          <div className="text-xs text-gray-600 mt-2">
            Của tôi: {stats.mine} • Quá hạn: {stats.overdue}
          </div>

          <TabsContent value="all" className="mt-4 space-y-3">
            {filtered.length === 0 ? (
              <div className="text-center text-gray-500 py-8">Không có nhiệm vụ</div>
            ) : (
              filtered.map((t) => <TaskCard key={t.id} t={t} />)
            )}
          </TabsContent>
          <TabsContent value="fixed" className="mt-4 space-y-3">
            {filtered.length === 0 ? (
              <div className="text-center text-gray-500 py-8">Không có nhiệm vụ cố định</div>
            ) : (
              filtered.map((t) => <TaskCard key={t.id} t={t} />)
            )}
          </TabsContent>
          <TabsContent value="emergency" className="mt-4 space-y-3">
            {filtered.length === 0 ? (
              <div className="text-center text-gray-500 py-8">Không có nhiệm vụ khẩn cấp</div>
            ) : (
              filtered.map((t) => <TaskCard key={t.id} t={t} />)
            )}
          </TabsContent>
        </Tabs>
      </div>

      <div className="text-xs text-gray-500">
        *Gợi ý index: <code>tasks(shiftId, priority)</code>, <code>shiftInstances(date, staffIds)</code>.
        Realtime theo <code>shiftId</code>; claim dùng <b>transaction</b> để chống double-claim.
      </div>
    </div>
  );
}
