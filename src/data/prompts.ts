export interface WritingPrompt {
  id: string;
  text: string;
}

export interface PromptPack {
  id: string;
  name: string;
  prompts: readonly WritingPrompt[];
}

export const PROMPT_PACKS: readonly PromptPack[] = [
  {
    id: 'basic',
    name: '기본 · 지금의 마음',
    prompts: [
      { id: 'worry', text: '지금 가장 고민하는 건?' },
      { id: 'future', text: '1년 뒤 나는 뭐 하고 있을까?' },
      { id: 'message', text: '미래의 나에게 꼭 말해주고 싶은 것' },
      { id: 'memory', text: '오늘 기억하고 싶은 장면' },
    ],
  },
  {
    id: 'graduation',
    name: '졸업 · 새로운 출발',
    prompts: [
      { id: 'grad-expect', text: '졸업하는 날 가장 기대되는 건?' },
      { id: 'grad-future', text: '3년 뒤 나는 어떤 어른이 되어 있을까?' },
      { id: 'grad-thanks', text: '지금의 나에게 고맙다고 말하고 싶은 것' },
      { id: 'grad-memory', text: '졸업식 날 꼭 기억하고 싶은 장면' },
    ],
  },
  {
    id: 'selfcare',
    name: '마음 돌보기',
    prompts: [
      { id: 'care-joy', text: '요즘 나를 웃게 만드는 작은 것' },
      { id: 'care-comfort', text: '힘들 때 나에게 해 주고 싶은 말' },
      { id: 'care-habit', text: '미래의 나에게 부탁하고 싶은 습관' },
      { id: 'care-praise', text: '오늘의 나를 칭찬할 일' },
    ],
  },
  {
    id: 'dream',
    name: '꿈 · 진로',
    prompts: [
      { id: 'dream-work', text: '10년 뒤 나는 어떤 일을 하고 있을까?' },
      { id: 'dream-place', text: '그때 꼭 가 보고 싶은 곳' },
      { id: 'dream-give', text: '내가 세상에 남기고 싶은 것' },
      { id: 'dream-cheer', text: '미래의 나에게 응원 한마디' },
    ],
  },
];

export const WRITING_PROMPTS: readonly WritingPrompt[] = PROMPT_PACKS[0]!.prompts;

export function getPromptPack(id: string): PromptPack {
  return PROMPT_PACKS.find((pack) => pack.id === id) ?? PROMPT_PACKS[0]!;
}
