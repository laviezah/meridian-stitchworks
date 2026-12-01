import json

pages_data = json.load(open("extracted_pages.json", encoding="utf-8"))

# Generate typescript file src/lib/site-data.ts
ts_code = '''import type { PageMeta, FAQItem, CustomerAudience } from './types';

export interface MachineFormatInfo {
  format: string;
  extension: string;
  primaryBrands: string[];
  description: string;
}

export const MACHINE_FORMATS: MachineFormatInfo[] = [
  {
    format: 'Tajima',
    extension: '.DST',
    primaryBrands: ['Tajima', 'SWF', 'Barudan (native/import)', 'Ricoma', 'Happy'],
    description: 'The universal commercial standard format. Contains stitch coordinates and jump commands, standard for multi-head production.',
  },
  {
    format: 'Brother / Babylock',
    extension: '.PES',
    primaryBrands: ['Brother', 'Baby Lock', 'Bernina (import)'],
    description: 'Widely used in small-shop commercial single-heads and multi-needle systems (PR series), contains color palette information.',
  },
  {
    format: 'Melco / Bernina',
    extension: '.EXP',
    primaryBrands: ['Melco EMT16X', 'Bernina', 'Bravo'],
    description: 'Standard format for high-speed Melco industrial embroidery machines with expanded stitch data.',
  },
  {
    format: 'Janome / Elna',
    extension: '.JEF',
    primaryBrands: ['Janome MB-4 / MB-7', 'Elna'],
    description: 'Dedicated commercial format for Janome multi-needle machines, hoop-constrained coordinate system.',
  },
  {
    format: 'Husqvarna Viking / Pfaff',
    extension: '.VP3',
    primaryBrands: ['Husqvarna Viking', 'Pfaff'],
    description: 'Advanced stitch format retaining thread brand references and multi-hoop positional data.',
  },
  {
    format: 'Compucon / Singer',
    extension: '.XXX',
    primaryBrands: ['Singer Quantum', 'Compucon'],
    description: 'Standard format for Compucon software and legacy Singer commercial systems.',
  },
  {
    format: 'Wilcom Native Working File',
    extension: '.EMB',
    primaryBrands: ['Wilcom EmbroideryStudio', 'Hatch'],
    description: 'True object-based source file containing stitch types, densities, pull compensation values, and wireframe outlines (available upon request).',
  },
];

export const TARGET_AUDIENCES: CustomerAudience[] = [
  {
    id: 'embroidery-shops',
    title: 'Embroidery Shops & Commercial Decorators',
    description: 'High-efficiency stitch files built specifically to eliminate thread breaks, minimize trims, and maximize machine run-speed on commercial multi-head equipment.',
    keyBenefits: [
      'Zero-pucker pull compensation calibrated to your exact fabric (pique, twill, fleece, performance poly)',
      'Clean pathing and logical sequencing for minimal trims and faster production runs',
      'Free minor edits, quick stitch count revisions, and complimentary machine format conversions',
      'Reliable overflow capacity during peak holiday and contract seasons',
    ],
    recommendedServices: ['Cap & Hat Digitizing', '3D Puff Digitizing', 'Left Chest Digitizing', 'File Conversion & Editing'],
  },
  {
    id: 'screen-printers',
    title: 'Screen Printers & Print Shops',
    description: 'Expand into embroidery and physical custom patches without purchasing expensive multi-head machinery or hiring full-time digitizers.',
    keyBenefits: [
      'Turn raster print files into machine-ready embroidery stitch files without friction',
      'Offer premium embroidered, woven, and PVC patches directly to your apparel clients',
      'Spot color vectorization and clean print-ready art separations (AI / EPS / PDF)',
      'Wholesale pricing structures designed to preserve your shop markup margins',
    ],
    recommendedServices: ['Custom Patches', 'Vector Art Services', 'Embroidered Patches', 'Wholesale Patches'],
  },
  {
    id: 'apparel-brands',
    title: 'Clothing & Apparel Brands',
    description: 'Retail-grade patch production and specialized embroidery digitizing for streetwear, outerwear, headwear, and lifestyle fashion collections.',
    keyBenefits: [
      'High-definition woven patches for intricate micro-lettering and brand identity labels',
      'Sculpted 2D/3D PVC rubber patches engineered for technical outerwear, bags, and headwear',
      'Varsity chenille patches with authentic felt backing and dense wool-acrylic pile loops',
      'Pre-production digital proofs and physical sample approvals before volume manufacturing',
    ],
    recommendedServices: ['Woven Patches', 'Chenille Patches', 'PVC Patches', '3D Puff Digitizing'],
  },
  {
    id: 'uniform-suppliers',
    title: 'Uniform Suppliers & Industrial Workwear',
    description: 'Durable, high-tensile patch manufacturing and left-chest corporate digitizing designed for high-cycle industrial laundering and daily wear.',
    keyBenefits: [
      'Reinforced merrowed borders and industrial-grade heat-seal or hook-and-loop Velcro backings',
      'Exact Pantone and thread color matching (Madeira, Robison-Anton, Isacord) for corporate consistency',
      'Volume tier pricing and dedicated reorder archiving for multi-year uniform contracts',
      'Strict quality inspection ensuring legibility on names, badges, and high-visibility workwear',
    ],
    recommendedServices: ['Left Chest Digitizing', 'Embroidered Patches', 'PVC Patches', 'Wholesale Patches'],
  },
  {
    id: 'promotional-distributors',
    title: 'Promotional Product Distributors (ASI / PPAI)',
    description: 'Reliable backend decoration art and patch partner delivering rapid quoting, blind drop-shipping, and precision vector files for client presentations.',
    keyBenefits: [
      'Fast quote turnarounds with estimated stitch counts to help you close client deals faster',
      'Clean raster-to-vector artwork conversion for promotional hard goods and apparel',
      'Full spectrum patch manufacturing (embroidered, woven, PVC, leather) from a single partner',
      'Strict quality guarantees with dedicated digital proofs on every project',
    ],
    recommendedServices: ['Vector Art Services', 'Custom Patches', 'Embroidery Digitizing', 'Get a Quote'],
  },
];

export const TURNAROUND_TIERS = {
  digitizing: {
    standard: '12–24 Hours (Next-day delivery)',
    rush: '2–4 Hours (Priority rush queue)',
    includes: ['Machine file (DST, PES, etc.)', 'High-res sew-out simulation proof', 'PDF production sheet with stitch count & thread color sequence', 'Free minor revisions & size adjustments'],
  },
  vectorArt: {
    standard: '12–24 Hours',
    rush: '2–4 Hours',
    includes: ['AI, EPS, PDF, SVG master files', 'Pantone spot color callouts', 'Closed vector paths ready for cutter/RIP/screen burn'],
  },
  customPatches: {
    proofApproval: '24–48 Hours for digital embroidery/mold proof',
    sampleSwash: '5–7 Business Days for physical sample photo (optional)',
    production: '10–14 Business Days after proof approval',
    shipping: 'Air express delivery to US destinations with tracking',
  },
};

export const ARTWORK_REQUIREMENTS = {
  acceptedFormats: ['.AI', '.EPS', '.PDF', '.SVG', '.PNG', '.JPG', '.JPEG', '.TIFF', '.PSD', '.BMP'],
  recommendedResolution: '300 DPI for raster files (PNG, JPG) at actual reproduction size',
  maxUploadSize: '25 MB per file (or cloud link for larger assets)',
  colorSpecifications: 'Include Pantone (PMS) numbers or thread manufacturer codes (Madeira Polyneon, Robison-Anton, Isacord) if exact match is required',
  sizingGuideline: 'Specify finished dimensions in inches (width × height) or denote garment constraints (e.g. max 2.25" tall for low-profile cap)',
};
'''

