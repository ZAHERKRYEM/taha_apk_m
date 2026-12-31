// مولّد صورة التقرير اليومي لطالب (Canvas 2D RTL) — يعمل متصلاً ودون اتصال مع ألوان الثيم النشط

import { DailyReportData } from './appModels';

export function formatDailyReportText(report: DailyReportData): string {
  const lines: string[] = [
    'مسجد طه — تقرير الإنجاز اليومي',
    `الطالب: ${report.student.name}`,
  ];
  if (report.student.circle) lines.push(`الحلقة: ${report.student.circle}`);
  lines.push(`التاريخ: ${report.weekday ? `${report.weekday} ` : ''}${report.date}`);
  lines.push('');

  lines.push(`الحضور: ${report.attendance?.statusDisplay || 'لم يُسجّل'}`);

  lines.push('');
  lines.push('التسميع:');
  if (report.recitations.length === 0) {
    lines.push('• لا يوجد تسميع مسجّل في هذا اليوم.');
  } else {
    for (const r of report.recitations) {
      const parts = [r.range || 'تسميع'];
      if (r.kindDisplay) parts.push(`(${r.kindDisplay})`);
      if (r.gradeDisplay) parts.push(`— ${r.gradeDisplay}`);
      if (r.partnerRole === 'listener' && r.partnerName) {
        parts.push(`— سُرد له: ${r.partnerName}`);
      } else {
        if (r.partnerName) parts.push(`— سرد مع ${r.partnerName}`);
        if (r.naqarat > 0 || r.raddat > 0) {
          parts.push(`— نقرات: ${r.naqarat}، ردّات: ${r.raddat}`);
        }
      }
      lines.push(`• ${parts.join(' ')}`);
    }
    if (report.totals.pages > 0 || report.totals.naqarat > 0 || report.totals.raddat > 0) {
      lines.push(
        `المجموع: ${report.totals.pages} صفحة • ${report.totals.naqarat} نقرة • ${report.totals.raddat} ردّة`,
      );
    }
  }

  lines.push('');
  lines.push('السبر:');
  if (report.sabr.length === 0) {
    lines.push('• لا يوجد سبر في هذا اليوم.');
  } else {
    for (const s of report.sabr) {
      lines.push(`• ${s.notes || 'تم تسجيل السبر'}`);
    }
  }

  return lines.join('\n');
}

export function buildDailyReportSummaryFromProfile(opts: {
  studentId: number;
  studentName: string;
  circleName: string;
  date: string;
  status: string | null;
  statusDisplay: string;
  recitations: DailyReportData['recitations'];
  sabr: { notes: string }[];
}): DailyReportData {
  let pages = 0;
  let naqarat = 0;
  let raddat = 0;
  for (const r of opts.recitations) {
    if (r.partnerRole !== 'listener') {
      naqarat += r.naqarat || 0;
      raddat += r.raddat || 0;
    }
  }
  const d = new Date(`${opts.date}T12:00:00`);
  const days = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  return {
    student: { id: opts.studentId, name: opts.studentName, circle: opts.circleName },
    date: opts.date,
    weekday: Number.isNaN(d.getTime()) ? '' : days[d.getDay()],
    attendance: opts.status
      ? {
          status: opts.status as DailyReportData['attendance'] extends infer A
            ? A extends { status: infer S }
              ? S
              : never
            : never,
          statusDisplay: opts.statusDisplay,
        }
      : null,
    recitations: opts.recitations,
    sabr: opts.sabr,
    totals: { pages, naqarat, raddat },
  };
}

