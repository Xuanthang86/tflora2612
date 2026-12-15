import { s } from './utils';

const DRIVE_ID_RE = /^[a-zA-Z0-9_-]{10,120}$/;
const MAX_DRIVE_IMG_BYTES = 12 * 1024 * 1024;

export function extractDriveFileId(raw: unknown): string {
  const v = s(raw, 1000).trim();
  if (!v) return '';

  const proxyMatch = /^\/api\/media\/gdrive\?(?:[^#]*&)?id=([a-zA-Z0-9_-]{10,120})(?:&|#|$)/i.exec(v);
  if (proxyMatch && DRIVE_ID_RE.test(proxyMatch[1])) return proxyMatch[1];

  if (!/^https?:\/\//i.test(v)) return '';
  let u: URL;
  try {
    u = new URL(v);
  } catch {
    return '';
  }
  const host = u.hostname.toLowerCase();
  let cand = '';

  if (host === 'drive.google.com' || host === 'docs.google.com') {
    const fileMatch = /\/file\/d\/([a-zA-Z0-9_-]{10,120})(?:\/|$)/i.exec(u.pathname);
    if (fileMatch) cand = fileMatch[1];
    else cand = u.searchParams.get('id') || '';
  } else if (host === 'drive.usercontent.google.com') {
    cand = u.searchParams.get('id') || '';
  } else if (/^lh\d+\.googleusercontent\.com$/i.test(host)) {
    const dMatch = /^(?:\/u\/\d+)?\/d\/([a-zA-Z0-9_-]{10,120})(?:[=/]|$)/i.exec(u.pathname);
    if (dMatch) cand = dMatch[1];
  }

  cand = cand.trim();
  return DRIVE_ID_RE.test(cand) ? cand : '';
}

export function isAllowedDriveHost(hostRaw: string): boolean {
  const host = String(hostRaw || '').toLowerCase();
  return (
    host === 'drive.google.com' ||
    host === 'docs.google.com' ||
    host === 'drive.usercontent.google.com' ||
    /^[a-z0-9-]+\.googleusercontent\.com$/i.test(host) ||
    /^[a-z0-9-]+\.ggpht\.com$/i.test(host)
  );
}

export function sniffImageMime(bytes: Uint8Array, rawContentType = ''): string {
  const ct = String(rawContentType || '').split(';')[0].trim().toLowerCase();
  if (bytes.length < 4) return '';
  // Reject HTML / XML / JSON payloads disguised or returned on permission pages
  const headText = String.fromCharCode(...bytes.slice(0, Math.min(32, bytes.length))).trimStart().toLowerCase();
  if (headText.startsWith('<!doctype') || headText.startsWith('<html') || headText.startsWith('<head')) {
    return '';
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) return 'image/gif';
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  if (ct.startsWith('image/') && !ct.includes('svg')) return ct;
  if (ct === 'image/svg+xml' && headText.includes('<svg')) return 'image/svg+xml';
  return '';
}

async function fetchSafeDriveUrl(startUrl: string, headers: Record<string, string> = {}): Promise<Response | null> {
  let target: URL;
  try {
    target = new URL(startUrl);
  } catch {
    return null;
  }
  for (let hop = 0; hop < 6; hop++) {
    if (target.protocol !== 'https:' || !isAllowedDriveHost(target.hostname)) {
      return null;
    }
    const res = await fetch(target.toString(), {
      method: 'GET',
      headers: {
        'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        ...headers,
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(12000),
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) return null;
      try {
        target = new URL(loc, target);
      } catch {
        return null;
      }
      continue;
    }
    return res;
  }
  return null;
}

function extractDriveConfirmUrl(html: string, fileId: string): string {
  const confirmMatch = /[?&]confirm=([a-zA-Z0-9_-]+)/i.exec(html) || /name="confirm"\s+value="([^"]+)"/i.exec(html);
  const uuidMatch = /[?&]uuid=([a-zA-Z0-9_-]+)/i.exec(html) || /name="uuid"\s+value="([^"]+)"/i.exec(html);
  if (!confirmMatch) return '';
  const qs = new URLSearchParams({
    id: fileId,
    export: 'download',
    confirm: confirmMatch[1],
  });
  if (uuidMatch) qs.set('uuid', uuidMatch[1]);
  return `https://drive.usercontent.google.com/download?${qs.toString()}`;
}

export async function fetchGoogleDriveImageBytes(
  fileIdRaw: string,
  oauthToken = ''
): Promise<{ ok: boolean; bytes?: Uint8Array; mime?: string; status: number; error?: string }> {
  const fileId = s(fileIdRaw, 120).trim();
  if (!DRIVE_ID_RE.test(fileId)) {
    return { ok: false, status: 400, error: 'Google Drive file ID không hợp lệ.' };
  }

  const publicCandidates = [
    `https://drive.google.com/uc?export=view&id=${encodeURIComponent(fileId)}`,
    `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}=s0`,
    `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`,
    `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}=w2400`,
    `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w2400`,
  ];

  let lastStatus = 404;
  let sawOversize = false;
  for (const url of publicCandidates) {
    try {
      let res = await fetchSafeDriveUrl(url);
      if (!res) continue;
      lastStatus = res.status;
      if (!res.ok) continue;

      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('text/html')) {
        const html = await res.text().catch(() => '');
        const confirmUrl = extractDriveConfirmUrl(html, fileId);
        if (confirmUrl) {
          res = await fetchSafeDriveUrl(confirmUrl);
          if (!res || !res.ok) continue;
        } else {
          continue;
        }
      }

      const lenHdr = Number(res.headers.get('content-length') || 0);
      if (lenHdr > MAX_DRIVE_IMG_BYTES) {
        sawOversize = true;
        continue;
      }

      const buf = await res.arrayBuffer();
      if (!buf.byteLength) continue;
      if (buf.byteLength > MAX_DRIVE_IMG_BYTES) {
        sawOversize = true;
        continue;
      }
      const bytes = new Uint8Array(buf);
      const mime = sniffImageMime(bytes, res.headers.get('content-type') || '');
      if (mime) {
        return { ok: true, bytes, mime, status: 200 };
      }
    } catch {
      // try next Drive strategy
    }
  }

  if (oauthToken) {
    try {
      const apiRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
        {
          headers: { authorization: `Bearer ${oauthToken}` },
          signal: AbortSignal.timeout(15000),
        }
      );
      lastStatus = apiRes.status;
      if (apiRes.ok) {
        const buf = await apiRes.arrayBuffer();
        if (buf.byteLength > 0 && buf.byteLength <= MAX_DRIVE_IMG_BYTES) {
          const bytes = new Uint8Array(buf);
          const mime = sniffImageMime(bytes, apiRes.headers.get('content-type') || '');
          if (mime) {
            return { ok: true, bytes, mime, status: 200 };
          }
        }
      }
    } catch {}
  }

  if (sawOversize) {
    return { ok: false, status: 413, error: 'Ảnh Google Drive vượt quá giới hạn dung lượng 12MB.' };
  }

  return {
    ok: false,
    status: lastStatus === 401 || lastStatus === 403 ? 403 : 404,
    error: 'Không tải được ảnh từ liên kết Google Drive (kiểm tra quyền chia sẻ công khai "Bất kỳ ai có đường liên kết").',
  };
}