# Now format the 18 pages into ts_code
ts_code += '\nexport const LAUNCH_PAGES: PageMeta[] = [\n'

for p in pages_data:
    pid = p['id']
    name = p['name']
    url = p['url']
    slug = url.strip('/') if url.strip('/') else 'index'
    title = p['title'].replace("'", "\\'")
    h1 = p['h1'].replace("'", "\\'")
    meta = p['meta'].replace("'", "\\'")
    pkw = p['pkw'].replace("'", "\\'")
    intent = p['intent'].replace("'", "\\'")
    
    # pillar
    if pid in ['01', '18']:
        pillar = 'company'
    elif pid in ['02', '03', '04', '05', '06', '07', '08', '09']:
        pillar = 'digitizing'
    elif pid in ['10', '11']:
        pillar = 'vector-art'
    elif pid in ['12', '13', '14', '15', '16', '17']:
        pillar = 'patches'
    else:
        pillar = 'company'
        
    sec_kws_repr = json.dumps(p['sec_kws'])
    
    # generate relevant FAQs based on page type
    faqs = []
    if pillar == 'digitizing':
        faqs = [
            {
                "question": f"What machine formats are included with {name.lower()}?",
                "answer": "We provide all major commercial formats including Tajima (.DST), Brother (.PES), Melco (.EXP), Janome (.JEF), Husqvarna (.VP3), and Wilcom native (.EMB) upon request at no extra charge."
            },
            {
                "question": "What is the typical turnaround time for this digitizing service?",
                "answer": "Standard orders are returned in 12 to 24 hours. Urgent rush digitizing (2 to 4 hours) is available upon request for time-sensitive production deadlines."
            },
            {
                "question": "Do you provide a stitch-out simulation proof before production?",
                "answer": "Yes. Every digitizing order includes a high-resolution sew-out simulation image and a PDF production run sheet detailing stitch count, color sequences, and dimensions."
            },
            {
                "question": "What happens if I need a minor edit or size adjustment?",
                "answer": "Minor edits—such as adjusting density, tweaking stitch angles, or minor proportional size scaling (up to 10-15%)—are completed free of charge."
            }
        ]
    elif pillar == 'patches':
        faqs = [
            {
                "question": f"What is the minimum order quantity (MOQ) for {name.lower()}?",
                "answer": "Our standard minimum order quantity starts at 50 pieces for embroidered and woven patches, and 100 pieces for custom molded PVC rubber patches."
            },
            {
                "question": "What backing options are available?",
                "answer": "We offer iron-on heat-seal backing, hook-and-loop Velcro backing, traditional sew-on twill backing, and heavy-duty peel-and-stick adhesive backing."
            },
            {
                "question": "Will I see a proof before full production begins?",
                "answer": "Yes. We supply an exact digital proof with stitch layout/mold rendering and Pantone thread references within 24–48 hours for your review and approval before manufacturing begins."
            },
            {
                "question": "What is the total lead time for custom patch orders?",
                "answer": "Production typically takes 10 to 14 business days after proof approval, followed by expedited express air delivery directly to your US facility."
            }
        ]
    elif pillar == 'vector-art':
        faqs = [
            {
                "question": "What file formats will I receive?",
                "answer": "You receive industry-standard print and cut-ready vector formats: Adobe Illustrator (.AI), Encapsulated PostScript (.EPS), vector PDF, and SVG."
            },
            {
                "question": "Can you work from low-resolution photos or sketches?",
                "answer": "Yes. Our artwork team can redraw and vectorize low-resolution JPEG/PNG files, smartphone photos of apparel, or rough hand-drawn concepts into razor-sharp scalable vector art."
            },
            {
                "question": "Are color separations suitable for screen printing?",
                "answer": "Yes. We offer spot-color separations, underbase creation for dark garments, and precise Pantone PMS matching calibrated to your print shop RIP workflow."
            }
        ]
    else: # company / quote
        faqs = [
            {
                "question": "Who does Meridian Stitchworks serve?",
                "answer": "We are a dedicated B2B partner for American embroidery shops, apparel decorators, screen printers, uniform manufacturers, clothing brands, and promotional distributors."
            },
            {
                "question": "How does quoting work and how fast will I get pricing?",
                "answer": "Simply submit your artwork and project dimensions through our online quote form. Our technical specialists review your files and provide a detailed quote with stitch counts within 2 to 4 business hours."
            },
            {
                "question": "How are digitizing files and physical patches fulfilled?",
                "answer": "We operate a transparent hybrid model: expert digital digitizing and vector artwork are executed directly by our skilled technical team, while physical patch production is fulfilled through vetted specialized manufacturing partners with door-to-door US delivery."
            }
        ]

    faqs_repr = json.dumps(faqs, indent=4)
    
    ts_code += f'''  {{
    id: '{pid}',
    name: '{name}',
    slug: '{slug}',
    url: '{url}',
    title: '{title}',
    h1: '{h1}',
    metaDescription: '{meta}',
    primaryKeyword: '{pkw}',
    secondaryKeywords: {sec_kws_repr},
    searchIntent: '{intent}',
    pillar: '{pillar}',
    faqs: {faqs_repr},
    schemaType: '{'Service' if pillar in ['digitizing', 'patches', 'vector-art'] else 'WebPage'}',
  }},
'''

ts_code += '];\n\n'

# Helper functions to look up pages
ts_code += '''export function getPageBySlug(slug: string): PageMeta | undefined {
  return LAUNCH_PAGES.find((p) => p.slug === slug || p.slug === slug.replace(/^\\/|\\/$/g, ''));
}

export function getPageByUrl(url: string): PageMeta | undefined {
  const normalized = url.endsWith('/') ? url : `${url}/`;
  return LAUNCH_PAGES.find((p) => {
    const pNorm = p.url.endsWith('/') ? p.url : `${p.url}/`;
    return pNorm === normalized || p.url === url;
  });
}

export function getPagesByPillar(pillar: 'digitizing' | 'patches' | 'vector-art' | 'company' | 'resources'): PageMeta[] {
  return LAUNCH_PAGES.filter((p) => p.pillar === pillar);
}
'''

with open("src/lib/site-data.ts", "w", encoding="utf-8") as f:
    f.write(ts_code)

print("Successfully written src/lib/site-data.ts")
