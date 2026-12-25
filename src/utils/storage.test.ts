import { describe, expect, it } from 'vitest';
import { PRESET_PROJECTS } from '../data/presets';
import { normalizeProject } from './normalizeProject';
import { parseStoredList } from './storage';

const demo = PRESET_PROJECTS[0];

describe('damaged data', () => {
  it('flags unreadable projects instead of dropping them silently', () => {
    const res = parseStoredList(JSON.stringify([demo, { bad: 1 }]), (v) => normalizeProject(v));
    expect(res.items.map((p) => p.id)).toEqual([demo.id]);
    expect(res.damaged).toBe(true);
    expect(parseStoredList('{oops', (v) => normalizeProject(v))).toEqual({ items: [], damaged: true });
    expect(parseStoredList(JSON.stringify([demo]), (v) => normalizeProject(v)).damaged).toBe(false);
  });

  it.each([null, 'abc', 0, -5, undefined])('rejects a part with size %j instead of inventing one', (width) => {
    const project = { ...demo, parts: [{ ...demo.parts[0], width }] };
    expect(normalizeProject(project)).toBeNull();
  });

  it('keeps fractional hardware quantities such as metres of profile', () => {
    const project = { ...demo, hardware: [{ ...demo.hardware[0], qty: 2.5 }] };
    expect(normalizeProject(project)!.hardware[0].qty).toBe(2.5);
  });
});
