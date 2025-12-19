import { NextResponse } from "next/server";
import { adminDb, adminAuth } from "@/config/firebaseAdmin";

export async function POST(req: Request) {
  try {
    const { uid } = await req.json();

    if (!uid) {
      return NextResponse.json({ error: "Thiếu UID" }, { status: 400 });
    }

    // Xóa user trong Firebase Authentication
    await adminAuth.deleteUser(uid);

    // Xóa document trong Firestore
    await adminDb.collection("staffs").doc(uid).delete();

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Lỗi xóa staff:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
