"use client";

import EncodedLink from "@/components/EncodedLink";
import React, { useEffect, useMemo, useState } from "react";
import { getAuth } from "firebase/auth";
import { db } from "@/config/firebase";
import { collection, doc as fsDoc, getDoc, onSnapshot, query, where } from "firebase/firestore";
import {
  Users,
  UserCheck,
  Bell,
  AlertTriangle,
  Car,
  ShoppingCart,
  MessageCircle,
  BarChart3,
  ChevronRight,
  Receipt,
  Calendar,
  UserPlus,
  Search,
  UserCog,
  BadgeCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";

type Item = {
  href: string;
  label: string;
  icon: React.ComponentType<any>;
  accent: string;
  accentSoft: string;
  description: string;
};

export default function AdminMenu({ role }: { role: number }) {
  // ===== Lấy thông tin người dùng (chỉ dùng khi role=2) =====
  type MiniUser = { position?: string; department?: string };
  const [me, setMe] = useState<MiniUser | null>(null);
  const [expectedCount, setExpectedCount] = useState<number | null>(null);

  useEffect(() => {
    if (role !== 2) return;
    const u = getAuth().currentUser;
    if (!u) return;
    (async () => {
      try {
        const snap = await getDoc(fsDoc(db, "users", u.uid));
        if (snap.exists()) {
          const d = snap.data() as any;
          setMe({
            position: d.position || d.roleName || "",
            department: d.department || "",
          });
        }
      } catch {
        // ignore
      }
    })();
  }, [role]);

  // Badge "khách dự kiến" cho bộ phận an ninh/giữ xe
  useEffect(() => {
    const u = getAuth().currentUser;
    if (!u) return;
    const col = collection(db, "visitors");
    const dept = (me?.department || "").trim();
    const q = dept
      ? query(col, where("status", "==", "expected"), where("department", "==", dept))
      : query(col, where("status", "==", "expected"));
    const unsub = onSnapshot(
      q,
      (snap) => setExpectedCount(snap.size),
      () => setExpectedCount(null)
    );
    return () => unsub();
  }, [me?.department]);

  const isHead = useMemo(
    () => (me?.position || "").toLowerCase() === "trưởng phòng",
    [me]
  );

  const deptQuery = me?.department
    ? `?department=${encodeURIComponent(me.department)}`
    : "";

  const normalize = (s: string) =>
    s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

  const baseLinkClass =
    "group flex items-center gap-3 px-4 py-3 rounded-2xl border border-white/40 bg-white/70 text-[var(--brand-ink)] hover:border-[var(--brand-border)] hover:-translate-y-0.5 hover:bg-white transition-all duration-300 shadow-[0_14px_32px_rgba(4,20,12,0.08)]";

  const deptGroup = useMemo(() => {
    if (role !== 2) return "all";
    const d = normalize(me?.department || "");
    if (d.includes("ky thuat") || d.includes("kỹ thuật") || d.includes("bao tri") || d.includes("bảo trì"))
      return "technical";
    if (d.includes("an ninh") || d.includes("giu xe") || d.includes("giữ xe") || d.includes("bao ve"))
      return "security";
    if (d.includes("cskh") || d.includes("cham soc") || d.includes("chăm sóc") || d.includes("khach hang"))
      return "cskh";
    if (
      d.includes("hanh chinh") ||
      d.includes("quan ly") ||
      d.includes("quản lý") ||
      d.includes("ke toan") ||
      d.includes("kế toán") ||
      d.includes("le tan")
    )
      return "admin";
    return "general";
  }, [role, me?.department]);

  // ===== Danh mục đầy đủ các trang =====
  const accent = "var(--brand-action-strong)";
  const accentSoft = "rgba(13,59,36,0.08)";

  const sectionsAll: { title: string; items: Item[] }[] = [
    {
      title: "Quản lý – Hành chính",
      items: [
        {
          href: "/admin/residents",
          label: "Cư dân & căn hộ",
          icon: Users,
          accent,
          accentSoft,
          description: "Thông tin cư dân, hộ gia đình, trạng thái căn hộ",
        },
        {
          href: "/admin/billing",
          label: "Hóa đơn cư dân",
          icon: Receipt,
          accent,
          accentSoft,
          description: "Dòng tiền, công nợ và lịch sử thanh toán",
        },
        {
          href: "/admin/staff",
          label: "Quản lý nhân viên",
          icon: UserCheck,
          accent,
          accentSoft,
          description: "Phân quyền, hồ sơ và chấm công",
        },
        {
          href: "/staff/roster",
          label: "Lịch làm việc nhân viên",
          icon: Users,
          accent,
          accentSoft,
          description: "Quản lý ca trực cho toàn bộ đội ngũ",
        },
        {
          href: "/staff/visitors",
          label: "Quản lý khách",
          icon: BadgeCheck,
          accent,
          accentSoft,
          description: "Quản lý khách ra - vào",
        },
      ],
    },
    {
      title: "Kỹ thuật – Bảo trì",
      items: [
        {
          href: "/admin/reports",
          label: "Báo cáo - Sự cố",
          icon: AlertTriangle,
          accent,
          accentSoft,
          description: "Tiếp nhận, phân loại và theo dõi tiến độ xử lý",
        },
      ],
    },
    {
      title: "An ninh – Giữ xe",
      items: [
        {
          href: "/admin/parking-cards",
          label: "Quản lý bãi đậu xe",
          icon: Car,
          accent,
          accentSoft,
          description: "Quản lý thẻ, phương tiện và phân bổ vị trí",
        },
      ],
    },
    {
      title: "Chăm sóc cư dân (CSKH)",
      items: [
        {
          href: "/admin/notification",
          label: "Thông báo",
          icon: Bell,
          accent,
          accentSoft,
          description: "Truyền thông nội bộ và cảnh báo khẩn",
        },
        {
          href: "/admin/community",
          label: "Tính năng cộng đồng",
          icon: ShoppingCart,
          accent,
          accentSoft,
          description: "Chương trình cư dân, ưu đãi dịch vụ",
        },
        {
          href: "/staff/search",
          label: "Tra cứu thông tin",
          icon: Search,
          accent,
          accentSoft,
          description: "Kho dữ liệu hỗ trợ chăm sóc cư dân",
        },
      ],
    },
    {
      title: "IT / Hệ thống",
      items: [
        {
          href: "/admin/statistical",
          label: "Báo cáo & thống kê",
          icon: BarChart3,
          accent,
          accentSoft,
          description: "Dashboard tổng quan và dữ liệu realtime",
        },
        {
          href: "/admin/chatbot",
          label: "AI Chatbot hỗ trợ",
          icon: MessageCircle,
          accent,
          accentSoft,
          description: "Trợ lý AI giải đáp và tự động hoá yêu cầu",
        },
      ],
    },
  ];

  // ===== Lựa chọn phần hiển thị theo role / phòng ban =====
  const visibleSections = useMemo(() => {
    if (role === 1) return sectionsAll;
    const pick = (title: string) => sectionsAll.find((s) => s.title === title)?.items || [];
    const map: Record<string, { title: string; items: Item[] }[]> = {
      admin: [{ title: "Quản lý – Hành chính", items: pick("Quản lý – Hành chính") }],
      technical: [{ title: "Kỹ thuật – Bảo trì", items: pick("Kỹ thuật – Bảo trì") }],
      security: [{ title: "An ninh – Giữ xe", items: pick("An ninh – Giữ xe") }],
      cskh: [{ title: "Chăm sóc cư dân (CSKH)", items: pick("Chăm sóc cư dân (CSKH)") }],
      general: [], // không thuộc nhóm nào → không hiện khu quản trị
      all: sectionsAll,
    };
    return map[deptGroup] || [];
  }, [role, deptGroup]);

  return (
    <nav className="space-y-8">
      {role === 2 && (
        <div className="glass-panel p-5 rounded-3xl space-y-4">
          <div>
            <p className="app-section-title">Tiện ích nội bộ</p>
            <h2 className="text-lg font-semibold text-[var(--brand-ink)]">Không gian nhân sự</h2>
          </div>

          {isHead && me?.department && (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-white/60 bg-white/70 text-xs text-[var(--brand-ink)]">
              <span className="font-semibold">Trưởng phòng</span> • {me.department}
            </div>
          )}

          <ul className="space-y-2">
            {isHead && (
              <>
                <li>
                  <EncodedLink href={`/staff/schedule${deptQuery}`} className={baseLinkClass}>
                    <div className="w-10 h-10 rounded-2xl bg-[var(--brand-action-soft)] text-[var(--brand-action)] flex items-center justify-center">
                      <Calendar size={18} />
                    </div>
                    <span className="font-medium text-sm flex-1 min-w-0 truncate">Lịch ca phòng ban</span>
                    <ChevronRight size={16} className="text-[var(--brand-ink-muted)] group-hover:translate-x-1 transition-all duration-300" />
                  </EncodedLink>
                </li>
                <li>
                  <EncodedLink href={`/staff/roster${deptQuery}`} className={baseLinkClass}>
                    <div className="w-10 h-10 rounded-2xl bg-[var(--brand-action-soft)] text-[var(--brand-action)] flex items-center justify-center">
                      <UserCog size={18} />
                    </div>
                    <span className="font-medium text-sm flex-1 min-w-0 truncate">Sắp xếp ca trực</span>
                    <ChevronRight size={16} className="text-[var(--brand-ink-muted)] group-hover:translate-x-1 transition-all duration-300" />
                  </EncodedLink>
                </li>
              </>
            )}

            <li>
              <EncodedLink href="/staff/tasks" className={baseLinkClass}>
                <div className="w-10 h-10 rounded-2xl bg-[var(--brand-action-soft)] text-[var(--brand-action)] flex items-center justify-center">
                  <Calendar size={18} />
                </div>
                <span className="font-medium text-sm flex-1 min-w-0 truncate">Lịch làm việc</span>
                <ChevronRight size={16} className="text-[var(--brand-ink-muted)] group-hover:translate-x-1 transition-all duration-300" />
              </EncodedLink>
            </li>

            {deptGroup === "security" && (
              <li>
                <EncodedLink href="/staff/visitors" className={baseLinkClass}>
                  <div className="w-10 h-10 rounded-2xl bg-[var(--brand-action-soft)] text-[var(--brand-action)] flex items-center justify-center">
                    <UserPlus size={18} />
                  </div>
                  <span className="font-medium text-sm flex-1 min-w-0 truncate">Quản lý khách ra vào</span>
                  {typeof expectedCount === "number" && expectedCount > 0 && (
                    <Badge variant="secondary" className="bg-rose-100 text-rose-600 border-rose-200 text-[11px]">
                      {expectedCount}
                    </Badge>
                  )}
                  <ChevronRight size={16} className="text-[var(--brand-ink-muted)] group-hover:translate-x-1 transition-all duration-300" />
                </EncodedLink>
              </li>
            )}

            <li>
              <EncodedLink href="/staff/search" className={baseLinkClass}>
                <div className="w-10 h-10 rounded-2xl bg-[var(--brand-action-soft)] text-[var(--brand-action)] flex items-center justify-center">
                  <Search size={18} />
                </div>
                <span className="font-medium text-sm flex-1 min-w-0 truncate">Tra cứu thông tin</span>
                <ChevronRight size={16} className="text-[var(--brand-ink-muted)] group-hover:translate-x-1 transition-all duration-300" />
              </EncodedLink>
            </li>
          </ul>
        </div>
      )}

      {visibleSections.length > 0 && (
        <div className="space-y-5">
          <div>
            <p className="app-section-title">Khu quản trị</p>
            <h2 className="text-lg font-semibold text-[var(--brand-ink)]">Trung tâm điều phối</h2>
          </div>

          {visibleSections.map((sec) => (
            <div key={sec.title} className="space-y-3">
              <div className="text-xs font-semibold uppercase tracking-wide text-[var(--brand-ink-muted)] px-1">
                {sec.title}
              </div>
              <ul className="space-y-3">
                {sec.items.map((item) => {
                  const Icon = item.icon as any;
                  const isParking = item.href === "/admin/parking-cards";
                  return (
                    <li key={item.href}>
                      <EncodedLink
                        href={item.href}
                        className="block glass-panel-hover rounded-3xl border border-white/50 px-4 py-4">
                        <div className="flex items-start gap-3">
                          <div
                            className="w-12 h-12 rounded-2xl flex items-center justify-center"
                            style={{ background: item.accentSoft }}
                          >
                            <Icon size={20} style={{ color: item.accent }} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-semibold text-[var(--brand-ink)]">{item.label}</p>
                            <p className="text-xs text-[var(--brand-ink-muted)]">{item.description}</p>
                          </div>
                          {isParking && typeof expectedCount === "number" && expectedCount > 0 && (
                            <Badge variant="secondary" className="bg-rose-100 text-rose-600 border-rose-200 text-[11px] mr-1">
                              {expectedCount}
                            </Badge>
                          )}
                          <ChevronRight
                            size={18}
                            className="text-[var(--brand-ink-muted)] group-hover:translate-x-1 transition-all duration-300"
                          />
                        </div>
                      </EncodedLink>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </nav>
  );
}
