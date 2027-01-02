import { Linking, Pressable, StyleSheet, Switch, View } from 'react-native';
import { useRef } from 'react';
import { strings } from '../strings';
import { Text } from '../ui/Text';
import { RADIUS, SPACE, TYPE, useTheme } from '../ui/theme';

// Web addresses typed in a note. Trailing sentence punctuation stays outside the link.
const WEB_LINK = /\b(?:https?:\/\/|www\.)[^\s<>"]+[^\s<>".,;:!?)\]'']/gi;

export function linkParts(line: string): { text: string; url?: string }[] {
  const parts: { text: string; url?: string }[] = [];
  let last = 0;
  for (const match of line.matchAll(WEB_LINK)) {
    const at = match.index ?? 0;
    if (at > last) parts.push({ text: line.slice(last, at) });
    const text = match[0];
    parts.push({ text, url: /^https?:/i.test(text) ? text : `https://${text}` });
    last = at + text.length;
  }
  if (last < line.length || parts.length === 0) parts.push({ text: line.slice(last) });
  return parts;
}

const TASK = /^([ \t]*- \[)([ xX])(\][ \t]*)(.*?)(\r?)$/;
export const hasChecklist = (body: string) => body.split('\n').some((line) => TASK.test(line));

export function checklistProgress(body: string) {
  let total = 0;
  let checked = 0;
  for (const line of body.split('\n')) {
    const task = TASK.exec(line);
    if (!task) continue;
    total++;
    if (task[2].toLowerCase() === 'x') checked++;
  }
  return { checked, total };
}

function plainLine(line: string): string {
  const task = TASK.exec(line);
  return task ? task[1].slice(0, -3) + task[3].slice(1).replace(/^[ \t]/, '') + task[4] + task[5] : line;
}

export function toChecklist(body: string, previous = ''): string {
  const previousTasks = new Map<string, string[]>();
  for (const line of previous.split('\n')) {
    if (!TASK.test(line)) continue;
    const text = plainLine(line);
    const matches = previousTasks.get(text) ?? [];
    matches.push(line);
    previousTasks.set(text, matches);
  }
  return body.split('\n').map((line) => {
    if (TASK.test(line) || !line.trim()) return line;
    return previousTasks.get(line)?.shift() ?? `- [ ] ${line}`;
  }).join('\n');
}

export function ChecklistToggle({ body, onChange, disabled, empty = false, onEmptyChange }: {
  body: string;
  onChange(body: string): void;
  disabled?: boolean;
  empty?: boolean;
  onEmptyChange?(value: boolean): void;
}) {
  const previous = useRef('');
  const theme = useTheme();
  const enabled = hasChecklist(body) || (!body.trim() && empty);
  return <View style={styles.checklistToggle}>
    <Text style={{ color: theme.text, fontSize: TYPE.body }}>{strings.notes.checklist}</Text>
    <Switch accessibilityLabel={strings.notes.checklist} testID="note-checklist" value={enabled}
      disabled={disabled || (!body.trim() && !onEmptyChange)}
      trackColor={{ true: theme.accent, false: theme.rosette }} thumbColor={enabled ? theme.onAccent : theme.bg}
      onValueChange={(next) => {
        if (!body.trim()) { onEmptyChange?.(next); return; }
        if (next) onChange(toChecklist(body, previous.current));
        else {
          previous.current = body;
          onChange(body.split('\n').map(plainLine).join('\n'));
        }
      }} />
  </View>;
}

// Only the marker changes; whitespace, line endings and surrounding text stay intact for export.
export function NoteBody({ body, onChange, disabled = false, tasksOnly = false }: {
  body: string;
  onChange(body: string): void;
  disabled?: boolean;
  tasksOnly?: boolean;
}) {
  const theme = useTheme();
  const lines = body.split('\n');
  return <View style={styles.lines}>{lines.map((line, index) => {
    const task = TASK.exec(line);
    if (!task) return tasksOnly ? null : <Text key={index} style={{ color: theme.muted, fontSize: TYPE.body }}>
      {linkParts(line).map((part, at) => part.url ? <Text key={at} accessibilityRole="link" style={{ color: theme.accent, textDecorationLine: 'underline' }}
        onPress={() => void Linking.openURL(part.url!).catch(() => {})}>{part.text}</Text> : part.text)}
    </Text>;
    const checked = task[2].toLowerCase() === 'x';
    return <Pressable key={index} accessibilityRole="checkbox" accessibilityLabel={task[4] || strings.notes.checklistItem}
      accessibilityState={{ checked, disabled }} disabled={disabled} style={styles.task}
      onPress={() => {
        const next = [...lines];
        next[index] = `${task[1]}${checked ? ' ' : 'x'}${task[3]}${task[4]}${task[5]}`;
        onChange(next.join('\n'));
      }}>
      <View style={[styles.box, { borderColor: theme.text, backgroundColor: checked ? theme.accent : theme.bg }]}>
        {checked && <View testID="checklist-tick" style={[styles.tick, { borderColor: theme.onAccent }]} />}
      </View>
      <Text style={{ flex: 1, color: theme.text, fontSize: TYPE.body, textDecorationLine: checked ? 'line-through' : 'none' }}>{task[4]}</Text>
    </Pressable>;
  })}</View>;
}

const styles = StyleSheet.create({
  checklistToggle: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  lines: { gap: SPACE.sm },
  task: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: SPACE.md },
  box: { width: 24, height: 24, borderWidth: 1, borderRadius: RADIUS.sm, alignItems: 'center', justifyContent: 'center' },
  // A tick, drawn as the short and long arms of a rotated corner, not a bar that reads as "remove" (#45).
  tick: { width: 7, height: 13, borderEndWidth: 2, borderBottomWidth: 2, marginTop: -3, transform: [{ rotate: '45deg' }] },
});
