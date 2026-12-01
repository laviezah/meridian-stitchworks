import heroMachineImg from '../assets/images/hero_embroidery_machine_1794652528977.jpg';
import puffCapImg from '../assets/images/archive_3d_puff_cap_1794652529371.jpg';
import customPatchesImg from '../assets/images/archive_custom_patches_1794652530086.jpg';
import leftChestCrestImg from '../assets/images/archive_left_chest_crest_1794652530584.jpg';
import chenilleVarsityImg from '../assets/images/archive_chenille_varsity_1794652531017.jpg';
import type { ServiceMode, DigitizingPlacement, PatchStyle } from '../utils/pricing';

export const HERO_MEDIA = {
  src: heroMachineImg,
  alt: 'Multi-needle commercial embroidery machine stitching an intricate crest onto heavyweight American canvas',
};

export type ArchiveCategory = 'all' | '3d-puff' | 'left-chest' | 'patches' | 'chenille';

export interface ThreadSwatch {
  code: string;
  brand: string;
  name: string;
  hex: string;
}

export interface ArchiveWorkItem {
  id: string;
  title: string;
  category: Exclude<ArchiveCategory, 'all'>;
  categoryLabel: string;
  imageSrc: string;
  imageAlt: string;
  stitchCount: string;
  dimensions: string;
  substrate: string;
  density: string;
  pullComp: string;
  underlay: string;
  needleGauge: string;
  formats: string[];
  summary: string;
  presetMode: ServiceMode;
  presetPlacement?: DigitizingPlacement;
  presetPatchStyle?: PatchStyle;
  palette: ThreadSwatch[];
}

