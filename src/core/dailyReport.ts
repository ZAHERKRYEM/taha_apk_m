// مولّد تقارير الإنجاز اليومي / الأسبوعي / الشهري للطلاب (نص + صورة Canvas 2D RTL)

import type { AdminApi } from './api';
import { DailyReportData, SabrItem, StudentProfile } from './appModels';
import { ATT_STATUS_LABEL, AttStatus, REC_GRADE_LABEL, REC_KIND_LABEL, RecitationEntry } from '../models';
import { ARABIC_MONTHS, isoDate, today } from './util';

export type ReportPeriod = 'daily' | 'weekly' | 'monthly';

export const REPORT_PERIOD_LABELS: Record<ReportPeriod, string> = {
  daily: 'يومي',
  weekly: 'أسبوعي',
  monthly: 'شهري',
};

export interface ReportSections {
  attendance: boolean;
  recitations: boolean;
  sabr: boolean;
}

export const DEFAULT_REPORT_SECTIONS: ReportSections = {
  attendance: true,
  recitations: true,
  sabr: true,
};

const ARABIC_DAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

export interface ReportRange {
  period: ReportPeriod;
  from: string;
  to: string;
  headerTitle: string;
  shortHeader: string;
  badgeText: string;
}

export interface PeriodAttendanceCounts {
  present: number;
  late: number;
  excused: number;
  absent: number;
  total: number;
  rate: number | null;
}

export interface PeriodReportData extends DailyReportData {
  period: ReportPeriod;
  dateFrom: string;
  dateTo: string;
  attendanceCounts?: PeriodAttendanceCounts | null;
}

export function computeReportRange(anchorDate: string, period: ReportPeriod): ReportRange {
  const safeIso = /^\d{4}-\d{2}-\d{2}$/.test(anchorDate) ? anchorDate : isoDate(today());
  const d = new Date(`${safeIso}T12:00:00`);
  if (period === 'daily' || Number.isNaN(d.getTime())) {
    const weekday = Number.isNaN(d.getTime()) ? '' : ARABIC_DAYS[d.getDay()];
    return {
      period: 'daily',
      from: safeIso,
      to: safeIso,
      headerTitle: 'تقرير الإنجاز اليومي للطالب',
      shortHeader: 'تقرير الإنجاز اليومي',
      badgeText: `${weekday ? `${weekday} · ` : ''}${safeIso}`,
    };
  }

  if (period === 'weekly') {
    const start = new Date(d.getTime());
    start.setDate(start.getDate() - 6);
    const from = isoDate(start);
    return {
      period: 'weekly',
      from,
      to: safeIso,
      headerTitle: 'تقرير الإنجاز الأسبوعي للطالب',
      shortHeader: 'تقرير الإنجاز الأسبوعي',
      badgeText: `${from} ← ${safeIso}`,
    };
  }

  // Monthly
  const year = d.getFullYear();
  const monthIdx = d.getMonth();
  const first = new Date(year, monthIdx, 1, 12, 0, 0);
  const last = new Date(year, monthIdx + 1, 0, 12, 0, 0);
  const now = today();
  const effectiveEnd = last > now && year === now.getFullYear() && monthIdx === now.getMonth() ? now : last;
  const from = isoDate(first);
  const to = isoDate(effectiveEnd);
  return {
    period: 'monthly',
    from,
    to,
    headerTitle: 'تقرير الإنجاز الشهري للطالب',
    shortHeader: 'تقرير الإنجاز الشهري',
    badgeText: `${ARABIC_MONTHS[monthIdx]} ${year}`,
  };
}

function estimateRecPages(r: RecitationEntry): number {
  if (typeof r.fromPage === 'number' && typeof r.toPage === 'number' && r.toPage >= r.fromPage) {
    return r.toPage - r.fromPage + 1;
  }
  if (typeof r.fraction === 'number' && Number.isFinite(r.fraction) && r.fraction > 0) {
    return r.fraction;
  }
  return 1;
}

