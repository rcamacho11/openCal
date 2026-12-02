import { describe, expect, it } from 'vitest';
import { swipe, swipeDirection } from './swipe.js';

describe('swipeDirection', () => {
  it('goes to the next week on a swipe to the left', () => {
    expect(swipeDirection(-120, 10)).toBe('next');
  });

  it('goes to the previous week on a swipe to the right', () => {
    expect(swipeDirection(120, -10)).toBe('previous');
  });

  it('ignores a tap or a short drag', () => {
    expect(swipeDirection(0, 0)).toBe(null);
    expect(swipeDirection(40, 0)).toBe(null);
  });

  it('ignores a mostly vertical drag', () => {
    expect(swipeDirection(80, 100)).toBe(null);
  });
});

describe('swipe', () => {
  // A pointer event with the fields the action reads.
  const pointer = (type, x, y = 0) => Object.assign(new Event(type), { isPrimary: true, clientX: x, clientY: y });

  function gesture(node, toX) {
    node.dispatchEvent(pointer('pointerdown', 200));
    node.dispatchEvent(pointer('pointerup', toX));
    const click = new Event('click', { cancelable: true });
    node.dispatchEvent(click);
    return click;
  }

  it('swallows the click after a swipe, so a month day does not open', () => {
    const node = new EventTarget();
    const moves = [];
    swipe(node, (direction) => moves.push(direction));
    expect(gesture(node, 60).defaultPrevented).toBe(true);
    expect(moves).toEqual(['next']);
  });

  it('lets a tap through, even right after a swipe with no click', () => {
    const node = new EventTarget();
    swipe(node, () => {});
    node.dispatchEvent(pointer('pointerdown', 200));
    node.dispatchEvent(pointer('pointerup', 60));
    expect(gesture(node, 200).defaultPrevented).toBe(false);
  });
});
