import { createFileRoute } from "@tanstack/react-router";
import {
  buildHomeStructuredData,
  FEATURED_PROJECTS,
  PERSON_PROFILE,
  PERSON_SAME_AS,
  PROFILE_LINKS,
  SITE_DESCRIPTION,
  SITE_ICON_URL,
  SITE_NAME,
  SITE_TITLE,
  SITE_URL,
  serializeJsonLd,
  TWITTER_HANDLE,
} from "@/lib/site";
import { HomeScreen } from "@/src/features/home/HomeScreen";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: SITE_TITLE },
      { name: "description", content: SITE_DESCRIPTION },
      { property: "og:title", content: SITE_TITLE },
      { property: "og:description", content: SITE_DESCRIPTION },
      { property: "og:type", content: "profile" },
      { property: "og:url", content: SITE_URL },
      { property: "og:site_name", content: SITE_NAME },
      { property: "og:image", content: SITE_ICON_URL },
      { property: "profile:first_name", content: PERSON_PROFILE.firstName },
      { property: "profile:last_name", content: PERSON_PROFILE.lastName },
      { property: "profile:username", content: PERSON_PROFILE.username },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: SITE_TITLE },
      { name: "twitter:description", content: SITE_DESCRIPTION },
      { name: "twitter:image", content: SITE_ICON_URL },
      { name: "twitter:creator", content: TWITTER_HANDLE },
    ],
    links: [
      { rel: "canonical", href: SITE_URL },
      ...PERSON_SAME_AS.map((href) => ({ rel: "me", href })),
    ],
  }),
  component: HomeRoute,
});

/** Renders the bootable robin.build desktop entry route with canonical entity metadata. */
function HomeRoute() {
  const structuredData = buildHomeStructuredData();

  return (
    <>
      <main className="sr-only">
        <h1>{PERSON_PROFILE.name}</h1>
        <p>{PERSON_PROFILE.description}</p>
        <p>
          Co-founder and CEO of Liquidium since 2022, leading Liquidium.fi
          (cross-chain lending against native Bitcoin, Ethereum, Solana, and
          ICP) and Liquidium.WTF (peer-to-peer Bitcoin Ordinals, Runes, and NFT
          lending). Angel investor and builder of independent macOS and web
          tools at robin.build.
        </p>
        <section aria-label="Projects">
          <h2>Projects</h2>
          <ul>
            {FEATURED_PROJECTS.map((project) => (
              <li key={project.href}>
                <a href={project.href} tabIndex={-1}>
                  {project.name}
                </a>
                : {project.summary}
              </li>
            ))}
            <li>
              <a href={`${SITE_URL}/blog`} tabIndex={-1}>
                Blog
              </a>
              : Notes and technical writing from Robin Obermaier.
            </li>
          </ul>
        </section>
        <section aria-label="Profiles">
          <h2>Profiles</h2>
          <ul>
            {PROFILE_LINKS.map((profile) => (
              <li key={profile.href}>
                <a href={profile.href} rel="me" tabIndex={-1}>
                  {profile.label}
                </a>
              </li>
            ))}
          </ul>
        </section>
      </main>
      <HomeScreen />
      <script
        type="application/ld+json"
        // JSON-LD is serialized from typed local site constants.
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(structuredData) }}
      />
    </>
  );
}
