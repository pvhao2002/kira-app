import {act, fireEvent, render, screen} from '@testing-library/react';
import type {Suggestion} from '@/lib/search';
import {SearchBox} from './SearchBox';

const s = (text: string, path: string | null = '/san-pham/x'): Suggestion => ({kind: path ? 'PRODUCT' : 'QUERY', text, path});

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>(r => { resolve = r; });
  return {promise, resolve};
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function type(input: HTMLElement, value: string) {
  input.focus(); // a real user types into a focused box
  fireEvent.change(input, {target: {value}});
  await act(async () => { vi.advanceTimersByTime(250); });
}

describe('SearchBox', () => {
  it('enterSubmitsImmediately', async () => {
    const onSubmit = vi.fn((e: Event) => e.preventDefault());
    const suggest = vi.fn(() => new Promise<Suggestion[]>(() => {}));
    render(<SearchBox suggest={suggest}/>);
    const form = screen.getByRole('search');
    form.addEventListener('submit', onSubmit);
    const input = screen.getByRole('combobox');
    fireEvent.change(input, {target: {value: 'g304'}});
    expect(fireEvent.keyDown(input, {key: 'Enter'})).toBe(true); // Enter is left to the form
    fireEvent.submit(form);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(suggest).not.toHaveBeenCalled(); // no waiting on the debounce
  });

  it('escClosesSuggestions', async () => {
    render(<SearchBox suggest={async () => [s('Quạt để bàn mini')]}/>);
    const input = screen.getByRole('combobox');
    await type(input, 'quat');
    expect(screen.getByRole('listbox')).toBeTruthy();
    expect(input.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(input, {key: 'Escape'});
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(input.getAttribute('aria-expanded')).toBe('false');
  });

  it('arrowKeysMoveSelection', async () => {
    render(<SearchBox suggest={async () => [s('Quạt A', '/a'), s('Quạt B', '/b')]}/>);
    const input = screen.getByRole('combobox');
    await type(input, 'quat');
    fireEvent.keyDown(input, {key: 'ArrowDown'});
    expect(screen.getAllByRole('option')[0].getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(input, {key: 'ArrowDown'});
    expect(screen.getAllByRole('option')[1].getAttribute('aria-selected')).toBe('true');
    expect(input.getAttribute('aria-activedescendant')).toBe(screen.getAllByRole('option')[1].id);
    fireEvent.keyDown(input, {key: 'ArrowUp'});
    expect(screen.getAllByRole('option')[0].getAttribute('aria-selected')).toBe('true');
  });

  it('staleResponseIgnoredAfterNewKeystroke', async () => {
    const first = deferred<Suggestion[]>();
    const second = deferred<Suggestion[]>();
    const calls = [first, second];
    render(<SearchBox suggest={() => calls.shift()!.promise}/>);
    const input = screen.getByRole('combobox');
    await type(input, 'qu');
    await type(input, 'quat');
    await act(async () => { second.resolve([s('Mới')]); });
    await act(async () => { first.resolve([s('Cũ')]); });
    expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['Mới']);
  });

  it('queryRenderedAsText', async () => {
    const evil = '<img src=x onerror=alert(1)>';
    const {container} = render(<SearchBox suggest={async () => [s(evil)]} defaultValue={evil}/>);
    await type(screen.getByRole('combobox'), evil + ' x'); // same value would fire no change
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByRole('option').textContent).toBe(evil);
  });
  it('doesNotSuggestBeforeTypingOrAfterBlur', async () => {
    const pending = deferred<Suggestion[]>();
    const suggest = vi.fn(() => pending.promise);
    render(<SearchBox suggest={suggest} defaultValue="quạt"/>);
    await act(async () => { vi.advanceTimersByTime(250); });
    expect(suggest).not.toHaveBeenCalled(); // the results page must not open a list on load
    const input = screen.getByRole('combobox');
    input.focus();
    await type(input, 'quạt m');
    fireEvent.blur(input);
    input.blur();
    await act(async () => { vi.advanceTimersByTime(200); pending.resolve([s('Quạt mini')]); });
    expect(screen.queryByRole('listbox')).toBeNull();
  });
});
