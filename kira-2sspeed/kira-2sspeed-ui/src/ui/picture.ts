import { h } from './dom';
import { openSign } from './settings';

/** Shows a picture first; it leaves the device only when the player sends it. `name`: of the file, without its end. */
export async function openPicture(title: string, canvas: HTMLCanvasElement, name: string, toast: (text: string) => void, closed?: () => void): Promise<void> {
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.9));
  if (!blob) {
    toast('Trình duyệt này không tạo được ảnh.');
    return closed?.();
  }
  const file = new File([blob], `${name}.jpg`, { type: blob.type });
  const save = (): void => {
    const url = URL.createObjectURL(file);
    h('a', { href: url, download: file.name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  const send = async (): Promise<void> => {
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      if ((e as DOMException).name !== 'AbortError') save();
    }
  };
  const can = navigator.canShare?.({ files: [file] }) === true;
  openSign(title, (close) => [
    canvas,
    h('div', { class: 'row' },
      h('button', { type: 'button', class: 'btn', onclick: close }, 'Đóng'),
      can ? h('button', { type: 'button', class: 'btn', onclick: save }, 'Lưu ảnh') : null,
      h('button', { type: 'button', class: 'btn go', onclick: can ? () => void send() : save }, can ? 'Gửi ảnh' : 'Lưu ảnh')),
  ], closed);
}
