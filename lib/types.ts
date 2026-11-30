export type ShapeName = "triangle" | "diamond" | "circle" | "square";

export type Phase = "lobby" | "question" | "reveal" | "leaderboard" | "podium";

export type ChoiceStyle = {
  index: number;
  text: string;
  color: string;
  ink: string;
  shape: ShapeName;
  label: string;
};

export type QuestionInput = {
  text: string;
  choices: string[];
  correctIndex: number;
  timeLimitSeconds: number;
};

export type QuizInput = {
  title: string;
  course: string;
  description: string;
  questions: QuestionInput[];
};

export type Question = QuestionInput & { id: string };

export type Quiz = {
  id: string;
  title: string;
  course: string;
  description: string;
  questions: Question[];
  createdAt: number;
  updatedAt: number;
};

export type QuizSummary = {
  id: string;
  title: string;
  course: string;
  description: string;
  questionCount: number;
  updatedAt: number;
};

export type PlayerChip = {
  nickname: string;
  connected: boolean;
};

export type Standing = {
  rank: number;
  nickname: string;
  score: number;
};

export type QuestionView = {
  index: number;
  total: number;
  text: string;
  timeLimitSeconds: number;
  startedAt: number;
  serverNow: number;
  choices: ChoiceStyle[];
};

export type HostState = {
  role: "host";
  pin: string;
  phase: Phase;
  quizTitle: string;
  course: string;
  description: string;
  questionIndex: number;
  questionCount: number;
  players: PlayerChip[];
  answeredCount: number;
  unanswered: string[];
  serverNow: number;
  question: QuestionView | null;
  correctIndex: number | null;
  counts: number[] | null;
  leaderboard: Standing[];
};

export type PlayerReveal = {
  correct: boolean;
  answered: boolean;
  points: number;
  correctIndex: number;
  yourChoice: number | null;
  choices: ChoiceStyle[];
  text: string;
};

export type PlayerState = {
  role: "player";
  pin: string;
  playerId: string;
  nickname: string;
  phase: Phase;
  score: number;
  rank: number;
  playerCount: number;
  questionIndex: number;
  questionCount: number;
  serverNow: number;
  question: QuestionView | null;
  lockedChoice: number | null;
  reveal: PlayerReveal | null;
  leaderboard: Standing[];
};

export type GameState = HostState | PlayerState;
