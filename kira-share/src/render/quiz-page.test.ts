import { describe, expect, it } from 'vitest';
import { quizPage, ROUND_SIZE } from './quiz-page';

function mount() {
  const root = quizPage().content as HTMLElement;
  document.body.append(root);
  return root;
}

const options = (root: HTMLElement) => [...root.querySelectorAll<HTMLButtonElement>('.quiz-option')];
describe('quizPage', () => {
  it('locks the options after a pick, marks the right one, and moves focus to "next"', () => {
    const root = mount();
    try {
      expect(root.textContent).toContain(`Câu 1/${ROUND_SIZE}`);
      options(root)[1]!.click();
      expect(options(root).every((o) => o.disabled)).toBe(true);
      expect(root.querySelectorAll('.quiz-option.right')).toHaveLength(1);
      expect(root.querySelector('.quiz-feedback')?.textContent).toMatch(/Chính xác|Chưa đúng/);
      expect(document.activeElement?.hasAttribute('data-next')).toBe(true);

      (document.activeElement as HTMLButtonElement).click();
      expect(root.textContent).toContain(`Câu 2/${ROUND_SIZE}`);
      expect(document.activeElement).toBe(options(root)[0]);
      expect(root.querySelector('.quiz-feedback')?.textContent).toBe('');
    } finally {
      root.remove();
    }
  });

  it('counts the score and offers a new round at the end', () => {
    const root = mount();
    try {
      let expected = 0;
      for (let i = 0; i < ROUND_SIZE; i++) {
        options(root)[0]!.click();
        if (options(root)[0]!.classList.contains('right')) expected++;
        root.querySelector<HTMLButtonElement>('[data-next]')!.click();
      }
      expect(root.textContent).toContain(`Bạn đúng ${expected}/${ROUND_SIZE} câu`);
      expect(root.querySelector('.quiz-feedback')?.textContent).toBe(`Hết lượt: bạn đúng ${expected}/${ROUND_SIZE} câu.`);
      expect(document.activeElement?.hasAttribute('data-again')).toBe(true);

      (document.activeElement as HTMLButtonElement).click();
      expect(root.textContent).toContain(`Câu 1/${ROUND_SIZE} · Đúng 0`);
    } finally {
      root.remove();
    }
  });
});
