import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DebugAi } from './debug-ai';
import { DebugIcons } from './debug-icons';
import { DebugLook } from './debug-look';
import { DebugTheme } from './debug-theme';

/** Debug, development only: one page, four sections. Being a tool, its labels are not in the i18n files. */
@Component({
  selector: 'app-debug',
  imports: [RouterLink, DebugAi, DebugIcons, DebugLook, DebugTheme],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="dp-tabs">
      <a routerLink="/debug/icone" [class.on]="tab() === 'icone'">Icone</a>
      <a routerLink="/debug/font" [class.on]="tab() === 'font'">Font</a>
      <a routerLink="/debug/tema" [class.on]="tab() === 'tema'">Tema</a>
      <a routerLink="/debug/ai" [class.on]="tab() === 'ai'">AI</a>
    </nav>
    @switch (tab()) {
      @case ('font') { <app-debug-theme /> }
      @case ('tema') { <app-debug-look /> }
      @case ('ai') { <app-debug-ai /> }
      @default { <app-debug-icons /> }
    }
  `,
  styles: `
    .dp-tabs { overflow-x: auto; display: flex; gap: 4px; padding: 10px 16px; border-bottom: 1px solid var(--line); }
    .dp-tabs a { padding: 8px 18px; border-radius: 999px; color: var(--muted); text-decoration: none; font: 600 13px var(--font-ui); }
    .dp-tabs .on { background: var(--primary-soft); color: var(--primary); }
  `,
})
export class Debug {
  readonly section = input<string>();
  protected readonly tab = computed(() => (['font', 'tema', 'ai'].includes(this.section() ?? '') ? this.section()! : 'icone'));
}
