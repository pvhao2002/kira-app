import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { bankHue } from './format';

@Component({
  selector: 'app-bank-logo',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true', '[style.--hue]': 'hue()' },
  template: `
    @if (image(); as path) {
      <img [src]="path" alt="" (error)="failed.set(path)" />
    } @else {
      {{ name().charAt(0).toUpperCase() }}
    }
  `,
  styles: `
    :host {
      flex: none; display: grid; place-items: center; width: 40px; height: 40px;
      border-radius: var(--radius-sm); overflow: hidden;
      background: hsl(var(--hue) 55% var(--chip-l)); color: #fff; font-weight: 700;
    }
    img { display: block; width: 100%; height: 100%; object-fit: contain; background: var(--surface); }
  `,
})
export class BankLogo {
  readonly name = input.required<string>();
  readonly path = input<string | null>(null);
  protected readonly failed = signal<string | null>(null);
  protected readonly hue = computed(() => bankHue(this.name()));
  protected readonly image = computed(() => {
    const path = this.path();
    return path?.startsWith('/bank-logos/') && path !== this.failed() ? path : null;
  });
}
