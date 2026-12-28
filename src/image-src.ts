/**
 * v3.5: the address of a picture that is redrawn while it is on screen.
 *
 * `imageUrl()` (utils.ts) gives every redraw its own address. On a Prime
 * robot the rooms map is redrawn up to every 2 s while it cleans, and a new
 * address cancels the load under way: where a picture takes longer than that,
 * none would ever arrive. So a newer drawing of the same picture waits until
 * the one under way is there (or has failed). Another picture, or the same
 * one with a new token, is shown at once.
 */
import { noChange } from 'lit-html';
import { directive, Directive, ElementPart, PartInfo, PartType } from 'lit-html/directive.js';

const samePicture = (a: string, b: string): boolean => a.split(/[?&]state=/)[0] === b.split(/[?&]state=/)[0];

class ImageSrcDirective extends Directive {
  private img?: HTMLImageElement;
  private loading: string | null = null;
  private next: string | null = null;

  constructor(part: PartInfo) {
    super(part);
    if (part.type !== PartType.ELEMENT) throw new Error('imageSrc() goes on the element');
  }

  render(_url: string): unknown { return noChange; }

  override update(part: ElementPart, [url]: [string]): unknown {
    if (!this.img) {
      this.img = part.element as HTMLImageElement;
      for (const ended of ['load', 'error']) this.img.addEventListener(ended, () => this.ended());
    }
    if (this.loading !== null && url !== this.loading && samePicture(url, this.loading)) this.next = url;
    else this.show(url);
    return noChange;
  }

  private show(url: string): void {
    this.next = null;
    if (this.img!.getAttribute('src') === url) return;
    this.loading = url;
    this.img!.setAttribute('src', url);
  }

  private ended(): void {
    this.loading = null;
    if (this.next !== null) this.show(this.next);
  }
}

/** `<img ${imageSrc(url)}>` */
export const imageSrc = directive(ImageSrcDirective);
