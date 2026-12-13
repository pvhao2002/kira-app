import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../core/api.service';
import { apiError } from '../core/http';

type Json = Record<string, unknown>;
export type FeedKind = 'matches' | 'results';
export interface FeedBodies { kind: FeedKind | null; bodies: string[]; error: string; }

/**
 * What the pasted text is: one feed body ({"matches": [...]}), or one result / an array of results (each has
 * externalMatchId and status). Results go one request each.
 */
export function readFeed(text: string): FeedBodies {
  let value: unknown;
  try { value = JSON.parse(text.trim()); } catch { return { kind: null, bodies: [], error: 'This is not valid JSON.' }; }
  const isResult = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v) && 'externalMatchId' in v && 'status' in v;
  if (value && typeof value === 'object' && !Array.isArray(value) && Array.isArray((value as Json)['matches'])) {
    return { kind: 'matches', bodies: [JSON.stringify(value)], error: '' };
  }
  const list = Array.isArray(value) ? value : [value];
  if (list.length && list.every(isResult)) return { kind: 'results', bodies: list.map(v => JSON.stringify(v)), error: '' };
  return { kind: null, bodies: [], error: 'Paste {"matches": [...]} or one result {"externalMatchId", "status", ...} (or an array of results).' };
}

/**
 * For browser agents that cannot run JavaScript (docs/agents/aiscore-odds-feed.md): they paste the JSON here and press
 * Send; the admin's session does the rest. Every outcome is written as plain text an agent can read back.
 */
@Component({
  selector: 'mm-feed',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel stack">
      <div class="page-note">
        <strong>AiScore feed</strong>: paste a matches body (<code>{{ '{' }}"matches": [...]{{ '}' }}</code>) or match results,
        then press Send. See <code>docs/agents/aiscore-odds-feed.md</code>.
      </div>
      <div class="field"><label for="feed-json">JSON</label>
        <textarea class="input import-text" id="feed-json" name="feed" [ngModel]="text()" (ngModelChange)="onText($event)"
                  spellcheck="false" data-testid="feed-text"></textarea>
        @if (text().trim() && parsed().error) { <div class="field-error" role="alert">{{ parsed().error }}</div> }
      </div>
      <div class="row">
        <button type="button" class="btn btn-primary" data-testid="feed-send" [disabled]="busy() || !parsed().kind" (click)="send()">
          <i class="pi" [class.pi-upload]="!busy()" [class.pi-spinner]="busy()" [class.pi-spin]="busy()" aria-hidden="true"></i>
          Send {{ parsed().kind === 'results' ? parsed().bodies.length + ' result(s)' : 'matches' }}</button>
      </div>
      @if (lines().length) {
        <pre class="feed-result" role="status" data-testid="feed-result">{{ lines().join('\\n') }}</pre>
      }
    </section>
    <section class="panel stack">
      <div class="page-note"><strong>Due now</strong>: the picked matches an agent still has to predict
        (see <code>docs/agents/aiscore-predict.md</code>).</div>
      <div class="row">
        <label for="due-agent">Agent</label>
        <input class="input" id="due-agent" [ngModel]="agent()" (ngModelChange)="agent.set($event)" placeholder="claude, codex, gemini"
               data-testid="due-agent" />
        <button type="button" class="btn btn-outline" data-testid="due-load" [disabled]="!agent().trim()" (click)="loadDue()">Load</button>
      </div>
      @if (due() !== null) {
        <pre class="feed-result" role="status" data-testid="due-result">{{ due() }}</pre>
      }
    </section>`,
  styles: `.feed-result { white-space: pre-wrap; margin: 0; }`,
})
export class FeedPage {
  private readonly api = inject(ApiService);
  readonly text = signal('');
  readonly parsed = computed(() => readFeed(this.text()));
  readonly busy = signal(false);
  readonly lines = signal<string[]>([]);
  readonly agent = signal('');
  readonly due = signal<string | null>(null);

  /** One plain line per due match, for agents that read the page. */
  async loadDue(): Promise<void> {
    try {
      const list = await firstValueFrom(this.api.watchDue(this.agent().trim()));
      this.due.set(list.length ? list.map(d => `${d.stage} ${d.externalMatchId} ${d.startTime} ${d.homeTeam} v ${d.awayTeam} (${d.league})`).join('\n')
        : 'NOTHING_DUE');
    } catch (e) {
      const err = apiError(e);
      this.due.set(`ERROR ${err.status} ${err.code} ${err.message}`);
    }
  }

  onText(text: string): void {
    if (this.busy()) return;
    this.text.set(text);
    this.lines.set([]);
  }

  async send(): Promise<void> {
    const { kind, bodies } = this.parsed();
    if (!kind || this.busy()) return;
    this.busy.set(true);
    const out: string[] = [];
    for (const body of bodies) {
      const ref = kind === 'results' ? String((JSON.parse(body) as Json)['externalMatchId']) + ': ' : '';
      try {
        if (kind === 'matches') {
          const r = await firstValueFrom(this.api.matchFeed(body));
          out.push(`OK received=${r.received} created=${r.created} updated=${r.updated} oddsAdded=${r.oddsAdded} `
            + `liveUpdated=${r.liveUpdated} rejected=${r.rejected.length}`);
          for (const x of r.rejected) {
            const fields = Object.entries(x.fieldErrors ?? {}).map(([k, v]) => `${k}: ${v}`).join('; ');
            out.push(`REJECTED #${x.index} ${x.externalMatchId} ${x.code} ${x.message}${fields ? ' (' + fields + ')' : ''}`);
          }
        } else {
          const r = await firstValueFrom(this.api.matchFeedResult(body));
          out.push(`OK ${ref}${r.status} changed=${r.changed}`);
        }
      } catch (e) {
        const err = apiError(e);
        const fields = Object.entries(err.fieldErrors ?? {}).map(([k, v]) => `${k}: ${v}`).join('; ');
        out.push(`ERROR ${ref}${err.status} ${err.code} ${err.message}${fields ? ' (' + fields + ')' : ''}`);
        if (err.status === 401) break;
      }
    }
    this.lines.set(out);
    this.busy.set(false);
  }
}
