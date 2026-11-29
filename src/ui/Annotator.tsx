import { useMemo, useRef, useState, type ComponentRef, type ComponentType } from 'react';
import { Dimensions, Image, PanResponder, StyleSheet, TextInput, View, type LayoutChangeEvent } from 'react-native';
import { arrowHead, fitSize, isMeaningful, pathData, rectOf, type Point, type Shape, type Tool } from '../annotation/shapes';
import type { SvgModule, ViewShotModule } from '../core/config';
import { useUi } from './context';
import { Button, Chip, Row } from './primitives';

type Loose = ComponentType<Record<string, unknown>>;

interface SvgParts {
  Svg: Loose;
  Path: Loose;
  Line: Loose;
  Polygon: Loose;
  SvgText: Loose;
  G: Loose;
}

function svgParts(module: SvgModule): SvgParts | null {
  const Svg = (module.default ?? module.Svg) as Loose | undefined;
  const { Path, Line, Polygon, Text, G } = module as Record<string, Loose | undefined>;
  return Svg && Path && Line && Polygon && Text && G ? { Svg, Path, Line, Polygon, SvgText: Text, G } : null;
}

const INK = '#FF3B30';
const TOOLS: Tool[] = ['draw', 'arrow', 'text', 'blur'];

export interface AnnotatorProps {
  image: { uri: string; width: number; height: number };
  svg: SvgModule;
  viewShot: ViewShotModule;
  onDone(image: { uri: string; width: number; height: number }): void;
  onCancel(): void;
}

