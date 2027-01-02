import React, { useState } from 'react';
import { Check, Pencil, Trash2, X } from 'lucide-react';
import { STUDENT_NOTE_MAX_LENGTH, StudentNoteItem } from '../core/appModels';
import { errText, prettyDateTime } from '../core/util';
import { useFeedback } from './Feedback';
import { Spinner, inputClass } from './ui';

interface StudentNotesListProps {
  notes: StudentNoteItem[];
  showStudentName?: boolean;
  compact?: boolean;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
  onUpdate: (noteId: number, text: string) => Promise<void>;
  onDelete: (noteId: number) => Promise<void>;
}

export const StudentNotesList: React.FC<StudentNotesListProps> = ({
  notes,
  showStudentName = false,
  compact = false,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
  onUpdate,
  onDelete,
}) => {
  const { toast, confirm } = useFeedback();
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);

  const startEdit = (n: StudentNoteItem) => {
    setEditingId(n.id);
    setEditDraft(n.text);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditDraft('');
  };

  const saveEdit = async (noteId: number) => {
    const trimmed = editDraft.trim();
    if (!trimmed) {
      toast('أدخل نص الملاحظة أولاً.');
      return;
    }
    if (trimmed.length > STUDENT_NOTE_MAX_LENGTH) {
      toast(`الحد الأقصى للملاحظة هو ${STUDENT_NOTE_MAX_LENGTH} حرف.`);
      return;
    }
    setBusyId(noteId);
    try {
      await onUpdate(noteId, trimmed);
      toast('تم تعديل الملاحظة.');
      cancelEdit();
    } catch (e) {
      toast(errText(e));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (n: StudentNoteItem) => {
    const ok = await confirm({
      title: 'حذف الملاحظة',
      message: showStudentName && n.studentName
        ? `هل تريد حذف هذه الملاحظة الخاصة بالطالب ${n.studentName}؟`
        : 'هل تريد حذف هذه الملاحظة نهائياً؟',
      action: 'حذف',
      danger: true,
    });
    if (!ok) return;
    setBusyId(n.id);
    try {
      await onDelete(n.id);
      toast('تم حذف الملاحظة.');
    } catch (e) {
      toast(errText(e));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-1.5">
      {notes.map((n) => {
        const isEditing = editingId === n.id;
        const isBusy = busyId === n.id;
        const wasEdited = Boolean(n.editedBy && n.updatedAt && n.updatedAt !== n.createdAt);

        return (
          <div
            key={n.id}
            className={`rounded-xl border border-accent-light ${compact ? 'bg-white px-3 py-2' : 'bg-bg-alt p-2.5'}`}
          >
            {isEditing ? (
              <div className="space-y-2">
                <textarea
                  rows={3}
                  maxLength={STUDENT_NOTE_MAX_LENGTH}
                  value={editDraft}
                  onChange={(e) => setEditDraft(e.target.value)}
                  disabled={isBusy}
                  className={inputClass}
                />
                <div className="flex items-center justify-between gap-2">
                  <span dir="ltr" className="text-[11px] text-muted tabular-nums">
                    {editDraft.length}/{STUDENT_NOTE_MAX_LENGTH}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={cancelEdit}
                      className="h-8 px-2.5 rounded-lg text-xs text-muted hover:bg-bg-alt inline-flex items-center gap-1 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>إلغاء</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy || !editDraft.trim()}
                      onClick={() => saveEdit(n.id)}
                      className="h-8 px-3 rounded-lg bg-primary text-white text-xs font-bold hover:bg-primary-dark disabled:opacity-50 inline-flex items-center gap-1 cursor-pointer"
                    >
                      {isBusy ? <Spinner className="w-3.5 h-3.5 border-white/40 border-t-white" /> : <Check className="w-3.5 h-3.5" />}
                      <span>حفظ</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1 space-y-1">
                  {showStudentName && n.studentName && (
                    <div className="text-xs font-bold text-primary-deep truncate">{n.studentName}</div>
                  )}
                  <p className="text-xs text-ink leading-relaxed whitespace-pre-wrap break-words">{n.text}</p>
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-muted leading-snug">
                    <bdi className="font-medium">{n.createdBy || '—'}</bdi>
                    {n.createdAt && (
                      <>
                        <span aria-hidden="true">•</span>
                        <span dir="rtl">{prettyDateTime(n.createdAt)}</span>
                      </>
                    )}
                    {wasEdited && (
                      <span className="opacity-85 inline-flex flex-wrap items-center gap-x-1">
                        <span>(تعديل:</span>
                        <bdi>{n.editedBy}</bdi>
                        {n.updatedAt && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span dir="rtl">{prettyDateTime(n.updatedAt)}</span>
                          </>
                        )}
                        <span>)</span>
                      </span>
                    )}
                  </div>
                </div>
                {n.canEdit && (
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => startEdit(n)}
                      title="تعديل الملاحظة"
                      aria-label={`تعديل ملاحظة ${n.studentName || n.id}`}
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-primary-dark hover:bg-bg-alt cursor-pointer disabled:opacity-50"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDelete(n)}
                      title="حذف الملاحظة"
                      aria-label={`حذف ملاحظة ${n.studentName || n.id}`}
                      className="w-7 h-7 rounded-lg flex items-center justify-center text-muted hover:text-error hover:bg-error-bg cursor-pointer disabled:opacity-50"
                    >
                      {isBusy ? <Spinner className="w-3.5 h-3.5" /> : <Trash2 className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}

      {hasMore && onLoadMore && (
        <button
          type="button"
          disabled={loadingMore}
          onClick={onLoadMore}
          className="w-full h-9 rounded-xl border border-accent-light bg-white hover:bg-bg-alt text-xs font-bold text-primary-deep inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          {loadingMore && <Spinner className="w-3.5 h-3.5" />}
          <span>{loadingMore ? 'جارٍ التحميل…' : 'عرض المزيد من الملاحظات'}</span>
        </button>
      )}
    </div>
  );
};
