import type { PageMeta, CustomerAudience, ArticleMeta, PortfolioItem } from './types';

export const SITE_INFO = {
  name: 'Meridian Stitchworks',
  legalName: 'Meridian Stitchworks',
  tagline: 'Precision in Every Stitch. Quality in Every Patch.',
  proposition: 'Your Complete Embroidery, Digitizing & Custom Patch Production Partner.',
  domain: 'https://meridianstitchworks.com',
  email: 'quotes@meridianstitchworks.com',
  phone: '+1 (800) 555-STITCH',
  operatingHours: 'Mon–Fri: 8:00 AM – 7:00 PM EST',
  standardDigitizingTurnaround: '12–24 Hours',
  rushDigitizingTurnaround: '2–4 Hours',
  standardPatchTurnaround: '10–14 Business Days',
  disclosure: 'Operations follow a planned hybrid Pakistan–US fulfillment model, combining master artisan digitizing precision with domestic customer service and rigorous commercial quality checks.',
};

export const CUSTOMER_AUDIENCES: CustomerAudience[] = [
  {
    id: 'embroidery-shops',
    title: 'Commercial Embroidery Shops',
    description: 'High-production multi-head shops that require zero thread breaks, calibrated push-pull compensation, and reliable 24-hour turnaround on machine files.',
    keyBenefits: [
      'Tailored underlay preventing fabric puckering on pique, fleece, and twill',
      'Optimized stitch travel minimizing trims, jumps, and production run times',
      'Dedicated Wilcom EMB & Tajima DST native format support',
      'Free minor edits and sizing adjustments within 2 hours',
    ],
    recommendedServices: ['Cap & Hat Digitizing', '3D Puff Digitizing', 'Left Chest Digitizing', 'File Conversion & Editing'],
  },
  {
    id: 'screen-printers',
    title: 'Screen Printers & Decorators',
    description: 'Apparel decorators expanding their embroidery or patch offerings without investing in dedicated in-house digitizers or patch machinery.',
    keyBenefits: [
      'Raster-to-vector artwork conversion with crisp spot colors and separations',
      'Finished embroidered and woven patches ready for heat-seal or sew-on application',
      'Accurate stitch counts provided upfront for reliable customer job costing',
      'Direct-to-Film (DTF) and print-ready high-resolution file preparation',
    ],
    recommendedServices: ['Vector Art Services', 'Custom Embroidered Patches', 'Woven Patches', 'Embroidery Digitizing'],
  },
  {
    id: 'apparel-brands',
    title: 'Clothing & Streetwear Brands',
    description: 'Independent fashion labels, corporate merchandise brands, and athletic lines demanding premium patch finishes and retail-grade embroidery.',
    keyBenefits: [
      'Specialist 3D puff embroidery files for high-end headwear',
      'Custom PVC rubber and vintage varsity chenille patch manufacturing',
      'Precision merrowed and laser-cut edges with commercial iron-on backings',
      'Pre-production sew-out proofs and high-resolution photo simulations',
    ],
    recommendedServices: ['3D Puff Digitizing', 'Chenille Patches', 'PVC Patches', 'Wholesale Patches'],
  },
  {
    id: 'uniform-suppliers',
    title: 'Uniform Suppliers & Manufacturers',
    description: 'Workwear, healthcare, public safety, and hospitality uniform distributors requiring durable, standardized emblem reproduction at scale.',
    keyBenefits: [
      'Heavy-duty industrial wash-resistant backing options (Sew-on, Heat-seal, Hook & Loop)',
      'Tight tolerance lettering digitized cleanly down to 3.5mm height',
      'Volume tier pricing and dedicated repeat-order archival for contract accounts',
      'Rigorous color-matching against Madeira, Robinson-Anton, and Pantone references',
    ],
    recommendedServices: ['Wholesale Patches', 'Left Chest Digitizing', 'PVC Patches', 'Patch Digitizing'],
  },
  {
    id: 'promo-companies',
    title: 'Promotional Product Distributors',
    description: 'Distributors seeking a dependable trade partner to handle complex client artwork, rush logo digitizing, and turnkey patch programs.',
    keyBenefits: [
      'Fast 1–2 hour quotation response with exact stitch counts and specs',
      'Blind shipping and white-label digital proofs for client presentation',
      'Comprehensive material knowledge across jackets, caps, bags, and blankets',
      'Guaranteed machine compatibility across all commercial multi-needle equipment',
    ],
    recommendedServices: ['Embroidery Digitizing', 'Vector Art Services', 'Custom Patches', 'Wholesale Patches'],
  },
];

export const SERVICE_PILLARS = [
  {
    id: 'digitizing',
    title: 'Embroidery Digitizing',
    tagline: 'Machine-Ready Stitch Files with Calibrated Pull Compensation',
    description: 'Engineered for Tajima, Barudan, Melco, and Brother multi-head equipment. We plan every stitch angle, underlay density, and travel path to eliminate thread breaks and fabric distortion.',
    url: '/embroidery-digitizing/',
    highlights: ['Caps, Left Chest, Jacket Backs & 3D Puff', 'DST, PES, EXP, EMB & All Formats', 'Digital Sew-Out Simulation with Every Order', '12–24h Standard / 2–4h Rush Turnaround'],
    badge: 'Core Specialty',
  },
  {
    id: 'patches',
    title: 'Custom Patches',
    tagline: 'Premium Embroidered, Woven, Chenille & PVC Emblems',
    description: 'Turnkey physical patch production for apparel brands, uniforms, and clubs. Choose from traditional merrowed borders, laser-cut silhouettes, iron-on, velcro, or sew-on backings.',
    url: '/custom-patches/',
    highlights: ['Embroidered, Woven, Chenille & 3D PVC Rubber', 'Iron-On, Hook & Loop (Velcro) & Sew-On Backings', 'Merrowed & Laser-Cut Clean Borders', 'Low MOQs with Wholesale Volume Pricing'],
    badge: 'Turnkey Production',
  },
  {
    id: 'vector-art',
    title: 'Vector Art & Artwork Prep',
    tagline: 'Camera-Ready Vector Files & Color Separations',
    description: 'Transform low-resolution bitmaps, phone snapshots, and sketches into crisp, scalable vector artwork ready for screen printing, embroidery, DTF, or vinyl cutting.',
    url: '/vector-art-services/',
    highlights: ['Raster-to-Vector Redraws (AI, EPS, PDF, SVG)', 'Screen Printing Spot Color Separations', 'DTF & DTG Production File Preparation', 'Same-Day Digital Delivery Available'],
    badge: 'Digital Art',
  },
];

