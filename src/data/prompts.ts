export interface WritingPrompt {
  id: string;
  text: string;
}

export const WRITING_PROMPTS: readonly WritingPrompt[] = [
  { id: 'worry', text: '지금 가장 고민하는 건?' },
  { id: 'future', text: '1년 뒤 나는 뭐 하고 있을까?' },
  { id: 'message', text: '미래의 나에게 꼭 말해주고 싶은 것' },
  { id: 'memory', text: '오늘 기억하고 싶은 장면' },
];
