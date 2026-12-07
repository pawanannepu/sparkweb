// Every word, product and colour lives here so a remix can rebrand in one place.
export const BRAND = {
  name: "Corvessa",
  house: "Corvessa Spirits",
  experience: ["The", "Mezzanotte", "Experience"],
  tagline: "Sin softly. Sip slowly.",
  founded: "Milano · MCMXXIV",
};

export interface Flavor {
  id: string;
  name: string;
  short: string;
  notes: string[];
  abv: string;
  liquid: string;
  glow: string;
  serve: string;
}

export const FLAVORS: readonly Flavor[] = [
  {
    id: "negroni",
    name: "Negroni della Notte",
    short: "Bitter orange · Juniper · Smoke",
    notes: ["Blood orange peel", "Juniper", "Charred rosemary"],
    abv: "24%",
    liquid: "#c82924",
    glow: "#592223",
    serve: "Pour over one large cube. Twist an orange peel. Say nothing.",
  },
  {
    id: "espresso",
    name: "Espresso Ombra",
    short: "Dark roast · Cacao · Vanilla",
    notes: ["Ristretto", "Bitter cacao", "Madagascan vanilla"],
    abv: "18%",
    liquid: "#4a2a1c",
    glow: "#2a1812",
    serve: "Shake hard over ice. Strain into a chilled coupe. Three beans.",
  },
  {
    id: "amaro",
    name: "Amaro di Luna",
    short: "Alpine herbs · Honey · Citrus",
    notes: ["Gentian root", "Chestnut honey", "Amalfi lemon"],
    abv: "21%",
    liquid: "#b8862b",
    glow: "#4a3510",
    serve: "Neat, slightly chilled, after the last guest leaves.",
  },
];

export interface Product {
  id: string;
  name: string;
  volume: string;
  price: number;
  flavor: Flavor["id"];
  badge?: string;
}

export const PRODUCTS: readonly Product[] = [
  {
    id: "p-negroni",
    name: "Negroni della Notte",
    volume: "700ml",
    price: 42,
    flavor: "negroni",
    badge: "NEW!",
  },
  { id: "p-espresso", name: "Espresso Ombra", volume: "700ml", price: 39, flavor: "espresso" },
  {
    id: "p-amaro",
    name: "Amaro di Luna",
    volume: "500ml",
    price: 36,
    flavor: "amaro",
    badge: "RARE",
  },
];

export const STORY = [
  {
    id: "city",
    caption: "Milano, 1924. The city sleeps. The Corvessa family does not.",
  },
  {
    id: "bar",
    caption: "Behind a door with no sign, Nonna Ilaria mixes what the priests warned about.",
    bubble: "One more. Then confession.",
  },
  {
    id: "glass",
    caption: "Every recipe written in red ink. Every bottle sealed before the bells.",
  },
  {
    id: "sfx",
    caption: "A century later, the door is open again.",
    sfx: "KLAK!",
  },
];

export const NAV = [
  { label: "The Story", href: "#story" },
  { label: "Flavours", href: "#flavours" },
  { label: "The Pour", href: "#pour" },
  { label: "Collection", href: "#collection" },
  { label: "Find Us", href: "#footer" },
];