export const PAGES_CONFIG: Record<string, PageMeta> = {
  // 01. Homepage
  home: {
    id: '01',
    name: 'Homepage',
    slug: '',
    url: '/',
    title: 'Meridian Stitchworks | Digitizing & Custom Patches',
    h1: 'Embroidery Digitizing & Custom Patches for Businesses',
    metaDescription: 'Meridian Stitchworks provides embroidery digitizing, custom patches and artwork services for embroidery shops, apparel brands and businesses. Request a quote.',
    primaryKeyword: 'Meridian Stitchworks',
    secondaryKeywords: ['embroidery digitizing and custom patches', 'b2b embroidery digitizing', 'custom patches for businesses', 'embroidery digitizing services'],
    searchIntent: 'Navigational + commercial',
    pillar: 'company',
    schemaType: 'WebPage',
    faqs: [
      {
        question: 'What core services does Meridian Stitchworks provide?',
        answer: 'We provide commercial embroidery digitizing (caps, 3D puff, left chest, jacket backs, appliqué, chenille), custom patch manufacturing (embroidered, woven, chenille, and PVC rubber), and vector artwork redraws/color separations for embroidery shops, apparel brands, uniform distributors, and screen printers.',
      },
      {
        question: 'What file formats do you deliver for embroidery machines?',
        answer: 'We deliver in all major commercial and home embroidery formats including Tajima (.DST), Brother (.PES), Melco (.EXP), Janome (.JEF), Husqvarna/Pfaff (.VP3), Singer (.XXX), and Wilcom native (.EMB) upon request. Every file is paired with a high-resolution sew-out simulation and color run sheet.',
      },
      {
        question: 'What is your standard turnaround time for digitizing and patches?',
        answer: 'Standard digitizing files are delivered within 12 to 24 hours. A rush 2 to 4-hour option is available for urgent production jobs. Custom patch orders take approximately 10 to 14 business days after digital pre-production proof approval, depending on quantity and patch style.',
      },
      {
        question: 'How do you handle revisions and stitch file edits?',
        answer: 'Minor edits—such as proportional size adjustments up to 10-15%, stitch density tweaks, thread color assignment adjustments, or format re-exports—are always provided free of charge to ensure smooth running on your shop floor.',
      },
      {
        question: 'How does your quotation and ordering process work?',
        answer: 'Simply upload your artwork (JPG, PNG, PDF, AI, or EPS) through our online quote form, specify your intended garment/fabric, placement, and target size. Our team reviews your artwork and provides an exact stitch count, production recommendation, and firm quote within 1–2 business hours.',
      },
    ],
  },

  // 02. Embroidery Digitizing Hub
  embroideryDigitizing: {
    id: '02',
    name: 'Embroidery Digitizing',
    slug: 'embroidery-digitizing',
    url: '/embroidery-digitizing/',
    title: 'Embroidery Digitizing Services | Meridian Stitchworks',
    h1: 'Professional Embroidery Digitizing Services',
    metaDescription: 'Machine-ready embroidery digitizing for logos, caps, garments and specialty projects. Explore formats, quality checks and request a custom digitizing quote.',
    primaryKeyword: 'embroidery digitizing services',
    secondaryKeywords: ['custom embroidery digitizing', 'logo digitizing', 'commercial embroidery files', 'machine embroidery digitizing'],
    searchIntent: 'Commercial / transactional',
    pillar: 'digitizing',
    schemaType: 'Service',
    faqs: [
      {
        question: 'What makes a digitizing file "machine-ready"?',
        answer: 'A truly machine-ready file balances proper push-pull compensation for the specific fabric, appropriate underlay structure (tatami, edge walk, or zig-zag), logical color sequencing to minimize jumps and trims, and safe density that prevents fabric cutting and needle deflection.',
      },
      {
        question: 'Which embroidery machine brands are supported?',
        answer: 'Our files are tested and calibrated for all major commercial multi-head machines (Tajima, Barudan, Melco, ZSK, Happy, SWF) as well as commercial single-head and boutique machines (Brother, Baby Lock, Janome, Bernina, Pfaff, Husqvarna Viking).',
      },
      {
        question: 'What is the minimum text height you can digitize legibly?',
        answer: 'For standard 40wt embroidery thread, the minimum recommended capital letter height is 4.5mm (approx. 0.18 inches). For smaller lettering down to 3.5mm, we utilize 60wt thread settings with specialized micro-underlay and satin column spacing.',
      },
      {
        question: 'Do you charge extra for multiple machine format exports?',
        answer: 'No. If your shop operates both Tajima (.DST) and Brother (.PES) machines, we provide both formats at no extra charge, along with the PDF color sequence run sheet.',
      },
    ],
  },

  // 03. Cap & Hat Digitizing
  capDigitizing: {
    id: '03',
    name: 'Cap & Hat Digitizing',
    slug: 'cap-digitizing',
    url: '/cap-digitizing/',
    title: 'Cap & Hat Digitizing Services | Meridian Stitchworks',
    h1: 'Professional Cap & Hat Embroidery Digitizing',
    metaDescription: 'Cap and hat embroidery digitizing for logos, front panels and specialty designs. Share your artwork, size and cap details to receive a tailored quote.',
    primaryKeyword: 'cap digitizing',
    secondaryKeywords: ['hat digitizing', 'embroidery cap digitizing', 'curved brim embroidery files', 'structured cap digitizing'],
    searchIntent: 'Commercial / transactional',
    pillar: 'digitizing',
    schemaType: 'Service',
    faqs: [
      {
        question: 'Why does cap embroidery require special digitizing?',
        answer: 'Caps have a curved surface, a stiff buckram backing on structured crowns, and a thick vertical center seam. Files must be digitized from the bottom-up and center-outward to push fabric tension away and prevent registration shifting or center-seam bunching.',
      },
      {
        question: 'What are the maximum recommended dimensions for cap front logos?',
        answer: 'On standard structured 6-panel caps, the safe maximum height is 2.25 inches (up to 2.5 inches on low-profile frames) and 4.5 inches wide. On high-crown trucker caps, heights up to 2.75 inches are achievable.',
      },
      {
        question: 'How do you handle unstructured dad hats versus structured caps?',
        answer: 'Unstructured hats have no buckram support and tend to flag or ripple. We apply heavier double-underlay stabilization and lighter top densities to prevent the stitches from puckering the soft cotton twill.',
      },
      {
        question: 'Can you digitize designs that cross over the center seam?',
        answer: 'Yes. We apply specialized underlay bridging techniques across the thick seam junction to ensure smooth needle penetration without breaking needles or splitting thread.',
      },
    ],
  },

  // 04. 3D Puff Digitizing
  puffDigitizing: {
    id: '04',
    name: '3D Puff Digitizing',
    slug: '3d-puff-digitizing',
    url: '/3d-puff-digitizing/',
    title: '3D Puff Digitizing Services | Meridian Stitchworks',
    h1: '3D Puff Embroidery Digitizing for Caps & Apparel',
    metaDescription: 'Specialist 3D puff embroidery digitizing for raised logos and lettering. Learn about foam, stitch sequencing and artwork requirements, then request a quote.',
    primaryKeyword: '3D puff digitizing',
    secondaryKeywords: ['3D puff embroidery digitizing', 'raised embroidery digitizing', 'foam embroidery file', '3D foam cap embroidery'],
    searchIntent: 'Commercial / transactional',
    pillar: 'digitizing',
    schemaType: 'Service',
    faqs: [
      {
        question: 'What type of foam is used for 3D puff embroidery?',
        answer: 'We digitize specifically for standard 2mm, 2.5mm, or 3mm EVA embroidery foam. The stitch file includes specialized high-density satin stitching and capped ends that cleanly perforate the foam for effortless tear-away.',
      },
      {
        question: 'What design elements work best with 3D puff?',
        answer: 'Bold block typography, thick geometric emblems, and solid letterforms with column widths between 3.5mm and 9mm. Elements narrower than 2.5mm cannot conceal the foam, while elements wider than 10mm can cause stitch snagging.',
      },
      {
        question: 'Can a design combine flat embroidery with 3D puff?',
        answer: 'Yes. We carefully sequence all flat background or fine-text elements to stitch first, followed by a programmatic machine stop (frame-out) allowing your operator to lay down the foam before the 3D satin stitches run.',
      },
      {
        question: 'How do you prevent foam from poking through the satin stitches?',
        answer: 'We increase top-stitch density by approximately 40-50% compared to flat work, apply angled edge capping at the ends of open columns, and program locking tack stitches that seal all foam edges.',
      },
    ],
  },

  // 05. Left Chest Digitizing
  leftChestDigitizing: {
    id: '05',
    name: 'Left Chest Digitizing',
    slug: 'left-chest-digitizing',
    url: '/left-chest-digitizing/',
    title: 'Left Chest Logo Digitizing | Meridian Stitchworks',
    h1: 'Left Chest Logo Embroidery Digitizing',
    metaDescription: 'Digitizing for left-chest logos on polos, shirts, uniforms and workwear. Share the garment, placement and finished size for a tailored quote.',
    primaryKeyword: 'left chest digitizing',
    secondaryKeywords: ['left chest logo digitizing', 'polo logo digitizing', 'corporate apparel digitizing', 'left chest embroidery files'],
    searchIntent: 'Commercial',
    pillar: 'digitizing',
    schemaType: 'Service',
    faqs: [
      {
        question: 'What is the standard size for left-chest logo embroidery?',
        answer: 'Standard left-chest logos typically measure between 3.25 and 3.75 inches wide (or 2.0 to 2.5 inches tall for circular or square badges), ensuring an elegant, non-overwhelming balance on adult shirts and jackets.',
      },
      {
        question: 'How do you adjust digitizing for moisture-wicking poly performance polos?',
        answer: 'Lightweight poly performance fabrics stretch dramatically. We use lighter, flexible open-grid underlay, increase pull compensation by 0.3–0.4mm, and avoid excessive stitch density to prevent bullet-proof stiff embroidery and fabric holes.',
      },
      {
        question: 'Can you digitize small company taglines beneath left-chest logos?',
        answer: 'Yes, provided the text meets minimum stitchability thresholds. We will recommend whether standard 40wt thread is feasible or if 60wt micro-lettering settings should be programmed for crisp legibility.',
      },
    ],
  },

  // 06. Jacket Back Digitizing
  jacketBackDigitizing: {
    id: '06',
    name: 'Jacket Back Digitizing',
    slug: 'jacket-back-digitizing',
    url: '/jacket-back-digitizing/',
    title: 'Jacket Back Digitizing Services | Meridian Stitchworks',
    h1: 'Large Jacket Back Embroidery Digitizing',
    metaDescription: 'Digitizing for large jacket-back designs, club graphics and apparel artwork. Submit dimensions, garment details and artwork for a quote.',
    primaryKeyword: 'jacket back digitizing',
    secondaryKeywords: ['large embroidery digitizing', 'jacket back embroidery files', 'outerwear digitizing', 'large format embroidery design'],
    searchIntent: 'Commercial',
    pillar: 'digitizing',
    schemaType: 'Service',
    faqs: [
      {
        question: 'What sizes are standard for jacket-back digitizing?',
        answer: 'Jacket backs generally range from 9 to 12 inches wide (and up to 14 inches for varsity and motorcycle jacket rockers). We construct files to match your largest available tubular or flat machine frame.',
      },
      {
        question: 'How do you prevent jacket-back designs from becoming stiff and heavy?',
        answer: 'We employ open tatami patterns with varied stitch angles, blend fill densities, and use negative space creatively rather than laying down continuous solid heavy fills, preserving garment drape and wearing comfort.',
      },
      {
        question: 'How many color changes are typical in a large back piece?',
        answer: 'We optimize the stitch sequence to minimize needle changes. All elements of a single color in the same layering plane are grouped together, saving valuable multi-head machine run time.',
      },
    ],
  },

  // 07. Appliqué Digitizing
  appliqueDigitizing: {
    id: '07',
    name: 'Appliqué Digitizing',
    slug: 'applique-digitizing',
    url: '/applique-digitizing/',
    title: 'Applique Digitizing Services | Meridian Stitchworks',
    h1: 'Appliqué Embroidery Digitizing Services',
    metaDescription: 'Appliqué digitizing for layered fabric designs, lettering and garment decoration. Share fabric and placement details to receive a production-focused quote.',
    primaryKeyword: 'applique digitizing',
    secondaryKeywords: ['embroidery applique digitizing', 'tackle twill digitizing', 'applique stitch files', 'varsity letter applique'],
    searchIntent: 'Commercial',
    pillar: 'digitizing',
    schemaType: 'Service',
    faqs: [
      {
        question: 'How does an appliqué stitch sequence work in production?',
        answer: 'Our appliqué files are cleanly sequenced in three distinct steps: 1) Placement run stitch to mark fabric position, 2) Tack-down stitch to secure the pre-cut fabric piece, and 3) Final heavy satin or zig-zag cover border to seal raw edges cleanly.',
      },
      {
        question: 'Can you provide vector cut files for laser cutters or vinyl plotters?',
        answer: 'Yes. Upon request, we export the exact 1:1 vector outline (.EPS, .AI, or .SVG) corresponding to the placement line, allowing you to pre-cut your tackle twill, felt, or leather on digital cutters.',
      },
      {
        question: 'What fabrics can be used for appliqué decoration?',
        answer: 'Tackle twill, wool felt, denim, printed cotton, and synthetic leather are common choices. We adjust the cover satin width depending on the fraying tendency of your chosen material.',
      },
    ],
  },

  // 08. Chenille Digitizing
  chenilleDigitizing: {
    id: '08',
    name: 'Chenille Digitizing',
    slug: 'chenille-digitizing',
    url: '/chenille-digitizing/',
    title: 'Chenille Digitizing Services | Meridian Stitchworks',
    h1: 'Chenille Embroidery Digitizing for Varsity Designs',
    metaDescription: 'Chenille digitizing for varsity letters, school designs and specialty embroidery. Submit artwork, dimensions and production details for a quote.',
    primaryKeyword: 'chenille digitizing',
    secondaryKeywords: ['chenille embroidery digitizing', 'varsity letter digitizing', 'chain stitch digitizing', 'chenille machine file'],
    searchIntent: 'Commercial',
    pillar: 'digitizing',
    schemaType: 'Service',
    faqs: [
      {
        question: 'How does chenille digitizing differ from standard lockstitch embroidery?',
        answer: 'Chenille uses specialty moss-loop and chain-stitch needles with heavy yarn rather than standard spool thread. Digitizing requires specialized loop-direction pathing and lower stitch counts to allow the yarn to loft without crushing.',
      },
      {
        question: 'What machines run chenille stitch files?',
        answer: 'Chenille files are compatible with combo embroidery-chenille machines (such as Tajima TCMX or Barudan BEXY) or dedicated multi-needle chenille equipment.',
      },
      {
        question: 'Do you digitize both moss stitch and chain stitch?',
        answer: 'Yes. We program the dense moss stitch to fill the interior body of letters or mascots and outer chain stitching for sharp borders and fine detail definition.',
      },
    ],
  },

  // 09. Patch Digitizing
  patchDigitizing: {
    id: '09',
    name: 'Patch Digitizing',
    slug: 'patch-digitizing',
    url: '/patch-digitizing/',
    title: 'Embroidery Patch Digitizing Services | Meridian Stitchworks',
    h1: 'Embroidery Digitizing for Custom Patches',
    metaDescription: 'Machine-ready digitizing for embroidered patch designs. Share the patch size, border, backing and artwork to receive a production-aware quote.',
    primaryKeyword: 'patch digitizing',
    secondaryKeywords: ['embroidered patch digitizing', 'merrow border digitizing', 'emblem digitizing', 'patch border stitch file'],
    searchIntent: 'Commercial',
    pillar: 'digitizing',
    schemaType: 'Service',
    faqs: [
      {
        question: 'What is the difference between patch digitizing and finished patch manufacturing?',
        answer: 'Patch digitizing provides the digital stitch file (.DST, .PES, etc.) formatted for you to sew patches on your own embroidery equipment. If you need finished physical patches manufactured and shipped, see our Custom Patches section.',
      },
      {
        question: 'How do you format a file for merrowed edge versus satin border patches?',
        answer: 'For patches that will receive an overlock merrowed border after cutting, we digitize a clean placement and safety boundary run. For laser-cut or hot-cut patches sewn completely on the embroidery machine, we digitize a dense, reinforced outer satin border.',
      },
      {
        question: 'Can you gang multiple patch files onto one master hoop layout?',
        answer: 'Yes. We can lay out multiple patch repeats across your master multi-head frame dimensions with trim optimizations between repeats to maximize machine throughput.',
      },
    ],
  },

  // 10. Vector Art Services
  vectorArtServices: {
    id: '10',
    name: 'Vector Art Services',
    slug: 'vector-art-services',
    url: '/vector-art-services/',
    title: 'Vector Art Services & Logo Conversion | Meridian Stitchworks',
    h1: 'Professional Vector Art & Logo Conversion',
    metaDescription: 'Convert raster artwork into clean, editable vector files for print, apparel and production workflows. Upload your design for a vector art quote.',
    primaryKeyword: 'vector art services',
    secondaryKeywords: ['vector art conversion', 'logo vectorization', 'screen printing artwork prep', 'raster to vector redraw'],
    searchIntent: 'Commercial',
    pillar: 'vector-art',
    schemaType: 'Service',
    faqs: [
      {
        question: 'Why is vector artwork necessary for apparel decoration?',
        answer: 'Raster images (JPEG, PNG) lose resolution and become pixelated when scaled. Vector artwork uses mathematical curves (Bezier paths) that can be scaled infinitely without quality loss, required for high-resolution screen print film, vinyl cutting, and precise digitizing.',
      },
      {
        question: 'What file formats will I receive?',
        answer: 'Every vector conversion order includes production-standard Adobe Illustrator (.AI), Encapsulated PostScript (.EPS), scalable vector graphic (.SVG), and print-ready high-resolution (.PDF), along with a transparent PNG preview.',
      },
      {
        question: 'Can you provide color separations for screen printing?',
        answer: 'Yes. We separate complex multicolor artwork into clean spot-color layers with registration marks, specified chokes/spreads (trapping), and Pantone Matching System (PMS) color callouts.',
      },
      {
        question: 'How do you handle blurry or low-resolution customer photos?',
        answer: 'Our artists manually redraw every path and shape using precision pen tools rather than relying on noisy automated autotrace scripts, ensuring crisp corners, smooth arcs, and authentic typography.',
      },
    ],
  },

  // 11. File Conversion & Editing
  fileConversionEditing: {
    id: '11',
    name: 'File Conversion & Editing',
    slug: 'file-conversion-editing',
    url: '/file-conversion-editing/',
    title: 'Embroidery File Conversion & Editing | Meridian',
    h1: 'Embroidery File Conversion & Design Editing',
    metaDescription: 'Need an embroidery file converted or adjusted? Check supported machine formats, editing options and submit your file for review and a quote.',
    primaryKeyword: 'embroidery file conversion',
    secondaryKeywords: ['embroidery design editing', 'DST PES conversion', 'stitch file resize', 'embroidery format converter'],
    searchIntent: 'Commercial',
    pillar: 'digitizing',
    schemaType: 'Service',
    faqs: [
      {
        question: 'Can any stitch file simply be resized automatically?',
        answer: 'Stitch files (.DST, .EXP) contain pure machine coordinates without native object data. Resizing more than 10-15% without recalculating stitch count causes density problems. We open the file, rebuild object outlines where necessary, and regenerate appropriate stitch densities.',
      },
      {
        question: 'Can you convert from DST to PES or EXP?',
        answer: 'Yes. We convert between all commercial machine formats with proper color assignments and stop command translations.',
      },
      {
        question: 'What kind of design edits can you perform on existing files?',
        answer: 'We can remove outdated phone numbers or dates, add new lettering, split designs for different hoop sizes, change stitch angles, or adjust density for lighter or heavier fabrics.',
      },
    ],
  },

  // 12. Custom Patches Hub
  customPatches: {
    id: '12',
    name: 'Custom Patches',
    slug: 'custom-patches',
    url: '/custom-patches/',
    title: 'Custom Patches for Businesses | Meridian Stitchworks',
    h1: 'Custom Patches for Brands, Teams & Businesses',
    metaDescription: 'Explore custom embroidered, woven, chenille and PVC patches for brands, uniforms, teams and organizations. Share your artwork and quantity for a quote.',
    primaryKeyword: 'custom patches',
    secondaryKeywords: ['custom logo patches', 'custom patches for businesses', 'commercial patch manufacturing', 'bulk custom patches'],
    searchIntent: 'Commercial / transactional',
    pillar: 'patches',
    schemaType: 'Service',
    faqs: [
      {
        question: 'What patch styles do you manufacture?',
        answer: 'We manufacture four core commercial patch styles: Traditional Embroidered Patches (classic textured thread), Woven Patches (ultra-sharp fine detail and text), Chenille Patches (vintage varsity letterman texture), and 3D PVC Rubber Patches (weatherproof, rugged tactile relief).',
      },
      {
        question: 'What backing options are available for custom patches?',
        answer: 'We provide Iron-On (heat-seal backing for commercial heat press application), Hook & Loop (Velcro-style backing with matching loop swatch), Sew-On (clean twill backing for traditional garment stitching), and Peel-and-Stick self-adhesive (for temporary events or hard surfaces).',
      },
      {
        question: 'What are your minimum order quantities (MOQs)?',
        answer: 'Our standard patch minimum order quantity starts at 50 pieces for embroidered and woven styles, and 100 pieces for custom molded PVC patches. Wholesale volume discounts scale at 100, 250, 500, 1,000, and 2,500+ units.',
      },
      {
        question: 'Do I get to approve a physical proof before bulk production?',
        answer: 'Yes. Before any mass manufacturing begins, we provide a high-resolution pre-production digital photo proof of the actual stitched or molded sample for your written approval.',
      },
    ],
  },

  // 13. Embroidered Patches
  embroideredPatches: {
    id: '13',
    name: 'Embroidered Patches',
    slug: 'embroidered-patches',
    url: '/embroidered-patches/',
    title: 'Custom Embroidered Patches | Meridian Stitchworks',
    h1: 'Custom Embroidered Logo Patches',
    metaDescription: 'Order custom embroidered patches for uniforms, clubs, brands and teams. Explore sizes, borders, backings and bulk order options.',
    primaryKeyword: 'custom embroidered patches',
    secondaryKeywords: ['embroidered logo patches', 'merrowed edge patches', 'iron-on embroidered emblems', 'uniform embroidered patches'],
    searchIntent: 'Commercial / transactional',
    pillar: 'patches',
    schemaType: 'Service',
    faqs: [
      {
        question: 'What is the difference between 50%, 75%, and 100% embroidery coverage?',
        answer: 'Coverage refers to the percentage of the patch surface covered by thread versus exposed twill background. 50% coverage has exposed twill backing with stitched graphics. 100% coverage completely covers the background twill with dense thread stitching for a rich, heavy feel.',
      },
      {
        question: 'When should I choose a merrowed border versus a laser-cut border?',
        answer: 'Merrowed borders feature a traditional heavy overlocked rolled thread edge, ideal for regular geometric shapes (circles, ovals, rectangles, shields). Laser-cut borders provide a flat, heat-sealed edge necessary for complex custom die-cut outlines.',
      },
      {
        question: 'How durable are embroidered patches under commercial washing?',
        answer: 'Our embroidered patches use colorfast 100% polyester threads resistant to chlorine bleach, industrial laundry detergents, and UV exposure, engineered for rugged workwear and uniform duty.',
      },
    ],
  },

  // 14. Woven Patches
  wovenPatches: {
    id: '14',
    name: 'Woven Patches',
    slug: 'woven-patches',
    url: '/woven-patches/',
    title: 'Custom Woven Patches | Meridian Stitchworks',
    h1: 'Custom Woven Patches for Fine Detail Logos',
    metaDescription: 'Custom woven patches for detailed logos, labels and apparel branding. Compare woven and embroidered finishes and request a bulk quote.',
    primaryKeyword: 'custom woven patches',
    secondaryKeywords: ['woven logo patches', 'high density woven labels', 'flat woven emblems', 'detailed woven patches'],
    searchIntent: 'Commercial / transactional',
    pillar: 'patches',
    schemaType: 'Service',
    faqs: [
      {
        question: 'Why choose woven patches over traditional embroidered patches?',
        answer: 'Woven patches are woven on high-density jacquard looms using much thinner polyester yarns without a twill base. This enables clean reproduction of ultra-fine text (down to 1.5mm), intricate gradients, photographic details, and thin line weights that standard embroidery thread cannot reproduce.',
      },
      {
        question: 'Are woven patches thinner than embroidered patches?',
        answer: 'Yes. Woven patches have a smooth, low-profile flat surface that lies flush against garments, making them preferred by premium apparel brands for sleeve tags, hem labels, and technical outerwear.',
      },
      {
        question: 'Can woven patches have merrowed borders?',
        answer: 'Yes. Regular shapes can be finished with a classic merrowed border, or with an ultrasonic laser-cut heat-sealed border for sleek contemporary presentation.',
      },
    ],
  },

  // 15. Chenille Patches
  chenillePatches: {
    id: '15',
    name: 'Chenille Patches',
    slug: 'chenille-patches',
    url: '/chenille-patches/',
    title: 'Custom Chenille Patches & Varsity Letters | Meridian',
    h1: 'Custom Chenille Patches for Varsity & Apparel',
    metaDescription: 'Custom chenille patches and varsity letters for schools, teams, clubs and apparel brands. Share your design and quantity for a quote.',
    primaryKeyword: 'custom chenille patches',
    secondaryKeywords: ['varsity chenille patches', 'letterman jacket patches', 'chenille embroidered emblems', 'collegiate chenille patches'],
    searchIntent: 'Commercial / transactional',
    pillar: 'patches',
    schemaType: 'Service',
    faqs: [
      {
        question: 'What creates the classic fluffy texture of chenille patches?',
        answer: 'Chenille is constructed using specialized looping yarn needles that create raised plush loops (moss stitch), traditionally built on double-layer wool felt backing for varsity jackets and collegiate sweaters.',
      },
      {
        question: 'What is the minimum size for a custom chenille patch?',
        answer: 'Due to the thick yarn loops, chenille patches work best at sizes 4 inches and larger. Fine text and small detailed icons are usually produced using secondary lockstitch embroidery layered directly over the felt backing.',
      },
      {
        question: 'Can you produce custom shapes beyond standard letterman letters?',
        answer: 'Yes. We manufacture mascot emblems, school crests, musical notes, state outlines, and custom streetwear graphics combining chenille yarn, felt layers, and metallic embroidery thread.',
      },
    ],
  },

  // 16. PVC Patches
  pvcPatches: {
    id: '16',
    name: 'PVC Patches',
    slug: 'pvc-patches',
    url: '/pvc-patches/',
    title: 'Custom PVC Patches | Meridian Stitchworks',
    h1: 'Custom PVC & Rubber Logo Patches',
    metaDescription: 'Custom PVC patches for apparel, bags, uniforms and branded gear. Explore raised details, shapes, attachment options and request a production quote.',
    primaryKeyword: 'custom PVC patches',
    secondaryKeywords: ['rubber logo patches', '3D PVC patches', 'tactical velcro PVC emblems', 'waterproof rubber patches'],
    searchIntent: 'Commercial / transactional',
    pillar: 'patches',
    schemaType: 'Service',
    faqs: [
      {
        question: 'What are PVC patches made of?',
        answer: 'Our PVC patches are molded from flexible, waterproof polyvinyl chloride rubber. They never fade, fray, crack, or peel, making them the standard choice for tactical gear, outdoor outerwear, footwear, and duty uniforms.',
      },
      {
        question: 'What is the difference between 2D and 3D sculpted PVC?',
        answer: '2D PVC patches feature flat graphic layers with stepped dimensional levels. 3D PVC patches feature smooth, rounded, sculpted contours that give curves, letterings, and characters realistic tactile depth.',
      },
      {
        question: 'How are PVC patches attached to garments and equipment?',
        answer: 'Most PVC patches are ordered with industrial Hook & Loop (Velcro) backing or with a molded perimeter sew-channel—a recessed groove along the border that allows a sewing machine needle to stitch through without cutting into the rubber graphics.',
      },
    ],
  },

  // 17. Wholesale Patches
  wholesalePatches: {
    id: '17',
    name: 'Wholesale Patches',
    slug: 'wholesale-patches',
    url: '/wholesale-patches/',
    title: 'Wholesale Custom Patches & Bulk Orders | Meridian',
    h1: 'Wholesale Custom Patches for Businesses',
    metaDescription: 'Wholesale custom patches for apparel brands, embroidery shops, uniform suppliers and organizations. Request volume pricing and repeat-order support.',
    primaryKeyword: 'wholesale custom patches',
    secondaryKeywords: ['custom patches wholesale', 'bulk patches', 'b2b patch manufacturing tiers', 'contract patch supplier'],
    searchIntent: 'B2B / transactional',
    pillar: 'patches',
    schemaType: 'Service',
    faqs: [
      {
        question: 'What volume discount tiers are available for wholesale orders?',
        answer: 'Our wholesale pricing scales progressively across volume tiers: 100, 250, 500, 1,000, 2,500, and 5,000+ pieces. The higher the volume, the lower your unit cost.',
      },
      {
        question: 'Do you offer repeat-order archiving and mold retention?',
        answer: 'Yes. For recurring accounts, all digital punch files and physical PVC custom molds are archived permanently. Reorders incur zero setup fees and benefit from accelerated production scheduling.',
      },
      {
        question: 'Can you provide blind drop-shipping to our end clients?',
        answer: 'Yes. We offer commercial blind packaging and direct drop-shipping with your company branding on packing slips, ensuring complete white-label confidentiality for distributors and decorators.',
      },
    ],
  },

  // 18. Get a Quote (Primary Canonical)
  getAQuote: {
    id: '18',
    name: 'Get a Quote',
    slug: 'get-a-quote',
    url: '/get-a-quote/',
    title: 'Get an Embroidery & Custom Patch Quote | Meridian',
    h1: 'Request a Quote from Meridian Stitchworks',
    metaDescription: 'Tell us about your digitizing, patch, printing or apparel project. Upload artwork and specifications so our team can review your requirements.',
    primaryKeyword: 'embroidery digitizing quote',
    secondaryKeywords: ['custom patch quote', 'embroidery services quote', 'b2b digitizing estimate', 'patch manufacturing cost'],
    searchIntent: 'Transactional',
    pillar: 'company',
    schemaType: 'ContactPage',
    faqs: [
      {
        question: 'How quickly will I receive my quote?',
        answer: 'During standard business hours (8:00 AM – 7:00 PM EST), quote requests are reviewed and answered with exact stitch counts and pricing within 1 to 2 hours.',
      },
      {
        question: 'What artwork files should I upload?',
        answer: 'We accept vector files (AI, EPS, PDF, SVG) and high-resolution raster files (PNG, JPG, TIFF). Even clear photos or sketches can be reviewed for vectorization or digitizing.',
      },
      {
        question: 'Is there any cost or obligation for requesting a quote?',
        answer: 'Never. All quotes, stitch count estimations, and technical production reviews are 100% free with no obligation to purchase.',
      },
    ],
  },

  // Backward compatibility alias for quote
  quote: {
    id: '18',
    name: 'Get a Quote',
    slug: 'get-a-quote',
    url: '/get-a-quote/',
    title: 'Get an Embroidery & Custom Patch Quote | Meridian',
    h1: 'Request a Quote from Meridian Stitchworks',
    metaDescription: 'Tell us about your digitizing, patch, printing or apparel project. Upload artwork and specifications so our team can review your requirements.',
    primaryKeyword: 'embroidery digitizing quote',
    secondaryKeywords: ['custom patch quote', 'embroidery services quote', 'b2b digitizing estimate', 'patch manufacturing cost'],
    searchIntent: 'Transactional',
    pillar: 'company',
    schemaType: 'ContactPage',
  },

  // 19. About Us
  about: {
    id: '19',
    name: 'About Us',
    slug: 'about',
    url: '/about/',
    title: 'About Meridian Stitchworks | Precision Digitizing & Patch Partner',
    h1: 'Crafting Precision Stitch Files & Custom Patches for American Industry',
    metaDescription: 'Learn about Meridian Stitchworks, our commitment to industrial craft standards, machine compatibility, and transparent B2B production partnerships.',
    primaryKeyword: 'about Meridian Stitchworks',
    secondaryKeywords: ['embroidery digitizing partner', 'commercial patch supplier', 'b2b apparel decoration partner', 'industrial craft standards'],
    searchIntent: 'Informational / brand',
    pillar: 'company',
    schemaType: 'AboutPage',
    faqs: [
      {
        question: 'What is Meridian Stitchworks’ production philosophy?',
        answer: 'We view digitizing not as a graphic design afterthought, but as an industrial engineering discipline. An embroidery file must run efficiently on high-speed commercial multi-head machinery with zero thread breaks, clean trims, and flawless fabric tension.',
      },
      {
        question: 'How does your hybrid fulfillment model work?',
        answer: 'We operate with full operational transparency: master artisan digitizing and specialized manufacturing are paired with US-aligned business operations, customer support, and quality assurance, delivering premium quality without domestic price premiums.',
      },
      {
        question: 'Do you work with individual retail consumers or only B2B shops?',
        answer: 'While our primary operations and volume pricing are engineered for commercial embroidery shops, apparel decorators, brands, and uniform suppliers, we welcome quality-focused individual projects that meet our production minimums.',
      },
    ],
  },

  // 20. How It Works
  howItWorks: {
    id: '20',
    name: 'How It Works',
    slug: 'how-it-works',
    url: '/how-it-works/',
    title: 'How It Works | Digitizing & Custom Patch Production Process',
    h1: 'From Artwork to Machine-Ready Stitch File & Custom Patch',
    metaDescription: 'Discover our 4-stage B2B production workflow: artwork prep, precision digitizing, sew-out proofing, and fast shop-floor delivery.',
    primaryKeyword: 'embroidery digitizing process',
    secondaryKeywords: ['how embroidery digitizing works', 'custom patch manufacturing process', 'embroidery proofing workflow', 'tajima barudan file production'],
    searchIntent: 'Informational / commercial',
    pillar: 'company',
    schemaType: 'WebPage',
    faqs: [
      {
        question: 'How does the 4-step workflow guarantee quality?',
        answer: 'Every order progresses systematically through Artwork Analysis & Substrate Planning, Precision Manual Pathing, Digital Sew-Out Proofing, and Final Machine Format Delivery with permanent archival.',
      },
      {
        question: 'What happens if a design needs an edit after I run a test sew-out?',
        answer: 'Minor adjustments (density tweaks, pull compensation shifts, size scaling up to 15%, or machine format changes) are handled within 2 hours free of charge.',
      },
      {
        question: 'How do you test sew-out files before delivery?',
        answer: 'We generate multi-layer 3D rendered simulations inspecting every needle penetration, trim location, underlay skeleton, and top-stitch direction before releasing files.',
      },
    ],
  },

  // 21. Portfolio
  portfolio: {
    id: '21',
    name: 'Portfolio',
    slug: 'portfolio',
    url: '/portfolio/',
    title: 'Production Portfolio & Stitch Gallery | Meridian Stitchworks',
    h1: 'Precision Embroidery & Custom Patch Gallery',
    metaDescription: 'Inspect real commercial digitizing sew-outs, 3D puff headwear, fine woven patches, varsity chenille, and molded PVC rubber emblems.',
    primaryKeyword: 'embroidery digitizing portfolio',
    secondaryKeywords: ['custom patches portfolio', 'embroidery samples gallery', '3D puff samples', 'woven patch examples'],
    searchIntent: 'Commercial / proof',
    pillar: 'company',
    schemaType: 'CollectionPage',
    faqs: [
      {
        question: 'Are all portfolio items based on real production specifications?',
        answer: 'Yes. Every sample shows genuine stitch counts, target substrates, machine needle formats, and stabilization parameters calibrated for commercial machinery.',
      },
      {
        question: 'Can you replicate the exact technique shown in a portfolio item?',
        answer: 'Absolutely. Mention the portfolio sample reference code or title when submitting your quote request, and our digitizers will apply the exact density and pathing configuration.',
      },
    ],
  },

  // 22. Pricing
  pricing: {
    id: '22',
    name: 'Pricing & Turnaround',
    slug: 'pricing',
    url: '/pricing/',
    title: 'Digitizing & Custom Patch Pricing | Meridian Stitchworks',
    h1: 'Transparent B2B Pricing & Production Turnarounds',
    metaDescription: 'Clear, predictable pricing for commercial embroidery digitizing, volume patch production tiers, and vector artwork services. Zero hidden fees.',
    primaryKeyword: 'embroidery digitizing pricing',
    secondaryKeywords: ['custom patch prices', 'b2b digitizing rates', 'wholesale patch pricing', 'vector art conversion cost'],
    searchIntent: 'Commercial / transactional',
    pillar: 'company',
    schemaType: 'WebPage',
    faqs: [
      {
        question: 'Are there any hidden setup or format export fees?',
        answer: 'Never. Digitizing quotes are flat-rate or stitch-bracket based. We include digital sew-out simulations, PDF color sequence sheets, and all machine format exports (.DST, .PES, .EXP, etc.) with zero additional charges.',
      },
      {
        question: 'Do you charge for minor revisions or resizing?',
        answer: 'Minor edits within 30 days (up to 15% size changes, thread color swaps, density adjustments) are 100% free.',
      },
      {
        question: 'What are the volume discount brackets for custom patches?',
        answer: 'Physical patches scale down significantly with quantity: tiers at 50, 100, 250, 500, 1,000, and 2,500+ units. Repeat orders incur zero new mold or punch fees.',
      },
    ],
  },

  // 23. Contact Us
  contact: {
    id: '23',
    name: 'Contact Us',
    slug: 'contact',
    url: '/contact/',
    title: 'Contact Meridian Stitchworks | Customer Support & Inquiries',
    h1: 'Contact Our Digitizing & Production Team',
    metaDescription: 'Have questions about file compatibility, patch specifications, or wholesale terms? Get in touch with the Meridian Stitchworks team today.',
    primaryKeyword: 'contact Meridian Stitchworks',
    secondaryKeywords: ['embroidery digitizing support', 'patch production questions', 'b2b quote inquiries', 'meridian stitchworks email'],
    searchIntent: 'Contact / informational',
    pillar: 'company',
    schemaType: 'ContactPage',
    faqs: [
      {
        question: 'What is the fastest way to get a quote on a new project?',
        answer: 'The fastest method is using our online Request a Quote form (/get-a-quote/), which allows you to upload artwork files directly and specify technical garment requirements.',
      },
      {
        question: 'Can I email artwork directly to your team?',
        answer: 'Yes! You can email your files and project notes directly to quotes@meridianstitchworks.com. Our team responds within 1–2 hours during business hours.',
      },
      {
        question: 'What are your customer support operating hours?',
        answer: 'Our customer support and quote desk is available Monday through Friday from 8:00 AM to 7:00 PM Eastern Standard Time (EST). Digitizing production operates around the clock to meet standard 24-hour turnaround commitments.',
      },
    ],
  },

  // 24. Resources Hub
  resources: {
    id: '24',
    name: 'Resources & Knowledge Base',
    slug: 'resources',
    url: '/resources/',
    title: 'Embroidery & Patch Production Resources | Meridian Stitchworks',
    h1: 'Technical Resources, Guides & Industry Knowledge',
    metaDescription: 'Master embroidery digitizing, patch materials, machine settings, and apparel decoration with our technical guides and production playbooks.',
    primaryKeyword: 'embroidery digitizing guides',
    secondaryKeywords: ['custom patch guides', 'embroidery production resources', 'machine embroidery tutorials', 'digitizing best practices'],
    searchIntent: 'Informational',
    pillar: 'resources',
    schemaType: 'CollectionPage',
    faqs: [
      {
        question: 'Who writes and verifies these technical guides?',
        answer: 'All Meridian Stitchworks guides are authored and reviewed by professional embroidery digitizers and master patch production technicians with decades of collective commercial shop-floor experience.',
      },
      {
        question: 'Can I request a technical guide on a specific embroidery topic?',
        answer: 'Yes! We actively expand our 30-article editorial calendar based on customer inquiries. Email suggestions to quotes@meridianstitchworks.com.',
      },
    ],
  },

  // 25. Resources: Embroidery Digitizing
  resourcesDigitizing: {
    id: '25',
    name: 'Embroidery Digitizing Resources',
    slug: 'resources/embroidery-digitizing',
    url: '/resources/embroidery-digitizing/',
    title: 'Embroidery Digitizing Guides & Technical Tutorials | Meridian',
    h1: 'Embroidery Digitizing Knowledge & Machine Calibration',
    metaDescription: 'Technical guides on stitch densities, underlay mechanics, push-pull compensation, cap embroidery, and machine format compatibility.',
    primaryKeyword: 'embroidery digitizing tutorials',
    secondaryKeywords: ['embroidery machine file guides', 'pull compensation techniques', 'cap digitizing guide', '3d puff tutorials'],
    searchIntent: 'Informational',
    pillar: 'resources',
    schemaType: 'CollectionPage',
  },

  // 26. Resources: Custom Patches
  resourcesPatches: {
    id: '26',
    name: 'Custom Patches Resources',
    slug: 'resources/custom-patches',
    url: '/resources/custom-patches/',
    title: 'Custom Patch Manufacturing Guides & Material Comparisons | Meridian',
    h1: 'Custom Patch Engineering, Backings & Border Guides',
    metaDescription: 'Comprehensive guides comparing embroidered vs woven patches, PVC rubber molding, chenille varsity construction, and heat-seal backings.',
    primaryKeyword: 'custom patch guide',
    secondaryKeywords: ['embroidered vs woven patches', 'patch backing comparison', 'merrowed border guide', 'pvc patch design tips'],
    searchIntent: 'Informational',
    pillar: 'resources',
    schemaType: 'CollectionPage',
  },

  // 27. Resources: Apparel Decoration
  resourcesApparel: {
    id: '27',
    name: 'Apparel Decoration Resources',
    slug: 'resources/apparel-decoration',
    url: '/resources/apparel-decoration/',
    title: 'Apparel Decoration & Vector Preparation Guides | Meridian',
    h1: 'Apparel Decoration, Screen Printing & Vector Standards',
    metaDescription: 'Expert guides on screen printing color separations, Direct-to-Film (DTF) file prep, substrate selection, and commercial decorating workflows.',
    primaryKeyword: 'apparel decoration guides',
    secondaryKeywords: ['screen printing color separation guide', 'vector art for apparel', 'dtf print file preparation', 'garment decoration techniques'],
    searchIntent: 'Informational',
    pillar: 'resources',
    schemaType: 'CollectionPage',
  },

  // 28. Privacy Policy
  privacyPolicy: {
    id: '28',
    name: 'Privacy Policy',
    slug: 'privacy-policy',
    url: '/privacy-policy/',
    title: 'Privacy Policy | Meridian Stitchworks',
    h1: 'Meridian Stitchworks Privacy Policy',
    metaDescription: 'Our commitment to protecting your artwork, business contact details, and customer information.',
    primaryKeyword: 'privacy policy',
    secondaryKeywords: ['meridian stitchworks privacy', 'artwork confidentiality'],
    searchIntent: 'Informational',
    pillar: 'company',
    schemaType: 'WebPage',
  },

  // 29. Terms & Conditions
  termsAndConditions: {
    id: '29',
    name: 'Terms & Conditions',
    slug: 'terms-and-conditions',
    url: '/terms-and-conditions/',
    title: 'Terms & Conditions | Meridian Stitchworks',
    h1: 'Terms & Conditions of Service',
    metaDescription: 'Commercial terms of service, payment terms, revision policies, intellectual property rights, and fulfillment standards for Meridian Stitchworks.',
    primaryKeyword: 'terms and conditions',
    secondaryKeywords: ['meridian stitchworks terms', 'digitizing service agreement', 'commercial patch terms'],
    searchIntent: 'Informational',
    pillar: 'company',
    schemaType: 'WebPage',
  },

  // Backward compatibility alias for terms
  terms: {
    id: '29',
    name: 'Terms & Conditions',
    slug: 'terms-and-conditions',
    url: '/terms-and-conditions/',
    title: 'Terms & Conditions | Meridian Stitchworks',
    h1: 'Terms & Conditions of Service',
    metaDescription: 'Commercial terms of service, payment terms, revision policies, intellectual property rights, and fulfillment standards for Meridian Stitchworks.',
    primaryKeyword: 'terms and conditions',
    secondaryKeywords: ['meridian stitchworks terms', 'digitizing service agreement', 'commercial patch terms'],
    searchIntent: 'Informational',
    pillar: 'company',
    schemaType: 'WebPage',
  },
};

