// مساعدات حفظ ومشاركة صور التقارير اليومية — يدعم جسر أندرويد الأصلي (TahaFiles) والمتصفحات وiOS

interface NativeFilesBridge {
  savePng?: (base64Data: string, filename: string) => string;
  saveTextFile?: (base64Data: string, filename: string, mimeType: string) => string;
  sharePng?: (base64Data: string, filename: string, text: string) => string;
  sharePngToPhone?: (base64Data: string, filename: string, phone: string, text: string) => string;
}

interface NativeFileResult {
  ok?: boolean;
  location?: string;
  mode?: string;
  error?: string;
}

function getNativeFilesBridge(): NativeFilesBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = (window as unknown as { TahaFiles?: NativeFilesBridge }).TahaFiles;
  return bridge ?? null;
}

export function hasNativeFileBridge(): boolean {
  const bridge = getNativeFilesBridge();
  return !!(bridge && (typeof bridge.savePng === 'function' || typeof bridge.sharePng === 'function'));
}

export function sanitizePngFilename(name: string): string {
  const cleaned = name.trim().replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.\.+/g, '_');
  const base = !cleaned || cleaned === '.' ? `report-${Date.now()}.png` : cleaned;
  return base.toLowerCase().endsWith('.png') ? base : `${base}.png`;
}

export function normalizeWaDigits(phone: string): string {
  let digits = (phone || '').replace(/[^0-9]/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  return digits;
}

export function buildWaLink(phone: string, text: string): string | null {
  const digits = normalizeWaDigits(phone);
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        const idx = reader.result.indexOf(',');
        resolve(idx >= 0 ? reader.result.slice(idx + 1) : reader.result);
      } else {
        reject(new Error('تعذّرت قراءة بيانات الصورة.'));
      }
    };
    reader.onerror = () => reject(new Error('تعذّرت قراءة بيانات الصورة.'));
    reader.readAsDataURL(blob);
  });
}

function parseBridgeResult(raw: string): NativeFileResult {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as NativeFileResult) : {};
  } catch {
    return {};
  }
}

export type SavePngOutcome =
  | { ok: true; method: 'native' | 'browser'; message: string }
  | { ok: false; message: string };

export async function savePngReport(blob: Blob, filename: string): Promise<SavePngOutcome> {
  const safeName = sanitizePngFilename(filename);
  const bridge = getNativeFilesBridge();

  if (bridge && typeof bridge.savePng === 'function') {
    try {
      const b64 = await blobToBase64(blob);
      const res = parseBridgeResult(bridge.savePng(b64, safeName));
      if (res.ok) {
        return {
          ok: true,
          method: 'native',
          message: 'تم حفظ صورة التقرير في معرض الصور (MasjidTaha).',
        };
      }
      return {
        ok: false,
        message: res.error || 'تعذّر حفظ الصورة في المعرض.',
      };
    } catch {
      return { ok: false, message: 'تعذّر حفظ الصورة في المعرض.' };
    }
  }

  // Web browsers & iOS fallback
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = safeName;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 2500);
    return {
      ok: true,
      method: 'browser',
      message: 'تم تنزيل صورة التقرير اليومي.',
    };
  } catch {
    return { ok: false, message: 'تعذّر تنزيل الصورة على هذا الجهاز.' };
  }
}

export type SharePngOutcome =
  | { ok: true; method: 'native' | 'web-file' | 'web-text' | 'clipboard'; message?: string }
  | { ok: false; cancelled?: boolean; message: string };

