import React, { useState } from 'react';
import { ApiException } from '../core/api';
import { CircleSummary, PHONE_RELATIONS, StudentItem } from '../core/appModels';
import { useAuth } from '../core/auth';
import { errText } from '../core/util';
import { PageHeader, Spinner, inputClass, primaryBtnClass } from '../components/ui';

interface StudentFormScreenProps {
  student?: StudentItem | null;
  circles: CircleSummary[];
  onClose: (saved: boolean) => void;
}

export const StudentFormScreen: React.FC<StudentFormScreenProps> = ({
  student = null,
  circles,
  onClose,
}) => {
  const { api, can } = useAuth();
  const editing = !!student;
  const canMove = can('students.manage');
  const canPhones = can('students.contacts');

  const entry = (key: string) => student?.phones.find((p) => p.key === key);

  const [name, setName] = useState(student?.name ?? '');
  const [year, setYear] = useState('');
  const [notes, setNotes] = useState(student?.notes ?? '');
  const [phone, setPhone] = useState(entry('primary')?.number ?? '');
  const [phoneLabel, setPhoneLabel] = useState(entry('primary')?.label ?? '');
  const [alt1, setAlt1] = useState(entry('alt1')?.number ?? '');
  const [alt1Label, setAlt1Label] = useState(entry('alt1')?.label ?? '');
  const [alt2, setAlt2] = useState(entry('alt2')?.number ?? '');
  const [alt2Label, setAlt2Label] = useState(entry('alt2')?.label ?? '');
  const [circleId, setCircleId] = useState<number | null>(student?.circleId ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const initial: Record<string, string> = {
    name: student?.name ?? '',
    notes: student?.notes ?? '',
    phone: entry('primary')?.number ?? '',
    phone_label: entry('primary')?.label ?? '',
    phone_alt1: entry('alt1')?.number ?? '',
    phone_alt1_label: entry('alt1')?.label ?? '',
    phone_alt2: entry('alt2')?.number ?? '',
    phone_alt2_label: entry('alt2')?.label ?? '',
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!api) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('أدخل اسم الطالب.');
      return;
    }
    const yearText = year.trim();
    let parsedYear: number | null = null;
    if (yearText) {
      parsedYear = Number.parseInt(yearText, 10);
      if (!/^\d{4}$/.test(yearText) || Number.isNaN(parsedYear) || parsedYear < 1940 || parsedYear > new Date().getFullYear()) {
        setError('اكتب سنة الميلاد بأربعة أرقام (مثال: 2013).');
        return;
      }
    }

    const body: Record<string, unknown> = {};
    const put = (key: string, value: string) => {
      if (!editing || initial[key] !== value) body[key] = value.trim();
    };
    put('name', trimmedName);
    put('notes', notes);
    if (parsedYear != null) body.birth_date = parsedYear;
    if (canPhones || !editing) {
      put('phone', phone);
      put('phone_label', phoneLabel);
      put('phone_alt1', alt1);
      put('phone_alt1_label', alt1Label);
      put('phone_alt2', alt2);
      put('phone_alt2_label', alt2Label);
    }

    const changed =
      Object.keys(body).length > 0 || (circleId !== (student?.circleId ?? null) && circleId != null && canMove);

    // Server clears label fields if omitted in partial update
    if (editing && canPhones) {
      body.phone_label = phoneLabel.trim();
      body.phone_alt1_label = alt1Label.trim();
      body.phone_alt2_label = alt2Label.trim();
    }
    if (!editing && circleId != null) {
      body.circle = circleId;
    } else if (editing && canMove && circleId !== student?.circleId && circleId != null) {
      body.circle = circleId;
    }

    if (editing && !changed) {
      onClose(false);
      return;
    }

    setBusy(true);
    setError(null);
    try {
      if (editing && student) {
        await api.post(`students/${student.id}/update/`, body);
      } else {
        await api.post('students/create/', body);
      }
      onClose(true);
    } catch (err) {
      setError(err instanceof ApiException ? err.message : errText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-full">
      <PageHeader title={editing ? 'تعديل الطالب' : 'إضافة طالب'} onBack={() => onClose(false)} />
      <form onSubmit={handleSave} className="max-w-xl mx-auto px-4 pt-4 pb-12 space-y-3">
        <div>
          <label className="block text-xs font-medium text-muted mb-1">اسم الطالب</label>
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
        </div>

        <div>
          <label className="block text-xs font-medium text-muted mb-1">
            {editing && student?.age != null
              ? `سنة الميلاد (العمر الحالي ${student.age} — اتركها فارغة للإبقاء)`
              : 'سنة الميلاد'}
          </label>
          <input
            type="text"
            inputMode="numeric"
            dir="ltr"
            value={year}
            onChange={(e) => setYear(e.target.value)}
            className={`${inputClass} text-left`}
          />
        </div>

        {(!editing || canMove) && (
          <div>
            <label className="block text-xs font-medium text-muted mb-1">
              {editing ? 'الحلقة' : 'الحلقة (اتركها فارغة لقائمة الانتظار)'}
            </label>
            <select
              value={circleId ?? ''}
              onChange={(e) => setCircleId(e.target.value ? Number(e.target.value) : null)}
              className={inputClass}
            >
              {!editing && <option value="">— قائمة الانتظار —</option>}
              {circles.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {(canPhones || !editing) && (
          <div className="pt-2 space-y-3">
            <h3 className="text-sm font-bold text-primary-dark">أرقام التواصل</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-muted mb-1">الرقم الأساسي</label>
                <input type="tel" dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)} className={`${inputClass} text-left`} />
              </div>
              <div>
                <label className="block text-xs font-medium text-muted mb-1">صفة صاحب الرقم (اختياري)</label>
                <select value={phoneLabel} onChange={(e) => setPhoneLabel(e.target.value)} className={inputClass}>
                  <option value="">— اختر صلة القرابة —</option>
                  {phoneLabel && !(PHONE_RELATIONS as readonly string[]).includes(phoneLabel) && (
                    <option value={phoneLabel}>{phoneLabel} (حالي)</option>
                  )}
                  {PHONE_RELATIONS.map((rel) => (
                    <option key={rel} value={rel}>
                      {rel}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-muted mb-1">رقم احتياطي ١</label>
                <input type="tel" dir="ltr" value={alt1} onChange={(e) => setAlt1(e.target.value)} className={`${inputClass} text-left`} />
              </div>
              <div>
                <label className="block text-xs font-medium text-muted mb-1">صفة احتياطي ١</label>
                <select value={alt1Label} onChange={(e) => setAlt1Label(e.target.value)} className={inputClass}>
                  <option value="">— اختر صلة القرابة —</option>
                  {alt1Label && !(PHONE_RELATIONS as readonly string[]).includes(alt1Label) && (
                    <option value={alt1Label}>{alt1Label} (حالي)</option>
                  )}
                  {PHONE_RELATIONS.map((rel) => (
                    <option key={rel} value={rel}>
                      {rel}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-muted mb-1">رقم احتياطي ٢</label>
                <input type="tel" dir="ltr" value={alt2} onChange={(e) => setAlt2(e.target.value)} className={`${inputClass} text-left`} />
              </div>
              <div>
                <label className="block text-xs font-medium text-muted mb-1">صفة احتياطي ٢</label>
                <select value={alt2Label} onChange={(e) => setAlt2Label(e.target.value)} className={inputClass}>
                  <option value="">— اختر صلة القرابة —</option>
                  {alt2Label && !(PHONE_RELATIONS as readonly string[]).includes(alt2Label) && (
                    <option value={alt2Label}>{alt2Label} (حالي)</option>
                  )}
                  {PHONE_RELATIONS.map((rel) => (
                    <option key={rel} value={rel}>
                      {rel}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-muted mb-1">ملاحظات</label>
          <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} />
        </div>

        {error && (
          <div className="rounded-[10px] bg-error-bg px-3 py-2.5 text-[13px] text-error">{error}</div>
        )}

        <div className="pt-2">
          <button type="submit" disabled={busy} className={primaryBtnClass}>
            {busy ? <Spinner className="w-5 h-5 border-white/40 border-t-white" /> : editing ? 'حفظ التعديلات' : 'إضافة'}
          </button>
        </div>
      </form>
    </div>
  );
};
