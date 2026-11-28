import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * A Material Symbols (rounded) glyph by its symbol name. src/index.html loads only the glyphs listed in its
 * icon_names (sorted): a name missing there renders as text. FrontendContractTests checks the list.
 */
@Component({
  selector: 'app-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="material-symbols-rounded" [style.font-size.px]="size()" aria-hidden="true">{{ name() }}</span>`,
  styles: `:host { display: inline-flex; line-height: 1; } span { font-size: inherit; }`,
})
export class Icon {
  readonly name = input.required<string>();
  readonly size = input(20);
}
