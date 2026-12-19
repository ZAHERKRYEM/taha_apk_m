import 'package:flutter/material.dart';

import '../core/auth.dart';
import '../core/util.dart';
import '../theme.dart';
import '../widgets/common.dart';
import 'assistant_screen.dart';
import 'circles_admin_screen.dart';
import 'courses_admin_screen.dart';
import 'developer_screen.dart';
import 'lists_screen.dart';
import 'teacher_accounts_screen.dart';
import 'teachers_admin_screen.dart';

/// «المزيد»: بيانات الحساب وبقية الصفحات حسب القدرات، وتسجيل الخروج.
class MoreScreen extends StatelessWidget {
  final AuthState auth;
  const MoreScreen({super.key, required this.auth});

  @override
  Widget build(BuildContext context) {
    final u = auth.user!;
    void open(Widget page) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => page));
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
      children: [
        AppCard(
          child: Row(children: [
            const CircleAvatar(radius: 24, backgroundColor: AppColors.accentLight, child: Icon(Icons.person_rounded, color: AppColors.primaryDeep)),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(u.name, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: AppColors.primaryDeep)),
                Text(u.roleLabel, style: const TextStyle(color: AppColors.muted, fontSize: 13)),
              ]),
            ),
          ]),
        ),
        const SectionTitle('الصفحات'),
        if (u.can('circles.manage')) _Tile(Icons.groups_rounded, 'إدارة الحلقات', () => open(CirclesAdminScreen(auth: auth))),
        if (u.can('teachers.read')) _Tile(Icons.person_pin_rounded, u.can('teachers.manage') ? 'إدارة الأساتذة' : 'الأساتذة', () => open(u.can('teachers.manage') ? TeachersAdminScreen(auth: auth) : ReadOnlyListScreen.teachers(auth))),
        if (u.can('courses.read')) _Tile(Icons.school_rounded, u.can('courses.manage') ? 'إدارة الدورات' : 'الدورات', () => open(u.can('courses.manage') ? CoursesAdminScreen(auth: auth) : ReadOnlyListScreen.courses(auth))),
        if (u.can('assistant.use')) _Tile(Icons.auto_awesome_rounded, 'المساعد الإحصائي', () => open(AssistantScreen(auth: auth))),
        if (u.can('accounts.manage')) _Tile(Icons.manage_accounts_rounded, 'حسابات الأساتذة', () => open(TeacherAccountsScreen(auth: auth))),
        if (u.can('developer.tools') || u.can('backup.send')) _Tile(Icons.build_rounded, 'أدوات المطوّر', () => open(DeveloperScreen(auth: auth))),
        const SectionTitle('الحساب'),
        _Tile(Icons.dns_outlined, 'الخادم', null, subtitle: auth.serverUrl),
        _Tile(
          Icons.logout_rounded,
          'تسجيل الخروج',
          () async {
            final ok = await confirmDialog(context, 'تسجيل الخروج', 'هل تريد الخروج من الحساب؟', action: 'خروج', danger: true);
            if (ok) await auth.logout();
          },
          color: AppColors.error,
        ),
      ],
    );
  }
}

class _Tile extends StatelessWidget {
  final IconData icon;
  final String title;
  final String? subtitle;
  final VoidCallback? onTap;
  final Color? color;
  const _Tile(this.icon, this.title, this.onTap, {this.subtitle, this.color});

  @override
  Widget build(BuildContext context) {
    final c = color ?? AppColors.primaryDark;
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: AppCard(
        onTap: onTap,
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        child: Row(children: [
          Icon(icon, color: c),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(title, style: TextStyle(fontWeight: FontWeight.w600, color: color ?? AppColors.ink)),
              if (subtitle != null) Text(subtitle!, textDirection: TextDirection.ltr, style: const TextStyle(fontSize: 12, color: AppColors.muted)),
            ]),
          ),
          if (onTap != null) const Icon(Icons.chevron_left_rounded, color: AppColors.muted),
        ]),
      ),
    );
  }
}
