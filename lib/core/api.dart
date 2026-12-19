import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart' show ValueNotifier;
import 'package:http/http.dart' as http;

import '../models.dart';
import 'app_models.dart';
import 'stats_models.dart';

/// استثناء برسالة عربية جاهزة للعرض.
class ApiException implements Exception {
  final String message;
  final int? statusCode;
  ApiException(this.message, {this.statusCode});

  bool get unauthorized => statusCode == 401;

  @override
  String toString() => message;
}

/// يصبح true حين يتأخر الخادم (غالباً يستيقظ من السكون على Render).
final ValueNotifier<bool> serverSlow = ValueNotifier<bool>(false);
int _slowRequests = 0;

bool _isRetryableNetworkError(Object e) {
  final low = e.toString().toLowerCase();
  const fatal = ['failed host lookup', 'nodename nor servname', 'permission denied', 'operation not permitted', 'handshake', 'certificate'];
  return !fatal.any(low.contains);
}

String describeNetworkError(Object e) {
  final low = e.toString().toLowerCase();
  if (low.contains('failed host lookup') || low.contains('nodename nor servname')) {
    return 'تعذّر العثور على الخادم — تحقق من العنوان ومن اتصال الإنترنت.';
  }
  if (low.contains('connection refused') || low.contains('connection reset')) {
    return 'رفض الخادم الاتصال — تأكد أنه يعمل وأن العنوان صحيح.';
  }
  if (low.contains('handshake') || low.contains('certificate') || low.contains('ssl')) {
    return 'فشل التحقق من شهادة HTTPS — تحقق من العنوان ومن تاريخ ووقت الجهاز.';
  }
  return 'تعذّر الاتصال بالخادم — تحقق من الإنترنت والعنوان.';
}

/// سجل التسميع + آخر صفحة وصلها الطالب (من `students/{id}/recitations/`).
class RecitationsOverview {
  final List<RecitationEntry> records;
  final int? lastPage;
  final int? circleId;
  const RecitationsOverview(this.records, this.lastPage, this.circleId);
}

/// أستاذ (للاختيار).
class TeacherRef {
  final int id;
  final String name;
  final int circleCount;
  final String phone; // يصل فقط لمن يملك teachers.manage
  const TeacherRef(this.id, this.name, this.circleCount, [this.phone = '']);
}

/// زميل في الحلقة يصلح شريكاً في السرد.
class CircleMate {
  final int id;
  final String name;
  const CircleMate(this.id, this.name);
}

/// واجهة التسميع التي تحتاجها نافذة التسميع (يطبّقها AdminApi).
abstract class RecitationApi {
  Future<RecitationEntry> addRecitation({
    required int studentId,
    required String date,
    required RecKind kind,
    required RecMode mode,
    required int fromPage,
    int? toPage,
    int? surah,
    RecGrade? grade,
    String? notes,
    String? clientUid,
    int? fraction,
    int? partnerId,
  });

  Future<RecitationEntry> updateRecitation({
    required int id,
    required String date,
    required RecKind kind,
    required RecMode mode,
    required int fromPage,
    int? toPage,
    int? surah,
    RecGrade? grade,
    String? notes,
    int? fraction,
    int? partnerId,
    bool partnerTouched = false,
  });

  Future<void> deleteRecitation(int id);
  Future<List<RecitationEntry>> studentRecitations(int studentId, {int limit = 30});
  Future<RecitationsOverview> recitationsOverview(int studentId, {int limit = 200});
  Future<List<CircleMate>> circleMates(int circleId, {required int exceptStudentId});
}

/// عميل واجهة التطبيق الموحَّدة `/api/app/v1/`.
class AdminApi implements RecitationApi {
  static const _prefix = 'api/app/v1/';
  static const _attemptTimeout = Duration(seconds: 45);
  static const _maxAttempts = 3;

  final http.Client _http = http.Client();
  String baseUrl;
  String? token;

  /// يُستدعى حين يردّ الخادم 401 (توكن منتهٍ) ليعيد التطبيق إلى شاشة الدخول.
  void Function()? onUnauthorized;

  AdminApi({required this.baseUrl, this.token});

  Uri _uri(String path, [Map<String, String>? query]) {
    var b = baseUrl.trim();
    if (b.isEmpty) throw ApiException('لم يُضبَط عنوان الخادم.');
    if (!b.startsWith('http')) b = 'https://$b';
    while (b.endsWith('/')) {
      b = b.substring(0, b.length - 1);
    }
    return Uri.parse('$b/$_prefix$path').replace(queryParameters: (query == null || query.isEmpty) ? null : query);
  }

  Map<String, String> get _headers => {
        'Content-Type': 'application/json',
        if (token != null) 'Authorization': 'Bearer $token',
      };

