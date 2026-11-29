import { ChangeDetectionStrategy, Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { CodeView } from '../components/code-view';
import { Api, errorText } from '../core/api';
import { LlmCall, LlmCalls } from '../core/models';

const STATUS: Record<LlmCall['status'], string> = { running: 'in corso', done: 'fatta', failed: 'fallita', cancelled: 'annullata', interrupted: 'interrotta' };
type View = 'request' | 'response' | 'prompt' | 'answer';

/** Debug, development only: every request to the model, done and on its way, with the exact bodies and the cost. */
@Component({
  selector: 'app-debug-ai',
  imports: [CodeView],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="da">
      <header>
        @if (data(); as d) {
          <b>{{ d.total }} richieste</b><span>{{ running() }} in corso</span><span>costo totale {{ money(d.cost) }}</span>
          @if (d.unpriced) { <span class="da-warn">{{ d.unpriced }} senza costo dichiarato</span> }
          @if (d.total > d.items.length) { <span>mostro le ultime {{ d.items.length }}</span> }
        }
        @if (error()) { <span class="da-err">{{ error() }}</span> }
      </header>
      <div class="da-body" [class.open]="openId() !== null">
        <ul class="da-list">
          @for (c of data()?.items ?? []; track c.id) {
            <li><button type="button" [class.on]="openId() === c.id" (click)="open(c)">
              <i [class]="c.status"></i>
              <span class="da-main"><b>{{ c.purpose }}</b><small>{{ when(c) }} · {{ c.model }}</small>@if (c.error) { <small class="da-err">{{ c.error }}</small> }</span>
              <span class="da-num"><b>{{ c.cost === null ? '–' : money(c.cost) }}</b><small>{{ status[c.status] }}@if (c.http) { · {{ c.http }} } · {{ took(c) }}</small>
                <small>{{ c.promptTokens ?? '?' }} → {{ c.completionTokens ?? '?' }} token</small></span>
            </button></li>
          } @empty { <li class="muted">Ancora nessuna richiesta registrata.</li> }
        </ul>
        @if (openId() !== null) {
          <section class="da-detail">
            <nav>
              @for (v of views; track v.key) { <button type="button" [class.on]="view() === v.key" (click)="view.set(v.key)">{{ v.label }}</button> }
              <span></span>
              <button type="button" (click)="copy()">{{ copied() ? 'Copiato' : 'Copia' }}</button>
              <button type="button" (click)="openId.set(null)">Chiudi</button>
            </nav>
            <app-code-view [value]="shown()" [language]="language()" />
          </section>
        }
      </div>
    </div>
  `,
  styles: `
    .da { padding: 16px; display: grid; gap: 14px; }
    header { display: flex; flex-wrap: wrap; gap: 6px 20px; color: var(--muted); font: 13px var(--font-ui); }
    b { color: var(--white); font-weight: 600; }
    .da-warn { color: var(--warn); }
    .da-err { color: var(--danger); }
    .da-body.open { display: grid; grid-template-columns: minmax(300px, 420px) minmax(0, 1fr); gap: 16px; align-items: start; }
    .da-list { list-style: none; margin: 0; padding: 0; }
    .da-list button { width: 100%; display: grid; grid-template-columns: 10px minmax(0, 1fr) auto; gap: 12px; align-items: center; text-align: left; padding: 10px 8px; border: 0; border-top: 1px solid var(--line); background: none; color: var(--text); font: 14px var(--font-ui); cursor: pointer; }
    .da-list button:hover { background: var(--accent-soft); }
    .da-list .on { background: var(--primary-soft); }
    .da-main, .da-num { display: grid; gap: 2px; min-width: 0; }
    .da-main b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .da-num { text-align: right; font-family: var(--font-mono); }
    small { color: var(--muted); font-size: 12px; }
    small.da-err { color: var(--danger); }
    i { width: 9px; height: 9px; border-radius: 50%; background: var(--faint); }
    i.done { background: var(--ok); }
    i.failed { background: var(--danger); }
    i.running { background: var(--gold); animation: da-pulse 1s ease-in-out infinite alternate; }
    @keyframes da-pulse { to { opacity: 0.25; } }
    .da-detail { position: sticky; top: calc(var(--topbar-h, 67px) + 10px); min-width: 0; border: 1px solid var(--line-strong); border-radius: var(--r-m); background: var(--bg-2); }
    .da-detail nav { display: flex; flex-wrap: wrap; gap: 4px; padding: 8px; border-bottom: 1px solid var(--line); }
    .da-detail nav span { flex: 1; }
    .da-detail nav button { min-height: 36px; padding: 0 14px; border: 0; border-radius: 999px; background: none; color: var(--muted); font: 600 12.5px var(--font-ui); cursor: pointer; }
    .da-detail nav .on { background: var(--primary-soft); color: var(--primary); }
    app-code-view { height: calc(100dvh - 240px); min-height: 320px; }
    @media (max-width: 820px) { .da-body.open { grid-template-columns: minmax(0, 1fr); } .da-detail { order: -1; position: static; } app-code-view { height: 60dvh; } }
  `,
})
export class DebugAi implements OnDestroy {
  private readonly api = inject(Api);
  protected readonly status = STATUS;
  protected readonly views: { key: View; label: string }[] = [
    { key: 'request', label: 'Payload' }, { key: 'response', label: 'Risposta' }, { key: 'prompt', label: 'Prompt leggibile' }, { key: 'answer', label: 'Testo leggibile' },
  ];
  protected readonly data = signal<LlmCalls | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly openId = signal<number | null>(null);
  protected readonly view = signal<View>('request');
  protected readonly copied = signal(false);
  private readonly body = signal<{ request: string; response: string | null; partial: string | null } | null>(null);
  private readonly now = signal(Date.now());
  protected readonly running = computed(() => (this.data()?.items ?? []).filter((c) => c.status === 'running').length);
  private timer = 0;
  private gone = false;

  /** Payload and answer are the exact bodies, laid out; the other two are the same text unpacked. */
  protected readonly shown = computed(() => {
    const b = this.body();
    if (!b) return 'carico…';
    switch (this.view()) {
      case 'request': return pretty(b.request);
      case 'response': return b.response ? pretty(b.response) : (b.partial ?? 'Nessuna risposta (ancora).');
      case 'prompt': return unpack(b.request, (j) => j.messages.map((m: { role: string; content: string }) => `── ${m.role} ──\n${inner(m.content)}`).join('\n\n'));
      default: return b.response ? unpack(b.response, (j) => pretty(j.choices[0].message.content)) : (b.partial ?? 'Nessuna risposta (ancora).');
    }
  });

  protected readonly language = computed(() => (this.view() === 'prompt' ? 'markdown' : 'json'));

  constructor() {
    void this.refresh();
  }

  ngOnDestroy(): void {
    this.gone = true;
    clearTimeout(this.timer);
  }

  /** Quick while something is on its way, calm otherwise. */
  private async refresh(): Promise<void> {
    try {
      const before = this.data()?.items.find((c) => c.id === this.openId())?.status;
      this.data.set(await this.api.llmCalls());
      this.error.set(null);
      const c = this.data()!.items.find((x) => x.id === this.openId());
      if (c && before === 'running') await this.load(c.id);
    } catch (e) {
      this.error.set(errorText(e));
    }
    this.now.set(Date.now());
    if (!this.gone) this.timer = window.setTimeout(() => void this.refresh(), this.running() ? 1500 : 5000);
  }

  protected open(c: LlmCall): void {
    this.openId.set(c.id);
    this.body.set(null);
    this.copied.set(false);
    void this.load(c.id);
  }

  private async load(id: number): Promise<void> {
    try {
      const b = await this.api.llmCall(id);
      if (id === this.openId()) this.body.set(b);
    } catch (e) {
      this.error.set(errorText(e));
    }
  }

  protected copy(): void {
    void navigator.clipboard.writeText(this.shown()).then(() => this.copied.set(true)).catch(() => undefined);
  }

  protected money(v: number): string {
    return `$${v.toFixed(v < 1 ? 4 : 2)}`;
  }
  protected when(c: LlmCall): string {
    return new Date(c.startedAt).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }
  protected took(c: LlmCall): string {
    if (!c.endedAt && c.status !== 'running') return '?';
    return `${Math.max(0, ((c.endedAt ? +new Date(c.endedAt) : this.now()) - +new Date(c.startedAt)) / 1000).toFixed(1)} s`;
  }
}

function pretty(s: string): string {
  try { return JSON.stringify(JSON.parse(s), null, 2); } catch { return s; }
}
/** The data inside a prompt, laid out. */
function inner(s: string): string {
  return s.replace(/^\{.*\}$/m, (j) => pretty(j));
}
function unpack(s: string, f: (j: any) => string): string {
  try { return f(JSON.parse(s)); } catch { return s || 'Nessuna risposta (ancora).'; }
}