export function aggregatePeriodReport(opts: {
  period: ReportPeriod;
  anchorDate: string;
  profile: StudentProfile;
  recitations: RecitationEntry[];
  sabr: SabrItem[];
}): PeriodReportData {
  const range = computeReportRange(opts.anchorDate, opts.period);
  const inRange = (d: string) => d >= range.from && d <= range.to;

  // Attendance counts from recentAttendance filtered to [from, to]
  let present = 0;
  let late = 0;
  let excused = 0;
  let absent = 0;
  for (const a of opts.profile.recentAttendance) {
    if (!inRange(a.date) || !a.status) continue;
    if (a.status === AttStatus.present) present++;
    else if (a.status === AttStatus.late) late++;
    else if (a.status === AttStatus.excused) excused++;
    else if (a.status === AttStatus.absent) absent++;
  }
  const totalAtt = present + late + excused + absent;
  const attended = present + late;
  const attendanceCounts: PeriodAttendanceCounts = {
    present,
    late,
    excused,
    absent,
    total: totalAtt,
    rate: totalAtt > 0 ? Math.round((attended / totalAtt) * 100) : null,
  };

  // Recitations in range (sorted newest first)
  const recItems = opts.recitations
    .filter((r) => inRange(r.date))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  let pages = 0;
  let naqarat = 0;
  let raddat = 0;
  const mappedRecs = recItems.map((r) => {
    if (r.partnerRole !== 'listener') {
      pages += estimateRecPages(r);
      naqarat += r.naqarat ?? 0;
      raddat += r.raddat ?? 0;
    }
    const baseRange = r.rangeDisplay || r.surahName || 'تسميع';
    const datedRange = opts.period !== 'daily' && r.date ? `${baseRange} (${r.date})` : baseRange;
    return {
      range: datedRange,
      kind: r.kind,
      kindDisplay: REC_KIND_LABEL[r.kind] ?? '',
      gradeDisplay: r.grade ? REC_GRADE_LABEL[r.grade] ?? '' : '',
      naqarat: r.naqarat ?? 0,
      raddat: r.raddat ?? 0,
      partnerName: r.partnerName || '',
      partnerRole: r.partnerRole || '',
      notes: r.notes || '',
    };
  });

  const sabrItems = opts.sabr
    .filter((s) => inRange(s.date))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .map((s) => ({
      notes: opts.period !== 'daily' && s.date
        ? `${s.date}: ${s.notes || 'تم تسجيل السبر'}`
        : s.notes || 'تم تسجيل السبر',
    }));

  return {
    period: opts.period,
    dateFrom: range.from,
    dateTo: range.to,
    student: {
      id: opts.profile.student.id,
      name: opts.profile.student.name,
      circle: opts.profile.student.circleName,
    },
    date: opts.anchorDate,
    weekday: range.badgeText,
    attendance:
      totalAtt > 0
        ? {
            status: null,
            statusDisplay: attendanceCounts.rate != null ? `الحضور ${attendanceCounts.rate}%` : '',
          }
        : null,
    attendanceCounts,
    recitations: mappedRecs,
    sabr: sabrItems,
    totals: {
      pages: Math.round(pages * 10) / 10,
      naqarat,
      raddat,
    },
  };
}

export async function fetchPeriodReport(
  api: AdminApi,
  studentId: number,
  anchorDate: string,
  period: ReportPeriod,
): Promise<PeriodReportData> {
  if (period === 'daily') {
    const daily = await api.studentDailyReport(studentId, anchorDate);
    return {
      ...daily,
      period: 'daily',
      dateFrom: daily.date || anchorDate,
      dateTo: daily.date || anchorDate,
      attendanceCounts: null,
    };
  }

  const [profile, recOverview, sabrRes] = await Promise.all([
    api.studentProfile(studentId),
    api.recitationsOverview(studentId, 200).catch(() => ({ records: [] as RecitationEntry[], lastPage: null, circleId: null })),
    api.studentSabr(studentId).catch(() => ({ items: [] as SabrItem[], count: 0, daysSinceLast: null })),
  ]);

  return aggregatePeriodReport({
    period,
    anchorDate,
    profile,
    recitations: recOverview.records,
    sabr: sabrRes.items,
  });
}

