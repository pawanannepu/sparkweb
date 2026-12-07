// Drop in your own footage or stills. Any slot left null renders the
// built-in animated artwork for that slot, so the site never shows a gap.
// Use URLs you have the rights to (self-hosted MP4/WebM, or image files).
export interface MediaSlot {
  video?: string;
  image?: string;
}

export const MEDIA: Record<string, MediaSlot | null> = {
  hero: null,
  teaser: null,
  "project-1": null,
  "project-2": null,
  "project-3": null,
  studio: null,
  "collage-1": null,
  "collage-2": null,
  reel: null,
  "news-1": null,
  "news-2": null,
  footer: null,
};