  Future<Map<String, dynamic>> _send(Future<http.Response> Function() fn, {bool retry = true}) async {
    final attempts = retry ? _maxAttempts : 1;
    var flagged = false;
    final slowTimer = Timer(const Duration(seconds: 5), () {
      flagged = true;
      _slowRequests++;
      serverSlow.value = true;
    });
    try {
      ApiException? last;
      for (var i = 1; i <= attempts; i++) {
        http.Response r;
        try {
          r = await fn().timeout(_attemptTimeout);
        } on TimeoutException {
          last = ApiException('الخادم لم يستجب بعد (قد يكون يستيقظ من السكون) — حاول بعد لحظات.');
          if (i < attempts) {
            await Future<void>.delayed(Duration(seconds: 2 * i));
            continue;
          }
          throw last;
        } catch (e) {
          last = ApiException(describeNetworkError(e));
          if (i < attempts && _isRetryableNetworkError(e)) {
            await Future<void>.delayed(Duration(seconds: 2 * i));
            continue;
          }
          throw last;
        }
        final code = r.statusCode;
        if ((code == 502 || code == 503 || code == 504) && i < attempts) {
          last = ApiException('الخادم يستيقظ ($code)…');
          await Future<void>.delayed(Duration(seconds: 3 * i));
          continue;
        }
        return _parse(r);
      }
      throw last ?? ApiException('تعذّر الاتصال بالخادم.');
    } finally {
      slowTimer.cancel();
      if (flagged) {
        _slowRequests = _slowRequests > 0 ? _slowRequests - 1 : 0;
        if (_slowRequests == 0) serverSlow.value = false;
      }
    }
  }

  Map<String, dynamic> _parse(http.Response r) {
    if (r.statusCode >= 500) {
      throw ApiException('الخادم غير جاهز حالياً (${r.statusCode}) — حاول بعد لحظات.', statusCode: r.statusCode);
    }
    Map<String, dynamic> body;
    try {
      body = jsonDecode(utf8.decode(r.bodyBytes)) as Map<String, dynamic>;
    } catch (_) {
      throw ApiException('استجابة غير مفهومة من الخادم (رمز ${r.statusCode}) — تحقق من عنوان الخادم.',
          statusCode: r.statusCode);
    }
    if (r.statusCode == 401) {
      onUnauthorized?.call();
      throw ApiException(body['error'] as String? ?? 'انتهت الجلسة، أعد الدخول.', statusCode: 401);
    }
    if (body['ok'] != true) {
      throw ApiException(body['error'] as String? ?? body['msg'] as String? ?? 'حدث خطأ غير متوقع.', statusCode: r.statusCode);
    }
    return body;
  }

  Future<Map<String, dynamic>> get(String path, {Map<String, String>? query}) =>
      _send(() => _http.get(_uri(path, query), headers: _headers));

  /// retry:false للعمليات غير الآمنة للتكرار.
  Future<Map<String, dynamic>> post(String path, [Map<String, dynamic>? body, bool retry = false]) =>
      _send(() => _http.post(_uri(path), headers: _headers, body: jsonEncode(body ?? const {})), retry: retry);

  // ── الدخول والهوية ──────────────────────────────────────

  Future<({String token, AppUser user})> login(String username, String password) async {
    final body = await _send(() => _http.post(
          _uri('auth/login/'),
          headers: {'Content-Type': 'application/json'},
          body: jsonEncode({'username': username.trim(), 'password': password}),
        ));
    return (token: body['token'] as String, user: AppUser.fromJson(body['user'] as Map<String, dynamic>));
  }

  Future<AppUser> me() async {
    final body = await get('me/');
    return AppUser.fromJson(body['user'] as Map<String, dynamic>);
  }

  Future<void> ping() async {
    await _send(() => _http.get(_uri('ping/')));
  }

  // ── الحلقات والحضور ─────────────────────────────────────

  Future<List<CircleSummary>> circles() async {
    final body = await get('circles/');
    return _list(body['circles']).map(CircleSummary.fromJson).toList();
  }

  Future<StudentsSheet> circleDay(int circleId, String date) async {
    final body = await get('circles/$circleId/day/', query: {'date': date});
    return StudentsSheet.fromJson(body);
  }

  Future<void> saveAttendance(int circleId, String date, List<({int studentId, AttStatus status})> records) async {
    await post(
      'circles/$circleId/attendance/',
      {
        'date': date,
        'records': [for (final r in records) {'student_id': r.studentId, 'status': r.status.value}],
      },
      true, // آمن للتكرار: الحالة تُستبدل
    );
  }

  Future<void> saveTeacherAttendance(int circleId, String date, AttStatus status) async {
    await post('circles/$circleId/attendance/', {'date': date, 'kind': 'teacher', 'status': status.value}, true);
  }

