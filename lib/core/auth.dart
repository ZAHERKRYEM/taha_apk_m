import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api.dart';
import 'app_models.dart';

/// جلسة المدير: عنوان الخادم + التوكن + بيانات الحساب وقدراته.
/// التوكن صالح 30 يوماً ويسقط بتغيير كلمة المرور أو تعطيل الحساب (يعيدنا الخادم بـ 401).
class AuthState extends ChangeNotifier {
  static const _kServer = 'taha_server_url';
  static const _kToken = 'taha_token';
  static const defaultServerUrl = 'https://taha-yas6.onrender.com';

  String serverUrl = defaultServerUrl;
  AdminApi? _api;
  AppUser? user;

  bool get isLoggedIn => _api != null && user != null;
  AdminApi get api => _api!;

  Future<void> load() async {
    final p = await SharedPreferences.getInstance();
    final saved = p.getString(_kServer)?.trim();
    serverUrl = (saved == null || saved.isEmpty) ? defaultServerUrl : saved;
    final token = p.getString(_kToken);
    if (token == null || token.isEmpty) return;

    final api = _newApi(token);
    try {
      final me = await api.me(); // يتحقق أن التوكن ما زال صالحاً ويحدّث القدرات
      if (!me.isManager) {
        await _clearToken();
        api.dispose();
        return;
      }
      _api = api;
      user = me;
    } on ApiException catch (e) {
      if (e.unauthorized) {
        await _clearToken();
        api.dispose();
      } else {
        // لا اتصال الآن: نُبقي الجلسة؛ ستُحدَّث القدرات عند أول طلب ناجح.
        _api = api;
        user = AppUser(id: 0, username: '', name: 'المدير', role: 'admin', roleLabel: 'إداري', capabilities: const {
          'circles.read', 'attendance.write', 'students.read', 'students.contacts', 'students.edit', 'recitation.write',
          'sabr.read', 'stats.read', 'absentees.read', 'courses.read', 'teachers.read', 'students.manage', 'circles.manage',
        });
      }
    }
  }

  AdminApi _newApi(String? token) {
    final api = AdminApi(baseUrl: serverUrl, token: token);
    api.onUnauthorized = () => Future<void>.microtask(logout);
    return api;
  }

  /// يرمي ApiException برسالة عربية إن فشل الدخول أو لم يكن الحساب مديراً.
  Future<void> login(String server, String username, String password) async {
    final url = server.trim().isEmpty ? defaultServerUrl : server.trim();
    final api = AdminApi(baseUrl: url);
    try {
      final r = await api.login(username, password);
      if (!r.user.isManager) {
        throw ApiException('هذا التطبيق للمدير فقط. حسابك (${r.user.roleLabel}) لا يملك صلاحيات الإدارة.', statusCode: 403);
      }
      serverUrl = url;
      api.token = r.token;
      api.onUnauthorized = () => Future<void>.microtask(logout);
      _api?.dispose();
      _api = api;
      user = r.user;
      final p = await SharedPreferences.getInstance();
      await p.setString(_kServer, url);
      await p.setString(_kToken, r.token);
      notifyListeners();
    } catch (_) {
      if (!identical(_api, api)) api.dispose();
      rethrow;
    }
  }

  /// يحدّث القدرات من /me/ (قد يتغيّر دور الحساب دون إعادة دخول).
  Future<void> refreshMe() async {
    final api = _api;
    if (api == null) return;
    try {
      final me = await api.me();
      if (!me.isManager) {
        await logout();
        return;
      }
      user = me;
      notifyListeners();
    } on ApiException {
      // تجاهل: نبقى على القدرات الحالية
    }
  }

  Future<void> logout() async {
    if (_api == null && user == null) return;
    _api?.dispose();
    _api = null;
    user = null;
    await _clearToken();
    notifyListeners();
  }

  Future<void> _clearToken() async {
    final p = await SharedPreferences.getInstance();
    await p.remove(_kToken);
  }
}
