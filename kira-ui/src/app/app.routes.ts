import {Routes} from '@angular/router';
import {About} from './components/about/about';

export const routes: Routes = [
  {path: '', component: About, pathMatch: 'full'},
  {path: '**', redirectTo: ''},
];
