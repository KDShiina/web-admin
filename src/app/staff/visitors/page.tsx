"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { auth, db } from "@/config/firebase";
import {
  collection,
  onSnapshot,
  query,
  orderBy,
  updateDoc,
  doc as fsDoc,
  addDoc,
  getDocs,
  getDoc,
  deleteDoc,
} from "firebase/firestore";
import {
  UserPlus,
  Users,
  Calendar,
  Clock,
  Search,
  Filter,
  ChevronRight,
  RefreshCw,
  BadgeCheck,
  LogIn,
  LogOut,
  QrCode,
  Download,
  Edit2,
  Trash2,
  Eye,
  X,
  Building2,
  Phone,
  Target,
  UsersRound,
} from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

type Visitor = {
  id: string;
  name: string;
  phone?: string;
  cccd?: string;
  purpose?: string;
  apartment?: string;
  hostName?: string;
  people?: number;
  status: "expected" | "in" | "out";
  arrivalTime?: number;
  departureTime?: number;
  createdAt: number;
  updatedAt: number;
  createdBy?: string;
  department?: string;
};

const toDate = (v?: number) => (v ? new Date(v).toLocaleString("vi-VN") : "-");

export default function StaffVisitorsPage() {
  const [list, setList] = useState<Visitor[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"ALL" | Visitor["status"]>("ALL");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [staffDept, setStaffDept] = useState<string>("");

  const [detailOpen, setDetailOpen] = useState(false);
  const [selected, setSelected] = useState<Visitor | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({ name: "", phone: "", cccd: "", apartment: "", purpose: "", people: 1 });
  const [showScanner, setShowScanner] = useState(false);
  const [manualId, setManualId] = useState("");
  const [scanError, setScanError] = useState<string | null>(null);
  const processingRef = useRef(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState<{ id: string; name: string; phone: string; cccd: string; apartment: string; purpose: string; people: number }>({ id: "", name: "", phone: "", cccd: "", apartment: "", purpose: "", people: 1 });

  const extractVisitorIdFromQr = (text: string): string | null => {
    const t = (text || "").trim();
    if (!t) return null;
    // 1) Plain ID
    if (/^[A-Za-z0-9_-]{8,}$/.test(t)) return t;
    // 2) JSON with { id: "..." }
    try {
      const obj = JSON.parse(t);
      if (obj && typeof obj.id === "string" && obj.id.trim()) return obj.id.trim();
    } catch {}
    // 3) URL: ?id=... or /visitors/:id
    try {
      const u = new URL(t);
      const idParam = u.searchParams.get("id") || u.searchParams.get("visitorId") || u.searchParams.get("doc") || u.searchParams.get("ref");
      if (idParam) return idParam.trim();
      const seg = u.pathname.split("/").filter(Boolean);
      const i = seg.findIndex((s) => s.toLowerCase() === "visitors");
      if (i >= 0 && seg[i + 1]) return seg[i + 1].trim();
    } catch {}
    // 4) Loose patterns inside text
    const m1 = t.match(/(?:^|[?&#;,\s])(id|visitorId|vid)[=:]\s*([A-Za-z0-9_-]{8,})/i);
    if (m1?.[2]) return m1[2].trim();
    const m2 = t.match(/visitors[\\/]+([A-Za-z0-9_-]{8,})/i);
    if (m2?.[1]) return m2[1].trim();
    return null;
  };

  useEffect(() => {
    const u = auth.currentUser;
    if (u) {
      getDoc(fsDoc(db, "users", u.uid)).then((snap) => {
        if (snap.exists()) {
          const d = snap.data() as any;
          if (d?.department) setStaffDept(String(d.department));
        }
      }).catch(()=>{});
    }

    const q = query(collection(db, "visitors"), orderBy("createdAt", "desc"));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setList(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as Visitor[]);
      },
      (err) => console.error("visitors listener error", err)
    );
    return () => unsub();
  }, []);

  const refresh = async () => {
    setIsRefreshing(true);
    try {
      const q = query(collection(db, "visitors"), orderBy("createdAt", "desc"));
      const snap = await getDocs(q);
      setList(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })) as Visitor[]);
    } catch (e) {
      console.error(e);
    } finally {
      setTimeout(() => setIsRefreshing(false), 400);
    }
  };

  const view = useMemo(() => {
    let l = list;
    if (filter !== "ALL") l = l.filter((x) => x.status === filter);
    if (search.trim()) {
      const s = search.toLowerCase();
      l = l.filter(
        (x) =>
          x.name?.toLowerCase().includes(s) ||
          x.phone?.includes(s) ||
          (x.cccd ? String(x.cccd).toLowerCase().includes(s) : false) ||
          x.apartment?.toLowerCase().includes(s) ||
          x.purpose?.toLowerCase().includes(s) ||
          x.id.includes(s)
      );
    }
    return l;
  }, [list, filter, search, staffDept]);

  const counts = useMemo(() => {
    const c = { total: list.length, expected: 0, in: 0, out: 0 } as any;
    list.forEach((x) => (x.status in c ? c[x.status]++ : null));
    return c as { total: number; expected: number; in: number; out: number };
  }, [list]);

  const openDetail = (v: Visitor) => {
    setSelected(v);
    setDetailOpen(true);
  };

  const openEdit = (v: Visitor) => {
    setEditForm({ id: v.id, name: v.name || "", phone: v.phone || "", cccd: v.cccd || "", apartment: v.apartment || "", purpose: v.purpose || "", people: Number(v.people || 1) });
    setEditOpen(true);
  };

  const checkIn = async (v: Visitor) => {
    try {
      await updateDoc(fsDoc(db, "visitors", v.id), {
        status: "in",
        arrivalTime: v.arrivalTime || Date.now(),
        updatedAt: Date.now(),
      });
    } catch (e) {
      console.error(e);
      alert("Check-in thất bại");
    }
  };

  const checkOut = async (v: Visitor) => {
    try {
      await updateDoc(fsDoc(db, "visitors", v.id), {
        status: "out",
        departureTime: Date.now(),
        updatedAt: Date.now(),
      });
    } catch (e) {
      console.error(e);
      alert("Check-out thất bại");
    }
  };

  const updateVisitor = async () => {
    try {
      if (!editForm.id) return;
      if (!editForm.name.trim() || !editForm.apartment.trim()) { alert("Nhập ít nhất Họ tên và Căn hộ"); return; }
      await updateDoc(fsDoc(db, "visitors", editForm.id), {
        name: editForm.name.trim(),
        phone: editForm.phone.trim(),
        cccd: (editForm.cccd || "").trim(),
        apartment: editForm.apartment.trim(),
        purpose: editForm.purpose.trim(),
        people: Number(editForm.people) || 1,
        updatedAt: Date.now(),
      });
      setEditOpen(false);
    } catch (e) {
      console.error(e);
      alert("Cập nhật thất bại");
    }
  };

  const removeVisitor = async (v: Visitor) => {
    try{
      if (!confirm(`Xóa lượt khách "${v.name}"?`)) return;
      await deleteDoc(fsDoc(db, 'visitors', v.id));
    }catch(e){ console.error(e); alert('Xóa thất bại'); }
  };

  const createVisitor = async () => {
    if (!form.name.trim() || !form.apartment.trim()) {
      alert("Nhập ít nhất Họ tên và Căn hộ");
      return;
    }
    try {
      const staffUid = auth.currentUser?.uid || "";
      await addDoc(collection(db, "visitors"), {
        name: form.name.trim(),
        phone: form.phone.trim() || "",
        cccd: (form.cccd || "").trim(),
        apartment: form.apartment.trim(),
        purpose: form.purpose.trim() || "",
        people: Number(form.people) || 1,
        status: "expected",
        createdAt: Date.now(),
        updatedAt: Date.now(),
        createdBy: staffUid,
        department: staffDept || "",
      });
      setCreateOpen(false);
      setForm({ name: "", phone: "", cccd: "", apartment: "", purpose: "", people: 1 });
    } catch (e) {
      console.error(e);
      alert("Tạo lượt khách thất bại");
    }
  };

  const exportCSV = () => {
    const rows = [
      ["id","name","phone","cccd","apartment","purpose","people","status","arrivalTime","departureTime","createdAt","updatedAt","department"],
      ...view.map(v => [
        v.id,
        v.name,
        v.phone||"",
        v.cccd||"",
        v.apartment||"",
        v.purpose||"",
        String(v.people||1),
        v.status,
        toDate(v.arrivalTime),
        toDate(v.departureTime),
        toDate(v.createdAt),
        toDate(v.updatedAt),
        v.department||"",
      ])
    ];
    const csv = rows.map(r => r.map(x => '"'+String(x).replaceAll('"','""')+'"').join(",")).join("\n");
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'visitors.csv'; a.click();
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    if (!showScanner) return;
    setScanError(null);
    processingRef.current = false;
    const ensureLib = async () => {
      if ((window as any).Html5QrcodeScanner) return true;
      return new Promise<boolean>((resolve) => {
        const s = document.createElement('script');
        s.src = 'https://unpkg.com/html5-qrcode';
        s.onload = () => resolve(true);
        s.onerror = () => resolve(false);
        document.body.appendChild(s);
      });
    };
    let scanner: any = null;
    (async () => {
      const ok = await ensureLib();
      if (!ok) return;
      const Html5QrcodeScanner = (window as any).Html5QrcodeScanner;
      scanner = new Html5QrcodeScanner('qrReader', {
        fps: 10,
        qrbox: 250,
        rememberLastUsedCamera: true,
        showTorchButtonIfSupported: true,
        showZoomSliderIfSupported: true,
      });
      scanner.render(
        async (text: string) => {
          if (processingRef.current) return;
          const id = extractVisitorIdFromQr(text);
          if (!id) {
            setScanError('Mã QR không hợp lệ hoặc không chứa ID');
            return;
          }
          try {
            processingRef.current = true;
            await handleIdAction(id);
          } finally {
            processingRef.current = false;
          }
        },
        () => {}
      );
    })();
    return () => {
      try { (scanner && scanner.clear && scanner.clear()); } catch {}
      const el = document.getElementById('qrReader'); if (el) el.innerHTML = '';
    };
  }, [showScanner]);

  const handleIdAction = async (id: string) => {
    try{
      const docRef = fsDoc(db, 'visitors', id);
      const snap = await getDoc(docRef);
      if (!snap.exists()) { alert('Không tìm thấy ID: '+id); return; }
      const v = { id, ...(snap.data() as any) } as Visitor;
      // Bỏ kiểm tra phòng ban và chỉ mở chi tiết lượt khách
      setSelected(v);
      setDetailOpen(true);
      setShowScanner(false);
    }catch(e){ console.error(e); alert('Xử lý ID thất bại'); }
  };

  const getStatusColor = (status: string) => {
    switch(status) {
      case 'expected': return 'bg-gradient-to-r from-amber-50 to-amber-100 border-amber-200 text-amber-700';
      case 'in': return 'bg-gradient-to-r from-emerald-50 to-emerald-100 border-emerald-200 text-emerald-700';
      case 'out': return 'bg-gradient-to-r from-slate-50 to-slate-100 border-slate-200 text-slate-600';
      default: return 'bg-gray-50';
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50">
      <div className="max-w-7xl mx-auto p-6">
        {/* Header */}
        <div className="mb-8">
          <div className="flex items-start justify-between mb-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="p-3 bg-gradient-to-br from-blue-600 to-purple-600 rounded-2xl shadow-lg">
                  <Users className="text-white" size={28} />
                </div>
                <div>
                  <h1 className="text-3xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">
                    Quản lý khách ra vào
                  </h1>
                  <p className="text-sm text-gray-600 mt-1">Theo dõi và quản lý khách thăm căn hộ thông minh</p>
                </div>
              </div>
              {/* Department badge removed per request */}
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setCreateOpen(true)}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 text-white font-medium shadow-lg hover:shadow-xl transition-all duration-200 flex items-center gap-2 hover:scale-105"
              >
                <UserPlus size={18}/> Thêm khách
              </button>
              <button
                onClick={() => setShowScanner((s)=>!s)}
                className={`px-4 py-2.5 rounded-xl font-medium shadow-md hover:shadow-lg transition-all duration-200 flex items-center gap-2 ${
                  showScanner ? 'bg-red-500 text-white hover:bg-red-600' : 'bg-white text-gray-700 hover:bg-gray-50'
                }`}
              >
                {showScanner ? <><X size={18}/> Đóng</> : <><QrCode size={18}/> Quét QR</>}
              </button>
              <button
                onClick={exportCSV}
                className="px-4 py-2.5 rounded-xl bg-white text-gray-700 font-medium shadow-md hover:shadow-lg transition-all duration-200 flex items-center gap-2 hover:bg-gray-50"
              >
                <Download size={18}/> Xuất
              </button>
              <button
                onClick={refresh}
                className="p-2.5 rounded-xl bg-white text-gray-700 shadow-md hover:shadow-lg transition-all duration-200 hover:bg-gray-50"
              >
                <RefreshCw size={18} className={isRefreshing ? "animate-spin" : ""} />
              </button>
            </div>
          </div>
        </div>

        {/* QR Scanner */}
        {showScanner && (
          <div className="mb-6 bg-white rounded-2xl shadow-xl border border-gray-200 p-6 animate-in slide-in-from-top duration-300">
            <div className="flex items-center gap-2 mb-4">
              <QrCode className="text-blue-600" size={24} />
              <h3 className="text-lg font-semibold text-gray-800">Quét mã QR hoặc nhập ID</h3>
            </div>
            <div id="qrReader" className="w-full rounded-xl overflow-hidden mb-4"></div>
            <div className="flex items-center gap-3">
              <input 
                className="flex-1 px-4 py-2.5 rounded-xl border-2 border-gray-200 focus:border-blue-500 focus:outline-none transition-colors" 
                placeholder="Nhập ID thủ công..." 
                value={manualId} 
                onChange={(e)=>setManualId(e.target.value)} 
              />
              <Button 
                onClick={() => {
                  const parsed = extractVisitorIdFromQr(manualId.trim());
                  if (!parsed) { setScanError('ID thủ công không hợp lệ'); return; }
                  handleIdAction(parsed);
                }}
                className="px-6 bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700"
              >
                Xử lý
              </Button>
            </div>
            {scanError && (
              <div className="mt-2 text-sm text-red-600">
                {scanError}
              </div>
            )}
          </div>
        )}

        {/* Stats Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
          <div className="bg-white rounded-2xl shadow-lg p-5 border-2 border-transparent hover:border-blue-200 transition-all duration-200 hover:shadow-xl">
            <div className="flex items-center justify-between mb-2">
              <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Tổng lượt</div>
              <Users size={20} className="text-gray-400" />
            </div>
            <div className="text-3xl font-bold text-gray-800">{counts.total}</div>
          </div>
          <div className="bg-gradient-to-br from-amber-50 to-amber-100 rounded-2xl shadow-lg p-5 border-2 border-amber-200 hover:shadow-xl transition-all duration-200">
            <div className="flex items-center justify-between mb-2">
              <div className="text-xs font-semibold text-amber-700 uppercase tracking-wider">Chưa đến</div>
              <Clock size={20} className="text-amber-500" />
            </div>
            <div className="text-3xl font-bold text-amber-700">{counts.expected}</div>
          </div>
          <div className="bg-gradient-to-br from-emerald-50 to-emerald-100 rounded-2xl shadow-lg p-5 border-2 border-emerald-200 hover:shadow-xl transition-all duration-200">
            <div className="flex items-center justify-between mb-2">
              <div className="text-xs font-semibold text-emerald-700 uppercase tracking-wider">Đang ở</div>
              <LogIn size={20} className="text-emerald-500" />
            </div>
            <div className="text-3xl font-bold text-emerald-700">{counts.in}</div>
          </div>
          <div className="bg-gradient-to-br from-slate-50 to-slate-100 rounded-2xl shadow-lg p-5 border-2 border-slate-200 hover:shadow-xl transition-all duration-200">
            <div className="flex items-center justify-between mb-2">
              <div className="text-xs font-semibold text-slate-600 uppercase tracking-wider">Đã rời</div>
              <LogOut size={20} className="text-slate-400" />
            </div>
            <div className="text-3xl font-bold text-slate-600">{counts.out}</div>
          </div>
        </div>

        {/* Search & Filter */}
        <div className="bg-white/80 backdrop-blur-xl rounded-2xl shadow-lg border border-gray-200 p-5 mb-6">
          <div className="flex flex-col lg:flex-row gap-4 items-stretch lg:items-center justify-between">
            <div className="relative flex-1 max-w-md">
              <Search size={20} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400"/>
              <input
                className="w-full pl-12 pr-4 py-3 rounded-xl border-2 border-gray-200 focus:border-blue-500 focus:outline-none transition-colors bg-white"
                placeholder="Tìm kiếm tên, SĐT, căn hộ, mục đích..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-semibold text-gray-600 inline-flex items-center gap-2">
                <Filter size={16}/> Lọc:
              </span>
              {(["ALL","expected","in","out"] as const).map((s) => {
                const count = s === "ALL" ? counts.total : s === "expected" ? counts.expected : s === "in" ? counts.in : counts.out;
                const label = s === "ALL" ? "Tất cả" : s === "expected" ? "Chưa đến" : s === "in" ? "Đang ở" : "Đã rời";
                const isActive = filter === s;
                return (
                  <button
                    key={s}
                    onClick={() => setFilter(s as any)}
                    className={`px-5 py-2.5 rounded-xl font-semibold text-sm transition-all duration-200 ${
                      isActive
                        ? "bg-gradient-to-r from-blue-600 to-purple-600 text-white shadow-lg scale-105"
                        : "bg-white text-gray-700 border-2 border-gray-200 hover:border-gray-300 hover:shadow-md"
                    }`}
                  >
                    {label} <span className="ml-1 opacity-80">({count})</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Visitors Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {view.map((v) => {
            const statusColor = getStatusColor(v.status);
            const statusLabel = v.status === 'expected' ? 'Chưa đến' : v.status === 'in' ? 'Đang ở' : 'Đã rời';
            
            return (
              <div 
                key={v.id} 
                className="bg-white rounded-2xl shadow-lg hover:shadow-2xl transition-all duration-300 overflow-hidden border-2 border-transparent hover:border-blue-200 group"
              >
                <div className={`h-2 ${statusColor.split(' ')[0]}`}></div>
                <div className="p-6">
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex-1 min-w-0">
                      <h3 className="text-xl font-bold text-gray-800 mb-1 truncate group-hover:text-blue-600 transition-colors">
                        {v.name}
                      </h3>
                      <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${statusColor}`}>
                        {v.status === 'in' ? <LogIn size={12}/> : v.status === 'out' ? <LogOut size={12}/> : <Clock size={12}/>}
                        {statusLabel}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2.5 mb-4">
                    {v.apartment && (
                      <div className="flex items-center gap-2 text-sm text-gray-600">
                        <div className="p-1.5 bg-blue-50 rounded-lg">
                          <Building2 size={14} className="text-blue-600" />
                        </div>
                        <span className="font-medium">{v.apartment}</span>
                      </div>
                    )}
                    {v.phone && (
                      <div className="flex items-center gap-2 text-sm text-gray-600">
                        <div className="p-1.5 bg-green-50 rounded-lg">
                          <Phone size={14} className="text-green-600" />
                        </div>
                        <span>{v.phone}</span>
                      </div>
                    )}
                    {v.purpose && (
                      <div className="flex items-center gap-2 text-sm text-gray-600">
                        <div className="p-1.5 bg-purple-50 rounded-lg">
                          <Target size={14} className="text-purple-600" />
                        </div>
                        <span className="truncate">{v.purpose}</span>
                      </div>
                    )}
                    {v.people && v.people > 1 && (
                      <div className="flex items-center gap-2 text-sm text-gray-600">
                        <div className="p-1.5 bg-orange-50 rounded-lg">
                          <UsersRound size={14} className="text-orange-600" />
                        </div>
                        <span>{v.people} người</span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 text-xs text-gray-500 mb-4 pb-4 border-b border-gray-100">
                    <Calendar size={12}/>
                    <span>{toDate(v.arrivalTime || v.createdAt)}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    {(v.status === 'expected' || v.status === 'out') && (
                      <button
                        onClick={() => checkIn(v)}
                        className="flex-1 px-3 py-2 bg-gradient-to-r from-emerald-500 to-emerald-600 text-white rounded-xl font-medium text-sm hover:from-emerald-600 hover:to-emerald-700 transition-all duration-200 flex items-center justify-center gap-1.5 shadow-md hover:shadow-lg"
                      >
                        <LogIn size={14}/> Vào
                      </button>
                    )}
                    {v.status === 'in' && (
                      <button
                        onClick={() => checkOut(v)}
                        className="flex-1 px-3 py-2 bg-gradient-to-r from-slate-500 to-slate-600 text-white rounded-xl font-medium text-sm hover:from-slate-600 hover:to-slate-700 transition-all duration-200 flex items-center justify-center gap-1.5 shadow-md hover:shadow-lg"
                      >
                        <LogOut size={14}/> Ra
                      </button>
                    )}
                    <button
                      onClick={() => openDetail(v)}
                      className="p-2 bg-blue-50 text-blue-600 rounded-xl hover:bg-blue-100 transition-colors"
                      title="Xem chi tiết"
                    >
                      <Eye size={16}/>
                    </button>
                    <button
                      onClick={() => openEdit(v)}
                      className="p-2 bg-amber-50 text-amber-600 rounded-xl hover:bg-amber-100 transition-colors"
                      title="Chỉnh sửa"
                    >
                      <Edit2 size={16}/>
                    </button>
                    <button
                      onClick={() => removeVisitor(v)}
                      className="p-2 bg-red-50 text-red-600 rounded-xl hover:bg-red-100 transition-colors"
                      title="Xóa"
                    >
                      <Trash2 size={16}/>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {!view.length && (
          <div className="text-center py-20">
            <div className="inline-flex items-center justify-center w-16 h-16 bg-gray-100 rounded-full mb-4">
              <Users size={32} className="text-gray-400" />
            </div>
            <p className="text-gray-500 text-lg">Không có bản ghi phù hợp.</p>
          </div>
        )}

        {/* Create Dialog */}
        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogContent className="sm:max-w-[500px]">
            <DialogHeader>
              <DialogTitle className="text-2xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">
                Thêm lượt khách mới
              </DialogTitle>
              <DialogDescription>Nhập thông tin khách thăm</DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-4">
              <div>
                <label className="text-sm font-semibold text-gray-700 mb-2 block">Họ tên *</label>
                <input 
                  className="w-full px-4 py-2.5 rounded-xl border-2 border-gray-200 focus:border-blue-500 focus:outline-none transition-colors" 
                  value={form.name} 
                  onChange={(e)=>setForm({...form, name: e.target.value})} 
                  placeholder="Nguyễn Văn A"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-sm font-semibold text-gray-700 mb-2 block">Số điện thoại</label>
                  <input 
                    className="w-full px-4 py-2.5 rounded-xl border-2 border-gray-200 focus:border-blue-500 focus:outline-none transition-colors" 
                    value={form.phone} 
                    onChange={(e)=>setForm({...form, phone: e.target.value})} 
                    placeholder="0123456789"
                  />
                </div>
                <div>
                  <label className="text-sm font-semibold text-gray-700 mb-2 block">Số người</label>
                  <input 
                    type="number" 
                    min={1} 
                    className="w-full px-4 py-2.5 rounded-xl border-2 border-gray-200 focus:border-blue-500 focus:outline-none transition-colors" 
                    value={form.people} 
                    onChange={(e)=>setForm({...form, people: Number(e.target.value) || 1})} 
                  />
                </div>
              </div>
              <div>
                <label className="text-sm font-semibold text-gray-700 mb-2 block">CCCD/CMND</label>
                <input
                  className="w-full px-4 py-2.5 rounded-xl border-2 border-gray-200 focus:border-blue-500 focus:outline-none transition-colors"
                  value={form.cccd}
                  onChange={(e)=>setForm({...form, cccd: e.target.value})}
                  placeholder="012345678901"
                />
              </div>
              <div>
                <label className="text-sm font-semibold text-gray-700 mb-2 block">Căn hộ *</label>
                <input 
                  className="w-full px-4 py-2.5 rounded-xl border-2 border-gray-200 focus:border-blue-500 focus:outline-none transition-colors" 
                  value={form.apartment} 
                  onChange={(e)=>setForm({...form, apartment: e.target.value})} 
                  placeholder="A-1234"
                />
              </div>
              <div>
                <label className="text-sm font-semibold text-gray-700 mb-2 block">Mục đích</label>
                <input 
                  className="w-full px-4 py-2.5 rounded-xl border-2 border-gray-200 focus:border-blue-500 focus:outline-none transition-colors" 
                  value={form.purpose} 
                  onChange={(e)=>setForm({...form, purpose: e.target.value})} 
                  placeholder="Thăm bạn bè, giao hàng..."
                />
              </div>
            </div>
            <DialogFooter className="gap-2">
              <Button 
                variant="secondary" 
                onClick={()=>setCreateOpen(false)}
                className="rounded-xl"
              >
                Hủy
              </Button>
              <Button 
                onClick={createVisitor}
                className="rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700"
              >
                Lưu
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Edit Dialog */}
        <Dialog open={editOpen} onOpenChange={setEditOpen}>
          <DialogContent className="sm:max-w-[500px]">
            <DialogHeader>
              <DialogTitle className="text-2xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">
                Chỉnh sửa thông tin
              </DialogTitle>
              <DialogDescription>Cập nhật thông tin lượt khách</DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-4">
              <div>
                <label className="text-sm font-semibold text-gray-700 mb-2 block">Họ tên *</label>
                <input 
                  className="w-full px-4 py-2.5 rounded-xl border-2 border-gray-200 focus:border-blue-500 focus:outline-none transition-colors" 
                  value={editForm.name} 
                  onChange={(e)=>setEditForm({...editForm, name: e.target.value})} 
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-sm font-semibold text-gray-700 mb-2 block">Số điện thoại</label>
                  <input 
                    className="w-full px-4 py-2.5 rounded-xl border-2 border-gray-200 focus:border-blue-500 focus:outline-none transition-colors" 
                    value={editForm.phone} 
                    onChange={(e)=>setEditForm({...editForm, phone: e.target.value})} 
                  />
                </div>
                <div>
                  <label className="text-sm font-semibold text-gray-700 mb-2 block">Số người</label>
                  <input 
                    type="number" 
                    min={1} 
                    className="w-full px-4 py-2.5 rounded-xl border-2 border-gray-200 focus:border-blue-500 focus:outline-none transition-colors" 
                    value={editForm.people} 
                    onChange={(e)=>setEditForm({...editForm, people: Number(e.target.value)||1})} 
                  />
                </div>
              </div>
              <div>
                <label className="text-sm font-semibold text-gray-700 mb-2 block">CCCD/CMND</label>
                <input
                  className="w-full px-4 py-2.5 rounded-xl border-2 border-gray-200 focus:border-blue-500 focus:outline-none transition-colors"
                  value={editForm.cccd}
                  onChange={(e)=>setEditForm({...editForm, cccd: e.target.value})}
                />
              </div>
              <div>
                <label className="text-sm font-semibold text-gray-700 mb-2 block">Căn hộ *</label>
                <input 
                  className="w-full px-4 py-2.5 rounded-xl border-2 border-gray-200 focus:border-blue-500 focus:outline-none transition-colors" 
                  value={editForm.apartment} 
                  onChange={(e)=>setEditForm({...editForm, apartment: e.target.value})} 
                />
              </div>
              <div>
                <label className="text-sm font-semibold text-gray-700 mb-2 block">Mục đích</label>
                <input 
                  className="w-full px-4 py-2.5 rounded-xl border-2 border-gray-200 focus:border-blue-500 focus:outline-none transition-colors" 
                  value={editForm.purpose} 
                  onChange={(e)=>setEditForm({...editForm, purpose: e.target.value})} 
                />
              </div>
            </div>
            <DialogFooter className="gap-2">
              <Button 
                variant="secondary" 
                onClick={()=>setEditOpen(false)}
                className="rounded-xl"
              >
                Hủy
              </Button>
              <Button 
                onClick={updateVisitor}
                className="rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700"
              >
                Cập nhật
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Detail Dialog */}
        <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
          <DialogContent className="sm:max-w-[600px]">
            <DialogHeader>
              <DialogTitle className="text-2xl font-bold bg-gradient-to-r from-blue-600 to-purple-600 bg-clip-text text-transparent">
                Chi tiết lượt khách
              </DialogTitle>
            </DialogHeader>
            {selected && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-4">
                <div className="bg-gradient-to-br from-blue-50 to-blue-100 rounded-xl p-4 border-2 border-blue-200">
                  <div className="text-xs font-semibold text-blue-600 uppercase tracking-wider mb-2 flex items-center gap-1">
                    <Users size={12}/> Họ tên
                  </div>
                  <div className="font-bold text-gray-800 text-lg">{selected.name}</div>
                </div>
                <div className="bg-gradient-to-br from-green-50 to-green-100 rounded-xl p-4 border-2 border-green-200">
                  <div className="text-xs font-semibold text-green-600 uppercase tracking-wider mb-2 flex items-center gap-1">
                    <Phone size={12}/> Số điện thoại
                  </div>
                  <div className="font-bold text-gray-800 text-lg">{selected.phone || '-'}</div>
                </div>
                <div className="bg-gradient-to-br from-purple-50 to-purple-100 rounded-xl p-4 border-2 border-purple-200">
                  <div className="text-xs font-semibold text-purple-600 uppercase tracking-wider mb-2 flex items-center gap-1">
                    <Building2 size={12}/> Căn hộ
                  </div>
                  <div className="font-bold text-gray-800 text-lg">{selected.apartment || '-'}</div>
                </div>
                <div className="bg-gradient-to-br from-orange-50 to-orange-100 rounded-xl p-4 border-2 border-orange-200">
                  <div className="text-xs font-semibold text-orange-600 uppercase tracking-wider mb-2 flex items-center gap-1">
                    <UsersRound size={12}/> Số người
                  </div>
                  <div className="font-bold text-gray-800 text-lg">{selected.people || 1}</div>
                </div>
                <div className="bg-gradient-to-br from-pink-50 to-pink-100 rounded-xl p-4 border-2 border-pink-200 sm:col-span-2">
                  <div className="text-xs font-semibold text-pink-600 uppercase tracking-wider mb-2 flex items-center gap-1">
                    <Target size={12}/> Mục đích
                  </div>
                  <div className="font-bold text-gray-800">{selected.purpose || '-'}</div>
                </div>
                <div className={`rounded-xl p-4 border-2 ${getStatusColor(selected.status)}`}>
                  <div className="text-xs font-semibold uppercase tracking-wider mb-2 flex items-center gap-1">
                    <BadgeCheck size={12}/> Trạng thái
                  </div>
                  <div className="font-bold text-lg">
                    {selected.status === 'expected' ? 'Chưa đến' : selected.status === 'in' ? 'Đang ở' : 'Đã rời'}
                  </div>
                </div>
                <div className="bg-gradient-to-br from-slate-50 to-slate-100 rounded-xl p-4 border-2 border-slate-200">
                  <div className="text-xs font-semibold text-slate-600 uppercase tracking-wider mb-2 flex items-center gap-1">
                    <Calendar size={12}/> Thời gian
                  </div>
                  <div className="text-sm font-semibold text-gray-800">
                    <div className="flex items-center gap-2 mb-1">
                      <LogIn size={14} className="text-green-600"/>
                      <span>{toDate(selected.arrivalTime || selected.createdAt)}</span>
                    </div>
                    {selected.departureTime && (
                      <div className="flex items-center gap-2">
                        <LogOut size={14} className="text-red-600"/>
                        <span>{toDate(selected.departureTime)}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
            <DialogFooter>
              <Button 
                variant="secondary" 
                onClick={()=>setDetailOpen(false)}
                className="rounded-xl"
              >
                Đóng
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}
