/**
 * 桌面端多级菜单安全三角区几何判定（纯函数，便于单测）。
 *
 * 当鼠标从父菜单项 A 移向已展开的子菜单 B 时，以当前锚点坐标 P0 与
 * 子菜单 B 靠近父菜单一侧的上下两个端点（Top / Bottom）构成三角形；
 * 只要鼠标落在该三角形内，就保持子菜单 B 打开，暂缓切换到途经的其他菜单项。
 */

export interface Point2D {
  x: number;
  y: number;
}

export interface RectBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** 二维叉积 (b - a) × (c - a)。 */
function cross(a: Point2D, b: Point2D, c: Point2D): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

/** 判定点 P 是否位于三角形 (A, B, C) 内部或边上。 */
export function isPointInTriangle(p: Point2D, a: Point2D, b: Point2D, c: Point2D): boolean {
  const d1 = cross(p, a, b);
  const d2 = cross(p, b, c);
  const d3 = cross(p, c, a);

  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
}

/**
 * 计算子菜单安全三角区的三个顶点。
 * - 若子菜单位于锚点右侧，取子菜单左边缘上下端点；
 * - 若子菜单位于锚点左侧，取子菜单右边缘上下端点；
 * - 垂直方向允许少量外扩容差（默认 8px），避免边缘斜移误触发切换。
 */
export function buildSafeTriangle(
  anchor: Point2D,
  submenuRect: RectBounds,
  verticalPadding = 8,
): [Point2D, Point2D, Point2D] {
  const submenuCenterX = (submenuRect.left + submenuRect.right) / 2;
  const edgeX = submenuCenterX >= anchor.x ? submenuRect.left : submenuRect.right;
  const topVertex: Point2D = { x: edgeX, y: submenuRect.top - verticalPadding };
  const bottomVertex: Point2D = { x: edgeX, y: submenuRect.bottom + verticalPadding };
  return [anchor, topVertex, bottomVertex];
}

/**
 * 判定当前鼠标坐标是否处于「从锚点移向子菜单」的安全三角区内。
 * 若鼠标完全静止（与锚点重合）或已越过子菜单近边进入子菜单外侧，则返回 false。
 */
export function isPointInSafeTriangle(
  cursor: Point2D,
  anchor: Point2D,
  submenuRect: RectBounds,
  verticalPadding = 8,
): boolean {
  if (cursor.x === anchor.x && cursor.y === anchor.y) {
    return false;
  }
  const [a, b, c] = buildSafeTriangle(anchor, submenuRect, verticalPadding);
  return isPointInTriangle(cursor, a, b, c);
}
