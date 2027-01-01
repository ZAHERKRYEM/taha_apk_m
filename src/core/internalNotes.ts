// مخزن محلي للملاحظات الداخلية بين الإدارة والأساتذة (لا تظهر في تقارير الطلاب إطلاقاً)

export interface InternalNote {
  id: string;
  circleId: number;
  circleName: string;
  studentId: number;
  studentName: string;
  date: string; // YYYY-MM-DD
  text: string;
  authorName: string;
  authorRole: string;
  createdAt: string; // ISO timestamp
}

const STORAGE_KEY = 'taha_internal_notes_v1';
const listeners = new Set<() => void>();

function hasStorage(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null;
  } catch {
    return false;
  }
}

function readAll(): InternalNote[] {
  if (!hasStorage()) return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x): x is InternalNote => {
        if (!x || typeof x !== 'object') return false;
        const n = x as Record<string, unknown>;
        return typeof n.id === 'string' && typeof n.text === 'string' && typeof n.studentId === 'number';
      })
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
  } catch {
    return [];
  }
}

function writeAll(notes: InternalNote[]): void {
  if (!hasStorage()) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(notes));
  } catch {
    // ignore storage quota errors gracefully
  }
  listeners.forEach((cb) => cb());
}

export const InternalNotesStore = {
  list(circleIds?: number[] | null): InternalNote[] {
    const all = readAll();
    if (!circleIds) return all;
    const set = new Set(circleIds);
    return all.filter((n) => set.has(n.circleId));
  },

  listForStudent(studentId: number): InternalNote[] {
    return readAll().filter((n) => n.studentId === studentId);
  },

  listForCircle(circleId: number): InternalNote[] {
    return readAll().filter((n) => n.circleId === circleId);
  },

  countsByStudent(circleId?: number): Record<number, number> {
    const notes = circleId != null ? this.listForCircle(circleId) : readAll();
    const map: Record<number, number> = {};
    for (const n of notes) {
      map[n.studentId] = (map[n.studentId] ?? 0) + 1;
    }
    return map;
  },

  add(input: {
    circleId: number;
    circleName: string;
    studentId: number;
    studentName: string;
    date: string;
    text: string;
    authorName: string;
    authorRole: string;
  }): InternalNote {
    const cleaned = input.text.trim();
    if (!cleaned) {
      throw new Error('أدخل نص الملاحظة أولاً.');
    }
    const note: InternalNote = {
      id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      circleId: input.circleId,
      circleName: input.circleName.trim(),
      studentId: input.studentId,
      studentName: input.studentName.trim(),
      date: input.date,
      text: cleaned,
      authorName: input.authorName.trim() || 'مستخدم',
      authorRole: input.authorRole.trim(),
      createdAt: new Date().toISOString(),
    };
    const next = [note, ...readAll()];
    writeAll(next);
    return note;
  },

  remove(noteId: string): void {
    const next = readAll().filter((n) => n.id !== noteId);
    writeAll(next);
  },

  subscribe(cb: () => void): () => void {
    listeners.add(cb);
    return () => {
      listeners.delete(cb);
    };
  },
};
