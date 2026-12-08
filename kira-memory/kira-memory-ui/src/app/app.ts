import {Component, effect, inject} from '@angular/core';
import {RouterOutlet} from '@angular/router';
import {AuthStore} from './core/auth';
import {Live} from './core/live';
import {ConfirmHost} from './shared/confirm';
import {LoveWidget} from './shared/love-widget';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, LoveWidget, ConfirmHost],
  template: `
    <router-outlet/>
    @if (auth.user()) { <app-love-widget/> }
    <app-confirm-host/>
  `
})
export class App {
  protected auth = inject(AuthStore);

  constructor() {
    const live = inject(Live);
    effect(() => (this.auth.user() ? live.connect() : live.disconnect()));
  }
}
