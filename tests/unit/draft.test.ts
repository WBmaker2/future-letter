// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DRAFT_KEY, MAX_BODY } from '../../src/domain/constants';
import type { Draft } from '../../src/domain/types';
import {
  clearDraft,
  createDraftAutosaver,
  loadDraft,
  saveDraft,
  validateDraft,
} from '../../src/storage/draft';

function draft(overrides: Partial<Draft> = {}): Draft {
  return {
    recipient: '1년 뒤의 나',
    title: '졸업하는 나에게',
    body: '본문',
    theme: 'classic',
    updatedAt: 1_700_000_000_000,
    ...overrides,
  };
}

beforeEach(() => {
  localStorage.clear();
  vi.useRealTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('draft storage', () => {
  it('저장한 초안을 그대로 불러온다', () => {
    const value = draft();
    expect(saveDraft(value)).toBe(true);
    expect(loadDraft()).toEqual(value);
  });

  it('초안을 지우면 null이 된다', () => {
    saveDraft(draft());
    clearDraft();
    expect(loadDraft()).toBeNull();
  });

  it('손상된 JSON은 null로 처리한다', () => {
    localStorage.setItem(DRAFT_KEY, '{broken');
    expect(loadDraft()).toBeNull();
  });

  it('필드가 잘못된 초안은 거부한다', () => {
    expect(validateDraft(null)).toBeNull();
    expect(validateDraft({ ...draft(), theme: 'neon' })).toBeNull();
    expect(validateDraft({ ...draft(), body: '가'.repeat(MAX_BODY + 1) })).toBeNull();
    expect(validateDraft({ ...draft(), updatedAt: 'yesterday' })).toBeNull();
  });

  it('저장소 예외가 나도 앱을 깨뜨리지 않는다', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => undefined,
      clear: () => undefined,
    });
    expect(saveDraft(draft())).toBe(false);
  });
});

describe('draft autosaver', () => {
  it('1초 디바운스 후 마지막 값만 저장한다', () => {
    vi.useFakeTimers();
    const onStatus = vi.fn();
    const saver = createDraftAutosaver(onStatus);

    saver.schedule(draft({ body: '첫 번째' }));
    vi.advanceTimersByTime(600);
    saver.schedule(draft({ body: '두 번째' }));
    vi.advanceTimersByTime(999);
    expect(loadDraft()).toBeNull();

    vi.advanceTimersByTime(1);
    expect(loadDraft()?.body).toBe('두 번째');
    expect(onStatus).toHaveBeenCalledTimes(1);
    expect(onStatus).toHaveBeenCalledWith('saved');
  });

  it('flush는 대기 중인 값을 즉시 저장한다', () => {
    vi.useFakeTimers();
    const onStatus = vi.fn();
    const saver = createDraftAutosaver(onStatus);
    saver.schedule(draft({ body: '즉시 저장' }));
    saver.flush();
    expect(loadDraft()?.body).toBe('즉시 저장');
    expect(onStatus).toHaveBeenCalledWith('saved');
  });

  it('cancel은 대기 중인 저장을 버린다', () => {
    vi.useFakeTimers();
    const onStatus = vi.fn();
    const saver = createDraftAutosaver(onStatus);
    saver.schedule(draft({ body: '버려질 값' }));
    saver.cancel();
    vi.advanceTimersByTime(2000);
    expect(loadDraft()).toBeNull();
    expect(onStatus).not.toHaveBeenCalled();
  });

  it('저장 실패를 error 상태로 알린다', () => {
    vi.useFakeTimers();
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => undefined,
      clear: () => undefined,
    });
    const onStatus = vi.fn();
    const saver = createDraftAutosaver(onStatus);
    saver.schedule(draft());
    vi.advanceTimersByTime(1000);
    expect(onStatus).toHaveBeenCalledWith('error');
  });
});
