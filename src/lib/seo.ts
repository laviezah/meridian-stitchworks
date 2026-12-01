import type { PageMeta, FAQItem } from './types';

export const SITE_URL = 'https://meridianstitchworks.com';
export const SITE_NAME = 'Meridian Stitchworks';
export const SITE_TAGLINE = 'Precision in Every Stitch. Quality in Every Patch.';
export const BRAND_PROPOSITION = 'Your Complete Embroidery, Digitizing & Custom Patch Production Partner.';

export function getCanonicalUrl(path: string): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const withTrailingSlash = cleanPath.endsWith('/') ? cleanPath : `${cleanPath}/`;
  return `${SITE_URL}${withTrailingSlash === '//' ? '/' : withTrailingSlash}`;
}

export function generateOrganizationSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': `${SITE_URL}/#organization`,
    name: SITE_NAME,
    url: SITE_URL,
    logo: `${SITE_URL}/images/logo.svg`,
    description: 'Specialist embroidery digitizing, custom patch production, and vector artwork partner for American embroidery shops, apparel decorators, and brands.',
    slogan: SITE_TAGLINE,
    areaServed: {
      '@type': 'Country',
      name: 'United States',
    },
    knowsAbout: [
      'Embroidery Digitizing',
      'Cap Embroidery Digitizing',
      '3D Puff Embroidery',
      'Custom Embroidered Patches',
      'Woven Patches',
      'Chenille Patches',
      'PVC Rubber Patches',
      'Vector Art Conversion',
      'Embroidery Machine File Formats (DST, PES, EXP, EMB)',
    ],
    contactPoint: {
      '@type': 'ContactPoint',
      contactType: 'customer support and quotations',
      email: 'quotes@meridianstitchworks.com',
      availableLanguage: ['en-US'],
      areaServed: 'US',
    },
  };
}

export function generateWebSiteSchema() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${SITE_URL}/#website`,
    url: SITE_URL,
    name: SITE_NAME,
    description: BRAND_PROPOSITION,
    publisher: {
      '@id': `${SITE_URL}/#organization`,
    },
    inLanguage: 'en-US',
  };
}

export function generateBreadcrumbSchema(items: { name: string; url: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: item.url.startsWith('http') ? item.url : getCanonicalUrl(item.url),
    })),
  };
}

export function generateServiceSchema(page: PageMeta) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Service',
    name: page.h1,
    description: page.metaDescription,
    url: getCanonicalUrl(page.url),
    provider: {
      '@id': `${SITE_URL}/#organization`,
    },
    areaServed: {
      '@type': 'Country',
      name: 'United States',
    },
    category: page.pillar || 'Embroidery & Digitizing Services',
  };
}

export function generateFAQSchema(faqs: FAQItem[]) {
  if (!faqs || faqs.length === 0) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((faq) => ({
      '@type': 'Question',
      name: faq.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: faq.answer,
      },
    })),
  };
}
