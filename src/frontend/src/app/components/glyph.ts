import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { glyphUrl } from '../core/glyphs';

/** An icon of Dendera's own pack (`core/glyphs.ts`), by key: `school:tcm`, `influence:gfz`, `kind:eclipse`, `overlay:hd`. */
@Component({
  selector: 'app-glyph',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<img [src]="url()" [width]="size()" [height]="size()" alt="">`,
  styles: `:host { display: inline-flex; flex: none; vertical-align: middle; line-height: 0; }`,
})
export class Glyph {
  readonly key = input.required<string>();
  readonly size = input(18);
  readonly color = input<string | undefined>(undefined);
  protected readonly url = computed(() => glyphUrl(this.key(), this.color()));
}
