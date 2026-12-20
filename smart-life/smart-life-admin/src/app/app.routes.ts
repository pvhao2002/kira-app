import {Routes} from '@angular/router';
import {authGuard, guestGuard} from './core/auth';
import {Shell} from './shared/shell';

const T = ' · Smart Life';

export const routes: Routes = [
  {path: 'login', title: 'Đăng nhập' + T, canActivate: [guestGuard], loadComponent: () => import('./pages/login/login.page').then(m => m.LoginPage)},
  {
    path: '', component: Shell, canActivate: [authGuard], children: [
      {path: '', pathMatch: 'full', redirectTo: 'articles'},
      {path: 'articles', title: 'Bài viết' + T, loadComponent: () => import('./pages/articles/articles.page').then(m => m.ArticlesPage)},
      {path: 'articles/new', title: 'Bài viết mới' + T, loadComponent: () => import('./pages/articles/article-editor.page').then(m => m.ArticleEditorPage)},
      {path: 'articles/:id', title: 'Sửa bài viết' + T, loadComponent: () => import('./pages/articles/article-editor.page').then(m => m.ArticleEditorPage)},
      {path: 'categories', title: 'Danh mục' + T, loadComponent: () => import('./pages/categories/categories.page').then(m => m.CategoriesPage)},
      {path: 'collections', title: 'Bộ sưu tập' + T, loadComponent: () => import('./pages/collections/collections.page').then(m => m.CollectionsPage)},
      {path: 'products', title: 'Sản phẩm' + T, loadComponent: () => import('./pages/catalog/products.page').then(m => m.ProductsPage)},
      {path: 'products/new', title: 'Sản phẩm mới' + T, loadComponent: () => import('./pages/catalog/product.page').then(m => m.ProductPage)},
      {path: 'products/:id', title: 'Sửa sản phẩm' + T, loadComponent: () => import('./pages/catalog/product.page').then(m => m.ProductPage)},
      {path: 'campaigns', title: 'Chiến dịch' + T, loadComponent: () => import('./pages/campaigns/campaigns.page').then(m => m.CampaignsPage)},
      {path: 'imports', title: 'Nhập CSV' + T, loadComponent: () => import('./pages/imports/imports.page').then(m => m.ImportsPage)},
      {path: 'media', title: 'Media' + T, loadComponent: () => import('./pages/media/media.page').then(m => m.MediaPage)},
      {path: 'synonyms', title: 'Synonym' + T, loadComponent: () => import('./pages/synonyms/synonyms.page').then(m => m.SynonymsPage)}
    ]
  },
  {path: '**', redirectTo: ''}
];
