// مساعدات دعوة الطلاب غير المنضمّين لمجموعات واتساب (العامة ومجموعات الحلقات)

import type { StudentItem } from './appModels';
import { buildWaLink } from './nativeFiles';

type JsonMap = Record<string, unknown>;

export function safeHttpsHref(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

export type MembershipState = 'joined' | 'missing' | 'no_phone' | 'unknown';

export interface GroupInviteLinks {
  generalUrl: string;
  circleById: Record<number, string>;
  circleByName: Record<string, string>;
}

export function resolveGroupLinks(waGeneral: string, waGroups: JsonMap[]): GroupInviteLinks {
  const generalClean = safeHttpsHref(waGeneral.trim()) ?? '';
  const circleById: Record<number, string> = {};
  const circleByName: Record<string, string> = {};

  for (const g of waGroups) {
    const cid = Number(g.id ?? g.circle_id ?? 0);
    const name = String(g.name ?? g.circle_name ?? '').trim();
    const rawUrl = String(g.url ?? g.invite ?? g.invite_url ?? g.whatsapp_group_invite ?? '').trim();
    const safeUrl = rawUrl ? safeHttpsHref(rawUrl) : null;
    if (!safeUrl) continue;
    if (cid > 0) circleById[cid] = safeUrl;
    if (name) circleByName[name] = safeUrl;
  }

  return { generalUrl: generalClean, circleById, circleByName };
}

export function buildInviteMessage(opts: {
  studentName: string;
  circleName: string;
  circleUrl: string;
  generalUrl: string;
  inviteCircle: boolean;
  inviteGeneral: boolean;
}): string {
  const lines: string[] = [
    'السلام عليكم ورحمة الله وبركاته',
    `تحية طيبة لولي أمر الطالب ${opts.studentName}،`,
    'نرجو الانضمام إلى مجموعات واتساب الخاصة بمسجد طه لمتابعة الحضور والتقارير:',
    '',
  ];
  if (opts.inviteCircle && opts.circleUrl) {
    lines.push(`• مجموعة حلقة ${opts.circleName || 'الطالب'}:`);
    lines.push(opts.circleUrl);
    lines.push('');
  }
  if (opts.inviteGeneral && opts.generalUrl) {
    lines.push('• المجموعة العامة لمسجد طه:');
    lines.push(opts.generalUrl);
    lines.push('');
  }
  lines.push('جزاكم الله خيراً — إدارة مسجد طه');
  return lines.join('\n').trim();
}

export interface StudentInviteAction {
  studentId: number;
  name: string;
  circle: string;
  phone: string | null;
  phoneDisplay: string | null;
  missingCircle: boolean;
  missingGeneral: boolean;
  circleUrl: string;
  generalUrl: string;
  canInviteCircle: boolean;
  canInviteGeneral: boolean;
  waHref: string | null;
  buttonLabel: string;
  reasonIfDisabled: string | null;
}

export function computeStudentInvite(opts: {
  row: {
    key: number;
    name: string;
    circle: string;
    circleId?: number | null;
    inCircle: MembershipState;
    inGeneral: MembershipState;
  };
  student?: StudentItem | null;
  links: GroupInviteLinks;
}): StudentInviteAction {
  const { row, student, links } = opts;
  const circleId = row.circleId ?? student?.circleId ?? null;
  const circleName = (row.circle || student?.circleName || '').trim();

  const missingCircle = row.inCircle === 'missing';
  const missingGeneral = row.inGeneral === 'missing';

  const circleUrl =
    (circleId && circleId > 0 ? links.circleById[circleId] : '') ||
    (circleName ? links.circleByName[circleName] : '') ||
    '';
  const generalUrl = links.generalUrl;

  const canInviteCircle = missingCircle && !!circleUrl;
  const canInviteGeneral = missingGeneral && !!generalUrl;

  const primaryPhone = student?.phones[0] ?? null;
  const phone = primaryPhone?.number || null;
  const phoneDisplay = primaryPhone?.display || primaryPhone?.number || null;

  let buttonLabel = 'دعوة';
  if (canInviteCircle && canInviteGeneral) buttonLabel = 'دعوة للمجموعتين';
  else if (canInviteCircle) buttonLabel = 'دعوة للحلقة';
  else if (canInviteGeneral) buttonLabel = 'دعوة للعامة';

  let waHref: string | null = null;
  let reasonIfDisabled: string | null = null;

  if (!missingCircle && !missingGeneral) {
    reasonIfDisabled = null;
  } else if (!phone) {
    reasonIfDisabled = 'بلا رقم هاتف';
  } else if (!canInviteCircle && !canInviteGeneral) {
    reasonIfDisabled = 'رابط المجموعة غير مضاف';
  } else {
    const text = buildInviteMessage({
      studentName: row.name,
      circleName,
      circleUrl,
      generalUrl,
      inviteCircle: canInviteCircle,
      inviteGeneral: canInviteGeneral,
    });
    waHref = buildWaLink(phone, text);
  }

  return {
    studentId: row.key,
    name: row.name,
    circle: circleName,
    phone,
    phoneDisplay,
    missingCircle,
    missingGeneral,
    circleUrl,
    generalUrl,
    canInviteCircle,
    canInviteGeneral,
    waHref,
    buttonLabel,
    reasonIfDisabled,
  };
}
