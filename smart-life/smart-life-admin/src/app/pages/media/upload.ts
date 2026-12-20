import {HttpClient} from '@angular/common/http';
import {inject, Injectable} from '@angular/core';
import {Observable, switchMap} from 'rxjs';
import {ApiClient, MediaAsset, MediaUpload} from '../../core/api';

export interface UploadMeta {alt: string; rights: string; rightsExpireAt?: string | null;}

/** Task 2.5: ask for a presigned URL, PUT the bytes there, then ask the API to verify and process them. */
@Injectable({providedIn: 'root'})
export class MediaUploader {
  private readonly api = inject(ApiClient);
  private readonly http = inject(HttpClient);

  upload(file: File, meta: UploadMeta): Observable<MediaAsset> {
    return this.api.write<MediaUpload>('POST', '/admin/media/uploads', {
      mimeType: file.type, sizeBytes: file.size, alt: meta.alt, rights: meta.rights, rightsExpireAt: meta.rightsExpireAt ?? null
    }).pipe(
      // R2 in production (cross-origin, signed URL, no cookies); the API's own signed path in dev.
      switchMap(u => this.http.put(u.uploadUrl, file, {headers: {'Content-Type': file.type}, withCredentials: false})
        .pipe(switchMap(() => this.api.write<MediaAsset>('POST', `/admin/media/${u.assetId}/complete`, {})))));
  }
}
