import 'package:flutter/material.dart';

import '../core/auth.dart';
import '../theme.dart';
import 'absentees_screen.dart';
import 'home_screen.dart';
import 'more_screen.dart';
import 'stats_screen.dart';
import 'students_screen.dart';

class _Tab {
  final String label;
  final IconData icon;
  final Widget Function(AuthState auth) build;
  const _Tab(this.label, this.icon, this.build);
}

/// الإطار الرئيسي: الشريط السفلي يُبنى من قدرات الحساب (`capabilities`) لا من اسم الدور.
class AdminShell extends StatefulWidget {
  final AuthState auth;
  const AdminShell({super.key, required this.auth});

  @override
  State<AdminShell> createState() => _AdminShellState();
}

class _AdminShellState extends State<AdminShell> with WidgetsBindingObserver {
  int _index = 0;
  final _built = <String, Widget>{};

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    widget.auth.refreshMe();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) widget.auth.refreshMe();
  }

  List<_Tab> _tabs() {
    final u = widget.auth.user!;
    return [
      if (u.can('circles.read')) _Tab('الرئيسية', Icons.home_rounded, (a) => HomeScreen(auth: a)),
      if (u.can('students.read')) _Tab('الطلاب', Icons.people_alt_rounded, (a) => StudentsScreen(auth: a)),
      if (u.can('absentees.read')) _Tab('الغائبون', Icons.person_off_rounded, (a) => AbsenteesScreen(auth: a)),
      if (u.can('stats.read')) _Tab('الإحصاءات', Icons.bar_chart_rounded, (a) => StatsScreen(auth: a)),
      _Tab('المزيد', Icons.menu_rounded, (a) => MoreScreen(auth: a)),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final tabs = _tabs();
    if (_index >= tabs.length) _index = 0;
    _built.putIfAbsent(tabs[_index].label, () => tabs[_index].build(widget.auth));
    return Scaffold(
      body: SafeArea(
        child: IndexedStack(
          index: _index,
          children: [for (final t in tabs) _built[t.label] ?? const SizedBox.shrink()],
        ),
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _index,
        backgroundColor: Colors.white,
        indicatorColor: AppColors.accentLight,
        onDestinationSelected: (i) => setState(() => _index = i),
        destinations: [for (final t in tabs) NavigationDestination(icon: Icon(t.icon), label: t.label)],
      ),
    );
  }
}
