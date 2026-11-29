import { Directive, ElementRef, effect, inject } from '@angular/core';
import { Nav } from './nav';

const tops = new Map<string, number>();

/** A scrolling box that remembers where it was for each place (without the filters and the instant). */
@Directive({ selector: '[appKeepScroll]', host: { '(scroll)': 'save()' } })
export class KeepScroll {
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly nav = inject(Nav);
  private key = '';
  private restoring = false;

  constructor() {
    effect(() => {
      const key = this.nav.url().split('?')[0];
      if (key === this.key) return;
      this.key = key;
      this.restoring = true;
      const top = tops.get(key) ?? 0;
      let tries = 0;
      // The content may still be arriving: try for a moment.
      const put = () => {
        if (this.key !== key) return;
        this.el.scrollTop = top;
        if (Math.abs(this.el.scrollTop - top) > 2 && ++tries < 40) requestAnimationFrame(put);
        else this.restoring = false;
      };
      requestAnimationFrame(put);
    });
  }

  protected save(): void {
    if (!this.restoring && this.el.clientHeight) tops.set(this.key, this.el.scrollTop);
  }
}