export const MACHINE_COMPATIBILITY_SPECS = {
  title: 'Commercial Multi-Head Machine Compatibility',
  subtitle: 'Calibrated specifically for high-speed multi-head production equipment.',
  headers: ['Machine Brand', 'Native Output Format', 'Supported Rotaries & Hoops', 'Optimized Settings'],
  rows: [
    ['Tajima', '.DST / .DSB', 'Tubular, 270° Cap Frames, Flat Table', 'Calibrated jump trims, auto-lock stitches'],
    ['Barudan', '.DST / .FDR', 'Advantage Cap Hoops, QS Tubing', 'Customized pull comp for high-tension Barudan arms'],
    ['Melco', '.EXP / .OFS', 'Wide Cap Frames, Fast Clamp Pro', 'Acti-Feed thread tension calibration parameters'],
    ['Brother / Baby Lock', '.PES / .PEC', 'PR Series Cap Hoops, Border Frames', 'Accurate color palette mapping & stop sequences'],
    ['ZSK', '.DST / .ZSK', 'Tubular & Specialty Flat Head', 'Heavy underlay stabilization for industrial outerwear'],
    ['Happy / SWF', '.DST / .TAP', 'Quick-Change Cap Systems', 'Pathing optimized for minimal thread tension variance'],
  ],
};

