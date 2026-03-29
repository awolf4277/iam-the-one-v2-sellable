// src/products.ts

export type StoreMode = "main" | "dev" | "sandbox";

export interface Product {
  id: string;
  name: string;
  category: string;
  description: string;
  price: number;     // dollars
  imageUrl: string;  // safe placeholder images
}

const CATEGORIES = [
  "Displays",
  "Input",
  "Audio",
  "Storage",
  "Networking",
  "Wearables",
  "Power",
  "Streaming",
  "Office",
  "Accessories",
  "Gaming",
  "Smart Home",
  "Mobile",
  "Compute",
  "Cooling",
  "Cables",
  "Security",
  "Tools",
  "VR",
  "Lighting",
];

const ADJECTIVES = [
  "Ultra",
  "Precision",
  "Apex",
  "Titan",
  "Shadow",
  "Nova",
  "Prime",
  "Quantum",
  "Iron",
  "Phantom",
  "Vortex",
  "Pulse",
  "Spectra",
  "Forge",
  "Vector",
  "Lumen",
  "Echo",
  "Rogue",
  "Zenith",
  "Core",
];

const NOUNS = [
  "Monitor",
  "Keyboard",
  "Mouse",
  "Headset",
  "SSD",
  "Router",
  "Smartwatch",
  "Power Bank",
  "Webcam",
  "Dock",
  "Controller",
  "Speaker",
  "Tablet Stand",
  "Laptop Cooler",
  "USB Hub",
  "Microphone",
  "Cable Kit",
  "Security Cam",
  "VR Kit",
  "Desk Lamp",
];

const SUFFIXES = [
  "MK I",
  "MK II",
  "MK III",
  "Pro",
  "Max",
  "Lite",
  "SE",
  "XR",
  "Edge",
  "Plus",
];

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n));
}

function money(n: number) {
  return Math.round(n * 100) / 100;
}

// Deterministic "pseudo-random" number in [0,1)
function prand(i: number) {
  // simple deterministic hash -> float
  const x = Math.sin(i * 999.123 + 0.31415) * 10000;
  return x - Math.floor(x);
}

function buildName(i: number) {
  const adj = ADJECTIVES[i % ADJECTIVES.length];
  const noun = NOUNS[i % NOUNS.length];
  const suf = SUFFIXES[i % SUFFIXES.length];

  // Make it feel less repetitive with a small rotation
  const variant =
    i % 7 === 0 ? "Series" :
    i % 7 === 1 ? "Edition" :
    i % 7 === 2 ? "Array" :
    i % 7 === 3 ? "Module" :
    i % 7 === 4 ? "Rig" :
    i % 7 === 5 ? "Stack" :
    "System";

  return `${adj} ${noun} ${suf}  ${variant}`;
}

function buildDescription(i: number, category: string) {
  const flavor =
    i % 6 === 0
      ? "Built for high-FPS domination and clean visuals."
      : i % 6 === 1
      ? "Low-latency performance, tuned for daily grind and nightly raids."
      : i % 6 === 2
      ? "Pro-grade feel with stable performance under load."
      : i % 6 === 3
      ? "Fast setup, reliable output, zero compromise."
      : i % 6 === 4
      ? "Modern look, efficient power, operator-ready."
      : "Designed for smooth workflows and peak responsiveness.";

  const categoryLine =
    category === "Displays"
      ? "Crystal clarity, high refresh, and deep contrast."
      : category === "Input"
      ? "Tactile precision and click-perfect control."
      : category === "Audio"
      ? "Immersive soundstage and clean comms."
      : category === "Storage"
      ? "Fast reads, fast writes, and stable endurance."
      : category === "Networking"
      ? "Strong signal, low jitter, consistent throughput."
      : category === "Compute"
      ? "Efficient performance with thermal headroom."
      : category === "Cooling"
      ? "Moves air like a turbine without the chaos."
      : category === "Power"
      ? "Stable power delivery with surge protection."
      : category === "Streaming"
      ? "Clean capture, smooth frame pacing."
      : category === "Smart Home"
      ? "Fast pairing, solid range, reliable automation."
      : "Operator-friendly build with clean ergonomics.";

  return `${categoryLine} ${flavor}`;
}

function buildPrice(i: number) {
  // Range ~ $19.99 to ~$899.99 deterministic
  const r = prand(i + 1);
  const base = 19.99 + r * 880;
  // Add a small "tiering" so prices feel more retail-ish
  const tier = (i % 10) * 5; // 0..45
  const raw = clamp(base + tier, 19.99, 899.99);
  // End in .00, .49, or .99 sometimes
  const endStyle = i % 3;
  const rounded =
    endStyle === 0 ? Math.floor(raw) + 0.99 :
    endStyle === 1 ? Math.floor(raw) + 0.49 :
    Math.floor(raw);
  return money(clamp(rounded, 19.99, 899.99));
}

export const products: Product[] = Array.from({ length: 100 }, (_, idx) => {
  const i = idx + 1;
  const id = `p-${String(i).padStart(3, "0")}`;
  const category = CATEGORIES[i % CATEGORIES.length];
  return {
    id,
    category,
    name: buildName(i),
    description: buildDescription(i, category),
    price: buildPrice(i),
    // Stable placeholder images (no CORS headaches for <img>)
    imageUrl: `https://picsum.photos/seed/iamtheone-${id}/900/600`,
  };
});

