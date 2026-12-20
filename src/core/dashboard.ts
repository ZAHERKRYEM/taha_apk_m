import { CircleSummary } from './appModels';
import { AttStatus, StudentsSheet } from '../models';

export type CircleBoardState = 'loading' | 'ok' | 'review' | 'empty';

export interface DashboardCircleRow {
  circle: CircleSummary;
  sheet: StudentsSheet | null;
  students: number;
  recorded: number;
  teacherMissing: boolean;
  state: CircleBoardState;
}

export interface DashboardCounts {
  present: number;
  late: number;
  excused: number;
  absent: number;
  unrecorded: number;
}

export interface DashboardMetrics {
  totalStudents: number;
  totalRecorded: number;
  eligibleCircles: number;
  completedCount: number;
  counts: DashboardCounts;
  circleRows: DashboardCircleRow[];
  incompleteCircles: DashboardCircleRow[];
}

export function computeDashboardMetrics(
  circles: CircleSummary[],
  days: Record<number, StudentsSheet>,
): DashboardMetrics {
  let totalStudents = 0;
  let totalRecorded = 0;
  let eligibleCircles = 0;
  let completedCount = 0;
  const counts: DashboardCounts = {
    present: 0,
    late: 0,
    excused: 0,
    absent: 0,
    unrecorded: 0,
  };

  const circleRows: DashboardCircleRow[] = circles.map((circle) => {
    const sheet = days[circle.id] ?? null;
    if (!sheet) {
      totalStudents += circle.studentCount;
      return {
        circle,
        sheet: null,
        students: circle.studentCount,
        recorded: 0,
        teacherMissing: false,
        state: 'loading',
      };
    }

    const students = sheet.students.length;
    let recorded = 0;
    for (const s of sheet.students) {
      if (s.status == null) {
        counts.unrecorded++;
      } else {
        recorded++;
        counts[s.status]++;
      }
    }
    totalStudents += students;
    totalRecorded += recorded;

    const teacherMissing = sheet.teacher != null && sheet.teacher.status == null;

    if (students === 0) {
      return {
        circle,
        sheet,
        students: 0,
        recorded: 0,
        teacherMissing,
        state: 'empty',
      };
    }

    eligibleCircles++;
    const complete = recorded === students && !teacherMissing;
    if (complete) completedCount++;

    return {
      circle,
      sheet,
      students,
      recorded,
      teacherMissing,
      state: complete ? 'ok' : 'review',
    };
  });

  const incompleteCircles = circleRows.filter((r) => r.state === 'review');

  return {
    totalStudents,
    totalRecorded,
    eligibleCircles,
    completedCount,
    counts,
    circleRows,
    incompleteCircles,
  };
}

export function getFirstActionableCircle(metrics: DashboardMetrics): CircleSummary | null {
  return metrics.incompleteCircles[0]?.circle ?? metrics.circleRows[0]?.circle ?? null;
}

export function statusBreakdownEntries(counts: DashboardCounts): Array<{
  key: AttStatus;
  label: string;
  value: number;
  color: string;
}> {
  return [
    { key: AttStatus.present, label: 'حاضر', value: counts.present, color: 'var(--color-success)' },
    { key: AttStatus.late, label: 'متأخر', value: counts.late, color: 'var(--color-late)' },
    { key: AttStatus.excused, label: 'إذن', value: counts.excused, color: 'var(--color-warning)' },
    { key: AttStatus.absent, label: 'غائب بلا إذن', value: counts.absent, color: 'var(--color-error)' },
  ];
}
