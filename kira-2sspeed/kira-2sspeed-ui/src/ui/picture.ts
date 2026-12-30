import { h } from './dom';
import { openSign } from './settings';

/** Ways to get a file off the page: into an app of the player's choice, where the browser can do that, or onto the device. */
export function hand(file: File): { can: boolean; save(): void; send(): Promise<void> } {
  const save = (): void => {
    const url = URL.createObjectURL(file);
    h('a', { href: url, download: file.name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  return {
    can: navigator.canShare?.({ files: [file] }) === true,
    save,
    async send() {
      try {
        await navigator.share({ files: [file] });
      } catch (e) {
        if ((e as DOMException).name !== 'AbortError') save();
      }
    },
  };
}

/** Shows a picture first; it leaves the device only when the player sends it. `name`: of the file, without its end. */
export async function openPicture(title: string, canvas: HTMLCanvasElement, name: string, toast: (text: string) => void, closed?: () => void): Promise<void> {
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.9));
  if (!blob) {
    toast('Trình duyệt này không tạo được ảnh.');
    return closed?.();
  }
  const { can, save, send } = hand(new File([blob], `${name}.jpg`, { type: blob.type }));
  openSign(title, (close) => [
    canvas,
    h('div', { class: 'row' },
      h('button', { type: 'button', class: 'btn', onclick: close }, 'Đóng'),
      can ? h('button', { type: 'button', class: 'btn', onclick: save }, 'Lưu ảnh') : null,
      h('button', { type: 'button', class: 'btn go', onclick: can ? () => void send() : save }, can ? 'Gửi ảnh' : 'Lưu ảnh')),
  ], closed);
}