  Future<CircleStats> circleStats(int circleId, String from, String to) async {
    final body = await get('circles/$circleId/stats/', query: {'from': from, 'to': to});
    return CircleStats.fromJson(body);
  }

  Future<AbsenteesDay> absentees(String date, {int? circleId}) async {
    final body = await get('absentees/', query: {'date': date, if (circleId != null) 'circle_id': '$circleId'});
    return AbsenteesDay.fromJson(body);
  }

  // ── الطلاب ──────────────────────────────────────────────

  Future<StudentsPage> students({String q = '', int? circleId, String status = 'active', int limit = 50, int offset = 0}) async {
    final body = await get('students/', query: {
      if (q.trim().isNotEmpty) 'q': q.trim(),
      if (circleId != null) 'circle_id': '$circleId',
      'status': status,
      'limit': '$limit',
      'offset': '$offset',
    });
    return StudentsPage.fromJson(body);
  }

  Future<StudentProfile> studentProfile(int id) async {
    final body = await get('students/$id/');
    return StudentProfile.fromJson(body);
  }

  // ── التسميع ─────────────────────────────────────────────

  Map<String, dynamic> _recitationBody({
    required String date,
    required RecKind kind,
    required RecMode mode,
    required int fromPage,
    int? toPage,
    int? surah,
    RecGrade? grade,
    String? notes,
    String? clientUid,
    int? fraction,
  }) =>
      {
        'date': date,
        'kind': kind.value,
        'mode': mode.value,
        'from_page': fromPage,
        'to_page': toPage ?? fromPage,
        // الكسر يصح لصفحة واحدة بالصفحات فقط (يرفضه الخادم غير ذلك)
        if (fraction != null && mode == RecMode.pages && (toPage ?? fromPage) == fromPage) 'fraction': fraction,
        if (surah != null) 'surah': surah,
        if (grade != null) 'grade': grade.value,
        if (notes != null && notes.trim().isNotEmpty) 'notes': notes.trim(),
        if (clientUid != null) 'client_uid': clientUid,
      };

  @override
  Future<RecitationEntry> addRecitation({
    required int studentId,
    required String date,
    required RecKind kind,
    required RecMode mode,
    required int fromPage,
    int? toPage,
    int? surah,
    RecGrade? grade,
    String? notes,
    String? clientUid,
    int? fraction,
    int? partnerId,
  }) async {
    final body = await post(
      'recitations/add/',
      {
        'student_id': studentId,
        ..._recitationBody(date: date, kind: kind, mode: mode, fromPage: fromPage, toPage: toPage, surah: surah, grade: grade, notes: notes, clientUid: clientUid, fraction: fraction),
        if (partnerId != null) 'partner_id': partnerId,
      },
      clientUid != null, // إعادة المحاولة آمنة فقط مع معرّف منع التكرار
    );
    return RecitationEntry.fromJson(body['recitation'] as Map<String, dynamic>);
  }

  @override
  Future<RecitationEntry> updateRecitation({
    required int id,
    required String date,
    required RecKind kind,
    required RecMode mode,
    required int fromPage,
    int? toPage,
    int? surah,
    RecGrade? grade,
    String? notes,
    int? fraction,
    int? partnerId,
    bool partnerTouched = false,
  }) async {
    final body = await post('recitations/update/', {
      'id': id,
      ..._recitationBody(date: date, kind: kind, mode: mode, fromPage: fromPage, toPage: toPage, surah: surah, grade: grade, notes: notes, fraction: fraction),
      // الخادم يُبقي الزميل كما هو إن غاب الحقل؛ نرسله فقط إن لمسه المستخدم ('' ⇒ إزالة الزميل).
      if (partnerTouched) 'partner_id': partnerId ?? '',
    });
    return RecitationEntry.fromJson(body['recitation'] as Map<String, dynamic>);
  }

  @override
  Future<void> deleteRecitation(int id) async {
    await post('recitations/delete/', {'id': id});
  }

  @override
  Future<List<RecitationEntry>> studentRecitations(int studentId, {int limit = 30}) async {
    final body = await get('students/$studentId/recitations/', query: {'limit': '$limit'});
    return _list(body['recitations']).map(RecitationEntry.fromJson).toList();
  }

  @override
  Future<RecitationsOverview> recitationsOverview(int studentId, {int limit = 200}) async {
    final body = await get('students/$studentId/recitations/', query: {'limit': '$limit'});
    final student = body['student'];
    return RecitationsOverview(
      _list(body['recitations']).map(RecitationEntry.fromJson).toList(),
      (body['last_page'] as num?)?.toInt(),
      student is Map<String, dynamic> ? (student['circle_id'] as num?)?.toInt() : null,
    );
  }

