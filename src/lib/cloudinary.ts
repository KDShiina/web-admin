import { CLOUDINARY } from "@/config/media";

export async function uploadToCloudinaryBrowser(file: File): Promise<string> {
  if (!CLOUDINARY.enabled) throw new Error("Cloudinary disabled");
  if (!CLOUDINARY.cloudName || !CLOUDINARY.uploadPreset) throw new Error("Thiếu cấu hình Cloudinary");

  const form = new FormData();
  form.append("file", file);
  form.append("upload_preset", CLOUDINARY.uploadPreset);
  if (CLOUDINARY.apiKey) form.append("api_key", CLOUDINARY.apiKey);

  const url = `https://api.cloudinary.com/v1_1/${CLOUDINARY.cloudName}/image/upload`;
  const res = await fetch(url, { method: "POST", body: form });
  const data = await res.json();
  if (!res.ok) {
    const msg = data?.error?.message || data?.message || `Upload failed (${res.status})`;
    throw new Error(msg);
  }
  return data.secure_url || data.url;
}

