# DESIGN SYSTEM & ATELIER SPECIFICATION
**Meridian Stitchworks — Commercial Embroidery Digitizing & Custom Patch Production**
*Official Domain: https://meridianstitchworks.com/*

---

## 1. Atelier Vision & Brand Positioning

Meridian Stitchworks operates as a premier American commercial atelier bridging precision digital stitch engineering with high-durability emblem manufacturing. We serve commercial embroidery shops, apparel decorators, uniform contractors, and premium clothing brands across the United States.

### Brand Tenets
- **Precision in Every Stitch**: No auto-tracing shortcuts. Every path is digitized manually with calculated stitch densities, push-pull compensation, and underlay architecture.
- **Quality in Every Patch**: Heavy twill foundations, high-density rayon/polyester thread, laser-cut or genuine merrowed borders, and commercial heat-seal/Velcro backings.
- **Support American Domestic Craft**: Clear trade advocacy urging stateside shops and brands to invest in domestic quality, real-time US business-hour communication, and verified multi-head machine compatibility.

---

## 2. Non-Negotiable Trade-Off Principles

When engineering UI, content hierarchy, and interactions, design decisions resolve around five core trade-offs:

### Principle 1: Proof Over Narrative
*When in doubt between writing descriptive copy and presenting technical proof, choose proof.*
- **Action**: Showcase real macro sew-outs, exact stitch counts, density metrics (0.38mm–0.42mm), and pull-compensation values rather than empty adjectives like "best" or "fastest."

### Principle 2: Domestic Clarity Over Ambiguous Hype
*When communicating manufacturing capabilities, precision and transparency beat marketing ambiguity.*
- **Action**: Explicitly state our US trade support, stateside test sew-out calibration, and domestic production accountability. Never fabricate facilities, and provide real machine format guarantees (DST, PES, EXP, EMB).

### Principle 3: Progressive Disclosure Over Text Fatigue
*When presenting deep technical SEO information, structure through hierarchy rather than unreadable walls of text.*
- **Action**: Headings must speak for themselves with tight negative tracking (`tracking-tight`). Technical specs live in clean structured tables, feature grids, and interactive calculators. Paragraph measures are strictly capped between 55ch and 75ch.

### Principle 4: Tactile Responsiveness Over Inert Surfaces
*Every interactive surface must acknowledge user intent with physical responsiveness.*
- **Action**: Buttons compress on click (`active:translate-y-[1px] active:scale-[0.98]`). Cards gently lift 2px with soft shadow expansion (`hover:-translate-y-0.5 hover:shadow-craft`). Photos subtly zoom within overflow-hidden frames.

### Principle 5: Craft Floor Discipline Over Decorative Slop
*Eliminate arbitrary decoration that degrades credibility.*
- **Action**: Strictly ban kickers/eyebrows hovering above main headings—let headings command attention directly. Ban zero-offset neon glow halos in favor of calibrated directional shadows. Style all browser surfaces (custom scrollbars, themed text selection, explicit caret color).

---

## 3. Three-Tier Design Token Architecture

```
┌──────────────────────────────────────────────┐
│  Tier 1: Global Primitives (Hex, Scale)      │
├──────────────────────────────────────────────┤
│  Tier 2: Semantic Tokens (Role, Surface)    │
├──────────────────────────────────────────────┤
│  Tier 3: Component Tokens (Button, Card, Nav)│
└──────────────────────────────────────────────┘
```

### Tier 1: Global Primitives

#### Color Palette
- **Canton Navy**: `#0F233F` (Deep American maritime navy)
- **Atelier Charcoal Base**: `#0F1217` (Canvas and background foundation)
- **Deep Charcoal Accent**: `#0F1B2D` / `#15253F`
- **Heritage Metallic Gold**: `#C6A66A` (Primary embroidery bullion gold)
- **Flag Crimson**: `#B22234` (Domestic trade accent)
- **Soft Warm Ivory**: `#F6F7F9` (Primary foreground and high-contrast text)
- **Neutral Silver Gray**: `#8C9299` (Secondary muted body text and borders)

#### Typography Primitives
- **Headings Font**: `Plus Jakarta Sans`, system-ui, -apple-system, sans-serif
- **Body Font**: `Inter`, system-ui, -apple-system, sans-serif
- **Mono / Technical Font**: `JetBrains Mono`, `Fira Code`, monospace

#### Spatial Scale & Radii
- **Spacing Units**: 4px base (`p-1`, `p-2`, `p-3`, `p-4`, `p-6`, `p-8`, `p-12`, `p-16`, `p-20`, `p-24`)
- **Border Radii**:
  - `rounded-sm`: 2px (badges, tiny tags)
  - `rounded`: 4px (standard buttons, inputs)
  - `rounded-lg`: 8px (cards, toolbars)
  - `rounded-xl`: 12px (feature panels, 3D studios)
  - `rounded-full`: 9999px (pills, status dots)

### Tier 2: Semantic Tokens

