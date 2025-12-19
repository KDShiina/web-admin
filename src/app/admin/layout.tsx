"use client";

import { ReactNode, useEffect, useMemo, useState } from "react";
import { auth, db } from "@/config/firebase";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { useRouter } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import { Bell, Search, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";

type Profile = {
  name: string;
  department?: string;
};

const LOGO_SRC = "https://www.midoripark-theglory.com/assets/img/common/logo_shine.png";

export default function AdminLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState<number | null>(null);
  const [profile, setProfile] = useState<Profile>({ name: "Quản trị viên" });

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        router.push("/login");
        return;
      }

      const userDoc = await getDoc(doc(db, "users", user.uid));
      if (userDoc.exists()) {
        const data = userDoc.data() as any;
        setRole(data.role);
        setProfile({
          name: data.fullName || data.name || "Quản trị viên",
          department: data.department || data.roleName,
        });
      } else {
        router.push("/login");
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, [router]);

  const initials = useMemo(() => {
    const parts = profile.name?.split(" ").filter(Boolean) || [];
    if (!parts.length) return "AD";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }, [profile.name]);

  if (loading) return <p className="p-8">Đang tải...</p>;
  if (!role) return null;
  if (role !== 1) {
    // Not admin (IT/system). Redirect to staff area
    if (typeof window !== "undefined") window.location.href = "/staff/tasks";
    return null;
  }

  return (
    <div className="flex h-screen bg-gray-50">
      <Sidebar role={role} />
        <main className="flex-1 overflow-y-auto">
          <div className="max-w-6xl w-full mx-auto space-y-10">{children}</div>
        </main>
    </div>
  );
}