export const PATCH_COMPARISON_SPECS = {
  title: 'Custom Patch Construction Comparison',
  subtitle: 'Choose the ideal physical emblem construction for your garment application.',
  headers: ['Patch Style', 'Best For', 'Detail Capability', 'Texture / Hand Feel', 'Standard MOQ'],
  rows: [
    ['Embroidered', 'Uniforms, workwear, hats, clubs', 'Standard logos down to 4.5mm text', 'Classic stitched surface, textured twill', '50 pcs'],
    ['Woven', 'Fine text, detailed art, apparel labels', 'Ultra-high detail down to 1.5mm text', 'Smooth, flat, low-profile lightweight', '50 pcs'],
    ['Chenille', 'Varsity jackets, collegiate, streetwear', 'Bold shapes, varsity block letters', 'Plush, fuzzy, 3D raised looped yarn', '50 pcs'],
    ['3D PVC Rubber', 'Tactical gear, outdoor jackets, bags', 'Sharp molded 2D or 3D dimensional relief', 'Flexible, waterproof, rugged rubber', '100 pcs'],
  ],
};

export const PLANNED_ARTICLES: ArticleMeta[] = [
  {
    "id": "01",
    "title": "What Is Embroidery Digitizing? A Complete Beginner's Guide",
    "targetKeyword": "what is embroidery digitizing",
    "intent": "Informational",
    "category": "embroidery-digitizing",
    "categoryTitle": "Embroidery Digitizing",
    "summary": "Link to main digitizing service; define the process and deliverables.",
    "relatedServiceUrl": "/embroidery-digitizing/",
    "readTime": "5-7 min read",
    "cta": "Get a Digitizing Quote",
    "slot": "Month 1 / Week 1"
  },
  {
    "id": "02",
    "title": "How Professional Embroidery Digitizing Works",
    "targetKeyword": "how embroidery digitizing works",
    "intent": "Informational / commercial",
    "category": "embroidery-digitizing",
    "categoryTitle": "Embroidery Digitizing",
    "summary": "Explain artwork review, stitch planning, test sew-out, corrections and file handoff.",
    "relatedServiceUrl": "/embroidery-digitizing/",
    "readTime": "5-7 min read",
    "cta": "Upload Artwork",
    "slot": "Month 1 / Week 1"
  },
  {
    "id": "03",
    "title": "DST vs PES vs EMB: Understanding Embroidery File Formats",
    "targetKeyword": "DST vs PES vs EMB",
    "intent": "Informational",
    "category": "embroidery-digitizing",
    "categoryTitle": "Embroidery Digitizing",
    "summary": "Compare common formats, machine compatibility and editable source considerations.",
    "relatedServiceUrl": "/file-conversion-editing/",
    "readTime": "5-7 min read",
    "cta": "Check File Compatibility",
    "slot": "Month 1 / Week 2"
  },
  {
    "id": "04",
    "title": "How to Prepare Your Logo for Embroidery Digitizing",
    "targetKeyword": "prepare logo for embroidery",
    "intent": "Informational / commercial",
    "category": "embroidery-digitizing",
    "categoryTitle": "Embroidery Digitizing",
    "summary": "Explain vector/raster input, size, detail, color, garment and placement.",
    "relatedServiceUrl": "/embroidery-digitizing/",
    "readTime": "5-7 min read",
    "cta": "Request a Digitizing Quote",
    "slot": "Month 1 / Week 2"
  },
  {
    "id": "05",
    "title": "Why Does Embroidery Pucker? Causes and Fixes",
    "targetKeyword": "why embroidery puckers",
    "intent": "Informational",
    "category": "embroidery-digitizing",
    "categoryTitle": "Embroidery Digitizing",
    "summary": "Discuss fabric, stabilizer, hooping, density, tension and design factors.",
    "relatedServiceUrl": "/embroidery-digitizing/",
    "readTime": "5-7 min read",
    "cta": "Ask About a Design Review",
    "slot": "Month 1 / Week 3"
  },
  {
    "id": "06",
    "title": "Understanding Stitch Density, Underlay and Pull Compensation",
    "targetKeyword": "embroidery stitch density underlay pull compensation",
    "intent": "Informational / expert",
    "category": "embroidery-digitizing",
    "categoryTitle": "Embroidery Digitizing",
    "summary": "Explain terms, trade-offs and why settings depend on fabric/design.",
    "relatedServiceUrl": "/embroidery-digitizing/",
    "readTime": "5-7 min read",
    "cta": "Get a Professional Digitizing Quote",
    "slot": "Month 1 / Week 3"
  },
  {
    "id": "07",
    "title": "Manual vs Automatic Embroidery Digitizing",
    "targetKeyword": "manual vs automatic embroidery digitizing",
    "intent": "Informational / commercial",
    "category": "embroidery-digitizing",
    "categoryTitle": "Embroidery Digitizing",
    "summary": "Compare control, cleanup, test sew-out, complexity and use cases without exaggerated claims.",
    "relatedServiceUrl": "/embroidery-digitizing/",
    "readTime": "5-7 min read",
    "cta": "Discuss Your Artwork",
    "slot": "Month 1 / Week 4"
  },
  {
    "id": "08",
    "title": "How to Choose an Embroidery Digitizing Service",
    "targetKeyword": "choose embroidery digitizing service",
    "intent": "Commercial investigation",
    "category": "embroidery-digitizing",
    "categoryTitle": "Embroidery Digitizing",
    "summary": "Checklist covering examples, formats, revisions, communication, QA and delivery.",
    "relatedServiceUrl": "/embroidery-digitizing/",
    "readTime": "5-7 min read",
    "cta": "Request a Quote",
    "slot": "Month 1 / Week 4"
  },
  {
    "id": "09",
    "title": "Cap Digitizing vs Flat Embroidery Digitizing",
    "targetKeyword": "cap vs flat embroidery digitizing",
    "intent": "Informational / commercial",
    "category": "embroidery-digitizing",
    "categoryTitle": "Embroidery Digitizing",
    "summary": "Explain cap frame/placement, sequencing, backing and design constraints.",
    "relatedServiceUrl": "/cap-digitizing/",
    "readTime": "5-7 min read",
    "cta": "Get a Cap Digitizing Quote",
    "slot": "Month 2 / Week 1"
  },
  {
    "id": "10",
    "title": "What Is 3D Puff Embroidery and How Does It Work?",
    "targetKeyword": "what is 3D puff embroidery",
    "intent": "Informational / commercial",
    "category": "embroidery-digitizing",
    "categoryTitle": "Embroidery Digitizing",
    "summary": "Explain foam, raised effect, suitable artwork and limitations.",
    "relatedServiceUrl": "/3d-puff-digitizing/",
    "readTime": "5-7 min read",
    "cta": "Request 3D Puff Digitizing",
    "slot": "Month 2 / Week 1"
  },
  {
    "id": "11",
    "title": "How to Digitize Small Letters for Embroidery",
    "targetKeyword": "small lettering embroidery digitizing",
    "intent": "Informational / commercial",
    "category": "embroidery-digitizing",
    "categoryTitle": "Embroidery Digitizing",
    "summary": "Cover font selection, fabric, height, stitch choice, testing and limitations.",
    "relatedServiceUrl": "/small-lettering-digitizing/",
    "readTime": "5-7 min read",
    "cta": "Ask About Small Lettering",
    "slot": "Month 2 / Week 2"
  },
  {
    "id": "12",
    "title": "What Is Appliqué Embroidery?",
    "targetKeyword": "what is applique embroidery",
    "intent": "Informational",
    "category": "embroidery-digitizing",
    "categoryTitle": "Embroidery Digitizing",
    "summary": "Explain fabric pieces, placement, tack-down and finishing stitches.",
    "relatedServiceUrl": "/applique-digitizing/",
    "readTime": "5-7 min read",
    "cta": "Get an Appliqué Quote",
    "slot": "Month 2 / Week 2"
  },
  {
    "id": "13",
    "title": "How to Prepare Large Jacket Back Embroidery Designs",
    "targetKeyword": "jacket back embroidery digitizing",
    "intent": "Informational / commercial",
    "category": "embroidery-digitizing",
    "categoryTitle": "Embroidery Digitizing",
    "summary": "Discuss dimensions, hoops, placement, garment construction and stitch count.",
    "relatedServiceUrl": "/jacket-back-digitizing/",
    "readTime": "5-7 min read",
    "cta": "Request a Jacket Back Quote",
    "slot": "Month 2 / Week 3"
  },
  {
    "id": "14",
    "title": "What Is Chenille Embroidery?",
    "targetKeyword": "what is chenille embroidery",
    "intent": "Informational",
    "category": "embroidery-digitizing",
    "categoryTitle": "Embroidery Digitizing",
    "summary": "Explain pile/yarn effect, varsity use, digitizing vs manufacturing distinction.",
    "relatedServiceUrl": "/chenille-digitizing/",
    "readTime": "5-7 min read",
    "cta": "Explore Chenille Services",
    "slot": "Month 2 / Week 3"
  },
  {
    "id": "15",
    "title": "How to Digitize Embroidery for Towels",
    "targetKeyword": "towel embroidery digitizing",
    "intent": "Informational / commercial",
    "category": "embroidery-digitizing",
    "categoryTitle": "Embroidery Digitizing",
    "summary": "Discuss pile, topping, underlay, font size and design suitability.",
    "relatedServiceUrl": "/specialty-embroidery-digitizing/",
    "readTime": "5-7 min read",
    "cta": "Request a Specialty Quote",
    "slot": "Month 2 / Week 4"
  },
  {
    "id": "16",
    "title": "Satin Stitch vs Fill Stitch: Which Should You Use?",
    "targetKeyword": "satin stitch vs fill stitch",
    "intent": "Informational",
    "category": "embroidery-digitizing",
    "categoryTitle": "Embroidery Digitizing",
    "summary": "Explain stitch characteristics, width, coverage and common applications.",
    "relatedServiceUrl": "/embroidery-digitizing/",
    "readTime": "5-7 min read",
    "cta": "Get a Digitizing Quote",
    "slot": "Month 2 / Week 4"
  },
  {
    "id": "17",
    "title": "Embroidered vs Woven Patches: What's the Difference?",
    "targetKeyword": "embroidered vs woven patches",
    "intent": "Informational / commercial",
    "category": "custom-patches",
    "categoryTitle": "Custom Patches",
    "summary": "Compare texture, detail, appearance, applications and cost factors.",
    "relatedServiceUrl": "/custom-patches/",
    "readTime": "5-7 min read",
    "cta": "Compare Patch Options",
    "slot": "Month 3 / Week 1"
  },
  {
    "id": "18",
    "title": "Chenille vs Embroidered Patches",
    "targetKeyword": "chenille vs embroidered patches",
    "intent": "Informational / commercial",
    "category": "custom-patches",
    "categoryTitle": "Custom Patches",
    "summary": "Compare texture, construction, use cases, durability and design suitability.",
    "relatedServiceUrl": "/chenille-patches/",
    "readTime": "5-7 min read",
    "cta": "Request a Patch Quote",
    "slot": "Month 3 / Week 1"
  },
  {
    "id": "19",
    "title": "What Are PVC Patches and Where Are They Used?",
    "targetKeyword": "what are PVC patches",
    "intent": "Informational / commercial",
    "category": "custom-patches",
    "categoryTitle": "Custom Patches",
    "summary": "Explain PVC construction, 2D/3D relief, attachments and use cases.",
    "relatedServiceUrl": "/pvc-patches/",
    "readTime": "5-7 min read",
    "cta": "Get a PVC Patch Quote",
    "slot": "Month 3 / Week 2"
  },
  {
    "id": "20",
    "title": "Iron-On vs Sew-On vs Hook-and-Loop Patches",
    "targetKeyword": "iron on vs sew on vs velcro patches",
    "intent": "Informational / commercial",
    "category": "custom-patches",
    "categoryTitle": "Custom Patches",
    "summary": "Compare attachment methods, garments, removal/reuse and care considerations.",
    "relatedServiceUrl": "/patch-backing-options/",
    "readTime": "5-7 min read",
    "cta": "Choose Your Patch Backing",
    "slot": "Month 3 / Week 2"
  },
  {
    "id": "21",
    "title": "How to Order Custom Embroidered Patches in Bulk",
    "targetKeyword": "custom embroidered patches bulk order",
    "intent": "Commercial investigation",
    "category": "custom-patches",
    "categoryTitle": "Custom Patches",
    "summary": "Explain quote inputs, artwork, size, quantity, proofing, MOQ and delivery.",
    "relatedServiceUrl": "/wholesale-patches/",
    "readTime": "5-7 min read",
    "cta": "Request Wholesale Pricing",
    "slot": "Month 3 / Week 3"
  },
  {
    "id": "22",
    "title": "How to Choose the Right Custom Patch Size",
    "targetKeyword": "custom patch size guide",
    "intent": "Informational / commercial",
    "category": "custom-patches",
    "categoryTitle": "Custom Patches",
    "summary": "Provide size measurement diagrams and use-case examples.",
    "relatedServiceUrl": "/custom-patches/",
    "readTime": "5-7 min read",
    "cta": "Get a Custom Patch Quote",
    "slot": "Month 3 / Week 3"
  },
  {
    "id": "23",
    "title": "How to Design a Professional Company Logo Patch",
    "targetKeyword": "company logo patch design",
    "intent": "Informational / commercial",
    "category": "custom-patches",
    "categoryTitle": "Custom Patches",
    "summary": "Cover legibility, shape, size, color, lettering and attachment.",
    "relatedServiceUrl": "/custom-patches/",
    "readTime": "5-7 min read",
    "cta": "Upload Your Logo",
    "slot": "Month 3 / Week 4"
  },
  {
    "id": "24",
    "title": "What Are Leather Patches Used For?",
    "targetKeyword": "custom leather patches",
    "intent": "Informational / commercial",
    "category": "custom-patches",
    "categoryTitle": "Custom Patches",
    "summary": "Explain leather/faux leather distinctions, engraving, embossing and common uses.",
    "relatedServiceUrl": "/leather-patches/",
    "readTime": "5-7 min read",
    "cta": "Request a Leather Patch Quote",
    "slot": "Month 3 / Week 4"
  },
  {
    "id": "25",
    "title": "Sublimated vs Embroidered Patches",
    "targetKeyword": "sublimated vs embroidered patches",
    "intent": "Informational / commercial",
    "category": "custom-patches",
    "categoryTitle": "Custom Patches",
    "summary": "Compare full-color artwork, texture, material and application limits.",
    "relatedServiceUrl": "/printed-patches/",
    "readTime": "5-7 min read",
    "cta": "Compare Patch Options",
    "slot": "Month 3 / Week 4"
  },
  {
    "id": "26",
    "title": "How to Design Chenille Varsity Letter Patches",
    "targetKeyword": "chenille varsity letter patches",
    "intent": "Informational / commercial",
    "category": "custom-patches",
    "categoryTitle": "Custom Patches",
    "summary": "Explain letter styles, borders, felt, colors and garment use.",
    "relatedServiceUrl": "/chenille-patches/",
    "readTime": "5-7 min read",
    "cta": "Request Chenille Patches",
    "slot": "Month 3 / Week 4"
  },
  {
    "id": "27",
    "title": "How Embroidery Shops Can Outsource Digitizing Without Losing Quality",
    "targetKeyword": "outsource embroidery digitizing",
    "intent": "B2B commercial",
    "category": "apparel-decoration",
    "categoryTitle": "Apparel Decoration",
    "summary": "Vendor selection, sample evaluation, file handling, revision loop and repeat orders.",
    "relatedServiceUrl": "/for-embroidery-shops/",
    "readTime": "5-7 min read",
    "cta": "Discuss Business Accounts",
    "slot": "Month 3 / Week 4"
  },
  {
    "id": "28",
    "title": "How Screen Printers Can Add Custom Patches to Their Services",
    "targetKeyword": "custom patches for screen printers",
    "intent": "B2B commercial",
    "category": "apparel-decoration",
    "categoryTitle": "Apparel Decoration",
    "summary": "Explain product expansion, quoting, partner fulfillment and handoff workflow.",
    "relatedServiceUrl": "/for-screen-printers/",
    "readTime": "5-7 min read",
    "cta": "Talk About Wholesale Patches",
    "slot": "Month 3 / Week 4"
  },
  {
    "id": "29",
    "title": "What Information Do You Need for an Embroidery Digitizing Quote?",
    "targetKeyword": "embroidery digitizing quote requirements",
    "intent": "Informational / transactional",
    "category": "apparel-decoration",
    "categoryTitle": "Apparel Decoration",
    "summary": "List artwork, size, placement, garment, format and deadline inputs.",
    "relatedServiceUrl": "/get-a-quote/",
    "readTime": "5-7 min read",
    "cta": "Submit Your Artwork",
    "slot": "Month 3 / Week 4"
  },
  {
    "id": "30",
    "title": "How to Compare Patch Suppliers for Quality and Reliability",
    "targetKeyword": "how to choose a custom patch supplier",
    "intent": "Commercial investigation",
    "category": "apparel-decoration",
    "categoryTitle": "Apparel Decoration",
    "summary": "Compare sample quality, communication, specs, MOQ, shipping, origin and reorder consistency.",
    "relatedServiceUrl": "/wholesale-patches/",
    "readTime": "5-7 min read",
    "cta": "Request a Wholesale Quote",
    "slot": "Month 3 / Week 4"
  }
];

