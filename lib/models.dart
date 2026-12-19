/// نماذج بيانات تطبيق الأساتذة — مطابقة لاستجابات halaqat/teacher_api.py
library;

/// حالات الحضور الأربع (نفس قيم الموقع: Attendance.STATUS_CHOICES)
enum AttStatus { present, late, excused, absent }

extension AttStatusX on AttStatus {
  String get value => switch (this) {
        AttStatus.present => 'present',
        AttStatus.late => 'late',
        AttStatus.excused => 'excused',
        AttStatus.absent => 'absent',
      };

  String get label => switch (this) {
        AttStatus.present => 'حاضر',
        AttStatus.late => 'متأخر',
        AttStatus.excused => 'إذن',
        AttStatus.absent => 'غائب',
      };
}

AttStatus? statusFromValue(String? v) => switch (v) {
      'present' => AttStatus.present,
      'late' => AttStatus.late,
      'excused' => AttStatus.excused,
      'absent' => AttStatus.absent,
      _ => null,
    };

class CircleInfo {
  final int id;
  final String name;
  final String teacherName;
  final int studentCount;

  const CircleInfo({
    required this.id,
    required this.name,
    required this.teacherName,
    required this.studentCount,
  });

  factory CircleInfo.fromJson(Map<String, dynamic> j) => CircleInfo(
        id: j['id'] as int,
        name: (j['name'] as String?) ?? '',
        teacherName: (j['teacher_name'] as String?) ?? '',
        studentCount: (j['student_count'] as num?)?.toInt() ?? 0,
      );
}

/// خلية حضور ليوم واحد في شريط «آخر أسابيع»
class HistoryCell {
  final DateTime date;
  final AttStatus? status;

  const HistoryCell({required this.date, required this.status});

  factory HistoryCell.fromJson(Map<String, dynamic> j) => HistoryCell(
        date: DateTime.parse(j['date'] as String),
        status: statusFromValue(j['status'] as String?),
      );
}

class StudentRow {
  final int id;
  final String name;
  final AttStatus? status; // حالة اليوم (فارغ = لم يُسجَّل)
  final List<HistoryCell> history;
  final int? historyRate; // نسبة حضور آخر أسابيع %
  final int? lastPage; // آخر صفحة مُسمَّعة

  const StudentRow({
    required this.id,
    required this.name,
    required this.status,
    required this.history,
    required this.historyRate,
    required this.lastPage,
  });

  StudentRow copyWith({AttStatus? status}) => StudentRow(
        id: id,
        name: name,
        status: status ?? this.status,
        history: history,
        historyRate: historyRate,
        lastPage: lastPage,
      );

  factory StudentRow.fromJson(Map<String, dynamic> j) => StudentRow(
        id: j['id'] as int,
        name: (j['name'] as String?) ?? '',
        status: statusFromValue(j['status'] as String?),
        history: ((j['history']?['cells'] as List?) ?? const [])
            .map((c) => HistoryCell.fromJson(c as Map<String, dynamic>))
            .toList(),
        historyRate: (j['history']?['rate'] as num?)?.toInt(),
        lastPage: (j['last_page'] as num?)?.toInt(),
      );
}

class TeacherInfo {
  final int id;
  final String name;
  final AttStatus? status;

  const TeacherInfo({required this.id, required this.name, required this.status});

  factory TeacherInfo.fromJson(Map<String, dynamic> j) => TeacherInfo(
        id: j['id'] as int,
        name: (j['name'] as String?) ?? '',
        status: statusFromValue(j['status'] as String?),
      );
}

class StudentsSheet {
  final String date; // YYYY-MM-DD
  final CircleInfo circle;
  TeacherInfo? teacher; // حالة الأستاذ تُحدَّث محلياً بعد الحفظ الفوري
  final List<StudentRow> students;

  StudentsSheet({
    required this.date,
    required this.circle,
    required this.teacher,
    required this.students,
  });

  int count(AttStatus s) => students.where((x) => x.status == s).length;