export const ARCHIVE_WORKS: ArchiveWorkItem[] = [
  {
    id: 'puff-structured-cap',
    title: 'High-Crown 3D Puff Campaign Cap',
    category: '3d-puff',
    categoryLabel: '3D Puff & Caps',
    imageSrc: (puffCapImg as any).src || puffCapImg,
    imageAlt: 'Structured matte black twill cap with raised 3D puff ivory embroidered lettering',
    stitchCount: '9,420 stitches',
    dimensions: '4.60" × 1.85"',
    substrate: 'Structured 6-Panel Cotton Twill',
    density: '0.22 mm (Puff Satin)',
    pullComp: '0.35 mm absolute',
    underlay: 'Center-Walk + Double End-Cap',
    needleGauge: '#80/12 Sharp Point',
    formats: ['DST', 'EMB', 'EXP', 'U01'],
    summary:
      'Built for rally caps, trade unions, and American headwear brands. Digitized center-outward along the front buckram seam so 3 mm EVA foam slices cleanly with bold raised edges.',
    presetMode: 'digitizing',
    presetPlacement: 'left-chest-cap',
    palette: [
      { code: 'Madeira 1802', brand: 'Madeira Polyneon', name: 'Natural Ivory', hex: '#EDEAE0' },
      { code: 'Madeira 1838', brand: 'Madeira Polyneon', name: 'Old Glory Red', hex: '#B22234' },
      { code: 'Madeira 1800', brand: 'Madeira Polyneon', name: 'Jet Carbon', hex: '#181A1C' },
    ],
  },
  {
    id: 'multi-substrate-patches',
    title: 'American Heritage & Tactical Patch Suite',
    category: 'patches',
    categoryLabel: 'Custom Patches',
    imageSrc: (customPatchesImg as any).src || customPatchesImg,
    imageAlt: 'Flat-lay of merrowed embroidered patch, woven label patch, molded 3D PVC patch, and tactical flag patch',
    stitchCount: '6,800 – 14,200 sts',
    dimensions: '3.25" × 2.25"',
    substrate: 'Heavy Poly Twill / 3D PVC / Cordura',
    density: '0.38 mm Twill Fill',
    pullComp: '0.20 mm perimeter',
    underlay: 'Tatami + Edge Run Lock',
    needleGauge: '#75/11 Ballpoint',
    formats: ['DST', 'PES', 'AI', 'PDF'],
    summary:
      'Color-matched production across merrowed twill badges, high-density woven labels, weatherproof 3D PVC patches, and laser-cut American flag tactical patches with Velcro backing.',
    presetMode: 'patches',
    presetPatchStyle: 'embroidered',
    palette: [
      { code: 'Pantone 282 C', brand: 'Pantone Solid', name: 'Heritage Navy', hex: '#0F233F' },
      { code: 'Pantone 186 C', brand: 'Pantone Solid', name: 'Crimson Red', hex: '#B22234' },
      { code: 'Pantone 5763 C', brand: 'Pantone Solid', name: 'Tactical Olive', hex: '#586446' },
      { code: 'Pantone Black 6', brand: 'Pantone Solid', name: 'Matte Charcoal', hex: '#1D1F21' },
    ],
  },
  {
    id: 'royal-heritage-crest',
    title: 'Workwear & Pique Left-Chest Crest',
    category: 'left-chest',
    categoryLabel: 'Left Chest',
    imageSrc: (leftChestCrestImg as any).src || leftChestCrestImg,
    imageAlt: 'Macro detail of a gold, white, and navy heraldic crest embroidered cleanly on navy cotton pique polo fabric',
    stitchCount: '7,140 stitches',
    dimensions: '3.40" × 2.95"',
    substrate: '6.5 oz Cotton Pique & Duck Canvas',
    density: '0.40 mm Satin / 0.42 mm Tatami',
    pullComp: '0.30 mm knit compensation',
    underlay: 'Zigzag + Edge Run',
    needleGauge: '#70/10 Light Ballpoint',
    formats: ['DST', 'PES', 'EMB', 'VP3'],
    summary:
      'Engineered for American trades, small businesses, and uniform shops. Shortened jump trims and 4.2 mm crisp satin serifs keep small lettering legible without sinking into knit pique.',
    presetMode: 'digitizing',
    presetPlacement: 'left-chest-cap',
    palette: [
      { code: 'Isacord 0015', brand: 'Isacord 40wt', name: 'Optical White', hex: '#F4F5F6' },
      { code: 'Isacord 1902', brand: 'Isacord 40wt', name: 'Liberty Crimson', hex: '#B22234' },
      { code: 'Isacord 3544', brand: 'Isacord 40wt', name: 'Midnight Navy', hex: '#0F233F' },
    ],
  },
  {
    id: 'varsity-chenille-letter',
    title: 'Heartland Wool Chenille Letter Crest',
    category: 'chenille',
    categoryLabel: 'Chenille & Varsity',
    imageSrc: (chenilleVarsityImg as any).src || chenilleVarsityImg,
    imageAlt: 'Plush ivory chenille letter A patch layered on navy and crimson wool felt with chain stitch',
    stitchCount: '4,890 chain + moss',
    dimensions: '5.50" × 4.40"',
    substrate: '24 oz Wool Melton & Dual Felt',
    density: '3.2 mm Moss Loop Height',
    pullComp: '0.45 mm felt offset',
    underlay: 'Chain-Stitch Perimeter Anchor',
    needleGauge: 'Chenille #3 Moss Needle',
    formats: ['DST', 'EXP', 'AI', 'CDR'],
    summary:
      'Classic American varsity craft: heavy loop-pile chenille yarn anchored inside dual die-cut 2 mm navy and crimson wool felt layers, locked down with tight perimeter chain stitching.',
    presetMode: 'patches',
    presetPatchStyle: 'chenille',
    palette: [
      { code: 'Acrylic 104', brand: 'Varsity Yarn', name: 'Cream Fleece', hex: '#EFE9D8' },
      { code: 'Acrylic 412', brand: 'Varsity Yarn', name: 'Crimson Felt', hex: '#9E1B2B' },
      { code: 'Acrylic 508', brand: 'Varsity Yarn', name: 'Heritage Navy', hex: '#0F233F' },
      { code: 'Rayon 904', brand: 'Chain Thread', name: 'Antique Gold', hex: '#B48232' },
    ],
  },
];

export interface ServiceItem {
  index: string;
  title: string;
  meta: string;
  description: string;
  deliverables: string[];
  actionLabel: string;
  targetMode: ServiceMode;
  targetPlacement?: DigitizingPlacement;
  targetPatchStyle?: PatchStyle;
}

