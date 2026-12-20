import {ChangeDetectionStrategy, Component, inject, signal} from '@angular/core';
import {Router, RouterLink, RouterLinkActive, RouterOutlet} from '@angular/router';
import {AuthStore} from '../core/auth';

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './shell.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {'(document:keydown.escape)': 'drawerOpen.set(false)'}
})
export class Shell {
  protected readonly auth = inject(AuthStore);
  private readonly router = inject(Router);
  protected readonly drawerOpen = signal(false);
  protected readonly roleLabel = {EDITOR: 'Biên tập viên', REVIEWER: 'Người duyệt', ADMIN: 'Quản trị viên'};

  protected readonly nav = [
    {path: 'articles', label: 'Bài viết'},
    {path: 'categories', label: 'Danh mục'},
    {path: 'collections', label: 'Bộ sưu tập'},
    {path: 'products', label: 'Sản phẩm'},
    {path: 'campaigns', label: 'Chiến dịch'},
    {path: 'imports', label: 'Nhập CSV'},
    {path: 'media', label: 'Media'},
    {path: 'synonyms', label: 'Synonym'}
  ];

  protected logout(): void {
    this.auth.logout().subscribe({complete: () => this.toLogin(), error: () => this.toLogin()});
  }

  private toLogin(): void {
    void this.router.navigateByUrl('/login');
  }
}
