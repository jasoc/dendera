import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** The small moving sign of each level: the Sun's day, seven beads, the Moon's month, the year's ring, Saturn's chapter, the person. */
@Component({
  selector: 'app-level-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 48 48" aria-hidden="true">
      @switch (kind()) {
        @case ('day') { <path d="M6 34h36" class="l" /><circle r="6" class="g"><animateMotion dur="6s" repeatCount="indefinite" path="M6 34 A18 18 0 0 1 42 34" /></circle> }
        @case ('week') { @for (i of [0, 1, 2, 3, 4, 5, 6]; track i) { <circle [attr.cx]="6 + i * 6" cy="24" r="2.4" class="a"><animate attributeName="r" values="2.4;4;2.4" dur="3.5s" [attr.begin]="i * 0.5 + 's'" repeatCount="indefinite" /></circle> } }
        @case ('month') { <circle cx="24" cy="24" r="13" class="d" /><path class="w"><animate attributeName="d" dur="8s" repeatCount="indefinite"
          values="M24 11A13 13 0 0 1 24 37A13 13 0 0 0 24 11;M24 11A13 13 0 0 1 24 37A.1 13 0 0 0 24 11;M24 11A13 13 0 0 1 24 37A13 13 0 0 1 24 11;M24 11A13 13 0 0 1 24 37A13 13 0 0 0 24 11" /></path> }
        @case ('year') { <circle cx="24" cy="24" r="16" class="l" /><circle cx="24" cy="24" r="4" class="g" /><circle r="3" class="a"><animateMotion dur="9s" repeatCount="indefinite" path="M24 8a16 16 0 1 1-.01 0" /></circle> }
        @case ('chapter') { <ellipse cx="24" cy="24" rx="19" ry="6" class="r" transform="rotate(-18 24 24)" /><circle cx="24" cy="24" r="9" class="p" /><g><path d="M6 30A19 6 -18 0 0 42 18" class="r" /></g> }
        @case ('self') { <circle cx="24" cy="15" r="6" class="p" /><path d="M12 40c0-10 5-15 12-15s12 5 12 15" class="p" /><circle cx="24" cy="30" r="2.5" class="g"><animate attributeName="opacity" values="1;.3;1" dur="3s" repeatCount="indefinite" /></circle> }
      }
    </svg>
  `,
  styles: `
    svg { width: 44px; height: 44px; display: block; }
    .l { fill: none; stroke: var(--line-strong); stroke-width: 1.5; }
    .g { fill: var(--gold); } .a { fill: var(--accent); } .d { fill: var(--bg-2); stroke: var(--line-strong); } .w { fill: #e9e2d2; } .p { fill: var(--primary); }
    .r { fill: none; stroke: var(--gold); stroke-width: 2; }
    @media (prefers-reduced-motion: reduce) { svg animate, svg animateMotion { display: none; } }
  `,
})
export class LevelIcon {
  readonly kind = input.required<string>();
}
