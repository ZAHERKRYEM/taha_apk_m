// مولّد ملفات جهات الاتصال vCard 3.0 (.vcf) لطلاب مسجد طه

import type { StudentItem } from './appModels';

export function escapeVcfValue(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function normalizeTelForVcf(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/[^0-9]/g, '');
  if (!digits) return '';
  return hasPlus ? `+${digits}` : digits;
}

export function buildStudentVcards(students: StudentItem[]): string {
  const cards: string[] = [];

  for (const s of students) {
    if (!s.phones || s.phones.length === 0) continue;
    const validPhones = s.phones
      .map((p) => ({
        tel: normalizeTelForVcf(p.number || p.display),
        label: (p.label || '').trim(),
      }))
      .filter((p) => p.tel.length > 0);
    if (validPhones.length === 0) continue;

    const circleLabel = s.circleName?.trim() || 'بلا حلقة';
    const fullName = `${s.name.trim()} (${circleLabel})`;

    const lines: string[] = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      `FN:${escapeVcfValue(fullName)}`,
      `N:${escapeVcfValue(s.name.trim())};;;;`,
      `ORG:${escapeVcfValue(`مسجد طه - ${circleLabel}`)}`,
    ];

    const noteParts: string[] = [`الحلقة: ${circleLabel}`];
    validPhones.forEach((p, idx) => {
      const pref = idx === 0 ? ',PREF' : '';
      lines.push(`TEL;TYPE=CELL${pref}:${p.tel}`);
      if (p.label) {
        lines.push(`X-ABLabel:${escapeVcfValue(p.label)}`);
        noteParts.push(`${p.label}: ${p.tel}`);
      }
    });

    lines.push(`NOTE:${escapeVcfValue(noteParts.join(' | '))}`);
    lines.push('END:VCARD');
    cards.push(lines.join('\r\n'));
  }

  return cards.join('\r\n') + (cards.length > 0 ? '\r\n' : '');
}
