/** v3.2 (U15): room labels in the form that fits. */
import { describe, it, expect } from 'vitest';
import { layoutLabels, labelWidthPx, LabelInput } from '../src/label-layout';

const room = (o: Partial<LabelInput> & { name: string }): LabelInput => ({
  x: 50, y: 50, roomW: 40, roomH: 40, full: `${o.name} / 12.0 m²`, short: o.name, hasIcon: false, picked: false, ...o,
});

describe('layoutLabels', () => {
  it('without a known width every label stays as configured (3.1 behaviour)', () => {
    const r = layoutLabels([room({ name: 'Kitchen' })], 0, 0);
    expect(r.get('Kitchen')).toEqual({ level: 'full', x: 50 });
  });

  it('a large room on a wide map: name and area', () => {
    expect(layoutLabels([room({ name: 'Kitchen' })], 600, 400).get('Kitchen')?.level).toBe('full');
  });

  it('a narrow room: the name alone, then only a mark', () => {
    // 'Bathroom / 12.0 m²' ≈ 137 px, 'Bathroom' ≈ 68 px
    expect(layoutLabels([room({ name: 'Bathroom', roomW: 20 })], 400, 300).get('Bathroom')?.level).toBe('name');
    expect(layoutLabels([room({ name: 'Bathroom', roomW: 8 })], 400, 300).get('Bathroom')?.level).toBe('mark');
  });

  it('two labels that would overlap: the larger room keeps its text, the other steps down', () => {
    const big = room({ name: 'Living room', x: 50, y: 50, roomW: 60, roomH: 50 });
    const small = room({ name: 'Office', x: 52, y: 51, roomW: 30, roomH: 10 });
    const r = layoutLabels([small, big], 400, 300);
    expect(r.get('Living room')?.level).toBe('full');
    expect(r.get('Office')?.level).toBe('mark');
  });

  it('a picked room goes first: its number must show', () => {
    const big = room({ name: 'Living room', x: 50, y: 50, roomW: 60, roomH: 50 });
    const small = room({ name: 'Office', x: 52, y: 51, roomW: 40, roomH: 10, picked: true });
    const r = layoutLabels([big, small], 400, 300);
    expect(r.get('Office')?.level).not.toBe('mark');
    expect(r.get('Living room')?.level).toBe('mark');
  });

  it('a label at the right edge moves inwards instead of being cut off', () => {
    const r = layoutLabels([room({ name: 'Bathroom', x: 98, roomW: 60 })], 400, 300);
    const p = r.get('Bathroom')!;
    const w = labelWidthPx('Bathroom / 12.0 m²', false, false, 12);
    expect(p.x / 100 * 400 + w / 2).toBeLessThanOrEqual(400);
    expect(p.x).toBeLessThan(98);
  });

  it('map_room_labels: name never shows the area', () => {
    expect(layoutLabels([room({ name: 'Kitchen' })], 600, 400, { startLevel: 'name' }).get('Kitchen')?.level).toBe('name');
  });
});