  factory StudentsSheet.fromJson(Map<String, dynamic> j) => StudentsSheet(
        date: j['date'] as String,
        circle: CircleInfo.fromJson(j['circle'] as Map<String, dynamic>),
        teacher: j['teacher'] == null
            ? null
            : TeacherInfo.fromJson(j['teacher'] as Map<String, dynamic>),
        students: ((j['students'] as List?) ?? const [])
            .map((s) => StudentRow.fromJson(s as Map<String, dynamic>))
            .toList(),
      );
}

class StudentStats {
  final int id;
  final String name;
  final int present, late, absent, excused, sessions;
  final int? rate;
  final int recitations, ayahs;
  final int? lastPage;

  const StudentStats({
    required this.id,
    required this.name,
    required this.present,
    required this.late,
    required this.absent,
    required this.excused,
    required this.sessions,
    required this.rate,
    required this.recitations,
    required this.ayahs,
    required this.lastPage,
  });

  factory StudentStats.fromJson(Map<String, dynamic> j) => StudentStats(
        id: j['id'] as int,
        name: (j['name'] as String?) ?? '',
        present: (j['present'] as num?)?.toInt() ?? 0,
        late: (j['late'] as num?)?.toInt() ?? 0,
        absent: (j['absent'] as num?)?.toInt() ?? 0,
        excused: (j['excused'] as num?)?.toInt() ?? 0,
        sessions: (j['sessions'] as num?)?.toInt() ?? 0,
        rate: (j['rate'] as num?)?.toInt(),
        recitations: (j['recitations'] as num?)?.toInt() ?? 0,
        ayahs: (j['ayahs'] as num?)?.toInt() ?? 0,
        lastPage: (j['last_page'] as num?)?.toInt(),
      );
}

class TrendPoint {
  final String key; // أسبوع: تاريخ البداية، شهري: YYYY-MM
  final int? rate;

  const TrendPoint({required this.key, required this.rate});
}

class CircleStats {
  final DateTime from, to;
  final CircleInfo circle;
  final int present, late, absent, excused, sessions, unrecorded;
  final int? rate;
  final List<StudentStats> students;
  final List<TrendPoint> weekly;
  final List<TrendPoint> monthly;

  const CircleStats({
    required this.from,
    required this.to,
    required this.circle,
    required this.present,
    required this.late,
    required this.absent,
    required this.excused,
    required this.sessions,
    required this.unrecorded,
    required this.rate,
    required this.students,
    required this.weekly,
    required this.monthly,
  });

  factory CircleStats.fromJson(Map<String, dynamic> j) => CircleStats(
        from: DateTime.parse(j['from'] as String),
        to: DateTime.parse(j['to'] as String),
        circle: CircleInfo.fromJson(j['circle'] as Map<String, dynamic>),
        present: (j['summary']['present'] as num?)?.toInt() ?? 0,
        late: (j['summary']['late'] as num?)?.toInt() ?? 0,
        absent: (j['summary']['absent'] as num?)?.toInt() ?? 0,
        excused: (j['summary']['excused'] as num?)?.toInt() ?? 0,
        sessions: (j['summary']['sessions'] as num?)?.toInt() ?? 0,
        unrecorded: (j['summary']['unrecorded'] as num?)?.toInt() ?? 0,
        rate: (j['summary']['rate'] as num?)?.toInt(),
        students: ((j['students'] as List?) ?? const [])
            .map((s) => StudentStats.fromJson(s as Map<String, dynamic>))
            .toList(),
        weekly: ((j['weekly'] as List?) ?? const [])
            .map((w) => TrendPoint(key: w['start'] as String, rate: (w['rate'] as num?)?.toInt()))
            .toList(),
        monthly: ((j['monthly'] as List?) ?? const [])
            .map((m) => TrendPoint(key: m['month'] as String, rate: (m['rate'] as num?)?.toInt()))
            .toList(),
      );
}

// ══════════════════════════════════════════════════════════════
//  التسميع — مطابق لنماذج الموقع (Recitation)
// ══════════════════════════════════════════════════════════════

/// نوع التسميع
enum RecKind { newMemorization, review, reading }

extension RecKindX on RecKind {
  String get value => switch (this) {
        RecKind.newMemorization => 'new',
        RecKind.review => 'review',
        RecKind.reading => 'reading',
      };

