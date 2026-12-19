/// نماذج استجابات `/api/app/v1/` (مطابقة لما في halaqat/app_api.py).
library;

import '../models.dart';

List<Map<String, dynamic>> _maps(Object? v) =>
    ((v as List?) ?? const []).map((e) => e as Map<String, dynamic>).toList();

int _int(Object? v, [int d = 0]) => (v as num?)?.toInt() ?? d;

/// الحساب الحالي: الدور والقدرات. الواجهة تُبنى من القدرات لا من اسم الدور.
class AppUser {
  final int id;
  final String username, name, role, roleLabel;
  final Set<String> capabilities;

  const AppUser({
    required this.id,
    required this.username,
    required this.name,
    required this.role,
    required this.roleLabel,
    required this.capabilities,
  });

  bool can(String cap) => capabilities.contains(cap);

  /// هذا التطبيق للمدير: يلزم أن يملك إدارة الطلاب والحلقات معاً.
  bool get isManager => can('students.manage') && can('circles.manage');

  Map<String, dynamic> toJson() => {
        'id': id,
        'username': username,
        'name': name,
        'role': role,
        'role_label': roleLabel,
        'capabilities': capabilities.toList(),
      };

  factory AppUser.fromJson(Map<String, dynamic> j) => AppUser(
        id: _int(j['id']),
        username: (j['username'] as String?) ?? '',
        name: (j['name'] as String?) ?? '',
        role: (j['role'] as String?) ?? '',
        roleLabel: (j['role_label'] as String?) ?? '',
        capabilities: ((j['capabilities'] as List?) ?? const []).map((e) => '$e').toSet(),
      );
}

class PersonRef {
  final int id;
  final String name;
  const PersonRef(this.id, this.name);

  static PersonRef? from(Object? j) {
    if (j is! Map<String, dynamic>) return null;
    return PersonRef(_int(j['id']), (j['name'] as String?) ?? '');
  }
}

class CircleSummary {
  final int id;
  final String name, description;
  final PersonRef? teacher, substitute;
  final int studentCount;

  const CircleSummary({
    required this.id,
    required this.name,
    required this.description,
    required this.teacher,
    required this.substitute,
    required this.studentCount,
  });

  /// الأستاذ الظاهر (البديل إن وُجد لليوم).
  String get teacherName => (substitute ?? teacher)?.name ?? '';

  factory CircleSummary.fromJson(Map<String, dynamic> j) => CircleSummary(
        id: _int(j['id']),
        name: (j['name'] as String?) ?? '',
        description: (j['description'] as String?) ?? '',
        teacher: PersonRef.from(j['teacher']),
        substitute: PersonRef.from(j['substitute_teacher']),
        studentCount: _int(j['student_count']),
      );
}

class PhoneEntry {
  final String key, label, number, display;
  const PhoneEntry(this.key, this.label, this.number, this.display);

  factory PhoneEntry.fromJson(Map<String, dynamic> j) => PhoneEntry(
        (j['key'] as String?) ?? '',
        (j['label'] as String?) ?? '',
        (j['number'] as String?) ?? '',
        (j['display'] as String?) ?? ((j['number'] as String?) ?? ''),
      );
}

class StudentItem {
  final int id;
  final String name, notes;
  final int? circleId;
  final String circleName;
  final int? age;
  final List<PhoneEntry> phones;

  const StudentItem({
    required this.id,
    required this.name,
    required this.notes,
    required this.circleId,
    required this.circleName,
    required this.age,
    required this.phones,
  });

  factory StudentItem.fromJson(Map<String, dynamic> j) {
    final c = j['circle'] as Map<String, dynamic>?;
    return StudentItem(
      id: _int(j['id']),
      name: (j['name'] as String?) ?? '',
      notes: (j['notes'] as String?) ?? '',
      circleId: c == null ? null : _int(c['id']),
      circleName: (c?['name'] as String?) ?? '',
      age: (j['age'] as num?)?.toInt(),
      phones: _maps(j['phones']).map(PhoneEntry.fromJson).toList(),
    );
  }
}

class StudentsPage {
  final int total;
  final List<StudentItem> students;
  const StudentsPage(this.total, this.students);

  factory StudentsPage.fromJson(Map<String, dynamic> j) =>
      StudentsPage(_int(j['total']), _maps(j['students']).map(StudentItem.fromJson).toList());
}

class AbsenteeRow {
  final int id;
  final String name;
  final int weekAbsences, monthAbsences;
  const AbsenteeRow(this.id, this.name, this.weekAbsences, this.monthAbsences);
}

