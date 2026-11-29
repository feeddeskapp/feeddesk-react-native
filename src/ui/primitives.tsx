import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useUi } from './context';

const MAX_SCALE = 1.8;

type Variant = 'title' | 'heading' | 'body' | 'caption' | 'label';

const SIZES: Record<Variant, TextStyle> = {
  title: { fontSize: 20, fontWeight: '700', lineHeight: 26 },
  heading: { fontSize: 16, fontWeight: '600', lineHeight: 22 },
  body: { fontSize: 15, lineHeight: 21 },
  caption: { fontSize: 13, lineHeight: 18 },
  label: { fontSize: 13, fontWeight: '600', lineHeight: 18 },
};

export function Txt(props: {
  children: ReactNode;
  variant?: Variant;
  muted?: boolean;
  color?: string;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  center?: boolean;
}) {
  const { theme, dir } = useUi();
  return (
    <Text
      maxFontSizeMultiplier={MAX_SCALE}
      numberOfLines={props.numberOfLines}
      style={[
        SIZES[props.variant ?? 'body'],
        { color: props.color ?? (props.muted ? theme.textMuted : theme.text), fontFamily: theme.fontFamily, writingDirection: dir.writingDirection, textAlign: props.center ? 'center' : dir.textAlign },
        props.style,
      ]}
    >
      {props.children}
    </Text>
  );
}

export function Row(props: { children: ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) {
  const { dir } = useUi();
  return <View style={[{ flexDirection: dir.row, alignItems: 'center', gap: props.gap ?? 8 }, props.style]}>{props.children}</View>;
}

export function Button(props: {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'ghost';
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
}) {
  const { theme } = useUi();
  const kind = props.kind ?? 'primary';
  const bg = kind === 'primary' ? theme.brand : kind === 'secondary' ? theme.surfaceAlt : 'transparent';
  const fg = kind === 'primary' ? theme.onBrand : kind === 'secondary' ? theme.text : theme.brand;
  const disabled = props.disabled || props.loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      accessibilityHint={props.accessibilityHint}
      accessibilityState={{ disabled: Boolean(disabled), busy: Boolean(props.loading) }}
      disabled={disabled}
      onPress={props.onPress}
      style={({ pressed }) => [styles.button, { backgroundColor: bg, borderRadius: theme.radius(12), opacity: disabled ? 0.55 : pressed ? 0.8 : 1 }, props.style]}
    >
      {props.loading ? <ActivityIndicator color={fg} /> : null}
      <Text maxFontSizeMultiplier={MAX_SCALE} style={[styles.buttonText, { color: fg, fontFamily: theme.fontFamily }]}>
        {props.label}
      </Text>
    </Pressable>
  );
}

export function IconButton(props: { glyph: string; label: string; onPress: () => void; color?: string; size?: number }) {
  const { theme } = useUi();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={props.label}
      hitSlop={10}
      onPress={props.onPress}
      style={({ pressed }) => [styles.icon, { opacity: pressed ? 0.6 : 1 }]}
    >
      <Text maxFontSizeMultiplier={1.4} style={{ fontSize: props.size ?? 22, color: props.color ?? theme.text, fontWeight: '500' }}>
        {props.glyph}
      </Text>
    </Pressable>
  );
}

export function Field(props: TextInputProps & { label?: string; error?: string | null }) {
  const { theme, dir } = useUi();
  const { label, error, style, ...rest } = props;
  return (
    <View style={styles.field}>
      {label ? <Txt variant="label">{label}</Txt> : null}
      <TextInput
        accessibilityLabel={label ?? rest.placeholder}
        placeholderTextColor={theme.textMuted}
        maxFontSizeMultiplier={MAX_SCALE}
        {...rest}
        style={[
          styles.input,
          {
            color: theme.text,
            fontFamily: theme.fontFamily,
            borderRadius: theme.radius(12),
            backgroundColor: theme.surface,
            borderColor: error ? theme.danger : theme.border,
            textAlign: dir.textAlign,
            writingDirection: dir.writingDirection,
            minHeight: rest.multiline ? 110 : 44,
            textAlignVertical: rest.multiline ? 'top' : 'center',
          },
          style,
        ]}
      />
      {error ? (
        <Txt variant="caption" color={theme.danger}>
          {error}
        </Txt>
      ) : null}
    </View>
  );
}

export function Chip(props: { label: string; selected: boolean; onPress: () => void; badge?: number; badgeLabel?: string }) {
  const { theme } = useUi();
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={props.badge ? `${props.label}, ${props.badgeLabel ?? props.badge}` : props.label}
      accessibilityState={{ selected: props.selected }}
      onPress={props.onPress}
      style={[styles.chip, { backgroundColor: props.selected ? theme.brand : theme.surfaceAlt }]}
    >
      <Text maxFontSizeMultiplier={1.5} style={{ color: props.selected ? theme.onBrand : theme.text, fontFamily: theme.fontFamily, fontWeight: '600', fontSize: 13 }}>
        {props.label}
      </Text>
      {props.badge ? (
        <View style={[styles.badge, { backgroundColor: theme.accent }]}>
          <Text style={[styles.badgeText, { fontFamily: theme.fontFamily }]}>{props.badge > 99 ? '99+' : props.badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

export function Card(props: { children: ReactNode; onPress?: () => void; style?: StyleProp<ViewStyle>; label?: string }) {
  const { theme } = useUi();
  const style = [styles.card, { backgroundColor: theme.surface, borderColor: theme.border, borderRadius: theme.radius(14) }, props.style];
  if (!props.onPress) return <View style={style}>{props.children}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={props.label} onPress={props.onPress} style={({ pressed }) => [style, { opacity: pressed ? 0.85 : 1 }]}>
      {props.children}
    </Pressable>
  );
}

export function Loading() {
  const { theme, t } = useUi();
  return (
    <View style={styles.center} accessible accessibilityRole="progressbar" accessibilityLabel={t('common.loading')}>
      <ActivityIndicator color={theme.brand} />
    </View>
  );
}

export function Message(props: { title: string; message?: string; action?: { label: string; onPress: () => void } }) {
  return (
    <View style={styles.center}>
      <Txt variant="heading" center>
        {props.title}
      </Txt>
      {props.message ? (
        <Txt muted center>
          {props.message}
        </Txt>
      ) : null}
      {props.action ? <Button kind="secondary" label={props.action.label} onPress={props.action.onPress} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 46,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  buttonText: { fontSize: 15, fontWeight: '600' },
  icon: { minWidth: 36, minHeight: 36, alignItems: 'center', justifyContent: 'center' },
  field: { gap: 6 },
  input: { borderWidth: 1, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, minHeight: 34, borderRadius: 17 },
  badge: { minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  card: { borderWidth: StyleSheet.hairlineWidth, padding: 14, gap: 6 },
  center: { padding: 24, alignItems: 'center', justifyContent: 'center', gap: 10 },
});