export async function sharePngReport(
  blob: Blob,
  filename: string,
  title: string,
  text: string,
): Promise<SharePngOutcome> {
  const safeName = sanitizePngFilename(filename);
  const bridge = getNativeFilesBridge();

  if (bridge && typeof bridge.sharePng === 'function') {
    try {
      const b64 = await blobToBase64(blob);
      const res = parseBridgeResult(bridge.sharePng(b64, safeName, text));
      if (res.ok) {
        return { ok: true, method: 'native' };
      }
      return {
        ok: false,
        message: res.error || 'تعذّر فتح نافذة المشاركة.',
      };
    } catch {
      return { ok: false, message: 'تعذّر فتح نافذة المشاركة.' };
    }
  }

  if (typeof navigator !== 'undefined') {
    try {
      const file = new File([blob], safeName, { type: 'image/png' });
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        await navigator.share({ title, text, files: [file] });
        return { ok: true, method: 'web-file' };
      }
    } catch (e) {
      if (e && typeof e === 'object' && 'name' in e && (e as { name?: unknown }).name === 'AbortError') {
        return { ok: false, cancelled: true, message: '' };
      }
    }

    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, text });
        return { ok: true, method: 'web-text' };
      } catch (e) {
        if (e && typeof e === 'object' && 'name' in e && (e as { name?: unknown }).name === 'AbortError') {
          return { ok: false, cancelled: true, message: '' };
        }
      }
    }

    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return {
          ok: true,
          method: 'clipboard',
          message: 'تم نسخ ملخص التقرير النصي (المشاركة غير مدعومة في هذا المتصفح).',
        };
      } catch {
        // fall through
      }
    }
  }

  return { ok: false, message: 'تعذّرت مشاركة التقرير على هذا الجهاز.' };
}

export async function sharePngToParentWhatsapp(
  blob: Blob,
  filename: string,
  phone: string,
  text: string,
): Promise<{ ok: true; method: 'native-whatsapp' | 'native-chooser' | 'wa-link'; message?: string } | { ok: false; message: string }> {
  const digits = normalizeWaDigits(phone);
  if (!digits) {
    return { ok: false, message: 'لا يوجد رقم هاتف صالح لولي الأمر.' };
  }
  const safeName = sanitizePngFilename(filename);
  const bridge = getNativeFilesBridge();

  if (bridge && typeof bridge.sharePngToPhone === 'function') {
    try {
      const b64 = await blobToBase64(blob);
      const res = parseBridgeResult(bridge.sharePngToPhone(b64, safeName, digits, text));
      if (res.ok) {
        return {
          ok: true,
          method: res.mode === 'chooser' ? 'native-chooser' : 'native-whatsapp',
          message:
            res.mode === 'chooser'
              ? 'واتساب غير مثبّت — فُتحت نافذة المشاركة مع صورة التقرير.'
              : undefined,
        };
      }
      return { ok: false, message: res.error || 'تعذّر فتح واتساب لإرسال التقرير.' };
    } catch {
      return { ok: false, message: 'تعذّر فتح واتساب لإرسال التقرير.' };
    }
  }

  // Web browser / iOS fallback: open wa.me chat with formatted summary
  const href = buildWaLink(digits, text);
  if (href && typeof window !== 'undefined') {
    try {
      const a = document.createElement('a');
      a.href = href;
      a.target = '_blank';
      a.rel = 'noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return {
        ok: true,
        method: 'wa-link',
        message: 'فُتحت محادثة ولي الأمر بملخص التقرير النصي (لإرفاق الصورة استخدم زر مشاركة).',
      };
    } catch {
      return { ok: false, message: 'تعذّر فتح واتساب.' };
    }
  }
  return { ok: false, message: 'تعذّر فتح واتساب على هذا الجهاز.' };
}

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export async function saveVcfFile(content: string, filename: string): Promise<SavePngOutcome> {
  const cleanName = filename.trim().replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.\.+/g, '_');
  const safeName = cleanName.toLowerCase().endsWith('.vcf') ? cleanName : `${cleanName || `contacts-${Date.now()}`}.vcf`;
  const bridge = getNativeFilesBridge();

  if (bridge && typeof bridge.saveTextFile === 'function') {
    try {
      const b64 = utf8ToBase64(content);
      const res = parseBridgeResult(bridge.saveTextFile(b64, safeName, 'text/vcard'));
      if (res.ok) {
        return {
          ok: true,
          method: 'native',
          message: 'تم حفظ ملف جهات الاتصال (VCF) في التنزيلات (MasjidTaha).',
        };
      }
      return {
        ok: false,
        message: res.error || 'تعذّر حفظ ملف VCF في التنزيلات.',
      };
    } catch {
      return { ok: false, message: 'تعذّر حفظ ملف VCF في التنزيلات.' };
    }
  }

  try {
    const blob = new Blob([content], { type: 'text/vcard;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = safeName;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 2500);
    return {
      ok: true,
      method: 'browser',
      message: 'تم تصدير ملف جهات الاتصال (VCF).',
    };
  } catch {
    return { ok: false, message: 'تعذّر تنزيل ملف VCF على هذا الجهاز.' };
  }
}