export const PORTFOLIO_ITEMS: PortfolioItem[] = [
  {
    id: 'portfolio-01',
    title: 'Apex Racing Team Cap',
    category: 'digitizing',
    categoryLabel: 'Cap Digitizing',
    substrate: 'Structured 6-Panel Richardson 112 Trucker Cap',
    specs: 'Center-out bottom-up pathing with 0.45mm pull comp across buckram center seam',
    stitchCount: '8,420 Stitches',
    description: 'Precision curved-panel headwear file formatted for Tajima 270° cap frames. Engineered with progressive underlay bridging that guarantees zero needle deflection across the thick vertical front crown seam.',
    featured: true,
  },
  {
    id: 'portfolio-02',
    title: 'Lone Star Tactical Division',
    category: 'pvc',
    categoryLabel: 'Custom PVC Patches',
    substrate: 'Weatherproof Molded Polyvinyl Chloride with Micro Sew-Channel',
    specs: '3.5" × 2.75" Shield, Subdued Olive & Coyote Brown, Industrial Hook & Loop Backing',
    description: 'Rugged 3D sculpted PVC tactical morale patch. Features sharp dimensional relief, multi-level topography, and an indented perimeter sew channel for heavy duty field wear.',
    featured: true,
  },
  {
    id: 'portfolio-03',
    title: 'Iron Peak Outdoor Gear',
    category: 'digitizing',
    categoryLabel: '3D Puff Digitizing',
    substrate: 'High-Crown Structured Snapback (Otto Cap)',
    specs: '2.5mm EVA High-Density Foam with 0.18mm satin spacing & sealed angled caps',
    stitchCount: '11,650 Stitches',
    description: 'Aggressive raised 3D foam embroidery file. Dual-stage sequencing: flat text and borders stitch first, machine frames out for foam placement, then ultra-dense satin runs cleanly perforating the foam.',
    featured: true,
  },
  {
    id: 'portfolio-04',
    title: 'Heritage Varsity Letter “M”',
    category: 'chenille',
    categoryLabel: 'Chenille Patches',
    substrate: 'Double-Layer Wool Felt (Navy Blue / Athletic Gold)',
    specs: '4.5" Height, Moss Loop Center with Metallic Chain Stitch Perimeter Border',
    description: 'Traditional American collegiate varsity jacket letter. Looped moss yarn gives authentic plush tactile loft, bordered by precision chain stitching on durable 100% melton wool felt.',
    featured: true,
  },
  {
    id: 'portfolio-05',
    title: 'Timberline Expedition Back',
    category: 'digitizing',
    categoryLabel: 'Jacket Back Digitizing',
    substrate: 'Heavyweight Carhartt Duck Canvas Outerwear',
    specs: '11.4" Width, Open-Tatami Pattern with 4 Distinct Stitch Angles to Prevent Puckering',
    stitchCount: '38,900 Stitches',
    description: 'Large format jacket back embroidery file. Maximizes visual coverage while keeping stitch count lean, eliminating bullet-proof stiffness and protecting garment drape and movement.',
    featured: true,
  },
  {
    id: 'portfolio-06',
    title: 'Cascade Micro-Roasters',
    category: 'patches',
    categoryLabel: 'Woven Patches',
    substrate: 'High-Density Damask Jacquard Loom Polyester',
    specs: '2.5" Round, 100% Thread Surface, Ultrasonic Laser-Cut Edge with Iron-On Backing',
    description: 'Ultra-fine detail woven emblem capable of rendering crisp 1.4mm typography, thin steam wisps, and delicate line art impossible to achieve with standard 40-weight embroidery thread.',
    featured: true,
  },
  {
    id: 'portfolio-07',
    title: 'Valor Emergency Services',
    category: 'patches',
    categoryLabel: 'Embroidered Patches',
    substrate: 'Heavy Poly-Cotton Twill Base with 100% Thread Embroidery Coverage',
    specs: '3.75" Hexagon, Heavy Overlocked Merrowed Border, Commercial Heat-Seal Backing',
    description: 'Durable duty uniform patch built for industrial laundering. Bleach-resistant polyester embroidery threads with double-pass merrowed border edge preventing any perimeter fraying.',
    featured: false,
  },
  {
    id: 'portfolio-08',
    title: 'Pacific Coast Rowing Club',
    category: 'digitizing',
    categoryLabel: 'Left Chest Digitizing',
    substrate: 'Under Armour Lightweight Poly Performance Moisture-Wicking Polo',
    specs: '3.25" Width, Open Net Underlay with 0.35mm Pull Compensation, 40wt Madeira Polyneon',
    stitchCount: '6,280 Stitches',
    description: 'Engineered specifically for stretchy, delicate performance fabrics. Flexible underlay skeleton anchors the fabric without bunching, creating a smooth, feather-light embroidery finish.',
    featured: false,
  },
  {
    id: 'portfolio-09',
    title: 'Golden State Athletic Arch',
    category: 'digitizing',
    categoryLabel: 'Appliqué Digitizing',
    substrate: 'Independent Trading Co. Heavyweight Fleece Hoodie',
    specs: '12" Chest Arch, Tackle Twill Placement, 2.5mm Zig-Zag Tack & 4.0mm Satin Border',
    stitchCount: '13,500 Stitches',
    description: 'Classic collegiate appliqué stitch file. Includes exact 1:1 vector outline cut files (.EPS and .SVG) for laser or plotter pre-cutting of tackle twill fabric pieces.',
    featured: false,
  },
  {
    id: 'portfolio-10',
    title: 'Craft Brew Guild Seps',
    category: 'vector-art',
    categoryLabel: 'Vector Art & Separations',
    substrate: 'Screen Printing Film Positives (13" × 19" Film Output)',
    specs: '4-Color Spot Separation with Custom Chokes, Spreads & Registration Targets',
    description: 'High-resolution redraw of low-quality bitmap artwork. Separated into Pantone spot colors with trapping tolerances calibrated for high-speed automatic screen print presses.',
    featured: false,
  },
  {
    id: 'portfolio-11',
    title: 'Blackcomb Mountain Patrol',
    category: 'pvc',
    categoryLabel: 'Custom PVC Patches',
    substrate: 'Flexible Cold-Crack Resistant PVC Rubber (-30°C Rating)',
    specs: '3.0" Circle with 2mm Recessed Sew Channel, 3D Sculpted Mountain Relief',
    description: 'Sub-zero alpine duty patch. Resists UV degradation, snow, and mud, featuring tactile raised topography and high-contrast night visibility elements.',
    featured: false,
  },
  {
    id: 'portfolio-12',
    title: 'State Troopers Association',
    category: 'patches',
    categoryLabel: 'Wholesale Patches',
    substrate: 'Industrial Gold Metallic Mylar Thread over Black Twill',
    specs: '4.0" Star Burst Crest, 2,500 Unit Production Run, Barcoded Packaging',
    description: 'Contract volume production batch delivered on schedule with exact color registration across thousands of units for law enforcement uniform issue.',
    featured: false,
  },
];

