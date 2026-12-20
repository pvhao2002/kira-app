import {ChangeDetectionStrategy, Component, computed, inject, signal} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {Router} from '@angular/router';
import {apiErrorMessage} from '../../core/api';
import {AuthStore} from '../../core/auth';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

@Component({
  selector: 'app-login-page',
  imports: [FormsModule],
  templateUrl: './login.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LoginPage {
  private readonly auth = inject(AuthStore);
  private readonly router = inject(Router);

  protected readonly email = signal('');
  protected readonly password = signal('');
  protected readonly submitted = signal(false);
  protected readonly busy = signal(false);
  protected readonly serverError = signal('');

  protected readonly errors = computed(() => ({
    email: EMAIL.test(this.email().trim()) ? '' : 'Email không hợp lệ',
    password: this.password() ? '' : 'Vui lòng nhập mật khẩu'
  }));

  protected submit(): void {
    this.submitted.set(true);
    this.serverError.set('');
    const e = this.errors();
    if (e.email || e.password || this.busy()) return;

    this.busy.set(true);
    this.auth.login(this.email().trim(), this.password()).subscribe({
      next: () => void this.router.navigateByUrl('/articles'),
      error: err => {
        this.busy.set(false);
        this.serverError.set(apiErrorMessage(err));
      }
    });
  }
}
