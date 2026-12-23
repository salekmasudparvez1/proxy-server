export type AppSection = 'browser' | 'history' | 'deploy';

export type ViewportMode = 'page' | 'reader' | 'source';

export interface HistoryEntry {
  id: string;
  url: string;
  title: string;
  visitedAt: number;
  status: number;
  latencyMs: number;
  bytes: number;
  contentType: string;
}

export interface BookmarkEntry {
  url: string;
  title: string;
  addedAt: number;
}

export interface LoadedPage {
  requestedUrl: string;
  finalUrl: string;
  title: string;
  status: number;
  latencyMs: number;
  bytes: number;
  contentType: string;
  kind: 'html' | 'image' | 'text';
  html?: string;
  text?: string;
  imageObjectUrl?: string;
}

export interface ProxyErrorState {
  url: string;
  status?: number;
  message: string;
}

export interface ReaderBlock {
  type: 'heading' | 'paragraph' | 'quote' | 'list';
  level?: number;
  text?: string;
  items?: string[];
}

export interface ReaderLink {
  text: string;
  url: string;
}

export interface ReaderDocument {
  title: string;
  byline?: string;
  hostname: string;
  blocks: ReaderBlock[];
  links: ReaderLink[];
}