function cssVar(name: string, fallback: string): string {
  if (typeof window === 'undefined' || !window.getComputedStyle) return fallback;
  const val = window.getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return val || fallback;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const paragraphs = text.split('\n');
  const out: string[] = [];
  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    let line = words[0];
    for (let i = 1; i < words.length; i++) {
      const test = `${line} ${words[i]}`;
      if (ctx.measureText(test).width <= maxWidth) {
        line = test;
      } else {
        out.push(line);
        line = words[i];
      }
    }
    out.push(line);
  }
  return out;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function renderDailyReportPng(report: DailyReportData): Promise<Blob> {
  const bg = cssVar('--color-bg', '#FAF7F2');
  const bgAlt = cssVar('--color-bg-alt', '#EFE8DC');
  const card = cssVar('--color-white', '#FFFFFF');
  const primary = cssVar('--color-primary', '#A68069');
  const primaryDeep = cssVar('--color-primary-deep', '#3D2E24');
  const border = cssVar('--color-accent-light', '#E0D5C8');
  const ink = cssVar('--color-ink', '#2C241E');
  const muted = cssVar('--color-muted', '#7A6C60');
  const success = cssVar('--color-success', '#2F7A4A');
  const successBg = cssVar('--color-success-bg', '#E6F2EA');
  const late = cssVar('--color-late', '#C9752F');
  const lateBg = cssVar('--color-late-bg', '#FBF0E4');
  const warning = cssVar('--color-warning', '#B8861F');
  const warningBg = cssVar('--color-warning-bg', '#FBF5E4');
  const error = cssVar('--color-error', '#B5544B');
  const errorBg = cssVar('--color-error-bg', '#F9E9E7');

  const statusPalette: Record<string, { main: string; bg: string }> = {
    present: { main: success, bg: successBg },
    late: { main: late, bg: lateBg },
    excused: { main: warning, bg: warningBg },
    absent: { main: error, bg: errorBg },
  };

  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // continue with available font
    }
  }

  const W = 1080;
  const PAD = 64;
  const CONTENT_W = W - PAD * 2;
  const fontFamily = '"Dubai", "Segoe UI", Tahoma, Arial, sans-serif';

  // Measure pass to size height cleanly without clipping
  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d')!;
  mctx.direction = 'rtl';

  mctx.font = `400 28px ${fontFamily}`;
  const recBlocks = report.recitations.map((r) => {
    const title = `${r.range || 'تسميع'}${r.kindDisplay ? ` — ${r.kindDisplay}` : ''}`;
    const metaParts: string[] = [];
    if (r.gradeDisplay) metaParts.push(`التقدير: ${r.gradeDisplay}`);
    if (r.partnerRole === 'listener' && r.partnerName) metaParts.push(`سُرد له: ${r.partnerName}`);
    else if (r.partnerName) metaParts.push(`سرد مع ${r.partnerName}`);
    if (r.partnerRole !== 'listener') {
      metaParts.push(`النقرات: ${r.naqarat}`);
      metaParts.push(`الردّات: ${r.raddat}`);
    }
    const metaLines = wrapText(mctx, metaParts.join('  •  '), CONTENT_W - 104);
    const noteLines = r.notes ? wrapText(mctx, r.notes, CONTENT_W - 104) : [];
    const h = 52 + metaLines.length * 36 + (noteLines.length ? noteLines.length * 34 + 6 : 0) + 26;
    return { title, metaLines, noteLines, listener: r.partnerRole === 'listener', h };
  });

  const sabrBlocks = report.sabr.map((s) => {
    const lines = wrapText(mctx, s.notes || 'تم تسجيل السبر', CONTENT_W - 104);
    return { lines, h: Math.max(62, lines.length * 36 + 32) };
  });

  const recCardH =
    96 +
    (recBlocks.length === 0 ? 78 : recBlocks.reduce((acc, b) => acc + b.h + 14, 0)) +
    (report.recitations.length > 0 ? 84 : 24);
  const sabrCardH = 96 + (sabrBlocks.length === 0 ? 76 : sabrBlocks.reduce((acc, b) => acc + b.h + 12, 0)) + 22;

  const H = Math.max(1220, 290 + 180 + recCardH + 28 + sabrCardH + 120);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.direction = 'rtl';
  ctx.textBaseline = 'top';

  // Background
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle decorative top band
  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, W, 14);

  // Outer card header
  const logo = await loadImage('/assets/images/logo.svg');
  let y = 52;

  if (logo) {
    ctx.save();
    ctx.fillStyle = card;
    ctx.strokeStyle = border;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(W - PAD - 44, y + 44, 44, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.drawImage(logo, W - PAD - 72, y + 16, 56, 56);
    ctx.restore();
  }

  const headerTextX = logo ? W - PAD - 108 : W - PAD;
  ctx.textAlign = 'right';
  ctx.fillStyle = primaryDeep;
  ctx.font = `700 40px ${fontFamily}`;
  ctx.fillText('مسجد طه', headerTextX, y + 6);
  ctx.fillStyle = muted;
  ctx.font = `500 26px ${fontFamily}`;
  ctx.fillText('تقرير الإنجاز اليومي للطالب', headerTextX, y + 54);

  // Date pill on left side
  const dateLabel = `${report.weekday ? `${report.weekday} · ` : ''}${report.date}`;
  ctx.font = `600 24px ${fontFamily}`;
  const dateW = Math.min(340, ctx.measureText(dateLabel).width + 44);
  roundRect(ctx, PAD, y + 18, dateW, 52, 26);
  ctx.fillStyle = bgAlt;
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = primaryDeep;
  ctx.fillText(dateLabel, PAD + dateW / 2, y + 29);

  y += 126;

  // Student identity card
  roundRect(ctx, PAD, y, CONTENT_W, 132, 24);
  ctx.fillStyle = card;
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'right';
  ctx.fillStyle = primaryDeep;
  ctx.font = `700 42px ${fontFamily}`;
  ctx.fillText(report.student.name, W - PAD - 36, y + 24);
  ctx.fillStyle = muted;
  ctx.font = `500 26px ${fontFamily}`;
  ctx.fillText(report.student.circle ? `الحلقة: ${report.student.circle}` : 'بلا حلقة', W - PAD - 36, y + 78);

  // Attendance badge
  const attStatus = report.attendance?.status || '';
  const attPal = statusPalette[attStatus] ?? { main: muted, bg: bgAlt };
  const attText = report.attendance?.statusDisplay || 'لم يُسجّل';
  ctx.font = `700 28px ${fontFamily}`;
  const badgeW = Math.max(170, ctx.measureText(attText).width + 58);
  roundRect(ctx, PAD + 32, y + 34, badgeW, 64, 32);
  ctx.fillStyle = attPal.bg;
  ctx.fill();
  ctx.strokeStyle = attPal.main;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = attPal.main;
  ctx.fillText(attText, PAD + 32 + badgeW / 2, y + 48);

  y += 164;

  // Recitation Card
  roundRect(ctx, PAD, y, CONTENT_W, recCardH, 24);
  ctx.fillStyle = card;
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'right';
  ctx.fillStyle = primaryDeep;
  ctx.font = `700 32px ${fontFamily}`;
  ctx.fillText(`التسميع (${report.recitations.length})`, W - PAD - 36, y + 28);

  let ry = y + 84;
  if (recBlocks.length === 0) {
    ctx.fillStyle = muted;
    ctx.font = `400 27px ${fontFamily}`;
    ctx.fillText('لا يوجد تسميع مسجّل في هذا اليوم.', W - PAD - 36, ry + 12);
    ry += 78;
  } else {
    for (const b of recBlocks) {
      roundRect(ctx, PAD + 32, ry, CONTENT_W - 64, b.h, 16);
      ctx.fillStyle = bgAlt;
      ctx.fill();
      if (b.listener) {
        ctx.strokeStyle = border;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.fillStyle = primaryDeep;
      ctx.font = `700 29px ${fontFamily}`;
      ctx.fillText(b.title, W - PAD - 56, ry + 16);

      ctx.fillStyle = ink;
      ctx.font = `400 25px ${fontFamily}`;
      let ly = ry + 58;
      for (const line of b.metaLines) {
        ctx.fillText(line, W - PAD - 56, ly);
        ly += 36;
      }
      if (b.noteLines.length > 0) {
        ctx.fillStyle = muted;
        ctx.font = `400 23px ${fontFamily}`;
        ly += 4;
        for (const line of b.noteLines) {
          ctx.fillText(line, W - PAD - 56, ly);
          ly += 34;
        }
      }
      ry += b.h + 14;
    }

    // Totals bar
    const stats = [
      { label: 'الصفحات', value: String(report.totals.pages) },
      { label: 'النقرات', value: String(report.totals.naqarat) },
      { label: 'الردّات', value: String(report.totals.raddat) },
    ];
    const boxGap = 16;
    const boxW = (CONTENT_W - 64 - boxGap * 2) / 3;
    for (let i = 0; i < stats.length; i++) {
      const bx = W - PAD - 32 - boxW - i * (boxW + boxGap);
      roundRect(ctx, bx, ry + 4, boxW, 64, 14);
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.strokeStyle = border;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = primaryDeep;
      ctx.font = `700 26px ${fontFamily}`;
      ctx.fillText(`${stats[i].label}: ${stats[i].value}`, bx + boxW / 2, ry + 19);
    }
    ctx.textAlign = 'right';
  }

  y += recCardH + 28;

  // Sabr Card
  roundRect(ctx, PAD, y, CONTENT_W, sabrCardH, 24);
  ctx.fillStyle = card;
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'right';
  ctx.fillStyle = primaryDeep;
  ctx.font = `700 32px ${fontFamily}`;
  ctx.fillText(`السبر (${report.sabr.length})`, W - PAD - 36, y + 28);

  let sy = y + 84;
  if (sabrBlocks.length === 0) {
    ctx.fillStyle = muted;
    ctx.font = `400 27px ${fontFamily}`;
    ctx.fillText('لا يوجد سبر مسجّل في هذا اليوم.', W - PAD - 36, sy + 12);
  } else {
    for (const b of sabrBlocks) {
      roundRect(ctx, PAD + 32, sy, CONTENT_W - 64, b.h, 16);
      ctx.fillStyle = bgAlt;
      ctx.fill();
      ctx.fillStyle = ink;
      ctx.font = `400 26px ${fontFamily}`;
      let ly = sy + 18;
      for (const line of b.lines) {
        ctx.fillText(line, W - PAD - 56, ly);
        ly += 36;
      }
      sy += b.h + 12;
    }
  }

  // Footer
  ctx.textAlign = 'center';
  ctx.fillStyle = muted;
  ctx.font = `500 22px ${fontFamily}`;
  ctx.fillText('صادر عن تطبيق مسجد طه لإدارة الحلقات', W / 2, H - 64);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('تعذّر إنشاء صورة التقرير.'));
    }, 'image/png');
  });
}
