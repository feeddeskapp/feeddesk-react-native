export type Point = { x: number; y: number };
export type Tool = 'draw' | 'arrow' | 'text' | 'blur';

export type Shape =
  | { kind: 'draw'; points: Point[] }
  | { kind: 'arrow'; from: Point; to: Point }
  | { kind: 'text'; at: Point; text: string }
  | { kind: 'blur'; from: Point; to: Point };

export function pathData(points: readonly Point[]): string {
  if (!points.length) return '';
  const [first, ...rest] = points;
  return `M${first!.x.toFixed(1)} ${first!.y.toFixed(1)}` + rest.map((p) => ` L${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('');
}

export function arrowHead(from: Point, to: Point, size = 16): string {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const a1 = angle + Math.PI - Math.PI / 7;
  const a2 = angle + Math.PI + Math.PI / 7;
  const p1 = { x: to.x + size * Math.cos(a1), y: to.y + size * Math.sin(a1) };
  const p2 = { x: to.x + size * Math.cos(a2), y: to.y + size * Math.sin(a2) };
  return [to, p1, p2].map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
}

export function rectOf(a: Point, b: Point): { left: number; top: number; width: number; height: number } {
  return { left: Math.min(a.x, b.x), top: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) };
}

export function fitSize(image: { width: number; height: number }, box: { width: number; height: number }): { width: number; height: number } {
  if (image.width <= 0 || image.height <= 0 || box.width <= 0 || box.height <= 0) return { width: 0, height: 0 };
  const scale = Math.min(box.width / image.width, box.height / image.height);
  return { width: Math.floor(image.width * scale), height: Math.floor(image.height * scale) };
}

export function isMeaningful(shape: Shape): boolean {
  switch (shape.kind) {
    case 'draw':
      return shape.points.length > 1;
    case 'text':
      return shape.text.trim().length > 0;
    default: {
      const r = rectOf(shape.from, shape.to);
      return r.width > 6 || r.height > 6;
    }
  }
}
