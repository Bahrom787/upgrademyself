import { beforeEach, describe, expect, it } from 'vitest';
import { useUi } from '../src/data/ui-store';

const push = (title: string, background = false): void =>
  useUi.getState().pushToast({ kind: 'reward', title, background });
const shown = (): string[] => useUi.getState().toasts.map((toast) => toast.title);
const dismiss = (title: string): void => {
  const toast = useUi.getState().toasts.find((item) => item.title === title);
  useUi.getState().dismissToast(toast!.id);
};

describe('toasts', () => {
  beforeEach(() => useUi.setState({ toasts: [], waitingToasts: [], quiet: false }));

  it('keeps the result of an action when its achievements do not fit', () => {
    for (const title of ['quest', 'skill', 'stage']) push(title);
    push('achievement 1', true);
    push('achievement 2', true);
    expect(shown()).toEqual(['quest', 'skill', 'stage', 'achievement 1']);
    dismiss('skill');
    expect(shown()).toEqual(['quest', 'stage', 'achievement 1', 'achievement 2']);
  });

  it('gives the place of an achievement to a result that comes later, and shows it afterwards', () => {
    push('achievement 1', true);
    push('achievement 2', true);
    for (const title of ['quest', 'skill', 'stage']) push(title);
    expect(shown()).toEqual(['achievement 1', 'quest', 'skill', 'stage']);
    dismiss('quest');
    expect(shown()).toEqual(['achievement 1', 'skill', 'stage', 'achievement 2']);
  });

  it('drops the oldest result when results alone do not fit', () => {
    for (const title of ['1', '2', '3', '4', '5']) push(title);
    expect(shown()).toEqual(['2', '3', '4', '5']);
  });

  it('shows only problems during a focus session, and waiting toasts after it', () => {
    for (const title of ['1', '2', '3', '4']) push(title);
    push('achievement', true);
    useUi.getState().setQuiet(true);
    push('quiet');
    dismiss('1');
    expect(shown()).toEqual(['2', '3', '4']);
    useUi.getState().setQuiet(false);
    expect(shown()).toEqual(['2', '3', '4', 'achievement']);
  });
});
