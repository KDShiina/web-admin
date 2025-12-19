"use client";

import { useEffect, useMemo, useState } from "react";
import { db } from "@/config/firebase";
import { collection, getDocs, query, orderBy, updateDoc, doc as fsDoc, onSnapshot } from "firebase/firestore";
import { AlertTriangle, MessageCircle, Filter, Search, ChevronRight, RefreshCw, User, Calendar, ImageIcon, TrendingUp, Activity, Clock } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

type Incident = {
  id: string;
  createdByUid: string;
  title: string;
  description: string;
  status: "pending" | "in_progress" | "resolved";
  images?: string[];
  createdAt: number;
  updatedAt: number;
  adminNotes?: string;
};

type Feedback = {
  id: string;
  createdByUid: string;
  message: string;
  anonymous: boolean;
  status: "open" | "closed";
  images?: string[];
  createdAt: number;
  updatedAt: number;
  adminNotes?: string;
};

const toDate = (v?: number) => (v ? new Date(v).toLocaleString("vi-VN") : "-");

export default function AdminReportsPage() {
  const [tab, setTab] = useState<"INCIDENT" | "FEEDBACK">("INCIDENT");
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [feedbacks, setFeedbacks] = useState<Feedback[]>([]);
  const [search, setSearch] = useState("");
  const [incidentFilter, setIncidentFilter] = useState<"ALL" | Incident["status"]>("ALL");
  const [feedbackFilter, setFeedbackFilter] = useState<"ALL" | Feedback["status"]>("ALL");
  const [detailOpen, setDetailOpen] = useState(false);
  const [selected, setSelected] = useState<
    | { kind: "INCIDENT"; data: Incident }
    | { kind: "FEEDBACK"; data: Feedback }
    | null
  >(null);
  const [notes, setNotes] = useState("");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [imageModal, setImageModal] = useState<string | null>(null);

  const fetchAll = async () => {
    setIsRefreshing(true);
    try {
      const iq = query(collection(db, "incidents"), orderBy("createdAt", "desc"));
      const isnap = await getDocs(iq);
      setIncidents(isnap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })));
      
      const fq = query(collection(db, "feedback"), orderBy("createdAt", "desc"));
      const fsnap = await getDocs(fq);
      setFeedbacks(fsnap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })));
    } catch (error) {
      console.error("Fetch error:", error);
    } finally {
      setTimeout(() => setIsRefreshing(false), 500);
    }
  };

  useEffect(() => { 
    // Setup realtime listeners
    const iq = query(collection(db, "incidents"), orderBy("createdAt", "desc"));
    const unsubIncidents = onSnapshot(iq, (snapshot) => {
      setIncidents(snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as any) })));
    }, (error) => {
      console.error("Incidents listener error:", error);
    });

    const fq = query(collection(db, "feedback"), orderBy("createdAt", "desc"));
    const unsubFeedback = onSnapshot(fq, (snapshot) => {
      setFeedbacks(snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as any) })));
    }, (error) => {
      console.error("Feedback listener error:", error);
    });

    // Cleanup listeners on unmount
    return () => {
      unsubIncidents();
      unsubFeedback();
    };
  }, []);

  const incidentView = useMemo(() => {
    let list = incidents;
    if (incidentFilter !== "ALL") list = list.filter((x) => x.status === incidentFilter);
    if (search.trim()) {
      const s = search.toLowerCase();
      list = list.filter((x) => x.title?.toLowerCase().includes(s) || x.description?.toLowerCase().includes(s) || x.id.includes(s));
    }
    return list;
  }, [incidents, incidentFilter, search]);

  const feedbackView = useMemo(() => {
    let list = feedbacks;
    if (feedbackFilter !== "ALL") list = list.filter((x) => x.status === feedbackFilter);
    if (search.trim()) {
      const s = search.toLowerCase();
      list = list.filter((x) => x.message?.toLowerCase().includes(s) || x.id.includes(s));
    }
    return list;
  }, [feedbacks, feedbackFilter, search]);

  const incidentCounts = useMemo(() => {
    const c = { total: incidents.length, pending: 0, in_progress: 0, resolved: 0 } as any;
    incidents.forEach((x) => { if (x.status in c) c[x.status]++; });
    return c as { total: number; pending: number; in_progress: number; resolved: number };
  }, [incidents]);

  const feedbackCounts = useMemo(() => {
    const c = { total: feedbacks.length, open: 0, closed: 0 } as any;
    feedbacks.forEach((x) => { if (x.status in c) c[x.status]++; });
    return c as { total: number; open: number; closed: number };
  }, [feedbacks]);

  const setIncidentStatus = async (id: string, status: Incident["status"]) => {
    try {
      const now = Date.now();
      await updateDoc(fsDoc(db, "incidents", id), { status, updatedAt: now });
      setIncidents((prev) => prev.map((x) => (x.id === id ? { ...x, status, updatedAt: now } : x)));
      setSelected((prev) => (prev && prev.kind === "INCIDENT" && prev.data.id === id) ? { kind: "INCIDENT", data: { ...prev.data, status, updatedAt: now } } : prev);
    } catch (e) {
      console.error("update incident status error", e);
      alert("Cập nhật trạng thái sự cố thất bại. Kiểm tra quyền và kết nối.");
    }
  };

  const setFeedbackStatus = async (id: string, status: Feedback["status"]) => {
    try {
      const now = Date.now();
      await updateDoc(fsDoc(db, "feedback", id), { status, updatedAt: now });
      setFeedbacks((prev) => prev.map((x) => (x.id === id ? { ...x, status, updatedAt: now } : x)));
      setSelected((prev) => (prev && prev.kind === "FEEDBACK" && prev.data.id === id) ? { kind: "FEEDBACK", data: { ...prev.data, status, updatedAt: now } } : prev);
    } catch (e) {
      console.error("update feedback status error", e);
      alert("Cập nhật trạng thái góp ý thất bại. Kiểm tra quyền và kết nối.");
    }
  };

  const openDetailIncident = (it: Incident) => { setSelected({ kind: "INCIDENT", data: it }); setNotes(it.adminNotes || ""); setDetailOpen(true); };
  const openDetailFeedback = (fb: Feedback) => { setSelected({ kind: "FEEDBACK", data: fb }); setNotes(fb.adminNotes || ""); setDetailOpen(true); };

  const saveNotes = async () => {
    if (!selected) return;
    const now = Date.now();
    try {
      if (selected.kind === "INCIDENT") {
        await updateDoc(fsDoc(db, "incidents", selected.data.id), { adminNotes: notes, updatedAt: now });
        setIncidents((prev) => prev.map((x) => (x.id === selected.data.id ? { ...x, adminNotes: notes, updatedAt: now } : x)));
      } else {
        await updateDoc(fsDoc(db, "feedback", selected.data.id), { adminNotes: notes, updatedAt: now });
        setFeedbacks((prev) => prev.map((x) => (x.id === selected.data.id ? { ...x, adminNotes: notes, updatedAt: now } : x)));
      }
      setDetailOpen(false);
    } catch (error) {
      console.error("Save notes error:", error);
      alert("Lưu ghi chú thất bại. Vui lòng thử lại.");
    }
  };

  return (
    <div className="min-h-screen bg-brand-surface p-6">
      {/* Header */}
      <div className="mb-8 flex items-center gap-3">
        <div className="w-12 h-12 rounded-2xl bg-[var(--brand-action)] flex items-center justify-center shadow-[0_12px_30px_rgba(13,59,36,0.25)]">
          <Activity className="text-[var(--brand-action-foreground)]" size={24} />
        </div>
        <div>
          <h1 className="text-3xl font-bold text-[var(--brand-ink)]">Quản lý Báo cáo</h1>
          <p className="text-sm text-brand-muted">Theo dõi và xử lý sự cố, góp ý từ người dùng</p>
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="flex items-center gap-3 mb-6 flex-wrap">
        <div className="inline-flex rounded-2xl border border-brand overflow-hidden shadow-sm bg-brand-surface">
          <button 
            className={`px-6 py-3 text-sm font-semibold transition-all duration-300 ${
              tab === "INCIDENT" 
                ? "bg-[var(--brand-action)] text-[var(--brand-action-foreground)] shadow-[0_10px_24px_rgba(13,59,36,0.2)]" 
                : "text-brand-ink hover:bg-brand-surface"
            }`} 
            onClick={() => setTab("INCIDENT")}
          >
            <span className="inline-flex items-center gap-2">
              <AlertTriangle size={16}/> Sự cố
            </span>
          </button>
          <button 
            className={`px-6 py-3 text-sm font-semibold transition-all duration-300 ${
              tab === "FEEDBACK" 
                ? "bg-[var(--brand-action)] text-[var(--brand-action-foreground)] shadow-[0_10px_24px_rgba(13,59,36,0.2)]" 
                : "text-brand-ink hover:bg-brand-surface"
            }`} 
            onClick={() => setTab("FEEDBACK")}
          >
            <span className="inline-flex items-center gap-2">
              <MessageCircle size={16}/> Góp ý
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2 ml-auto">
          <div className="relative group">
            <Search className="absolute left-3 top-3.5 text-brand-muted" size={16}/>
            <input 
              value={search} 
              onChange={(e) => setSearch(e.target.value)} 
              placeholder="Tìm theo tiêu đề/nội dung/ID" 
              className="pl-10 pr-4 py-3 border border-brand rounded-xl text-sm bg-brand-surface focus:outline-none focus:ring-2 focus:ring-[var(--brand-ring)] focus:border-transparent transition-all w-64"
            />
          </div>
          <button 
            onClick={fetchAll} 
            disabled={isRefreshing}
            className="inline-flex items-center gap-2 px-4 py-3 border border-brand rounded-xl text-sm bg-brand-surface hover:shadow-md transition-all disabled:opacity-50"
          >
            <RefreshCw size={16} className={isRefreshing ? "animate-spin" : ""}/> 
            {isRefreshing ? "Đang tải..." : "Tải lại"}
          </button>
        </div>
      </div>

      {/* Stats Cards với gradient và animation */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
        {tab === "INCIDENT" ? (
          <>
            <div className="bg-white/80 backdrop-blur-sm rounded-2xl border border-gray-100 p-5 shadow-sm hover:shadow-lg transition-all duration-300 hover:-translate-y-1">
              <div className="flex items-center justify-between mb-2">
                <div className="text-xs font-semibold text-brand-muted uppercase tracking-wide">Tổng sự cố</div>
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-blue-600 flex items-center justify-center shadow-lg shadow-blue-200">
                  <TrendingUp className="text-white" size={18}/>
                </div>
              </div>
              <div className="text-3xl font-bold text-brand-ink">{incidentCounts.total}</div>
              <div className="text-xs text-brand-muted mt-1">Tất cả các báo cáo</div>
            </div>
            <div className="bg-white/80 backdrop-blur-sm rounded-2xl border border-gray-100 p-5 shadow-sm hover:shadow-lg transition-all duration-300 hover:-translate-y-1">
              <div className="flex items-center justify-between mb-2">
                <div className="text-xs font-semibold text-amber-600 uppercase tracking-wide">Chờ xử lý</div>
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500 to-orange-500 flex items-center justify-center shadow-lg shadow-amber-200">
                  <Clock className="text-white" size={18}/>
                </div>
              </div>
              <div className="text-3xl font-bold text-amber-600">{incidentCounts.pending}</div>
              <div className="text-xs text-amber-600/70 mt-1">Cần xử lý sớm</div>
            </div>
            <div className="bg-white/80 backdrop-blur-sm rounded-2xl border border-gray-100 p-5 shadow-sm hover:shadow-lg transition-all duration-300 hover:-translate-y-1">
              <div className="flex items-center justify-between mb-2">
                <div className="text-xs font-semibold text-brand-ink uppercase tracking-wide">Đang xử lý</div>
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-500 flex items-center justify-center shadow-lg shadow-blue-200">
                  <Activity className="text-white" size={18}/>
                </div>
              </div>
              <div className="text-3xl font-bold text-brand-ink">{incidentCounts.in_progress}</div>
              <div className="text-xs text-brand-ink/70 mt-1">Trong tiến trình</div>
            </div>
            <div className="bg-white/80 backdrop-blur-sm rounded-2xl border border-gray-100 p-5 shadow-sm hover:shadow-lg transition-all duration-300 hover:-translate-y-1">
              <div className="flex items-center justify-between mb-2">
                <div className="text-xs font-semibold text-brand-ink uppercase tracking-wide">Đã xử lý</div>
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-green-500 to-emerald-500 flex items-center justify-center shadow-lg shadow-green-200">
                  <Activity className="text-white" size={18}/>
                </div>
              </div>
              <div className="text-3xl font-bold text-brand-ink">{incidentCounts.resolved}</div>
              <div className="text-xs text-brand-ink/70 mt-1">Hoàn thành</div>
            </div>
          </>
        ) : (
          <>
            <div className="bg-white/80 backdrop-blur-sm rounded-2xl border border-gray-100 p-5 shadow-sm hover:shadow-lg transition-all duration-300 hover:-translate-y-1">
              <div className="flex items-center justify-between mb-2">
                <div className="text-xs font-semibold text-brand-muted uppercase tracking-wide">Tổng góp ý</div>
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-purple-500 to-purple-600 flex items-center justify-center shadow-lg shadow-purple-200">
                  <MessageCircle className="text-white" size={18}/>
                </div>
              </div>
              <div className="text-3xl font-bold text-brand-ink">{feedbackCounts.total}</div>
              <div className="text-xs text-brand-muted mt-1">Tất cả góp ý</div>
            </div>
            <div className="bg-white/80 backdrop-blur-sm rounded-2xl border border-gray-100 p-5 shadow-sm hover:shadow-lg transition-all duration-300 hover:-translate-y-1">
              <div className="flex items-center justify-between mb-2">
                <div className="text-xs font-semibold text-brand-ink uppercase tracking-wide">Đang mở</div>
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-500 flex items-center justify-center shadow-lg shadow-blue-200">
                  <Activity className="text-white" size={18}/>
                </div>
              </div>
              <div className="text-3xl font-bold text-brand-ink">{feedbackCounts.open}</div>
              <div className="text-xs text-brand-ink/70 mt-1">Cần xem xét</div>
            </div>
            <div className="bg-white/80 backdrop-blur-sm rounded-2xl border border-gray-100 p-5 shadow-sm hover:shadow-lg transition-all duration-300 hover:-translate-y-1">
              <div className="flex items-center justify-between mb-2">
                <div className="text-xs font-semibold text-brand-ink uppercase tracking-wide">Đã đóng</div>
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-green-500 to-emerald-500 flex items-center justify-center shadow-lg shadow-green-200">
                  <Activity className="text-white" size={18}/>
                </div>
              </div>
              <div className="text-3xl font-bold text-brand-ink">{feedbackCounts.closed}</div>
              <div className="text-xs text-brand-ink/70 mt-1">Đã xử lý</div>
            </div>
            <div className="bg-gradient-to-br from-gray-50 to-gray-100 rounded-2xl border border-brand p-5 opacity-50">
              <div className="text-xs text-gray-400 uppercase tracking-wide mb-2">—</div>
              <div className="text-3xl font-bold text-gray-400">—</div>
            </div>
          </>
        )}
      </div>

      {tab === "INCIDENT" ? (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-sm flex-wrap">
            <span className="text-brand-muted inline-flex items-center gap-2 font-medium">
              <Filter size={14}/> Lọc:
            </span>
            {(["ALL","pending","in_progress","resolved"] as const).map((s) => {
              const count = s === "ALL" ? incidentCounts.total : s === "pending" ? incidentCounts.pending : s === "in_progress" ? incidentCounts.in_progress : incidentCounts.resolved;
              return (
                <button 
                  key={s} 
                  onClick={() => setIncidentFilter(s as any)} 
                  className={`px-4 py-2 rounded-xl border text-xs font-semibold transition-all duration-300 ${
                    incidentFilter===s
                      ?"bg-gradient-to-r from-indigo-600 to-indigo-500 text-white border-indigo-600 shadow-lg shadow-indigo-200"
                      :"bg-white/80 backdrop-blur-sm text-brand-ink hover:bg-white hover:shadow-md"
                  }`}
                >
                  {s === "ALL" ? "Tất cả" : s === "pending" ? "Chờ xử lý" : s === "in_progress" ? "Đang xử lý" : "Đã xử lý"} ({count})
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {incidentView.map((it) => (
<div 
                key={it.id} 
                className="group bg-white/80 backdrop-blur-sm rounded-2xl border border-brand p-6 shadow-sm hover:shadow-xl transition-all duration-300 hover:-translate-y-1"
              >
                <div className="mb-4">
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <div className="flex-1 min-w-0">
                      <div className="font-bold text-brand-ink text-lg mb-1 group-hover:text-indigo-600 transition-colors truncate">
                        {it.title || "(Không tiêu đề)"}
                      </div>
                    </div>
                    <Badge 
                      variant="outline" 
                      className={`flex-shrink-0 ${
                        it.status==='pending'
                          ?'bg-gradient-to-r from-amber-100 to-orange-100 text-amber-800 border-amber-200'
                          : it.status==='in_progress'
                          ?'bg-gradient-to-r from-blue-100 to-indigo-100 text-blue-800 border-blue-200'
                          :'bg-gradient-to-r from-green-100 to-emerald-100 text-green-800 border-green-200'
                      } border font-semibold shadow-sm`}
                    >
                      {it.status==='pending'?'Chờ xử lý': it.status==='in_progress'?'Đang xử lý':'Đã xử lý'}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-brand-muted">
                    <span className="inline-flex items-center gap-1">
                      <User size={12}/> #{it.id}
                    </span>
                    <span>•</span>
                    <span className="inline-flex items-center gap-1">
                      <Calendar size={12}/> {toDate(it.createdAt)}
                    </span>
                  </div>
                </div>

                <p className="text-sm text-brand-muted line-clamp-3 min-h-[3.75rem] mb-4 leading-relaxed">
                  {it.description}
                </p>

                {it.images && it.images.length > 0 && (
                  <div className="flex items-center gap-2 text-xs text-brand-muted mb-4 px-3 py-2 bg-brand-surface rounded-lg">
                    <ImageIcon size={14} className="text-indigo-500"/>
                    <span className="font-medium">{it.images.length} ảnh đính kèm</span>
                  </div>
                )}

                <div className="flex items-center justify-between pt-4 border-t border-gray-100">
                  <button 
                    onClick={() => openDetailIncident(it)} 
                    className="text-indigo-600 text-sm font-semibold inline-flex items-center gap-1 hover:gap-2 transition-all group"
                  >
                    Chi tiết 
                    <ChevronRight className="text-indigo-400 group-hover:text-indigo-600" size={16}/>
                  </button>
                  <div className="inline-flex rounded-xl border border-brand bg-brand-surface overflow-hidden">
                    <button 
                      onClick={() => setIncidentStatus(it.id, 'pending')} 
                      className={`px-3 py-1.5 text-xs font-medium transition-all ${
                        it.status==='pending'
                          ?'bg-gradient-to-r from-amber-100 to-orange-100 text-amber-800'
                          :'hover:bg-white'
                      }`}
                    >
                      Chờ
                    </button>
                    <button 
                      onClick={() => setIncidentStatus(it.id, 'in_progress')} 
                      className={`px-3 py-1.5 text-xs font-medium transition-all ${
                        it.status==='in_progress'
                          ?'bg-gradient-to-r from-blue-100 to-indigo-100 text-blue-800'
                          :'hover:bg-white'
                      }`}
                    >
                      Xử lý
                    </button>
                    <button 
                      onClick={() => setIncidentStatus(it.id, 'resolved')} 
                      className={`px-3 py-1.5 text-xs font-medium transition-all ${
                        it.status==='resolved'
                          ?'bg-gradient-to-r from-green-100 to-emerald-100 text-green-800'
                          :'hover:bg-white'
                      }`}
                    >
                      Xong
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {incidentView.length === 0 && (
            <div className="text-center py-16 bg-white/50 backdrop-blur-sm rounded-2xl border border-brand">
              <AlertTriangle size={48} className="mx-auto text-gray-300 mb-4"/>
              <p className="text-brand-muted font-medium">Không tìm thấy sự cố nào</p>
              <p className="text-sm text-gray-400 mt-1">Thử thay đổi bộ lọc hoặc từ khóa tìm kiếm</p>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-sm flex-wrap">
            <span className="text-brand-muted inline-flex items-center gap-2 font-medium">
              <Filter size={14}/> Lọc:
            </span>
            {(["ALL","open","closed"] as const).map((s) => {
              const count = s === "ALL" ? feedbackCounts.total : s === "open" ? feedbackCounts.open : feedbackCounts.closed;
              return (
                <button 
                  key={s} 
                  onClick={() => setFeedbackFilter(s as any)} 
                  className={`px-4 py-2 rounded-xl border text-xs font-semibold transition-all duration-300 ${
                    feedbackFilter===s
                      ?"bg-gradient-to-r from-purple-600 to-purple-500 text-white border-purple-600 shadow-lg shadow-purple-200"
                      :"bg-white/80 backdrop-blur-sm text-brand-ink hover:bg-white hover:shadow-md"
                  }`}
                >
                  {s === "ALL" ? "Tất cả" : s === "open" ? "Đang mở" : "Đã đóng"} ({count})
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {feedbackView.map((fb) => (
              <div 
                key={fb.id} 
                className="group bg-white/80 backdrop-blur-sm rounded-2xl border border-brand p-6 shadow-sm hover:shadow-xl transition-all duration-300 hover:-translate-y-1"
              >
                <div className="flex items-start justify-between gap-3 mb-4">
                  <div className="flex-1">
                    <div className="font-bold text-brand-ink text-lg mb-1 group-hover:text-purple-600 transition-colors">
                      {fb.anonymous ? "🕵️ Góp ý ẩn danh" : "💬 Góp ý"}
                    </div>
                    <Badge 
                    variant="outline" 
                    className={`${
                      fb.status==='open'
                        ?'bg-gradient-to-r from-blue-100 to-indigo-100 text-blue-800 border-blue-200'
                        :'bg-gradient-to-r from-green-100 to-emerald-100 text-green-800 border-green-200'
                    } border font-semibold shadow-sm`}
                  >
                    {fb.status==='open'?'Đang mở':'Đã đóng'}
                  </Badge>
                    <div className="flex items-center gap-2 text-xs text-brand-muted">
                      <span className="inline-flex items-center gap-1">
                        <User size={12}/> #{fb.id}
                      </span>
                      <span>•</span>
                      <span className="inline-flex items-center gap-1">
                        <Calendar size={12}/> {toDate(fb.createdAt)}
                      </span>
                    </div>
                  </div>
                  
                </div>

                <p className="text-sm text-brand-muted line-clamp-3 min-h-[3.75rem] mb-4 leading-relaxed">
                  {fb.message}
                </p>

                {fb.images && fb.images.length > 0 && (
                  <div className="flex items-center gap-2 text-xs text-brand-muted mb-4 px-3 py-2 bg-brand-surface rounded-lg">
                    <ImageIcon size={14} className="text-purple-500"/>
                    <span className="font-medium">{fb.images.length} ảnh đính kèm</span>
                  </div>
                )}

                <div className="flex items-center justify-between pt-4 border-t border-gray-100">
                  <button 
                    onClick={() => openDetailFeedback(fb)} 
                    className="text-purple-600 text-sm font-semibold inline-flex items-center gap-1 hover:gap-2 transition-all group"
                  >
                    Chi tiết 
                    <ChevronRight className="text-purple-400 group-hover:text-purple-600" size={16}/>
                  </button>
                  <div className="inline-flex rounded-xl border border-brand bg-brand-surface overflow-hidden">
                    <button 
                      onClick={() => setFeedbackStatus(fb.id, 'open')} 
                      className={`px-3 py-1.5 text-xs font-medium transition-all ${
                        fb.status==='open'
                          ?'bg-gradient-to-r from-blue-100 to-indigo-100 text-blue-800'
                          :'hover:bg-white'
                      }`}
                    >
                      Mở
                    </button>
                    <button 
                      onClick={() => setFeedbackStatus(fb.id, 'closed')} 
                      className={`px-3 py-1.5 text-xs font-medium transition-all ${
                        fb.status==='closed'
                          ?'bg-gradient-to-r from-green-100 to-emerald-100 text-green-800'
                          :'hover:bg-white'
                      }`}
                    >
                      Đã đóng
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {feedbackView.length === 0 && (
            <div className="text-center py-16 bg-white/50 backdrop-blur-sm rounded-2xl border border-brand">
              <MessageCircle size={48} className="mx-auto text-gray-300 mb-4"/>
              <p className="text-brand-muted font-medium">Không tìm thấy góp ý nào</p>
              <p className="text-sm text-gray-400 mt-1">Thử thay đổi bộ lọc hoặc từ khóa tìm kiếm</p>
            </div>
          )}
        </div>
      )}

      <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
        <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto bg-white/95 backdrop-blur-xl border-brand">
          <DialogHeader>
            <div className="flex items-start justify-between gap-4">
              <div className="flex-1">
                <DialogTitle className="text-2xl font-bold bg-gradient-to-r from-indigo-600 to-purple-600 bg-clip-text text-transparent mb-2">
                  {selected?.kind === "INCIDENT" ? "Chi tiết sự cố" : selected?.kind === "FEEDBACK" ? "Chi tiết góp ý" : "Chi tiết"}
                </DialogTitle>
                <DialogDescription className="text-base">
                  {selected?.kind === "INCIDENT" 
                    ? selected.data.title 
                    : selected?.kind === "FEEDBACK" 
                    ? (selected.data.anonymous ? "🕵️ Góp ý ẩn danh" : "💬 Góp ý từ người dùng") 
                    : ""}
                </DialogDescription>
              </div>
              {selected?.kind === "INCIDENT" ? (
                <Badge 
                  variant="outline" 
                  className={`${
                    (selected as any).data.status==='pending'
                      ?'bg-gradient-to-r from-amber-100 to-orange-100 text-amber-800 border-amber-200'
                      : (selected as any).data.status==='in_progress'
                      ?'bg-gradient-to-r from-blue-100 to-indigo-100 text-blue-800 border-blue-200'
                      :'bg-gradient-to-r from-green-100 to-emerald-100 text-green-800 border-green-200'
                  } border font-semibold text-sm px-4 py-2`}
                >
                  {(selected as any).data.status==='pending'?'Chờ xử lý': (selected as any).data.status==='in_progress'?'Đang xử lý':'Đã xử lý'}
                </Badge>
              ) : selected?.kind === "FEEDBACK" ? (
                <Badge 
                  variant="outline" 
                  className={`${
                    (selected as any).data.status==='open'
                      ?'bg-gradient-to-r from-blue-100 to-indigo-100 text-blue-800 border-blue-200'
                      :'bg-gradient-to-r from-green-100 to-emerald-100 text-green-800 border-green-200'
                  } border font-semibold text-sm px-4 py-2`}
                >
                  {(selected as any).data.status==='open'?'Đang mở':'Đã đóng'}
                </Badge>
              ) : null}
            </div>
          </DialogHeader>

          {selected && (
            <div className="space-y-6 mt-4">
              {selected.kind === "INCIDENT" ? (
                <div className="space-y-4">
                  <div className="bg-gradient-to-br from-gray-50 to-gray-100 rounded-xl p-5 border border-brand">
                    <div className="text-sm font-semibold text-brand-ink mb-2 flex items-center gap-2">
                      <MessageCircle size={16} className="text-indigo-600"/>
                      Mô tả sự cố
                    </div>
                    <div className="text-sm text-brand-ink whitespace-pre-line leading-relaxed">
                      {selected.data.description || "(không có mô tả)"}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4 text-xs">
                    <div className="bg-white rounded-xl p-4 border border-brand">
                      <div className="text-brand-muted mb-1 flex items-center gap-2">
                        <User size={14}/>
                        Người báo cáo
                      </div>
                      <div className="font-semibold text-brand-ink">{selected.data.createdByUid}</div>
                    </div>
                    <div className="bg-white rounded-xl p-4 border border-brand">
                      <div className="text-brand-muted mb-1 flex items-center gap-2">
                        <Calendar size={14}/>
                        Thời gian tạo
                      </div>
                      <div className="font-semibold text-brand-ink">{toDate(selected.data.createdAt)}</div>
                    </div>
                    <div className="bg-white rounded-xl p-4 border border-brand">
                      <div className="text-brand-muted mb-1 flex items-center gap-2">
                        <Clock size={14}/>
                        Cập nhật gần nhất
                      </div>
                      <div className="font-semibold text-brand-ink">{toDate(selected.data.updatedAt)}</div>
                    </div>
                    <div className="bg-white rounded-xl p-4 border border-brand">
                      <div className="text-brand-muted mb-1">ID sự cố</div>
                      <div className="font-mono font-semibold text-brand-ink text-xs">{selected.data.id}</div>
                    </div>
                  </div>

                  {selected.data.images && selected.data.images.length > 0 ? (
                    <div className="space-y-3">
                      <div className="text-sm font-semibold text-brand-ink flex items-center gap-2">
                        <ImageIcon size={16} className="text-indigo-600"/>
                        Hình ảnh đính kèm ({selected.data.images.length})
                      </div>
                      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                        {selected.data.images.map((url, idx) => (
                          <div 
                            key={idx} 
                            className="relative group overflow-hidden rounded-xl border-2 border-brand hover:border-indigo-400 transition-all cursor-pointer"
                            onClick={() => setImageModal(url)}
                          >
                            <img 
                              src={url} 
                              alt={`img-${idx}`} 
                              className="w-full h-32 object-cover group-hover:scale-110 transition-transform duration-300" 
                            />
                            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-all flex items-center justify-center">
                              <div className="text-white opacity-0 group-hover:opacity-100 transition-opacity text-sm font-semibold">
                                🔍 Xem
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <div className="space-y-3">
                    <div className="text-sm font-semibold text-brand-ink">Thay đổi trạng thái</div>
                    <div className="inline-flex rounded-xl border-2 border-brand bg-brand-surface overflow-hidden">
                      <button 
                        onClick={() => setIncidentStatus(selected.data.id, 'pending')} 
                        className={`px-5 py-3 text-sm font-semibold transition-all ${
                          selected.data.status==='pending'
                            ?'bg-gradient-to-r from-amber-100 to-orange-100 text-amber-800'
                            :'hover:bg-white'
                        }`}
                      >
                        ⏳ Chờ xử lý
                      </button>
                      <button 
                        onClick={() => setIncidentStatus(selected.data.id, 'in_progress')} 
                        className={`px-5 py-3 text-sm font-semibold transition-all ${
                          selected.data.status==='in_progress'
                            ?'bg-gradient-to-r from-blue-100 to-indigo-100 text-blue-800'
                            :'hover:bg-white'
                        }`}
                      >
                        🔧 Đang xử lý
                      </button>
                      <button 
                        onClick={() => setIncidentStatus(selected.data.id, 'resolved')} 
                        className={`px-5 py-3 text-sm font-semibold transition-all ${
                          selected.data.status==='resolved'
                            ?'bg-gradient-to-r from-green-100 to-emerald-100 text-green-800'
                            :'hover:bg-white'
                        }`}
                      >
                        ✅ Đã xử lý
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="bg-gradient-to-br from-purple-50 to-indigo-50 rounded-xl p-5 border border-purple-200">
                    <div className="text-sm font-semibold text-purple-700 mb-2 flex items-center gap-2">
                      <MessageCircle size={16} className="text-purple-600"/>
                      Nội dung góp ý
                    </div>
                    <div className="text-sm text-brand-ink whitespace-pre-line leading-relaxed">
                      {selected.data.message}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4 text-xs">
                    <div className="bg-white rounded-xl p-4 border border-brand">
                      <div className="text-brand-muted mb-1 flex items-center gap-2">
                        <User size={14}/>
                        Người gửi
                      </div>
                      <div className="font-semibold text-brand-ink">
                        {selected.data.anonymous ? "🕵️ Ẩn danh" : selected.data.createdByUid}
                      </div>
                    </div>
                    <div className="bg-white rounded-xl p-4 border border-brand">
                      <div className="text-brand-muted mb-1 flex items-center gap-2">
                        <Calendar size={14}/>
                        Thời gian gửi
                      </div>
                      <div className="font-semibold text-brand-ink">{toDate(selected.data.createdAt)}</div>
                    </div>
                    <div className="bg-white rounded-xl p-4 border border-brand">
                      <div className="text-brand-muted mb-1 flex items-center gap-2">
                        <Clock size={14}/>
                        Cập nhật gần nhất
                      </div>
                      <div className="font-semibold text-brand-ink">{toDate(selected.data.updatedAt)}</div>
                    </div>
                    <div className="bg-white rounded-xl p-4 border border-brand">
                      <div className="text-brand-muted mb-1">ID góp ý</div>
                      <div className="font-mono font-semibold text-brand-ink text-xs">{selected.data.id}</div>
                    </div>
                  </div>

                  {selected.data.images && selected.data.images.length > 0 ? (
                    <div className="space-y-3">
                      <div className="text-sm font-semibold text-brand-ink flex items-center gap-2">
                        <ImageIcon size={16} className="text-purple-600"/>
                        Hình ảnh đính kèm ({selected.data.images.length})
                      </div>
                      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                        {selected.data.images.map((url, idx) => (
                          <div 
                            key={idx} 
                            className="relative group overflow-hidden rounded-xl border-2 border-brand hover:border-purple-400 transition-all cursor-pointer"
                            onClick={() => setImageModal(url)}
                          >
                            <img 
                              src={url} 
                              alt={`img-${idx}`} 
                              className="w-full h-32 object-cover group-hover:scale-110 transition-transform duration-300" 
                            />
                            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-all flex items-center justify-center">
                              <div className="text-white opacity-0 group-hover:opacity-100 transition-opacity text-sm font-semibold">
                                🔍 Xem
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  <div className="space-y-3">
                    <div className="text-sm font-semibold text-brand-ink">Thay đổi trạng thái</div>
                    <div className="inline-flex rounded-xl border-2 border-brand bg-brand-surface overflow-hidden">
                      <button 
                        onClick={() => setFeedbackStatus(selected.data.id, 'open')} 
                        className={`px-5 py-3 text-sm font-semibold transition-all ${
                          selected.data.status==='open'
                            ?'bg-gradient-to-r from-blue-100 to-indigo-100 text-blue-800'
                            :'hover:bg-white'
                        }`}
                      >
                        📬 Đang mở
                      </button>
                      <button 
                        onClick={() => setFeedbackStatus(selected.data.id, 'closed')} 
                        className={`px-5 py-3 text-sm font-semibold transition-all ${
                          selected.data.status==='closed'
                            ?'bg-gradient-to-r from-green-100 to-emerald-100 text-green-800'
                            :'hover:bg-white'
                        }`}
                      >
                        ✅ Đã đóng
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div className="space-y-3 bg-gradient-to-br from-amber-50 to-yellow-50 rounded-xl p-5 border border-amber-200">
                <label className="text-sm font-semibold text-amber-900 flex items-center gap-2">
                  📝 Ghi chú xử lý (nội bộ)
                </label>
                <textarea 
                  value={notes} 
                  onChange={(e) => setNotes(e.target.value)} 
                  rows={5} 
                  className="w-full border-2 border-amber-200 rounded-xl p-4 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400 focus:border-transparent transition-all bg-white" 
                  placeholder="Nhập ghi chú xử lý, tiến độ, nhân sự phụ trách, các bước đã thực hiện..." 
                />
                <p className="text-xs text-amber-700">
                  💡 Ghi chú này chỉ hiển thị cho quản trị viên và không được chia sẻ với người dùng
                </p>
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 mt-6">
            <Button 
              variant="outline" 
              onClick={() => setDetailOpen(false)}
              className="border-2 hover:bg-brand-surface transition-all"
            >
              Đóng
            </Button>
            <Button 
              onClick={saveNotes}
              className="bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white shadow-lg shadow-indigo-200 transition-all"
            >
              💾 Lưu ghi chú
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Image Modal */}
      <Dialog open={!!imageModal} onOpenChange={() => setImageModal(null)}>
        <DialogContent className="sm:max-w-4xl max-h-[90vh] p-0 bg-black/95 border-0">
          <div className="relative w-full h-full flex items-center justify-center p-4">
            <button
              onClick={() => setImageModal(null)}
              className="absolute top-4 right-4 z-50 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-sm flex items-center justify-center text-white transition-all"
            >
              ✕
            </button>
            {imageModal && (
              <img
                src={imageModal}
                alt="Preview"
                className="max-w-full max-h-[80vh] object-contain rounded-lg"
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
