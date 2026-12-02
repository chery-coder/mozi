import { describe, expect, it } from 'vitest';
import {
  buildSafeTriangle,
  isPointInSafeTriangle,
  isPointInTriangle,
} from '../shared/menu-triangle.js';

describe('menu-triangle safe zone geometry', () => {
  const rightSubmenu = { left: 200, right: 360, top: 100, bottom: 260 };
  const leftSubmenu = { left: 40, right: 200, top: 100, bottom: 260 };

  it('keeps submenu open while moving diagonally toward a right-side submenu', () => {
    const anchor = { x: 100, y: 120 };
    // Midpoint heading diagonally down-right toward the submenu body
    expect(isPointInSafeTriangle({ x: 150, y: 160 }, anchor, rightSubmenu)).toBe(true);
    expect(isPointInSafeTriangle({ x: 185, y: 220 }, anchor, rightSubmenu)).toBe(true);
  });

  it('rejects movement strictly vertical down outside the right-side triangle', () => {
    const anchor = { x: 100, y: 120 };
    // Moving straight down on the same x column should switch to sibling item
    expect(isPointInSafeTriangle({ x: 100, y: 180 }, anchor, rightSubmenu)).toBe(false);
    // Moving away to the left should also exit safe triangle
    expect(isPointInSafeTriangle({ x: 70, y: 140 }, anchor, rightSubmenu)).toBe(false);
  });

  it('keeps submenu open while moving diagonally toward a left-side submenu', () => {
    const anchor = { x: 280, y: 130 };
    expect(isPointInSafeTriangle({ x: 240, y: 170 }, anchor, leftSubmenu)).toBe(true);
    expect(isPointInSafeTriangle({ x: 210, y: 230 }, anchor, leftSubmenu)).toBe(true);
    // Straight down leaves the triangle
    expect(isPointInSafeTriangle({ x: 280, y: 200 }, anchor, leftSubmenu)).toBe(false);
  });

  it('returns false when cursor has not moved from anchor', () => {
    const anchor = { x: 100, y: 120 };
    expect(isPointInSafeTriangle(anchor, anchor, rightSubmenu)).toBe(false);
  });

  it('constructs vertices on the nearest submenu edge with vertical padding', () => {
    const [a, top, bottom] = buildSafeTriangle({ x: 100, y: 120 }, rightSubmenu, 8);
    expect(a).toEqual({ x: 100, y: 120 });
    expect(top).toEqual({ x: 200, y: 92 });
    expect(bottom).toEqual({ x: 200, y: 268 });
    expect(isPointInTriangle({ x: 199, y: 96 }, a, top, bottom)).toBe(true);
  });
});
