import {provideHttpClient} from '@angular/common/http';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {firstValueFrom} from 'rxjs';
import {MediaUploader} from './upload';

describe('MediaUploader', () => {
  it('uploadCallsCompleteAfterPut', async () => {
    TestBed.configureTestingModule({providers: [provideHttpClient(), provideHttpClientTesting()]});
    const http = TestBed.inject(HttpTestingController);
    const file = new File([new Uint8Array([137, 80, 78, 71])], 'den.png', {type: 'image/png'});

    const done = firstValueFrom(TestBed.inject(MediaUploader).upload(file, {alt: 'Đèn bàn', rights: 'Ảnh tự chụp'}));

    const create = http.expectOne('/api/v1/admin/media/uploads');
    expect(create.request.body).toEqual({mimeType: 'image/png', sizeBytes: 4, alt: 'Đèn bàn', rights: 'Ảnh tự chụp', rightsExpireAt: null});
    create.flush({assetId: 9, uploadUrl: 'https://r2.example/b/tmp/x.png?X-Amz-Signature=s', objectKey: 'tmp/x.png'});

    http.expectNone('/api/v1/admin/media/9/complete'); // not before the bytes are stored
    const put = http.expectOne('https://r2.example/b/tmp/x.png?X-Amz-Signature=s');
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toBe(file);
    expect(put.request.withCredentials).toBe(false); // a presigned URL carries its own authorization
    put.flush(null);

    const complete = http.expectOne('/api/v1/admin/media/9/complete');
    expect(complete.request.method).toBe('POST');
    complete.flush({id: 9, status: 'READY'});
    expect((await done).id).toBe(9);
    http.verify();
  });
});
