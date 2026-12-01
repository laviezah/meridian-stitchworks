export interface PageMeta {
  id: string;
  name: string;
  slug: string;
  url: string;
  title: string;
  h1: string;
  metaDescription: string;
  primaryKeyword: string;
  secondaryKeywords: string[];
  searchIntent: string;
  pillar?: 'digitizing' | 'patches' | 'vector-art' | 'company' | 'resources';
  faqs?: FAQItem[];
  schemaType?: 'WebPage' | 'Service' | 'AboutPage' | 'ContactPage' | 'CollectionPage';
}

export interface FAQItem {
  question: string;
  answer: string;
}

export interface ServiceDetail {
  id: string;
  name: string;
  slug: string;
  category: 'digitizing' | 'patches' | 'artwork';
  headline: string;
  leadParagraph: string;
  whatItIs: string;
  targetApplications: string[];
  technicalSpecs: { label: string; value: string }[];
  techniques: { title: string; description: string }[];
  qualityChecks: string[];
  orderingSteps: { step: number; title: string; description: string }[];
  pricingFactors: string[];
  turnaroundInfo: string;
  faqs: FAQItem[];
  relatedServices: { title: string; href: string; description: string }[];
}

export interface CustomerAudience {
  id: string;
  title: string;
  description: string;
  keyBenefits: string[];
  recommendedServices: string[];
}

export interface ArticleMeta {
  id: string;
  title: string;
  targetKeyword: string;
  category: 'embroidery-digitizing' | 'custom-patches' | 'apparel-decoration';
  categoryTitle: string;
  summary: string;
  relatedServiceUrl: string;
  readTime: string;
  intent?: string;
  cta?: string;
  slot?: string;
}

export interface PortfolioItem {
  id: string;
  title: string;
  category: 'digitizing' | 'patches' | 'vector-art' | 'chenille' | 'pvc';
  categoryLabel: string;
  substrate: string;
  specs: string;
  stitchCount?: string;
  description: string;
  featured: boolean;
}

export interface PricingTier {
  title: string;
  priceNote: string;
  description: string;
  turnaround: string;
  features: string[];
  ctaUrl: string;
  isPopular?: boolean;
}
