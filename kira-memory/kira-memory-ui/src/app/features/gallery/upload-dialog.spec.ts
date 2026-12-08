import {TestBed} from '@angular/core/testing';
import {Api} from '../../core/api';
import {UploadDialog} from './upload-dialog';

function open(files: File[]) {
  TestBed.configureTestingModule({providers: [{provide: Api, useValue: {}}]});
  const fixture = TestBed.createComponent(UploadDialog);
  fixture.componentRef.setInput('groups', [{id: 7, name: 'Đà Lạt', pinned: false, count: 0, coverUrl: null}]);
  fixture.componentRef.setInput('files', files);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

const primary = (el: HTMLElement) => el.querySelector<HTMLButtonElement>('footer .btn.primary')!;

describe('UploadDialog', () => {
  beforeEach(() => {
    let n = 0;
    URL.createObjectURL = () => `blob:test-${n++}`;
    URL.revokeObjectURL = () => undefined;
  });

  it('asks for files first, with the album picker already shown', () => {
    const el = open([]);
    expect(primary(el).textContent?.trim()).toBe('Chọn ảnh để bắt đầu');
    expect(primary(el).disabled).toBe(true);
    expect(el.querySelector('select')).not.toBeNull();
  });

  it('counts only the files that can be sent', () => {
    const el = open([new File(['x'], 'a.jpg', {type: 'image/jpeg'}), new File(['x'], 'notes.txt', {type: 'text/plain'})]);
    expect(primary(el).textContent?.trim()).toBe('Tải lên 1 kỷ niệm');
    expect(el.textContent).toContain('Định dạng không hỗ trợ');
  });
});
