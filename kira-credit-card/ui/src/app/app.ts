import { ChangeDetectionStrategy, Component } from '@angular/core';
import { CardList } from './card-list';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CardList],
  template: `<main><app-card-list /></main>`,
})
export class App {}