  @override
  Future<List<CircleMate>> circleMates(int circleId, {required int exceptStudentId}) async {
    final page = await students(circleId: circleId, limit: 200);
    return [for (final s in page.students) if (s.id != exceptStudentId) CircleMate(s.id, s.name)];
  }

  // ── إدارة الحلقات والأساتذة (circles.manage) ─────────────

  /// الأساتذة (للاختيار عند ربطهم بحلقة).
  Future<List<TeacherRef>> teachers() async {
    final body = await get('teachers/');
    return [
      for (final t in _list(body['teachers']))
        TeacherRef((t['id'] as num).toInt(), (t['name'] as String?) ?? '', (t['circle_count'] as num?)?.toInt() ?? 0,
            (t['phone'] as String?) ?? ''),
    ];
  }

  // ── إدارة الأساتذة (teachers.manage) ─────────────────────

  Future<void> createTeacher({required String name, String phone = ''}) async {
    await post('teachers/create/', {'name': name.trim(), 'phone': phone.trim()});
  }

  Future<void> updateTeacher(int id, {required String name, required String phone}) async {
    await post('teachers/$id/update/', {'name': name.trim(), 'phone': phone.trim()});
  }

  /// يرفضه الخادم (409) إن كان الأستاذ مرتبطاً بحلقة أو دورة، والرسالة العربية تصل كما هي.
  Future<void> deleteTeacher(int id) async {
    await post('teachers/$id/delete/');
  }

  Future<void> createCircle({
    required String name,
    required int displayOrder,
    String description = '',
    int? teacherId,
    String newTeacherName = '',
    String whatsappInvite = '',
  }) async {
    await post('circles/create/', {
      'name': name.trim(),
      'description': description.trim(),
      'display_order': displayOrder,
      if (teacherId != null) 'teacher': teacherId,
      if (newTeacherName.trim().isNotEmpty) 'new_teacher_name': newTeacherName.trim(),
      if (whatsappInvite.trim().isNotEmpty) 'whatsapp_group_invite': whatsappInvite.trim(),
    });
  }

  /// تعديل الاسم والوصف (والرابط إن أُرسل). الأستاذ يُربط عبر [setCircleTeacher].
  Future<void> updateCircle(int id, {required String name, required String description, String? whatsappInvite}) async {
    await post('circles/$id/update/', {
      'name': name.trim(),
      'description': description.trim(),
      if (whatsappInvite != null && whatsappInvite.trim().isNotEmpty) 'whatsapp_group_invite': whatsappInvite.trim(),
    });
  }

  Future<int> deleteCircle(int id) async {
    final body = await post('circles/$id/delete/');
    return (body['students_unassigned'] as num?)?.toInt() ?? 0;
  }

  /// يحفظ ترتيب عرض الحلقات (الأول ⇒ 1).
  Future<void> reorderCircles(List<int> order) async {
    await post('circles/reorder/', {'order': order}, true); // آمن للتكرار: الترتيب يُستبدل
  }

  /// mode: permanent (الأساسي) | temporary (بديل ليوم) | clear (إزالة الأساسي).
  Future<void> setCircleTeacher(int circleId, {required String mode, int? teacherId, String newTeacherName = '', String? date}) async {
    await post('circles/$circleId/teacher/', {
      'mode': mode,
      if (teacherId != null) 'teacher_id': teacherId,
      if (newTeacherName.trim().isNotEmpty) 'new_teacher_name': newTeacherName.trim(),
      if (date != null) 'date': date,
    });
  }

  /// الإحصاءات العامة بفلاتر صفحة الإحصائيات (from/to/scope/who/sort/age_min/age_max).
  Future<GeneralStats> generalStats({
    String? from,
    String? to,
    String scope = 'all',
    String who = 'both',
    String sort = 'absence',
    int? ageMin,
    int? ageMax,
  }) async {
    final body = await get('stats/', query: {
      if (from != null) 'from': from,
      if (to != null) 'to': to,
      'scope': scope,
      'who': who,
      'sort': sort,
      if (ageMin != null) 'age_min': '$ageMin',
      if (ageMax != null) 'age_max': '$ageMax',
    });
    return GeneralStats.fromJson(body);
  }

  // ── الدورات (courses.manage): الخادم يتيح الإضافة فقط حالياً ─────

  Future<void> createCourse({
    required String name,
    String description = '',
    List<int> teacherIds = const [],
    String newTeacherName = '',
    List<int> studentIds = const [],
  }) async {
    await post('courses/create/', {
      'name': name.trim(),
      'description': description.trim(),
      'teachers': teacherIds,
      'students': studentIds,
      if (newTeacherName.trim().isNotEmpty) 'new_teacher_name': newTeacherName.trim(),
    });
  }

  void dispose() => _http.close();
}

List<Map<String, dynamic>> _list(Object? v) =>
    ((v as List?) ?? const []).map((e) => e as Map<String, dynamic>).toList();
