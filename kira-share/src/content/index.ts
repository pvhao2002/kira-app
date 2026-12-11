import type { Category, CategoryId, Post } from '../types';
import { english } from './english';
import { javaProblems } from './java';
import { recipes } from './recipes';
import { tips } from './tips';

export const categories: readonly Category[] = [
  { id: 'nau-an', name: 'Nấu ăn', tagline: 'Công thức nhà làm, từng bước rõ ràng', icon: '🍲' },
  { id: 'tieng-anh', name: 'Tiếng Anh', tagline: 'Thành ngữ và câu nói nhanh dùng hằng ngày', icon: '💬' },
  { id: 'meo-vat', name: 'Mẹo vặt', tagline: 'Tip & trick cho máy tính, code và đời sống', icon: '💡' },
  { id: 'java', name: 'Java', tagline: 'Bài toán kèm lời giải chạy được', icon: '☕' },
];

export const posts: readonly Post[] = [...recipes, ...english, ...tips, ...javaProblems];

const byId = new Map(posts.map((p) => [p.id, p]));

export function findPost(id: string): Post | undefined {
  return byId.get(id);
}

export function findCategory(id: CategoryId): Category {
  const category = categories.find((c) => c.id === id);
  if (!category) throw new Error(`Unknown category ${id}`);
  return category;
}

export const LEVEL_LABEL = { de: 'Dễ', vua: 'Vừa', kho: 'Khó' } as const;
export const TOPIC_LABEL = { 'cong-nghe': 'Công nghệ', 'doi-song': 'Đời sống', 'lap-trinh': 'Lập trình' } as const;
export const KIND_LABEL = { idiom: 'Thành ngữ', phrase: 'Câu nói nhanh' } as const;
