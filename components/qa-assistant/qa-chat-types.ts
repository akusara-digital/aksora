export interface QaChatThread {
  id: number;
  title: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface QaChatMessage {
  id: number;
  role: "user" | "assistant";
  content: string;
  images?: string[];
  model?: string;
  durationMs?: number;
  createdAt?: string;
}

export const QA_QUICK_PROMPTS = [
  {
    title: "Find Edge Cases",
    prompt: "Give me practical techniques and a checklist to uncover tricky edge cases on a form upload and payment flow.",
  },
  {
    title: "Review Bug Report",
    prompt: "What makes a developer-friendly bug report? Give me a concise template and common mistakes QA should avoid.",
  },
  {
    title: "Regression Strategy",
    prompt: "How do I build a lean, high-impact regression test suite before a weekly release when time is tight?",
  },
  {
    title: "API Testing Tips",
    prompt: "List the top API negative test cases every QA engineer should check for REST endpoints.",
  },
] as const;