| Semantic Token | Primitive Reference | Value | Usage |
|---|---|---|---|
| `surface-canvas` | `charcoal-950` | `#0F1217` | Root page background |
| `surface-raised` | `charcoal-900` | `#0F1B2D` | Section panels and matrix blocks |
| `surface-overlay` | `charcoal-850` | `#15253F` | Card surfaces, dropdowns, modals |
| `border-subtle` | `charcoal-800` | `#1F2630` | Structural dividers, section lines |
| `border-interactive` | `gold-500/40` | `rgba(198,166,106,0.4)` | Hover border highlight |
| `text-primary` | `ivory-50` | `#FFFFFF` / `#F6F7F9` | H1–H3 headlines, high-contrast labels |
| `text-secondary` | `ivory-200` | `#E9ECF1` | Primary body reading copy |
| `text-muted` | `meridian-muted` | `#8C9299` / `#9DA6B2` | Meta captions, helper text, footnote |
| `accent-primary` | `gold-500` | `#C6A66A` | Primary brand bullion, key badges |
| `accent-action` | `crimson-500` | `#B22234` | Direct quote conversion CTA, domestic badge |
| `interactive-focus` | `gold-400` | `#D8B67A` | Keyboard focus ring (`:focus-visible`) |
| `selection-fill` | `crimson-500` | `#B22234` | Text selection background |

### Tier 3: Component Tokens

#### Primary Action Button (`.btn-primary`)
- **Background**: `#C6A66A` (Heritage Gold)
- **Text**: `#0F1217` (Deep Charcoal, 700 bold, tracking uppercase)
- **Padding**: `12px 24px` (`py-3 px-6`)
- **Hover**: Background `#D8B67A`, shadow `0 4px 20px -2px rgba(15, 18, 23, 0.4)`
- **Active State**: `translate-y: 1px`, `scale: 0.98`
- **Focus**: `outline: none`, `ring: 2px solid #D8B67A`, `ring-offset: 2px #0F1B2D`

#### Secondary Action Button (`.btn-secondary`)
- **Background**: `rgba(31, 38, 48, 0.8)` (`charcoal-800/80`)
- **Border**: `1px solid rgba(198, 166, 106, 0.5)`
- **Text**: `#F6F7F9`
- **Hover**: Background `rgba(198, 166, 106, 0.1)`, border `#D8B67A`
- **Active State**: `translate-y: 1px`, `scale: 0.98`

#### Craft Card Surface (`.craft-card` / `.card-surface`)
- **Background**: `rgba(21, 37, 63, 0.9)` backdrop blurred
- **Border**: `1px solid rgba(42, 51, 65, 0.8)`
- **Hover Transition**: `transform -2px translateY`, border `rgba(198, 166, 106, 0.4)`, shadow `craft-lift`
- **Duration**: `300ms cubic-bezier(0.16, 1, 0.3, 1)`

---

## 4. Component Inventory & Standards

### Header & Navigation
- **Horizontal Logo**: `src/assets/logo-horizontal.webp` rendered at 40px height with crisp scaling.
- **Utility Bar**: 28px height, 11px font size, showing trade hours, machine compatibility, and direct contact email.
- **Megamenu**: 540px two-column cards with progressive hover disclosure and full keyboard arrow/tab navigation.

### Hero & 3D Interactive Canvas
- **WebGL Engine**: Three.js rendering physical cloth simulation flag with directional lighting and anisotropic sheen.
- **Headline Architecture**: Bold H1 without kicker clutter, high-impact CTA pairing ("Support Domestic Craft" + "Live Stitch Estimator ↓").

### Interactive Studio & Calculators
- **PatchStudio3D**: Dynamic 3D emblem preview with realtime material switching (Embroidered, Woven, PVC, Chenille) and border customization.
- **EstimatorWrapper**: Live B2B pricing calculation with breakdown for stitch count, backing options, volume tiers, and turnaround.

### Macro Photography & Image Framing
- **Photo Framing**: `.photo-frame-zoom` wraps all high-resolution sew-out proofs.
- **Hover Micro-interaction**: Image scales smoothly to `1.03x` over 500ms without layout displacement.
- **Captions & Schema**: Every production image features technical metadata (stitch count, thread brand, backing fabric, machine used).

---

## 5. Design Definition of Done (DoD)

Before any page or component is considered production-ready, it must pass this verification gauntlet:

1. **Accessibility & Contrast**:
   - Primary text achieves ≥ 7:1 contrast ratio against dark backgrounds.
   - Secondary text achieves ≥ 4.5:1 contrast ratio.
   - All interactive elements exhibit 2px gold focus ring on keyboard navigation.
   - Skip to main content link functional on first tab press.
2. **Typography Hierarchy**:
   - Zero kickers/eyebrows sitting immediately above main section headings.
   - Heading tracking set to tight (`-0.025em`).
   - Body reading line measure constrained to 65–75 characters.
3. **Tactile Physics**:
   - All buttons have active press state (`active:translate-y-[1px] active:scale-[0.98]`).
   - Cards lift 2px on hover with soft shadow bloom.
   - Custom browser scrollbars match canvas palette in WebKit and Firefox.
   - Themed selection uses Atelier Crimson (`#B22234`) with pure white text.
4. **Performance & Responsiveness**:
   - Clean rendering across 320px (iPhone SE), 768px (iPad), 1280px (MacBook), and 1920px+ (Desktop).
   - Zero horizontal scrollbars (`overflow-x: hidden` guarded on root).
   - WebGL canvased elements hydrate smoothly with fallback visual states.
