import { describe, expect, it } from 'vitest';
import { fitDimensions, isAudioRecordingAvailable, pickAudioMime } from '../../src/ui/media';
import { getPromptPack, PROMPT_PACKS } from '../../src/data/prompts';

describe('media helpers', () => {
  it('사진 비율을 유지하며 최대 변에 맞춘다', () => {
    expect(fitDimensions(2560, 1440, 1280)).toEqual({ width: 1280, height: 720 });
    expect(fitDimensions(800, 600, 1280)).toEqual({ width: 800, height: 600 });
    expect(fitDimensions(600, 2400, 1280)).toEqual({ width: 320, height: 1280 });
  });

  it('MediaRecorder가 없는 환경에서는 음성 녹음을 지원하지 않는다', () => {
    expect(pickAudioMime()).toBeNull();
    expect(isAudioRecordingAvailable()).toBe(false);
  });
});

describe('prompt packs', () => {
  it('네 가지 질문 묶음을 제공하고 각각 4개 질문이 있다', () => {
    expect(PROMPT_PACKS).toHaveLength(4);
    for (const pack of PROMPT_PACKS) {
      expect(pack.prompts).toHaveLength(4);
      expect(getPromptPack(pack.id)).toBe(pack);
    }
    expect(getPromptPack('missing')).toBe(PROMPT_PACKS[0]);
    expect(getPromptPack('graduation').name).toContain('졸업');
  });
});
