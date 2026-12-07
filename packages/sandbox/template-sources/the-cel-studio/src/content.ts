import type { ArtVariant } from "./components/Artwork";

// Every word on the site lives here so a remix can rebrand in one place.
export const STUDIO = {
  name: "THE CEL",
  legal: "THE CEL Animation Studio",
  city: "LISBON, PORTUGAL",
  timeZone: "Europe/Lisbon",
  hours: { open: 10, close: 18, label: "10—6PM" },
  email: "hello@thecel.studio",
  phone: "+351 21 000 0000",
  address: ["THE CEL Animation Studio Lda", "Studio 4", "Rua das Flores 28", "1200-195 Lisboa"],
  year: "MMXXVI",
  lowdown:
    "We are an independent animation studio in the old town. We work across advertising, interactive media, music videos and our own original series, by hand and by pixel.",
  quote: { text: "“Wildly, stubbornly alive.”", by: "A very happy client" },
  reelLength: "1:26",
};

export const NAV = ["Home", "Work", "Originals", "Studio", "Feed", "Podcast", "Contact", "Shop"];

export interface Project {
  id: string;
  title: string;
  art: ArtVariant;
}

export const PROJECTS: readonly Project[] = [
  { id: "project-1", title: "Night Ascent", art: "mountain" },
  { id: "project-2", title: "Here, Before Dawn", art: "cliffs" },
  { id: "project-3", title: "Paper Ronin / Teaser", art: "pop" },
];

export const AWARDS = [
  "Best Animated Short",
  "Young Director Award",
  "Animation Craft Gold",
  "Festival Jury Prize",
  "Music Video of the Year",
  "Best Character Design",
  "Design & Art Direction Pencil",
];

export const PRESS = [
  "The Frame Weekly",
  "Motion Daily",
  "Cel & Ink",
  "Brief Magazine",
  "Late Night Live",
  "Studio Review",
  "Pixel Courier",
  "The Animator's Notebook",
  "Independent Screen",
  "Sound & Picture",
];

export const CLIENTS = [
  "Halcyon",
  "Northwind Motors",
  "Bramble & Co",
  "Kiteline",
  "Orbit Records",
  "Sable Games",
  "Lumen Beauty",
  "Moss Audio",
  "Parade",
  "Tallboy",
  "Fable Foods",
  "Monarch Air",
  "Quill",
  "Copperhead",
];

export interface NewsItem {
  id: string;
  date: string;
  title: string;
  art: ArtVariant;
}

export const NEWS: readonly NewsItem[] = [
  {
    id: "news-1",
    date: "27/02/2026",
    title: "Inside our hand-painted jungle short",
    art: "jungle",
  },
  {
    id: "news-2",
    date: "18/05/2026",
    title: "Hot sauce, cold beers: studio pop up!",
    art: "poster",
  },
];

export const SOCIAL = ["YouTube", "Instagram", "TikTok", "X", "Facebook", "LinkedIn"];
