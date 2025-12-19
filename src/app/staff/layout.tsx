"use client";

import { ReactNode, useEffect, useMemo, useState } from "react";
import { auth, db } from "@/config/firebase";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { usePathname, useRouter } from "next/navigation";
import Sidebar from "@/components/Sidebar";

export default function AdminLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState<number | null>(null);
  const [department, setDepartment] = useState<string>("");

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        router.push("/login");
        return;
      }

      const userDoc = await getDoc(doc(db, "users", user.uid));
      if (userDoc.exists()) {
        const d = userDoc.data() as any;
        setRole(d.role);
        setDepartment(String(d.department || ""));
      } else {
        router.push("/login");
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, [router]);

  const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const deptGroup = useMemo(() => {
    const d = normalize(department || "");
    if (d.includes('ky thuat') || d.includes('kỹ thuật') || d.includes('bao tri') || d.includes('bảo trì')) return 'technical';
    if (d.includes('an ninh') || d.includes('giu xe') || d.includes('giữ xe') || d.includes('bao ve')) return 'security';
    if (d.includes('ve sinh') || d.includes('canh quan') || d.includes('cảnh quan')) return 'cleaning';
    if (d.includes('cskh') || d.includes('cham soc') || d.includes('chăm sóc') || d.includes('khach hang')) return 'cskh';
    if (d.includes('hanh chinh') || d.includes('quản lý') || d.includes('quan ly') || d.includes('le tan') || d.includes('kế toán') || d.includes('ke toan')) return 'admin';
    return 'general';
  }, [department]);

  // Allowed staff paths by department group
  const allowed = useMemo(() => {
    const base = ['/staff/tasks', '/staff/search'];
    const map: Record<string, string[]> = {
      technical: [...base, '/staff/incidents', '/staff/roster', '/staff/schedule'],
      security:  [...base, '/staff/visitors', '/staff/roster', '/staff/schedule'],
      cleaning:  [...base, '/staff/incidents', '/staff/roster', '/staff/schedule'],
      cskh:      [...base, '/staff/incidents', '/staff/roster', '/staff/schedule'],
      admin:     [...base, '/staff/visitors', '/staff/incidents', '/staff/roster', '/staff/schedule'],
      general:   [...base, '/staff/visitors', '/staff/incidents', '/staff/roster', '/staff/schedule'],
    };
    return map[deptGroup] || map.general;
  }, [deptGroup]);

  // Enforce department-allowed staff routes (ignore query string + trailing slashes)
  useEffect(() => {
    if (loading) return;
    if (role && role !== 1) {
      const normalize = (p: string) => (p || '').split('?')[0].replace(/\/+$/, '') || '/staff/tasks';
      const current = normalize(typeof window !== 'undefined' ? window.location.pathname : (pathname || ''));
      const allowList = allowed.map(normalize);
      const ok = allowList.some(a => current === a || current.startsWith(a + '/')) || current === '/staff';
      if (!ok) {
        router.replace(allowList[0] || '/staff/tasks');
      }
    }
  }, [loading, role, pathname, allowed, router]);

  if (loading) return <p className="p-8">Loading...</p>;
  if (!role) return null;

  return (
    <div className="flex h-screen overflow-hidden">
      {/* Thanh nav cố định */}
      <Sidebar role={role} />

      {/* Nội dung thay đổi theo route con */}
      <main className="flex-1 p-8 overflow-y-auto">{children}</main>
    </div>
  );
}
