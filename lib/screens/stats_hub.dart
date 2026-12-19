import 'package:flutter/material.dart';

import '../core/auth.dart';
import 'general_stats_screen.dart';
import 'stats_screen.dart';

/// تبويب الإحصاءات: «عام» (كل الحلقات بفلاتر الموقع) أو «حلقة» (تفصيل حلقة واحدة).
class StatsHub extends StatefulWidget {
  final AuthState auth;
  const StatsHub({super.key, required this.auth});

  @override
  State<StatsHub> createState() => _StatsHubState();
}

class _StatsHubState extends State<StatsHub> {
  int _mode = 0; // 0 عام، 1 حلقة
  final _visited = <int>{0};

  @override
  Widget build(BuildContext context) {
    return Column(children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
        child: SizedBox(
          width: double.infinity,
          child: SegmentedButton<int>(
            showSelectedIcon: false,
            segments: const [
              ButtonSegment(value: 0, label: Text('عام'), icon: Icon(Icons.public_rounded)),
              ButtonSegment(value: 1, label: Text('حلقة'), icon: Icon(Icons.groups_rounded)),
            ],
            selected: {_mode},
            onSelectionChanged: (v) => setState(() {
              _mode = v.first;
              _visited.add(_mode);
            }),
          ),
        ),
      ),
      Expanded(
        child: IndexedStack(index: _mode, children: [
          _visited.contains(0) ? GeneralStatsScreen(auth: widget.auth) : const SizedBox.shrink(),
          _visited.contains(1) ? StatsScreen(auth: widget.auth) : const SizedBox.shrink(),
        ]),
      ),
    ]);
  }
}