class AbsenteeGroup {
  final int circleId;
  final String circleName;
  final List<AbsenteeRow> students;
  const AbsenteeGroup(this.circleId, this.circleName, this.students);
}

class AbsenteesDay {
  final String date;
  final List<AbsenteeGroup> absent, excused, late;
  final int totalAbsent, totalExcused, totalLate;

  const AbsenteesDay({
    required this.date,
    required this.absent,
    required this.excused,
    required this.late,
    required this.totalAbsent,
    required this.totalExcused,
    required this.totalLate,
  });

  static List<AbsenteeGroup> _groups(Object? v) => _maps(v).map((g) {
        final c = g['circle'] as Map<String, dynamic>;
        return AbsenteeGroup(
          _int(c['id']),
          (c['name'] as String?) ?? '',
          _maps(g['students'])
              .map((s) => AbsenteeRow(_int(s['id']), (s['name'] as String?) ?? '', _int(s['week_absences']), _int(s['month_absences'])))
              .toList(),
        );
      }).toList();

  factory AbsenteesDay.fromJson(Map<String, dynamic> j) {
    final t = (j['totals'] as Map<String, dynamic>?) ?? const {};
    return AbsenteesDay(
      date: (j['date'] as String?) ?? '',
      absent: _groups(j['absent']),
      excused: _groups(j['excused']),
      late: _groups(j['late']),
      totalAbsent: _int(t['absent']),
      totalExcused: _int(t['excused']),
      totalLate: _int(t['late']),
    );
  }
}

class SabrItem {
  final int id;
  final String date, notes;
  final int? daysAgo;
  const SabrItem(this.id, this.date, this.notes, this.daysAgo);

  factory SabrItem.fromJson(Map<String, dynamic> j) =>
      SabrItem(_int(j['id']), (j['date'] as String?) ?? '', (j['notes'] as String?) ?? '', (j['days_ago'] as num?)?.toInt());
}

/// ملف الطالب (GET students/{id}/).
class StudentProfile {
  final StudentItem student;
  final int present, late, excused, absent, total;
  final num? rate30, rate90;
  final List<({String date, AttStatus? status})> recentAttendance;
  final int recitationCount, recitationCount30, recitationPages;
  final int? lastPage, daysSinceLastRecitation;
  final List<RecitationEntry> recentRecitations;
  final bool hasSabr;
  final int sabrCount;
  final int? sabrDaysSinceLast;
  final List<SabrItem> recentSabr;
  final List<String> courses;

  const StudentProfile({
    required this.student,
    required this.present,
    required this.late,
    required this.excused,
    required this.absent,
    required this.total,
    required this.rate30,
    required this.rate90,
    required this.recentAttendance,
    required this.recitationCount,
    required this.recitationCount30,
    required this.recitationPages,
    required this.lastPage,
    required this.daysSinceLastRecitation,
    required this.recentRecitations,
    required this.hasSabr,
    required this.sabrCount,
    required this.sabrDaysSinceLast,
    required this.recentSabr,
    required this.courses,
  });

  factory StudentProfile.fromJson(Map<String, dynamic> j) {
    final a = (j['attendance'] as Map<String, dynamic>?) ?? const {};
    final r = (j['recitation'] as Map<String, dynamic>?) ?? const {};
    final s = j['sabr'] as Map<String, dynamic>?;
    return StudentProfile(
      student: StudentItem.fromJson(j['student'] as Map<String, dynamic>),
      present: _int(a['present']),
      late: _int(a['late']),
      excused: _int(a['excused']),
      absent: _int(a['absent']),
      total: _int(a['total']),
      rate30: a['rate_30'] as num?,
      rate90: a['rate_90'] as num?,
      recentAttendance: _maps(a['recent'])
          .map((e) => (date: (e['date'] as String?) ?? '', status: statusFromValue(e['status'] as String?)))
          .toList(),
      recitationCount: _int(r['count']),
      recitationCount30: _int(r['count_30']),
      recitationPages: _int(r['pages']),
      lastPage: (r['last_page'] as num?)?.toInt(),
      daysSinceLastRecitation: (r['days_since_last'] as num?)?.toInt(),
      recentRecitations: _maps(r['recent']).map(RecitationEntry.fromJson).toList(),
      hasSabr: s != null,
      sabrCount: _int(s?['count']),
      sabrDaysSinceLast: (s?['days_since_last'] as num?)?.toInt(),
      recentSabr: _maps(s?['recent']).map(SabrItem.fromJson).toList(),
      courses: _maps(j['courses']).map((c) => (c['name'] as String?) ?? '').toList(),
    );
  }
}
