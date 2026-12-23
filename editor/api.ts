import type { Draft, StorySummary } from '../server/stories.ts';
import type { Images, StoryData } from '../server/story.ts';

export type ApiError = Error & { status?: number };

export const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

const request = async <T>(method: string, path: string, body?: unknown, type = 'application/json'): Promise<T> => {
  const response = await fetch(`/api${path}`, {
    method,
    ...(body !== undefined && { headers: { 'content-type': type }, body: typeof body === 'string' ? body : JSON.stringify(body) }),
  });
  if (!response.ok) throw Object.assign(new Error(await response.text()), { status: response.status }) satisfies ApiError;
  return response.json();
};

export const api = {
  stories: () => request<StorySummary[]>('GET', '/stories'),
  story: (id: number) => request<Draft>('GET', `/stories/${id}`),
  create: (name: string, story: StoryData) => request<{ id: number }>('POST', '/stories', { name, story }),
  importFile: (text: string) => request<{ id: number }>('POST', '/stories/import', text, 'text/plain'),
  exportUrl: (id: number) => `/api/stories/${id}/export`,
  save: (id: number, revision: number, name: string, story: StoryData) =>
    request<{ revision: number }>('PUT', `/stories/${id}`, { revision, name, story }),
  remove: (id: number) => request<unknown>('DELETE', `/stories/${id}`),
  goLive: (id: number, revision: number) => request<unknown>('POST', `/stories/${id}/live`, { revision }),
  images: () => request<Images>('GET', '/images'),
  addImages: (images: Images) => request<unknown>('POST', '/images', images),
};
