import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  Boundary, Button, Confidence, Field, RadioList, SafetyLine, ScoreBadge, Switch, ToastHost, hideToast, showToast,
} from './index.tsx'; // prettier-ignore
import { type SheetPosition } from '../contracts.ts';
import { Sheet, settle } from './sheet.tsx';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  act(hideToast);
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('sheet', () => {
  const heights = { low: 58, half: 346, full: 640 };
  it('stops at the nearest height', () => {
    expect(settle(100, 0, heights)).toBe('low');
    expect(settle(300, 0, heights)).toBe('half');
    expect(settle(600, 0, heights)).toBe('full');
  });
  it('goes to the next one with a fast release, and no further', () => {
    expect(settle(100, 1, heights)).toBe('half');
    expect(settle(400, 1, heights)).toBe('full');
    expect(settle(400, -1, heights)).toBe('half');
    expect(settle(20, -1, heights)).toBe('low');
  });
});

describe('sheet with the keyboard', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
  });
  afterEach(() => void vi.unstubAllGlobals());
  it('keeps the focus when its button disappears, so that Escape still closes it', () => {
    const Host = () => {
      const [position, setPosition] = useState<SheetPosition>('half');
      return (
        <Sheet title="Zona" position={position} onPosition={setPosition}>
          {position}
        </Sheet>
      );
    };
    render(<Host />);
    const expand = screen.getByRole('button', { name: 'Ampliar el detalle' });
    expand.focus();
    fireEvent.click(expand);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Reducir el detalle' }));
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.getByText('half')).toBeTruthy();
  });
});

describe('controls', () => {
  it('a busy or disabled button does nothing', () => {
    const click = vi.fn();
    render(
      <>
        <Button busy onClick={click}>A</Button>
        <Button disabled onClick={click}>B</Button>
      </>,
    ); // prettier-ignore
    for (const b of screen.getAllByRole('button')) fireEvent.click(b);
    expect(click).not.toHaveBeenCalled();
  });
  it('a switch and a list of options say their state', () => {
    const change = vi.fn();
    render(
      <>
        <Switch label="Viento" checked={false} onChange={change} />
        <RadioList label="Especie" value="a" onChange={change} options={[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]} />
      </>,
    ); // prettier-ignore
    fireEvent.click(screen.getByRole('switch', { name: 'Viento' }));
    expect(change).toHaveBeenLastCalledWith(true);
    fireEvent.click(screen.getByRole('radio', { name: 'B' }));
    expect(change).toHaveBeenLastCalledWith('b');
  });
  it('a field ties its error to the box', () => {
    render(<Field label="Longitud" error="Escribe un número." />);
    const box = screen.getByLabelText('Longitud');
    expect(box.getAttribute('aria-invalid')).toBe('true');
    const by = box.getAttribute('aria-describedby') ?? '';
    expect(
      by
        .split(' ')
        .map((id) => document.getElementById(id)?.textContent)
        .join(' '),
    ).toContain('Escribe un número.');
  });
});

describe('status', () => {
  it('never shows a figure where fishing is not recommended', () => {
    const { container } = render(<ScoreBadge score={71} band="medium" blocked />);
    expect(container.textContent).not.toContain('71');
  });
  it('rounds the figure when confidence is low', () => {
    const { container } = render(<ScoreBadge score={77} band="low" blocked={false} />);
    expect(container.textContent).toContain('≈75');
  });
  it('says the confidence in words, not only with bars', () => {
    const { container } = render(<Confidence band="medium" />);
    expect(container.textContent).toMatch(/media/i);
  });
  it('tells the levels of safety apart without colour', () => {
    const marks = (['ok', 'caution', 'danger', 'unknown'] as const).map((level) => {
      const { container } = render(<SafetyLine level={level}>x</SafetyLine>);
      return container.querySelector('svg')?.innerHTML;
    });
    expect(new Set(marks).size).toBe(4);
  });
});

describe('toast', () => {
  it('stays longer with an action, and undoes once', () => {
    const undo = vi.fn();
    render(<ToastHost />);
    act(() => showToast({ message: 'Borrado', action: { label: 'Deshacer', run: undo } }));
    act(() => vi.advanceTimersByTime(6000));
    fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }));
    expect(undo).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Borrado')).toBeNull();
  });
  it('leaves on its own', () => {
    render(<ToastHost />);
    act(() => showToast({ message: 'Guardado' }));
    act(() => vi.advanceTimersByTime(5100));
    expect(screen.queryByText('Guardado')).toBeNull();
  });
});

describe('Boundary', () => {
  it('replaces only the part that fails and can try again', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let fail = true;
    const Part = () => {
      if (fail) throw new Error('test');
      return <p>Bien</p>;
    };
    render(<Boundary fallback={(retry) => <button onClick={retry}>Reintentar</button>}><Part /></Boundary>); // prettier-ignore
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(screen.getByText('Bien')).toBeTruthy();
  });
});