export function formatDailyReportText(
  report: DailyReportData | PeriodReportData,
  sections?: Partial<ReportSections>,
): string {
  const sec: ReportSections = { ...DEFAULT_REPORT_SECTIONS, ...sections };
  const p: ReportPeriod = 'period' in report ? report.period : 'daily';
  const range = computeReportRange(report.date, p);
  const attCounts = 'attendanceCounts' in report ? report.attendanceCounts : null;

  const lines: string[] = [
    `مسجد طه — ${range.shortHeader}`,
    `الطالب: ${report.student.name}`,
  ];
  if (report.student.circle) lines.push(`الحلقة: ${report.student.circle}`);
  if (p === 'daily') {
    lines.push(`التاريخ: ${report.weekday ? `${report.weekday} ` : ''}${report.date}`);
  } else {
    lines.push(`الفترة: ${range.badgeText}${range.period === 'monthly' ? ` (${range.from} ← ${range.to})` : ''}`);
  }

  if (sec.attendance) {
    lines.push('');
    if (p === 'daily') {
      lines.push(`الحضور: ${report.attendance?.statusDisplay || 'لم يُسجّل'}`);
    } else if (attCounts && attCounts.total > 0) {
      lines.push(
        `الحضور: حاضر ${attCounts.present} • متأخر ${attCounts.late} • إذن ${attCounts.excused} • غائب ${attCounts.absent}` +
          (attCounts.rate != null ? ` (${attCounts.rate}%)` : ''),
      );
    } else {
      lines.push('الحضور: لا توجد سجلات حديثة ضمن هذه الفترة.');
    }
  }

  if (sec.recitations) {
    lines.push('');
    lines.push(`التسميع والسرد (${report.recitations.length}):`);
    if (report.recitations.length === 0) {
      lines.push(`• لا يوجد تسميع مسجّل في ${p === 'daily' ? 'هذا اليوم' : 'هذه الفترة'}.`);
    } else {
      const shown = report.recitations.slice(0, p === 'daily' ? 20 : 12);
      for (const r of shown) {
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
      if (report.recitations.length > shown.length) {
        lines.push(`• و${report.recitations.length - shown.length} سجلات أخرى…`);
      }
      if (report.totals.pages > 0 || report.totals.naqarat > 0 || report.totals.raddat > 0) {
        lines.push(
          `المجموع: ${report.totals.pages} صفحة • ${report.totals.naqarat} نقرة • ${report.totals.raddat} ردّة`,
        );
      }
    }
  }

  if (sec.sabr) {
    lines.push('');
    lines.push(`المحفوظات والسبر (${report.sabr.length}):`);
    if (report.sabr.length === 0) {
      lines.push(`• لا يوجد سبر في ${p === 'daily' ? 'هذا اليوم' : 'هذه الفترة'}.`);
    } else {
      for (const s of report.sabr) {
        lines.push(`• ${s.notes || 'تم تسجيل السبر'}`);
      }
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
  return {
    student: { id: opts.studentId, name: opts.studentName, circle: opts.circleName },
    date: opts.date,
    weekday: Number.isNaN(d.getTime()) ? '' : ARABIC_DAYS[d.getDay()],
    attendance: opts.status
      ? {
          status: opts.status as AttStatus,
          statusDisplay: opts.statusDisplay || ATT_STATUS_LABEL[opts.status as AttStatus] || '',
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

export async function renderDailyReportPng(
  report: DailyReportData | PeriodReportData,
  sections?: Partial<ReportSections>,
): Promise<Blob> {
  const sec: ReportSections = { ...DEFAULT_REPORT_SECTIONS, ...sections };
  const period: ReportPeriod = 'period' in report ? report.period : 'daily';
  const range = computeReportRange(report.date, period);
  const attCounts = 'attendanceCounts' in report ? report.attendanceCounts : null;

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
      // continue
    }
  }

  const W = 1080;
  const PAD = 64;
  const CONTENT_W = W - PAD * 2;
  const fontFamily = '"Dubai", "Segoe UI", Tahoma, Arial, sans-serif';

  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d')!;
  mctx.direction = 'rtl';
  mctx.font = `400 28px ${fontFamily}`;

  const shownRecs = report.recitations.slice(0, period === 'daily' ? 20 : 12);
  const recBlocks = shownRecs.map((r) => {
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
  const extraRecsCount = Math.max(0, report.recitations.length - shownRecs.length);

  const sabrBlocks = report.sabr.map((s) => {
    const lines = wrapText(mctx, s.notes || 'تم تسجيل السبر', CONTENT_W - 104);
    return { lines, h: Math.max(62, lines.length * 36 + 32) };
  });

  const attCardH = sec.attendance && period !== 'daily' && attCounts ? 168 : 0;
  const recCardH = sec.recitations
    ? 96 +
      (recBlocks.length === 0 ? 78 : recBlocks.reduce((acc, b) => acc + b.h + 14, 0)) +
      (extraRecsCount > 0 ? 44 : 0) +
      (report.recitations.length > 0 ? 84 : 24)
    : 0;
  const sabrCardH = sec.sabr
    ? 96 + (sabrBlocks.length === 0 ? 76 : sabrBlocks.reduce((acc, b) => acc + b.h + 12, 0)) + 22
    : 0;

  const contentTotalH =
    (attCardH ? attCardH + 28 : 0) +
    (recCardH ? recCardH + 28 : 0) +
    (sabrCardH ? sabrCardH + 28 : 0);
  const H = Math.max(640, 290 + 180 + contentTotalH + 92);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.direction = 'rtl';
  ctx.textBaseline = 'top';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = primary;
  ctx.fillRect(0, 0, W, 14);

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
  ctx.fillText(range.headerTitle, headerTextX, y + 54);

  const dateLabel =
    period === 'daily'
      ? `${report.weekday ? `${report.weekday} · ` : ''}${report.date}`
      : range.badgeText;
  ctx.font = `600 22px ${fontFamily}`;
  const dateW = Math.min(390, Math.max(200, ctx.measureText(dateLabel).width + 44));
  roundRect(ctx, PAD, y + 18, dateW, 52, 26);
  ctx.fillStyle = bgAlt;
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = primaryDeep;
  ctx.fillText(dateLabel, PAD + dateW / 2, y + 30);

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

  if (sec.attendance) {
    const attStatus = report.attendance?.status || '';
    const attPal =
      period !== 'daily' && attCounts?.rate != null
        ? attCounts.rate >= 80
          ? { main: success, bg: successBg }
          : attCounts.rate >= 60
            ? { main: warning, bg: warningBg }
            : { main: error, bg: errorBg }
        : statusPalette[attStatus] ?? { main: muted, bg: bgAlt };
    const attText =
      report.attendance?.statusDisplay ||
      (period === 'daily' ? 'لم يُسجّل' : REPORT_PERIOD_LABELS[period]);
    ctx.font = `700 27px ${fontFamily}`;
    const badgeW = Math.max(170, ctx.measureText(attText).width + 54);
    roundRect(ctx, PAD + 32, y + 34, badgeW, 64, 32);
    ctx.fillStyle = attPal.bg;
    ctx.fill();
    ctx.strokeStyle = attPal.main;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = attPal.main;
    ctx.fillText(attText, PAD + 32 + badgeW / 2, y + 48);
  }

  y += 164;

  // Attendance breakdown card for weekly/monthly
  if (sec.attendance && period !== 'daily' && attCounts) {
    roundRect(ctx, PAD, y, CONTENT_W, attCardH, 24);
    ctx.fillStyle = card;
    ctx.fill();
    ctx.strokeStyle = border;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'right';
    ctx.fillStyle = primaryDeep;
    ctx.font = `700 30px ${fontFamily}`;
    ctx.fillText('ملخص الحضور', W - PAD - 36, y + 24);

    const boxes = [
      { label: 'حاضر', value: attCounts.present, main: success, bg: successBg },
      { label: 'متأخر', value: attCounts.late, main: late, bg: lateBg },
      { label: 'إذن', value: attCounts.excused, main: warning, bg: warningBg },
      { label: 'غائب', value: attCounts.absent, main: error, bg: errorBg },
    ];
    const gap = 14;
    const bw = (CONTENT_W - 64 - gap * 3) / 4;
    for (let i = 0; i < boxes.length; i++) {
      const bx = W - PAD - 32 - bw - i * (bw + gap);
      roundRect(ctx, bx, y + 74, bw, 70, 14);
      ctx.fillStyle = boxes[i].bg;
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = boxes[i].main;
      ctx.font = `700 28px ${fontFamily}`;
      ctx.fillText(`${boxes[i].label}: ${boxes[i].value}`, bx + bw / 2, y + 92);
    }
    y += attCardH + 28;
  }

  // Recitation Card
  if (sec.recitations) {
  roundRect(ctx, PAD, y, CONTENT_W, recCardH, 24);
  ctx.fillStyle = card;
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'right';
  ctx.fillStyle = primaryDeep;
  ctx.font = `700 32px ${fontFamily}`;
  ctx.fillText(`التسميع والسرد (${report.recitations.length})`, W - PAD - 36, y + 28);

  let ry = y + 84;
  if (recBlocks.length === 0) {
    ctx.fillStyle = muted;
    ctx.font = `400 27px ${fontFamily}`;
    ctx.fillText(
      `لا يوجد تسميع مسجّل في ${period === 'daily' ? 'هذا اليوم' : 'هذه الفترة'}.`,
      W - PAD - 36,
      ry + 12,
    );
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

    if (extraRecsCount > 0) {
      ctx.fillStyle = muted;
      ctx.font = `500 24px ${fontFamily}`;
      ctx.fillText(`و${extraRecsCount} سجلات تسميع أخرى ضمن هذه الفترة…`, W - PAD - 40, ry + 4);
      ry += 44;
    }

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
  }

  // Sabr Card
  if (sec.sabr) {
  roundRect(ctx, PAD, y, CONTENT_W, sabrCardH, 24);
  ctx.fillStyle = card;
  ctx.fill();
  ctx.strokeStyle = border;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'right';
  ctx.fillStyle = primaryDeep;
  ctx.font = `700 32px ${fontFamily}`;
  ctx.fillText(`المحفوظات والسبر (${report.sabr.length})`, W - PAD - 36, y + 28);

  let sy = y + 84;
  if (sabrBlocks.length === 0) {
    ctx.fillStyle = muted;
    ctx.font = `400 27px ${fontFamily}`;
    ctx.fillText(
      `لا يوجد سبر مسجّل في ${period === 'daily' ? 'هذا اليوم' : 'هذه الفترة'}.`,
      W - PAD - 36,
      sy + 12,
    );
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
  }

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