  String get label => switch (this) {
        RecKind.newMemorization => 'حفظ جديد',
        RecKind.review => 'مراجعة',
        RecKind.reading => 'قراءة على الحاضر',
      };
}

RecKind? recKindFromValue(String? v) => switch (v) {
      'new' => RecKind.newMemorization,
      'review' => RecKind.review,
      'reading' => RecKind.reading,
      _ => null,
    };

/// طريقة التسميع: بالصفحات أو بأسماء السور (آخر جزأين)
enum RecMode { pages, surah }

extension RecModeX on RecMode {
  String get value => this == RecMode.pages ? 'pages' : 'surah';
  String get label => this == RecMode.pages ? 'بالصفحات' : 'بأسماء السور';
}

/// التقديرات (Recitation.GRADE_CHOICES)
enum RecGrade { excellent, veryGood, good, acceptable, repeat }

extension RecGradeX on RecGrade {
  String get value => switch (this) {
        RecGrade.excellent => 'excellent',
        RecGrade.veryGood => 'very_good',
        RecGrade.good => 'good',
        RecGrade.acceptable => 'acceptable',
        RecGrade.repeat => 'repeat',
      };

  String get label => switch (this) {
        RecGrade.excellent => 'ممتاز',
        RecGrade.veryGood => 'جيد جداً',
        RecGrade.good => 'جيد',
        RecGrade.acceptable => 'مقبول',
        RecGrade.repeat => 'يحتاج إعادة',
      };
}

RecGrade? recGradeFromValue(String? v) => switch (v) {
      'excellent' => RecGrade.excellent,
      'very_good' => RecGrade.veryGood,
      'good' => RecGrade.good,
      'acceptable' => RecGrade.acceptable,
      'repeat' => RecGrade.repeat,
      _ => null,
    };

/// سجل تسميع قادم من الخادم
class RecitationEntry {
  final int id;
  final int studentId;
  final String date; // YYYY-MM-DD
  final RecKind kind;
  final RecMode mode;
  final int? fromPage, toPage;
  final int? surah;
  final String surahName;
  final String rangeDisplay;
  final RecGrade? grade;
  final String notes;
  final int ayahCount;
  final int? fraction; // 1=ربع، 2=نصف، 3=ثلاثة أرباع (لصفحة واحدة فقط)
  final int? partnerId;
  final String partnerName, partnerRole; // partnerRole: reciter (سرد مع) | listener (سُرد له)

  const RecitationEntry({
    required this.id,
    required this.studentId,
    required this.date,
    required this.kind,
    required this.mode,
    required this.fromPage,
    required this.toPage,
    required this.surah,
    required this.surahName,
    required this.rangeDisplay,
    required this.grade,
    required this.notes,
    required this.ayahCount,
    this.fraction,
    this.partnerId,
    this.partnerName = '',
    this.partnerRole = '',
  });

  factory RecitationEntry.fromJson(Map<String, dynamic> j) => RecitationEntry(
        id: j['id'] as int,
        studentId: j['student_id'] as int,
        date: (j['date'] as String?) ?? '',
        kind: recKindFromValue(j['kind'] as String?) ?? RecKind.newMemorization,
        mode: (j['mode'] as String?) == 'surah' ? RecMode.surah : RecMode.pages,
        fromPage: (j['from_page'] as num?)?.toInt(),
        toPage: (j['to_page'] as num?)?.toInt(),
        surah: (j['surah'] as num?)?.toInt(),
        surahName: (j['surah_name'] as String?) ?? '',
        rangeDisplay: (j['range_display'] as String?) ?? '',
        grade: recGradeFromValue(j['grade'] as String?),
        notes: ((j['notes'] as String?) ?? '').replaceFirst(RegExp(r'^\[uid:[^\]]*\]\s*'), ''),
        ayahCount: (j['ayah_count'] as num?)?.toInt() ?? 0,
        fraction: (j['fraction'] as num?)?.toInt(),
        partnerId: (j['partner_id'] as num?)?.toInt(),
        partnerName: (j['partner_name'] as String?) ?? '',
        partnerRole: (j['partner_role'] as String?) ?? '',
      );
}
