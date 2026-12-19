import 'package:flutter_test/flutter_test.dart';
import 'package:taha_teacher_app/core/app_models.dart';
import 'package:taha_teacher_app/core/stats_models.dart';
import 'package:taha_teacher_app/models.dart';

void main() {
  group('AppUser', () {
    test('المدير يملك إدارة الطلاب والحلقات', () {
      final u = AppUser.fromJson({
        'id': 1,
        'username': 'admin',
        'name': 'المدير',
        'role': 'admin',
        'role_label': 'إداري',
        'capabilities': ['students.manage', 'circles.manage', 'stats.read'],
      });
      expect(u.isManager, isTrue);
      expect(u.can('stats.read'), isTrue);
      expect(u.can('developer.tools'), isFalse);
    });

    test('الأستاذ والمشاهد ليسا مديرين', () {
      final teacher = AppUser.fromJson({
        'id': 2,
        'username': 't',
        'name': 'أستاذ',
        'role': 'teacher',
        'role_label': 'أستاذ',
        'capabilities': ['circles.read', 'attendance.write'],
      });
      expect(teacher.isManager, isFalse);
    });
  });

  test('CircleSummary: الأستاذ البديل يظهر لليوم', () {
    final c = CircleSummary.fromJson({
      'id': 3,
      'name': 'حلقة النور',
      'description': '',
      'teacher': {'id': 1, 'name': 'أحمد'},
      'substitute_teacher': {'id': 2, 'name': 'خالد'},
      'student_count': 12,
    });
    expect(c.teacherName, 'خالد');
    expect(c.studentCount, 12);
  });

  test('StudentsPage يقرأ الأرقام بمفاتيحها', () {
    final page = StudentsPage.fromJson({
      'total': 1,
      'students': [
        {
          'id': 9,
          'name': 'يوسف',
          'circle': {'id': 3, 'name': 'حلقة النور'},
          'age': 12,
          'notes': '',
          'phones': [
            {'key': 'primary', 'label': 'الأب', 'number': '0500000000', 'display': '050 000 0000'},
          ],
        },
      ],
    });
    expect(page.total, 1);
    final s = page.students.single;
    expect(s.circleId, 3);
    expect(s.phones.single.key, 'primary');
  });

  test('الطالب بلا حلقة (الانتظار) لا يكسر القراءة', () {
    final s = StudentItem.fromJson({'id': 1, 'name': 'سالم', 'circle': null, 'age': null, 'notes': ''});
    expect(s.circleId, isNull);
    expect(s.circleName, '');
  });

  test('AbsenteesDay يجمّع الطلاب بالحلقة', () {
    final d = AbsenteesDay.fromJson({
      'date': '2026-12-19',
      'absent': [
        {
          'circle': {'id': 3, 'name': 'حلقة النور'},
          'students': [
            {'id': 9, 'name': 'يوسف', 'week_absences': 2, 'month_absences': 5, 'history': []},
          ],
        },
      ],
      'excused': [],
      'late': [],
      'totals': {'absent': 1, 'excused': 0, 'late': 0},
    });
    expect(d.totalAbsent, 1);
    expect(d.absent.single.students.single.monthAbsences, 5);
  });

  test('StudentProfile: السبر غائب عمّن لا يملك صلاحيته', () {
    final p = StudentProfile.fromJson({
      'student': {'id': 9, 'name': 'يوسف', 'circle': null, 'age': 12, 'notes': ''},
      'attendance': {
        'present': 3,
        'late': 1,
        'excused': 0,
        'absent': 1,
        'total': 5,
        'rate_30': 80,
        'rate_90': null,
        'recent': [
          {'date': '2026-12-18', 'status': 'present'},
        ],
      },
      'recitation': {'count': 2, 'count_30': 2, 'ayahs': 10, 'pages': 4, 'days_since_last': 1, 'last_page': 77, 'recent': []},
      'sabr': null,
      'courses': [],
    });
    expect(p.hasSabr, isFalse);
    expect(p.recentAttendance.single.status, AttStatus.present);
    expect(p.lastPage, 77);
  });

  group('حفظ الحساب والتسميع', () {
    test('AppUser يُحفظ ويُسترجع بنفس القدرات', () {
      final u = AppUser.fromJson({
        'id': 7,
        'username': 'm',
        'name': 'المدير',
        'role': 'admin',
        'role_label': 'إداري',
        'capabilities': ['students.manage', 'circles.manage'],
      });
      final back = AppUser.fromJson(u.toJson());
      expect(back.capabilities, u.capabilities);
      expect(back.isManager, isTrue);
      expect(back.roleLabel, 'إداري');
    });

    test('RecitationEntry يقرأ الكسر والزميل', () {
      final r = RecitationEntry.fromJson({
        'id': 1,
        'student_id': 2,
        'date': '2026-12-18',
        'kind': 'new',
        'mode': 'pages',
        'from_page': 5,
        'to_page': 5,
        'fraction': 2,
        'partner_id': 9,
        'partner_name': 'أحمد',
        'partner_role': 'reciter',
      });
      expect(r.fraction, 2);
      expect(r.partnerId, 9);
      expect(r.partnerRole, 'reciter');
    });
  });

  test('GeneralStats يقرأ استجابة stats/ بما فيها الحقول الفارغة', () {
    final g = GeneralStats.fromJson({
      'start': '2026-12-01',
      'end': '2026-12-19',
      'days_span': 19,
      'scope': 'all',
      'who': 'both',
      'limited_to_circles': false,
      'quick_ranges': [
        {'label': 'هذا الشهر', 'from': '2026-12-01', 'to': '2026-12-19', 'on': true},
      ],
      'circles': [
        {'id': 1, 'name': 'الأنعام'},
      ],
      'students_stats': {
        'present': 10, 'late': 1, 'absent': 2, 'excused': 1, 'total': 14, 'rate': 85, 'session_days': 6,
        'chart_mode': 'day',
        'chart': [
          {'label': '1/12', 'rate': null, 'total': 0},
          {'label': '2/12', 'rate': 90, 'total': 5},
        ],
        'people': [
          {'id': 5, 'name': 'أحمد', 'sub': 'الأنعام', 'rate': null, 'present': 0, 'age': null},
        ],
      },
      'staff_stats': null,
      'sabr_stats': {'count': 3, 'students': 10, 'done': 3, 'pct': 30, 'avg': 0.3, 'circles': [], 'monthly': []},
    });
    expect(g.quickRanges.single.on, isTrue);
    expect(g.circles.single.name, 'الأنعام');
    expect(g.students!.rate, 85);
    expect(g.students!.chart.first.rate, isNull);
    expect(g.students!.people.single.rate, isNull);
    expect(g.staff, isNull);
    expect(g.sabr!.avg, 0.3);
  });
}
