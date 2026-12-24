/** The headings the magnifier lists under each section. How they are found is the app's business. */
export interface OutlineEntry { /** printed page label */ p: string; /** the document's words, in lower case where they are set as small capitals */ t: string; l: 1 | 2 }
export type BookOutline = Record<string, OutlineEntry[]>;
