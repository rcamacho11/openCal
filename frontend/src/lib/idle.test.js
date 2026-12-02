import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDLE_MS, watchIdle } from './idle.js';

describe('watchIdle', () => {
  let target;
  let onIdle;
  let stop;

  beforeEach(() => {
    vi.useFakeTimers();
    target = new EventTarget();
    onIdle = vi.fn();
    stop = watchIdle(target, onIdle);
  });

  afterEach(() => {
    stop();
    vi.useRealTimers();
  });

  it('waits 2 minutes', () => {
    expect(IDLE_MS).toBe(120_000);
    vi.advanceTimersByTime(IDLE_MS - 1);
    expect(onIdle).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onIdle).toHaveBeenCalledOnce();
  });

  it('starts counting again on a touch, a key or a scroll', () => {
    for (const type of ['pointerdown', 'keydown', 'wheel']) {
      vi.advanceTimersByTime(IDLE_MS - 1000);
      target.dispatchEvent(new Event(type));
    }
    vi.advanceTimersByTime(IDLE_MS - 1);
    expect(onIdle).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onIdle).toHaveBeenCalledOnce();
  });

  it('goes back once, then waits for the next touch', () => {
    vi.advanceTimersByTime(IDLE_MS * 5);
    expect(onIdle).toHaveBeenCalledOnce();
    target.dispatchEvent(new Event('pointerdown'));
    vi.advanceTimersByTime(IDLE_MS);
    expect(onIdle).toHaveBeenCalledTimes(2);
  });

  it('stops listening once stopped', () => {
    stop();
    target.dispatchEvent(new Event('pointerdown'));
    vi.advanceTimersByTime(IDLE_MS * 2);
    expect(onIdle).not.toHaveBeenCalled();
  });
});