export const PRICING_TABLES = {
  digitizingTiers: [
    {
      title: 'Left Chest & Cap Front',
      priceNote: '$15 – $25',
      description: 'Standard commercial logos up to 4.5" width (under 10,000 stitches). Ideal for polos, caps, workwear, and aprons.',
      turnaround: '12–24h Standard (2–4h Rush Available)',
      features: [
        'Calibrated push-pull comp for specific fabric',
        'Center-out sequencing for cap frames',
        'DST, PES, EXP, EMB & all formats included',
        'High-resolution PDF color sew-out sheet',
        'Free minor edits within 30 days',
      ],
      ctaUrl: '/get-a-quote/?service=digitizing&type=left-chest',
      isPopular: true,
    },
    {
      title: 'Mid-Size & Specialty 3D Puff',
      priceNote: '$30 – $55',
      description: 'Designs between 4.5" and 7" or technical 3D puff foam headwear (10,000 to 25,000 stitches).',
      turnaround: '12–24h Standard',
      features: [
        'Specialized 3D foam perforation satin density',
        'Programmed frame-out stops for foam insertion',
        'Appliqué tackle twill vector cut files included',
        'Tajima & Barudan calibrated travel pathing',
        'Free minor revisions and size adjustments',
      ],
      ctaUrl: '/get-a-quote/?service=digitizing&type=3d-puff',
      isPopular: false,
    },
    {
      title: 'Jacket Back & Large Format',
      priceNote: '$65 – $110',
      description: 'Full back logos, varsity graphics, and motorcycle club rockers up to 14" width (25,000 to 75,000+ stitches).',
      turnaround: '24–36h Standard',
      features: [
        'Open-tatami density engineering (prevents stiff board feel)',
        'Strategic stitch angle blending for natural garment drape',
        'Optimized needle color order to cut run time',
        'Zero-pucker stabilization guidelines included',
        'Full technical support from our master digitizers',
      ],
      ctaUrl: '/get-a-quote/?service=digitizing&type=jacket-back',
      isPopular: false,
    },
  ],
  patchVolumeTiers: [
    {
      quantity: '50 pcs (MOQ)',
      embroideredUnit: '$3.45',
      wovenUnit: '$3.25',
      pvcUnit: '$4.20 (MOQ 100)',
      turnaround: '10–12 Business Days',
      notes: 'Includes pre-production photo proof',
    },
    {
      quantity: '100 pcs',
      embroideredUnit: '$2.55',
      wovenUnit: '$2.40',
      pvcUnit: '$2.95',
      turnaround: '10–14 Business Days',
      notes: 'Most popular for apparel brand drops',
    },
    {
      quantity: '250 pcs',
      embroideredUnit: '$1.95',
      wovenUnit: '$1.80',
      pvcUnit: '$2.35',
      turnaround: '12–14 Business Days',
      notes: 'Ideal for club & team annual supply',
    },
    {
      quantity: '500 pcs',
      embroideredUnit: '$1.45',
      wovenUnit: '$1.35',
      pvcUnit: '$1.85',
      turnaround: '12–15 Business Days',
      notes: 'Contract pricing with free US delivery',
    },
    {
      quantity: '1,000+ pcs',
      embroideredUnit: '$1.15',
      wovenUnit: '$1.05',
      pvcUnit: '$1.40',
      turnaround: '14–18 Business Days',
      notes: 'Wholesale distributor tier with permanent mold archiving',
    },
  ],
  vectorArtTiers: [
    {
      title: 'Simple Clean-Up / Redraw',
      priceNote: '$15 – $20',
      description: '1 to 2 spot colors, clean typography, geometric shapes, low complexity logos.',
      turnaround: 'Same-Day / 12h Delivery',
      features: ['AI, EPS, PDF, SVG & PNG formats', 'Sharp mathematical vector curves', 'Print-ready resolution'],
      ctaUrl: '/get-a-quote/?service=vector-art',
    },
    {
      title: 'Complex Multicolor Redraw',
      priceNote: '$25 – $45',
      description: 'Detailed mascots, multi-color crests, badges with gradients and fine line work.',
      turnaround: '12–24h Delivery',
      features: ['Full manual hand-tracing (no auto-trace)', 'Pantone PMS color assignments', 'Organized named layers'],
      ctaUrl: '/get-a-quote/?service=vector-art',
    },
    {
      title: 'Screen Print Color Separations',
      priceNote: '$30 – $60',
      description: 'Simulated process, index, or spot color separations with chokes, spreads, and registration.',
      turnaround: '24h Delivery',
      features: ['Film positive output ready', 'Halftone angle recommendations', 'Underbase white plates calculated'],
      ctaUrl: '/get-a-quote/?service=vector-art',
    },
  ],
};
