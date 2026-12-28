// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { html, render } from 'lit-html';
import { imageSrc } from '../src/image-src';

const at = (n: number, base = '/map?token=x') => `${base}&state=${n}`;

function picture() {
  const box = document.createElement('div');
  const show = (url: string) => render(html`<img ${imageSrc(url)} />`, box);
  return { show, src: () => box.querySelector('img')!.getAttribute('src'), end: (e = 'load') => box.querySelector('img')!.dispatchEvent(new Event(e)) };
}

describe('imageSrc() — a picture redrawn faster than it loads', () => {
  it.each(['load', 'error'])('lets the load under way end (%s), then shows the newest drawing', (e) => {
    const p = picture();
    p.show(at(1)); p.show(at(2)); p.show(at(3));
    expect(p.src()).toBe(at(1));
    p.end(e);
    expect(p.src()).toBe(at(3));
    p.end();
    expect(p.src()).toBe(at(3));
    p.show(at(4));
    expect(p.src()).toBe(at(4));
  });

  it('shows another picture, or a new token, at once', () => {
    const p = picture();
    p.show(at(1)); p.show(at(2));
    p.show(at(2, '/map?token=y'));
    expect(p.src()).toBe(at(2, '/map?token=y'));
    p.end();
    expect(p.src()).toBe(at(2, '/map?token=y'));
  });
});