export const SERVICES_LIST: ServiceItem[] = [
  {
    index: '01',
    title: 'Domestic-Grade Embroidery Digitizing',
    meta: '4–12 hr US turnaround · Free unlimited edits',
    description:
      'Manual node-by-node pathing built for American decorators who refuse outsourced auto-trace garbage. Calibrated for stitch angle, pull compensation, minimal trims, and heavy workwear or structured headwear.',
    deliverables: [
      'DST, PES, EXP, JEF, VP3 + native EMB',
      'Color sequence & stitch-run PDF worksheet',
      'Knit polo, duck canvas & fleece density profiles',
    ],
    actionLabel: 'Estimate Digitizing',
    targetMode: 'digitizing',
    targetPlacement: 'left-chest-cap',
  },
  {
    index: '02',
    title: 'Patriotic, Tactical & Heritage Custom Patches',
    meta: '25 unit minimum · Setup waived at 100+ pcs',
    description:
      'Heavy-duty patches built to exact Pantone red, white, navy, and tactical thread specs. Choose classic merrowed twill, high-detail woven labels, molded 3D PVC, or heavyweight varsity chenille.',
    deliverables: [
      'Physical pre-production sew-out proof photo',
      'Sew-on, heat-seal, 3M stick, or tactical Velcro',
      'Made-in-USA blank sourcing & strict QC',
    ],
    actionLabel: 'Configure Custom Patches',
    targetMode: 'patches',
    targetPatchStyle: 'embroidered',
  },
  {
    index: '03',
    title: '3D Puff Rally Caps & Structured Headwear',
    meta: 'Center-out pathing · 3 mm EVA foam profiles',
    description:
      'Campaign caps and structured workwear hats demand rock-solid tensioning. We sequence crown lettering from bottom-center outward with capped satin corners that slice 3D foam cleanly at full head speed.',
    deliverables: [
      'Foam-safe satin widths & end-cap locks',
      'Laser-ready appliqué placement & tack-down stops',
      'Tested on Tajima, Barudan & SWF cap frames',
    ],
    actionLabel: 'Price 3D Puff File',
    targetMode: 'digitizing',
    targetPlacement: 'left-chest-cap',
  },
  {
    index: '04',
    title: 'Vector Redraw & Screen-Print Separations',
    meta: 'Flat $22 rate · AI, EPS, PDF & CDR',
    description:
      'Turn rough sketches, vintage emblems, or low-res artwork into razor-sharp Bezier vectors ready for domestic screen printing, DTF transfers, vinyl decals, and campaign signage.',
    deliverables: [
      '100% manual pen-tool vector tracing',
      'Pantone spot-color & halftone separations',
      'Outlined fonts + editable layered source file',
    ],
    actionLabel: 'Order Vector Redraw',
    targetMode: 'digitizing',
    targetPlacement: 'vector-art',
  },
];

export interface FormatRow {
  format: string;
  platform: string;
  compatibility: string;
  notes: string;
}

export const MACHINE_FORMATS: FormatRow[] = [
  {
    format: '.DST',
    platform: 'Tajima / SWF / Ricoma / Happy',
    compatibility: 'Universal Industrial Standard',
    notes: 'Includes stop codes; zero excessive jump trims',
  },
  {
    format: '.EMB',
    platform: 'Wilcom EmbroideryStudio',
    compatibility: 'Editable Native Master',
    notes: 'Full object scaling, density & underlay controls',
  },
  {
    format: '.U01 / .DSB',
    platform: 'Barudan Commercial Heads',
    compatibility: 'Direct Tape & USB Ready',
    notes: 'Native Barudan color-change & trim command mapping',
  },
  {
    format: '.EXP / .CND',
    platform: 'Melco / Bernina Commercial',
    compatibility: 'Acti-Feed Calibrated',
    notes: 'Paired with Melco DesignShop color sequence sheet',
  },
  {
    format: '.PES / .VP3 / .JEF',
    platform: 'Brother / Babylock / Husqvarna / Janome',
    compatibility: 'Single & Multi-Needle Prosumer',
    notes: 'Sized to exact hoop bounds (4×4, 5×7, 8×12)',
  },
  {
    format: '.AI / .EPS / .CDR',
    platform: 'Adobe Illustrator & CorelDraw',
    compatibility: 'Vector Print & Cut Master',
    notes: 'Clean closed paths, zero stray anchor points',
  },
];

export interface TestimonialItem {
  quote: string;
  author: string;
  role: string;
  company: string;
  metric: string;
}

export const PRODUCTION_TESTIMONIALS: TestimonialItem[] = [];
