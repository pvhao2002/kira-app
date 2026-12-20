import {HttpErrorResponse, HttpInterceptorFn} from '@angular/common/http';
import {computed, inject, Injectable, signal} from '@angular/core';
import {CanActivateFn, Router} from '@angular/router';
import {catchError, firstValueFrom, Observable, of, switchMap, tap, throwError} from 'rxjs';
import {ApiClient, Me, Role} from './api';

const RANK: Record<Role, number> = {EDITOR: 1, REVIEWER: 2, ADMIN: 3};

/** The session lives in the HttpOnly SL_ADMIN cookie; the store only remembers who the server says we are. */
@Injectable({providedIn: 'root'})
export class AuthStore {
  private readonly api = inject(ApiClient);
  readonly user = signal<Me | null>(null);
  readonly role = computed(() => this.user()?.role ?? null);

  /** Role hierarchy as the API applies it: ADMIN > REVIEWER > EDITOR. */
  can(min: Role): boolean {
    const role = this.role();
    return !!role && RANK[role] >= RANK[min];
  }

  restore(): Promise<unknown> {
    return firstValueFrom(this.api.get<Me>('/admin/auth/me').pipe(tap(u => this.user.set(u)), catchError(() => of(null))));
  }

  /** Fetches the XSRF-TOKEN cookie first: the login POST itself is CSRF-checked. */
  login(email: string, password: string): Observable<Me> {
    return this.api.get('/admin/auth/csrf').pipe(
      switchMap(() => this.api.write<Me>('POST', '/admin/auth/login', {email, password})),
      tap(u => this.user.set(u)));
  }

  logout(): Observable<unknown> {
    return this.api.write('POST', '/admin/auth/logout', {}).pipe(tap({finalize: () => this.user.set(null)}));
  }
}

export const authGuard: CanActivateFn = () => inject(AuthStore).user() ? true : inject(Router).parseUrl('/login');
export const guestGuard: CanActivateFn = () => inject(AuthStore).user() ? inject(Router).parseUrl('/articles') : true;

/** A 401 outside the auth routes means the session ended (idle or absolute timeout): back to login. */
export const sessionInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthStore);
  const router = inject(Router);
  return next(req).pipe(catchError((e: HttpErrorResponse) => {
    if (e.status === 401 && !req.url.includes('/admin/auth/')) {
      auth.user.set(null);
      void router.navigateByUrl('/login');
    }
    return throwError(() => e);
  }));
};
