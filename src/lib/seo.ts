import type { BusinessSettings, FaqItem, SocialSettings } from './defaults';

export const DEFAULT_CANONICAL_SITE_URL = 'https://meera-solar.vercel.app';

export function getCanonicalBaseUrl(): string {
  const raw =
    (import.meta.env.PUBLIC_SITE_URL as string | undefined) ||
    process.env.PUBLIC_SITE_URL ||
    DEFAULT_CANONICAL_SITE_URL;
  return raw.replace(/\/+$/, '');
}

export function buildCanonicalUrl(pathname: string): string {
  const base = getCanonicalBaseUrl();
  if (!pathname || pathname === '/') return `${base}/`;
  const normalized = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return `${base}${normalized.replace(/\/+$/, '')}`;
}

/**
 * Escapes `<` so embedded JSON-LD cannot break out of a `<script>` tag.
 */
export function safeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

export function buildLocalBusinessJsonLd(
  business: BusinessSettings,
  social: SocialSettings
): Record<string, unknown> {
  const baseUrl = getCanonicalBaseUrl();
  return {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    '@id': `${baseUrl}/#localbusiness`,
    name: business.name,
    url: `${baseUrl}/`,
    foundingDate: business.establishedIso,
    telephone: business.phoneHref,
    email: business.email,
    logo: `${baseUrl}/images/brand/meera-logo-full.webp`,
    image: `${baseUrl}/images/solar-commercial-rooftop.webp`,
    address: {
      '@type': 'PostalAddress',
      streetAddress: business.streetAddress,
      addressLocality: business.locality,
      addressRegion: business.region,
      postalCode: business.postalCode,
      addressCountry: 'IN',
    },
    areaServed: [
      { '@type': 'AdministrativeArea', name: 'Jaunpur District, Uttar Pradesh' },
      { '@type': 'City', name: 'Jaunpur' },
    ],
    openingHoursSpecification: [
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: [
          'Monday',
          'Tuesday',
          'Wednesday',
          'Thursday',
          'Friday',
          'Saturday',
          'Sunday',
        ],
        opens: '10:00',
        closes: '22:00',
      },
    ],
    sameAs: [social.facebook, social.instagram, social.youtube].filter(Boolean),
  };
}

export function buildFaqJsonLd(faqs: FaqItem[]): Record<string, unknown> {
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

export function buildBreadcrumbJsonLd(
  items: Array<{ name: string; path: string }>
): Record<string, unknown> {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: buildCanonicalUrl(item.path),
    })),
  };
}
