export const SITE_URL = "https://robin.build" as const;
export const SITE_NAME = "robin.build" as const;
export const SITE_TITLE =
  "Robin Obermaier | Co-Founder & CEO of Liquidium" as const;
export const SITE_DESCRIPTION =
  "Robin Obermaier is the co-founder and CEO of Liquidium (Liquidium.fi and Liquidium.WTF), building Bitcoin-native cross-chain lending and independent software projects." as const;
export const BLOG_DESCRIPTION =
  "Educational notes and project work from Robin Obermaier." as const;
export const SITE_ICON_URL =
  `${SITE_URL}/web-app-manifest-512x512.png` as const;
export const TWITTER_HANDLE = "@robin_liquidium" as const;

export const PERSON_ID = `${SITE_URL}/#person` as const;
export const WEBSITE_ID = `${SITE_URL}/#website` as const;
export const PROFILE_PAGE_ID = `${SITE_URL}/#profile-page` as const;
export const LIQUIDIUM_ORG_ID = "https://liquidium.fi/#organization" as const;

export const PERSON_SAME_AS = [
  "https://x.com/robin_liquidium",
  "https://claude.ai/u/robin",
  "https://github.com/robin-liquidium",
  "https://www.linkedin.com/in/robin-o-385a22218/",
  "https://liquidium.fi/company#robin-obermaier",
  "https://cryptoslate.com/people/robin-obermaier/",
  "https://www.crunchbase.com/person/robin-obermaier",
  "https://www.bloomberg.com/profile/person/25076921",
  "https://cryptorank.io/persons/robin-obermaier",
  "https://pitchbook.com/profiles/investor/692731-99",
] as const;

export const PERSON_PROFILE = {
  name: "Robin Obermaier",
  firstName: "Robin",
  lastName: "Obermaier",
  username: "robin_liquidium",
  alternateName: ["Robin", "robin_liquidium"],
  jobTitle: "Co-Founder & CEO",
  url: SITE_URL,
  description: SITE_DESCRIPTION,
  worksFor: {
    name: "Liquidium",
    legalName: "Fungus Inc.",
    url: "https://liquidium.fi",
  },
  knowsAbout: [
    "Bitcoin",
    "Decentralized Finance",
    "Cross-Chain Lending",
    "Bitcoin Ordinals",
    "Bitcoin Runes",
    "Internet Computer",
    "Software Engineering",
  ],
  sameAs: PERSON_SAME_AS,
} as const;

export const PROFILE_LINKS = [
  { label: "X (@robin_liquidium)", href: "https://x.com/robin_liquidium" },
  { label: "Claude (@robin)", href: "https://claude.ai/u/robin" },
  { label: "GitHub", href: "https://github.com/robin-liquidium" },
  {
    label: "LinkedIn",
    href: "https://www.linkedin.com/in/robin-o-385a22218/",
  },
  {
    label: "Liquidium Company Profile",
    href: "https://liquidium.fi/company#robin-obermaier",
  },
  {
    label: "CryptoSlate",
    href: "https://cryptoslate.com/people/robin-obermaier/",
  },
  {
    label: "Crunchbase",
    href: "https://www.crunchbase.com/person/robin-obermaier",
  },
  {
    label: "Bloomberg",
    href: "https://www.bloomberg.com/profile/person/25076921",
  },
  {
    label: "CryptoRank",
    href: "https://cryptorank.io/persons/robin-obermaier",
  },
] as const;

export const FEATURED_PROJECTS = [
  {
    name: "Liquidium.fi",
    href: "https://liquidium.fi",
    summary:
      "Cross-chain lending against native Bitcoin, Ethereum, Solana, and ICP without third-party bridges.",
  },
  {
    name: "Liquidium.WTF",
    href: "https://liquidium.wtf",
    summary:
      "Peer-to-peer lending for Bitcoin Ordinals, Runes, and NFTs across Bitcoin, Ethereum, and Robinhood Chain.",
  },
  {
    name: "Liquidium Foundation",
    href: "https://liquidium.org",
    summary: "Governance and LIQ token ecosystem for Liquidium.",
  },
  {
    name: "Fungus Inc.",
    href: "https://fungus.build",
    summary:
      "Product engineering, Bitcoin and cross-chain protocol development, and technical consulting.",
  },
  {
    name: "Dayline",
    href: "https://dayline.robin.build",
    summary: "Independent macOS app built by Robin.",
  },
  {
    name: "Stillmic",
    href: "https://stillmic.robin.build",
    summary: "Independent audio utility built by Robin.",
  },
  {
    name: "Redmi Buds Bar",
    href: "https://buds.robin.build",
    summary: "macOS menu bar companion for Redmi Buds.",
  },
  {
    name: "Satoma Sans",
    href: "https://satoma.robin.build",
    summary:
      "Open-source geometric sans-serif typeface in nine weights with native italics.",
  },
] as const;

/** Serializes JSON-LD safely for inline HTML script tags. */
export function serializeJsonLd(data: object): string {
  return JSON.stringify(data).replaceAll("<", "\\u003c");
}

/** Builds the canonical Person author schema referenced by blog posts. */
export function buildBlogAuthorSchema() {
  return {
    "@type": "Person",
    "@id": PERSON_ID,
    name: PERSON_PROFILE.name,
    url: SITE_URL,
    sameAs: [...PERSON_SAME_AS],
  };
}

/** Builds the ProfilePage, Person, and WebSite JSON-LD graph for robin.build. */
export function buildHomeStructuredData() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "ProfilePage",
        "@id": PROFILE_PAGE_ID,
        url: SITE_URL,
        name: SITE_TITLE,
        description: SITE_DESCRIPTION,
        isPartOf: { "@id": WEBSITE_ID },
        mainEntity: { "@id": PERSON_ID },
        inLanguage: "en",
      },
      {
        "@type": "Person",
        "@id": PERSON_ID,
        name: PERSON_PROFILE.name,
        givenName: PERSON_PROFILE.firstName,
        familyName: PERSON_PROFILE.lastName,
        alternateName: [...PERSON_PROFILE.alternateName],
        jobTitle: PERSON_PROFILE.jobTitle,
        description: PERSON_PROFILE.description,
        url: SITE_URL,
        mainEntityOfPage: { "@id": PROFILE_PAGE_ID },
        worksFor: {
          "@type": "Organization",
          "@id": LIQUIDIUM_ORG_ID,
          name: PERSON_PROFILE.worksFor.name,
          legalName: PERSON_PROFILE.worksFor.legalName,
          url: PERSON_PROFILE.worksFor.url,
        },
        knowsAbout: [...PERSON_PROFILE.knowsAbout],
        sameAs: [...PERSON_SAME_AS],
      },
      {
        "@type": "WebSite",
        "@id": WEBSITE_ID,
        url: SITE_URL,
        name: SITE_NAME,
        description: SITE_DESCRIPTION,
        author: { "@id": PERSON_ID },
        publisher: { "@id": PERSON_ID },
        inLanguage: "en",
      },
    ],
  };
}
