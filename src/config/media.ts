// Cloudinary config for web-admin (uses unsigned upload)
// Prefer environment variables:
// - NEXT_PUBLIC_CLOUDINARY_URL: cloudinary://<api_key>:<ignored>@<cloud_name>
// - NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME
// - NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET
// - NEXT_PUBLIC_CLOUDINARY_API_KEY

function parseCloudinaryUrl(u?: string) {
  if (!u || typeof u !== 'string') return {} as any;
  const m = u.match(/^cloudinary:\/\/([^:]+):([^@]+)@([^\/?#]+)/i);
  if (!m) return {} as any;
  const [, apiKey, _ignored, cloudName] = m;
  return { apiKey, cloudName } as any;
}

const urlConf = parseCloudinaryUrl(process.env.NEXT_PUBLIC_CLOUDINARY_URL);

const defaults = {
  cloudName: 'dktzlyu8i',
  uploadPreset: 'ml_default',
  apiKey: '833233694294787',
};

export const CLOUDINARY = {
  cloudName:
    process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || (urlConf as any).cloudName || defaults.cloudName,
  uploadPreset:
    process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET || defaults.uploadPreset,
  apiKey: process.env.NEXT_PUBLIC_CLOUDINARY_API_KEY || (urlConf as any).apiKey || defaults.apiKey,
  enabled: (process.env.NEXT_PUBLIC_CLOUDINARY_ENABLED || 'true') !== 'false',
};

