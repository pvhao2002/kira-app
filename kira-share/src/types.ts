export type CategoryId = 'nau-an' | 'tieng-anh' | 'meo-vat' | 'java';

export type Level = 'de' | 'vua' | 'kho';

interface PostBase {
  /** URL-safe, unique across all categories. */
  id: string;
  title: string;
  summary: string;
  tags: string[];
}

export interface Recipe extends PostBase {
  category: 'nau-an';
  minutes: number;
  servings: number;
  level: Level;
  ingredients: string[];
  steps: string[];
  tips?: string[];
}

export interface EnglishExample {
  en: string;
  vi: string;
}

export interface EnglishItem extends PostBase {
  category: 'tieng-anh';
  kind: 'idiom' | 'phrase';
  /** The English idiom or phrase itself; `title` is its Vietnamese gloss. */
  phrase: string;
  meaning: string;
  usage: string;
  examples: EnglishExample[];
}

export interface Tip extends PostBase {
  category: 'meo-vat';
  topic: 'cong-nghe' | 'doi-song' | 'lap-trinh';
  steps: string[];
  note?: string;
}

export interface JavaSample {
  input: string;
  output: string;
}

export interface JavaProblem extends PostBase {
  category: 'java';
  level: Level;
  problem: string;
  samples: JavaSample[];
  hint: string;
  approach: string;
  code: string;
  complexity: string;
}

export type Post = Recipe | EnglishItem | Tip | JavaProblem;

export interface Category {
  id: CategoryId;
  name: string;
  tagline: string;
  icon: string;
}
