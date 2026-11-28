import { ChangeDetectionStrategy, Component, ElementRef, afterRenderEffect, computed, input, viewChild } from '@angular/core';
import { glyphUrl } from '../core/glyphs';
import { drawSvg, whenLoaded } from '../core/icon-paint';
import { tune } from '../core/icon-tune';

/** An icon of Dendera's own pack (`core/glyphs.ts`), by key: `school:tcm`, `influence:gfz`, `kind:eclipse`, `overlay:hd`. */
@Component({
  selector: 'app-glyph',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<canvas #c [style.width.px]="side()" [style.height.px]="side()" aria-hidden="true"></canvas>`,
  styles: `:host { display: inline-flex; flex: none; vertical-align: middle; line-height: 0; }`,
})
export class Glyph {
  readonly key = input.required<string>();
  readonly size = input(18);
  protected readonly side = computed(() => Math.round(this.size() * tune().iconSize));
  private readonly url = computed(() => glyphUrl(this.key()));
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('c');

  constructor() {
    afterRenderEffect(() => this.paint(this.url(), this.side()));
  }

  private paint(url: string, side: number): void {
    const c = this.canvas().nativeElement;
    const px = Math.round(side * Math.max(2, window.devicePixelRatio || 1));
    whenLoaded(url, () => {
      if (url !== this.url()) return; // the icon changed while this one was loading
      c.width = c.height = px; // also clears it
      drawSvg(c.getContext('2d')!, url, 0, 0, px);
    });
  }
}