export function Annotator(props: AnnotatorProps) {
  const { t, theme } = useUi();
  const parts = useMemo(() => svgParts(props.svg), [props.svg]);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [tool, setTool] = useState<Tool>('draw');
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [draft, setDraft] = useState<Shape | null>(null);
  const [textAt, setTextAt] = useState<Point | null>(null);
  const [textValue, setTextValue] = useState('');
  const [busy, setBusy] = useState(false);
  const canvas = useRef<ComponentRef<typeof View>>(null);
  const toolRef = useRef(tool);
  toolRef.current = tool;
  const draftRef = useRef<Shape | null>(null);
  const size = fitSize(props.image, box);

  const commit = (shape: Shape | null) => {
    if (shape && isMeaningful(shape)) setShapes((list) => [...list, shape]);
    draftRef.current = null;
    setDraft(null);
  };

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
        onPanResponderGrant: (e) => {
          const p = { x: e.nativeEvent.locationX, y: e.nativeEvent.locationY };
          const current = toolRef.current;
          if (current === 'text') {
            setTextAt(p);
            setTextValue('');
            return;
          }
          const shape: Shape = current === 'draw' ? { kind: 'draw', points: [p] } : { kind: current, from: p, to: p };
          draftRef.current = shape;
          setDraft(shape);
        },
        onPanResponderMove: (e) => {
          const s = draftRef.current;
          if (!s) return;
          const p = { x: e.nativeEvent.locationX, y: e.nativeEvent.locationY };
          const next: Shape = s.kind === 'draw' ? { kind: 'draw', points: [...s.points, p] } : s.kind === 'text' ? s : { ...s, to: p };
          draftRef.current = next;
          setDraft(next);
        },
        onPanResponderRelease: () => commit(draftRef.current),
        onPanResponderTerminate: () => commit(draftRef.current),
      }),
    [],
  );

  const addText = () => {
    if (textAt && textValue.trim()) setShapes((list) => [...list, { kind: 'text', at: textAt, text: textValue.trim() }]);
    setTextAt(null);
    setTextValue('');
  };

  const finish = async () => {
    if (!shapes.length) return props.onDone(props.image);
    setBusy(true);
    try {
      const uri = await props.viewShot.captureRef(canvas.current, { format: 'jpg', quality: 0.85, result: 'tmpfile' });
      props.onDone({ uri, width: size.width, height: size.height });
    } catch {
      props.onDone(props.image);
    } finally {
      setBusy(false);
    }
  };

  const all = draft ? [...shapes, draft] : shapes;
  const labels: Record<Tool, string> = { draw: t('annotate.draw'), arrow: t('annotate.arrow'), text: t('annotate.text'), blur: t('annotate.blur') };

  return (
    <View style={styles.root}>
      <Row style={styles.tools}>
        {TOOLS.map((item) => (
          <Chip key={item} label={labels[item]} selected={tool === item} onPress={() => setTool(item)} />
        ))}
        <Chip label={t('annotate.undo')} selected={false} onPress={() => setShapes((list) => list.slice(0, -1))} />
      </Row>
      <View style={[styles.stage, { height: Math.round(Dimensions.get('window').height * 0.55) }]} onLayout={(e: LayoutChangeEvent) => setBox({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
        {size.width > 0 ? (
          <View ref={canvas} collapsable={false} style={{ width: size.width, height: size.height, overflow: 'hidden' }} {...responder.panHandlers}>
            <Image source={{ uri: props.image.uri }} style={{ width: size.width, height: size.height }} accessibilityIgnoresInvertColors />
            {all.map((s, i) => {
              if (s.kind !== 'blur') return null;
              const r = rectOf(s.from, s.to);
              return (
                <View key={`b${i}`} pointerEvents="none" style={[styles.abs, { left: r.left, top: r.top, width: r.width, height: r.height, overflow: 'hidden' }]}>
                  <Image source={{ uri: props.image.uri }} blurRadius={24} style={{ position: 'absolute', left: -r.left, top: -r.top, width: size.width, height: size.height }} />
                </View>
              );
            })}
            {parts ? (
              <View pointerEvents="none" style={[styles.abs, { left: 0, top: 0, width: size.width, height: size.height }]}>
                <parts.Svg width={size.width} height={size.height}>
                  {all.map((s, i) => {
                    if (s.kind === 'draw') return <parts.Path key={i} d={pathData(s.points)} stroke={INK} strokeWidth={4} fill="none" strokeLinecap="round" strokeLinejoin="round" />;
                    if (s.kind === 'arrow')
                      return (
                        <parts.G key={i}>
                          <parts.Line x1={s.from.x} y1={s.from.y} x2={s.to.x} y2={s.to.y} stroke={INK} strokeWidth={4} strokeLinecap="round" />
                          <parts.Polygon points={arrowHead(s.from, s.to)} fill={INK} />
                        </parts.G>
                      );
                    if (s.kind === 'text')
                      return (
                        <parts.SvgText key={i} x={s.at.x} y={s.at.y} fill={INK} fontSize={18} fontWeight="bold" stroke="#FFFFFF" strokeWidth={0.6}>
                          {s.text}
                        </parts.SvgText>
                      );
                    return null;
                  })}
                </parts.Svg>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
      {textAt ? (
        <Row>
          <TextInput
            autoFocus
            value={textValue}
            onChangeText={setTextValue}
            onSubmitEditing={addText}
            placeholder={t('annotate.textPlaceholder')}
            placeholderTextColor={theme.textMuted}
            accessibilityLabel={t('annotate.textPlaceholder')}
            style={[styles.textInput, { color: theme.text, fontFamily: theme.fontFamily, borderRadius: theme.radius(10), borderColor: theme.border, backgroundColor: theme.surface }]}
          />
          <Button label={t('annotate.done')} onPress={addText} kind="secondary" />
        </Row>
      ) : null}
      <Row style={styles.actions}>
        <Button kind="ghost" label={t('action.cancel')} onPress={props.onCancel} style={styles.flex} />
        <Button label={t('annotate.done')} onPress={() => void finish()} loading={busy} style={styles.flex} />
      </Row>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 10 },
  tools: { flexWrap: 'wrap' },
  stage: { alignItems: 'center', justifyContent: 'center' },
  abs: { position: 'absolute' },
  textInput: { flex: 1, borderWidth: 1, paddingHorizontal: 10, minHeight: 40 },
  actions: { gap: 10 },
  flex: { flex: 1 },
});
