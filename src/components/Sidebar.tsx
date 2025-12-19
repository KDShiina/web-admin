"use client";

import AdminMenu from "./AdminMenu";
import { LifeBuoy, LogOut, Sparkles } from "lucide-react";
import { signOut } from "firebase/auth";
import { auth } from "@/config/firebase";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

type SidebarProps = {
  role: number;
};

const LOGO_SRC =
  "https://www.midoripark-theglory.com/assets/img/common/logo_shine.png";

export default function Sidebar({ role }: SidebarProps) {
  const router = useRouter();

  const handleLogout = async () => {
    try {
      await signOut(auth);
      router.push("/login");
    } catch (error) {
      console.error("Đăng xuất thất bại:", error);
    }
  };

  return (
    <aside
      className="
        hidden lg:flex
        w-[320px] xl:w-[340px]
        shrink-0
        border-r border-white/40
        bg-white/80
        backdrop-blur-xl
        text-[var(--brand-ink)]
        h-screen
        overflow-y-auto
      "
    >
      <div className="flex flex-col flex-1 px-5 py-6 space-y-6">
        {/* Card logo + tiêu đề */}
        <div
          className="relative rounded-3xl p-6 pt-8 text-white shadow-[0_25px_60px_rgba(4,20,12,0.18)]"
          style={{ backgroundColor: "var(--brand-action)" }}
        >
          <div className="relative flex flex-col items-center text-center gap-3">
            <img
              src={LOGO_SRC}
              alt="Midoripark The Glory"
              className="h-12 w-auto object-contain drop-shadow-[0_6px_18px_rgba(0,0,0,0.35)]"
            />
            <div className="space-y-1">
              <p className="text-xs uppercase tracking-[0.4em] text-white/80">
                Midoripark
              </p>
              <h1 className="text-xl font-semibold tracking-wide">The Glory</h1>
            </div>
          </div>
          <p className="relative mt-6 text-sm text-white/80">
            {role === 1 ? "Quản trị trung tâm chung cư" : "Không gian nhân sự"}
          </p>
        </div>

        {/* Menu chính */}
        <AdminMenu role={role} />

        {/* Khu vực dưới cùng */}
        <div className="space-y-4 mt-auto">
          <div className="glass-panel-hover p-4 rounded-2xl flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-[var(--brand-action-soft)] text-[var(--brand-action)] flex items-center justify-center">
              <LifeBuoy className="size-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[var(--brand-ink)]">
                Trung tâm hỗ trợ
              </p>
              <p className="text-xs text-[var(--brand-ink-muted)]">
                Luôn sẵn sàng 24/7 cho mọi yêu cầu.
              </p>
            </div>
          </div>

          <Button
            variant="outline"
            onClick={handleLogout}
            className="w-full justify-between rounded-2xl text-[var(--brand-ink)]"
          >
            Đăng xuất
            <LogOut className="size-4" />
          </Button>

          <div className="glass-panel-hover p-4 rounded-2xl flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[var(--brand-action)] text-white flex items-center justify-center">
              <Sparkles className="size-4" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[var(--brand-ink)]">
                Trạng thái hệ thống
              </p>
              <p className="text-xs text-[var(--brand-ink-muted)]">
                Duy trì ổn định, không có cảnh báo.
              </p>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}
