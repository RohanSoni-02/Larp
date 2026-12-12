import { StyleSheet, Text, View } from 'react-native';

import { dayKey } from '@/src/lib/format';
import { typography, useTheme } from '@/src/theme';

type HeatmapProps = {
  /** local date (YYYY-MM-DD) → minutes practised */
  minutesByDay: Record<string, number>;
  weeks?: number;
};

/** GitHub-style practice heatmap: 7 rows × N week columns, oldest first. */
export function Heatmap({ minutesByDay, weeks = 14 }: HeatmapProps) {
  const { colors } = useTheme();
  const end = new Date();
  end.setHours(12, 0, 0, 0);
  // Start on the Monday `weeks-1` weeks ago.
  const start = new Date(end);
  start.setDate(start.getDate() - ((end.getDay() + 6) % 7) - 7 * (weeks - 1));

  const columns: { key: string; level: number }[][] = [];
  let col: { key: string; level: number }[] = [];
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const minutes = minutesByDay[dayKey(d)] ?? 0;
    const level = minutes === 0 ? 0 : minutes < 20 ? 1 : minutes < 40 ? 2 : minutes < 70 ? 3 : 4;
    col.push({ key: dayKey(d), level });
    if (col.length === 7) {
      columns.push(col);
      col = [];
    }
  }
  if (col.length) columns.push(col);

  const shade = [colors.heat0, colors.heat1, colors.heat2, colors.heat3, colors.heat4];
  const caption = [typography.caption, { color: colors.muted }];

  return (
    <View style={styles.wrap}>
      <View style={styles.grid} accessibilityLabel={`Practice heatmap for the last ${weeks} weeks`}>
        <View style={styles.labels}>
          {['M', '', 'W', '', 'F', '', 'S'].map((label, i) => (
            <View key={i} style={styles.label}>
              <Text style={caption}>{label}</Text>
            </View>
          ))}
        </View>
        {columns.map((column, i) => (
          <View key={i} style={styles.col}>
            {column.map((cell) => (
              <View
                key={cell.key}
                style={[
                  styles.cell,
                  { backgroundColor: shade[cell.level] },
                  cell.key === dayKey(end) && { borderWidth: 1.5, borderColor: colors.ink },
                ]}
                accessibilityLabel={`${cell.key}: ${Math.round(minutesByDay[cell.key] ?? 0)} minutes`}
              />
            ))}
          </View>
        ))}
      </View>
      <View style={styles.legend}>
        <Text style={caption}>0 min</Text>
        {shade.map((color) => (
          <View key={color} style={[styles.swatch, { backgroundColor: color }]} />
        ))}
        <Text style={caption}>70+ min</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12, maxWidth: 420, width: '100%', alignSelf: 'center' },
  grid: { flexDirection: 'row', gap: 3 },
  col: { flex: 1, gap: 3 },
  labels: { width: 16, gap: 3 },
  label: { flex: 1, justifyContent: 'center' },
  cell: { width: '100%', aspectRatio: 1, borderRadius: 4 },
  legend: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4 },
  swatch: { width: 12, height: 12, borderRadius: 3 },
});
