import { NextResponse } from "next/server";
import { adminDb, adminAuth } from "@/config/firebaseAdmin";
import admin from "firebase-admin";
import sendMail from "@/lib/sendMail";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      fullName,
      email,
      password,
      phone,
      cccd,
      dob,
      address,
      department,
      position,
    } = body;

    // Validation
    if (!email || !password) {
      return NextResponse.json({ error: "Thiếu email hoặc mật khẩu" }, { status: 400 });
    }
    if (!fullName) {
      return NextResponse.json({ error: "Thiếu họ tên" }, { status: 400 });
    }

    // 1️⃣ Tạo user trong Firebase Auth
    const userRecord = await adminAuth.createUser({
      email,
      password,
      displayName: fullName,
    });

    // 2️⃣ Lưu Firestore đầy đủ thông tin
    await adminDb.collection("users").doc(userRecord.uid).set({
      uid: userRecord.uid,
      fullName,
      email,
      phone: phone || "",
      cccd: cccd || "",
      dob: dob || "",
      address: address || "",
      role: 2, // nhân viên
      department: department || "",
      position: position || "",
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    // 3️⃣ Gửi email thông báo
    try {
      await sendMail({
        to: email,
        subject: "Tài khoản nhân viên mới",
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <h2>Chào mừng bạn đến với hệ thống!</h2>
            <p>Xin chào <strong>${fullName}</strong>,</p>
            <p>Bạn đã được tạo tài khoản nhân viên với thông tin sau:</p>
            <div style="background-color: #f0fff8; padding: 15px; border-radius: 5px; margin: 20px 0;">
              <p><strong>Email:</strong> ${email}</p>
              <p><strong>Mật khẩu:</strong> ${password}</p>
              ${department ? `<p><strong>Phòng ban:</strong> ${department}</p>` : ""}
              ${position ? `<p><strong>Chức vụ:</strong> ${position}</p>` : ""}
            </div>
            <p>Vui lòng đăng nhập và đổi mật khẩu sau lần đăng nhập đầu tiên.</p>
            <p>Trân trọng,<br/>Ban quản trị</p>
          </div>
        `,
      });
    } catch (emailError) {
      console.error("Email sending failed:", emailError);
    }

    return NextResponse.json({
      success: true,
      message: "Tạo nhân viên thành công",
      uid: userRecord.uid,
    });
  } catch (err: any) {
    console.error("createStaff error:", err);

    if (err.code === "auth/email-already-exists") {
      return NextResponse.json({ error: "Email đã tồn tại trong hệ thống" }, { status: 400 });
    }
    if (err.code === "auth/invalid-email") {
      return NextResponse.json({ error: "Email không hợp lệ" }, { status: 400 });
    }
    if (err.code === "auth/weak-password") {
      return NextResponse.json({ error: "Mật khẩu quá yếu (tối thiểu 6 ký tự)" }, { status: 400 });
    }

    return NextResponse.json({ error: `Lỗi tạo nhân viên: ${err.message}` }, { status: 500 });
  }
}
