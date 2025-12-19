import nodemailer from "nodemailer";

interface MailOptions {
  to: string;
  subject: string;
  html: string;
}

export default async function sendMail({ to, subject, html }: MailOptions) {
  try {
    // Tạo transporter với Gmail
    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: process.env.MAIL_USER, // Gmail
        pass: process.env.MAIL_PASS, // App password
      },
    });

    // Gửi mail
    const info = await transporter.sendMail({
      from: `"Apartment Management" <${process.env.MAIL_USER}>`,
      to,
      subject,
      html,
    });

    console.log("📧 Email sent: %s", info.messageId);
    return info;
  } catch (error) {
    console.error("❌ Email send failed:", error);
    throw error;
  }
}
