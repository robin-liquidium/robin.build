import { render, screen, within } from "@testing-library/react";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "bun:test";
import { BlogPostContent } from "@/components/blog/BlogPostContent";
import * as blog from "@/lib/blog";
import {
  BLOG_POSTS,
  type BlogPost,
  getBlogPostBySlug,
  getBlogPosts,
  getBlogPostUrl,
} from "@/lib/blog";
import {
  clampMenuPosition,
  hasExceededDragThreshold,
  normalizeSelectionRect,
  rectsIntersect,
  sortDesktopItems,
} from "@/lib/desktop-selection";
import {
  DESKTOP_README_CONTENT,
  DESKTOP_README_FILE_NAME,
  getShortcutIconSrc,
  PROJECT_WEB_SHORTCUTS,
} from "@/lib/desktop-shortcuts";
import {
  BLOG_DESCRIPTION,
  buildBlogAuthorSchema,
  buildHomeStructuredData,
  FEATURED_PROJECTS,
  PERSON_ID,
  PERSON_PROFILE,
  PERSON_SAME_AS,
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_TITLE,
  SITE_URL,
  serializeJsonLd,
} from "@/lib/site";
import { cn } from "@/lib/utils";
import { testRouterState } from "./setup";

type RouteHead = (input: { params: Record<string, string> }) => {
  links?: Array<Record<string, string>>;
  meta?: Array<Record<string, string>>;
};

type RouteWithComponent = {
  component: React.ComponentType;
  head?: RouteHead;
  headers?: () => Record<string, string>;
  server?: {
    handlers: {
      GET: () => Promise<Response>;
    };
  };
};

const SAMPLE_POST: BlogPost = {
  slug: "sample",
  title: "Sample Post",
  description: "A sample description.",
  publishedAt: "2026-01-01",
  updatedAt: "2026-01-02",
  readingTime: "1 min read",
  tags: ["test"],
  content: [
    { type: "heading", text: "Heading" },
    { type: "paragraph", text: "Paragraph" },
    { type: "list", items: ["One", "Two"] },
    { type: "code", language: "ts", code: "const value = 1;" },
    { type: "link", href: "https://example.com", label: "Example link" },
  ],
};

const FIRST_BLOG_POST = BLOG_POSTS[0];
if (!FIRST_BLOG_POST) {
  throw new Error("Expected at least one blog post fixture.");
}

/** Returns a required test fixture after making the assertion visible. */
function requireFixture<T>(value: T | undefined, label: string): T {
  expect(value).toBeDefined();
  if (value === undefined) {
    throw new Error(`Expected ${label}.`);
  }
  return value;
}

/** Casts mocked TanStack route objects to the tiny shape used in tests. */
function asTestRoute(route: object): RouteWithComponent {
  return route as RouteWithComponent;
}

/** Returns the mocked server route surface used by resource route tests. */
function requireRouteServer(route: RouteWithComponent) {
  expect(route.server).toBeDefined();
  if (!route.server) {
    throw new Error("Expected route server handlers.");
  }
  return route.server;
}

describe("site data", () => {
  it("exports the public site constants and structured data builders", () => {
    expect(SITE_URL).toBe("https://robin.build");
    expect(SITE_NAME).toBe("robin.build");
    expect(SITE_TITLE).toContain("Robin Obermaier");
    expect(SITE_DESCRIPTION).toContain("Liquidium");
    expect(BLOG_DESCRIPTION).toContain("Educational notes");

    const homeGraph = buildHomeStructuredData();
    expect(homeGraph["@graph"]).toHaveLength(3);
    expect(buildBlogAuthorSchema()).toMatchObject({
      "@type": "Person",
      "@id": PERSON_ID,
      name: PERSON_PROFILE.name,
      url: SITE_URL,
    });
    expect(serializeJsonLd({ html: "<script>" })).toBe(
      '{"html":"\\u003cscript>"}',
    );
  });

  it("sorts, finds, and links blog posts", () => {
    const posts = getBlogPosts();

    expect(posts).toHaveLength(BLOG_POSTS.length);
    expect(posts[0]?.slug).toBe(BLOG_POSTS[0]?.slug);
    expect(getBlogPostBySlug(posts[0]?.slug ?? "")).toBe(BLOG_POSTS[0]);
    expect(getBlogPostBySlug("missing-post")).toBeUndefined();
    expect(getBlogPostUrl("hello")).toBe(`${SITE_URL}/blog/hello`);
  });

  it("sorts a temporarily expanded blog list by newest publish date", () => {
    const futurePost: BlogPost = {
      ...SAMPLE_POST,
      slug: "future-post",
      publishedAt: "2099-01-01",
      updatedAt: "2099-01-02",
    };

    BLOG_POSTS.push(futurePost);
    try {
      expect(getBlogPosts()[0]).toBe(futurePost);
    } finally {
      BLOG_POSTS.pop();
    }
  });

  it("defines project shortcuts and selects their icons", () => {
    const daylineShortcut = PROJECT_WEB_SHORTCUTS.find(
      (shortcut) => shortcut.id === "dayline",
    );
    const satomaShortcut = PROJECT_WEB_SHORTCUTS.find(
      (shortcut) => shortcut.id === "satoma-sans",
    );
    const budsShortcut = PROJECT_WEB_SHORTCUTS.find(
      (shortcut) => shortcut.id === "redmi-buds-bar",
    );
    const fungusShortcut = PROJECT_WEB_SHORTCUTS.find(
      (shortcut) => shortcut.id === "fungus",
    );
    const shortcutWithTheme = PROJECT_WEB_SHORTCUTS.find(
      (shortcut) => shortcut.id === "liquidium-fi",
    );
    const fallbackShortcut = PROJECT_WEB_SHORTCUTS.find(
      (shortcut) => shortcut.id === "runesswap",
    );

    const themedShortcut = requireFixture(shortcutWithTheme, "themed shortcut");
    const shortcutFallback = requireFixture(
      fallbackShortcut,
      "fallback shortcut",
    );
    expect(daylineShortcut).toMatchObject({
      host: "dayline.robin.build",
      href: "https://dayline.robin.build",
    });
    expect(satomaShortcut).toMatchObject({
      host: "satoma.robin.build",
      href: "https://satoma.robin.build",
    });
    expect(budsShortcut).toMatchObject({
      host: "buds.robin.build",
      href: "https://buds.robin.build",
    });
    expect(fungusShortcut).toMatchObject({
      host: "fungus.build",
      href: "https://fungus.build",
    });
    expect(
      FEATURED_PROJECTS.some(
        (project) => project.href === "https://fungus.build",
      ),
    ).toBe(true);
    expect(getShortcutIconSrc(themedShortcut, true)).toContain("dark");
    expect(getShortcutIconSrc(themedShortcut, false)).toContain("light");
    expect(getShortcutIconSrc(shortcutFallback, true)).toBe(
      shortcutFallback.iconSrc,
    );
    expect(DESKTOP_README_FILE_NAME).toBe("README.md");
    expect(DESKTOP_README_CONTENT).toContain("Quick Start");
    expect(DESKTOP_README_CONTENT).toContain("satoma.robin.build");
    expect(DESKTOP_README_CONTENT).toContain("buds.robin.build");
    expect(DESKTOP_README_CONTENT).toContain("fungus.build");
  });

  it("normalizes marquee selection geometry, clamps menus, and sorts items", () => {
    const rect = normalizeSelectionRect({ x: 120, y: 90 }, { x: 20, y: 30 });
    expect(rect).toEqual({
      left: 20,
      top: 30,
      right: 120,
      bottom: 90,
      width: 100,
      height: 60,
    });

    expect(hasExceededDragThreshold({ x: 10, y: 10 }, { x: 12, y: 12 })).toBe(
      false,
    );
    expect(hasExceededDragThreshold({ x: 10, y: 10 }, { x: 14, y: 10 })).toBe(
      true,
    );
    expect(hasExceededDragThreshold({ x: 10, y: 10 }, { x: 10, y: 15 })).toBe(
      true,
    );

    expect(
      rectsIntersect(rect, { left: 100, top: 80, right: 160, bottom: 130 }),
    ).toBe(true);
    expect(
      rectsIntersect(rect, { left: 130, top: 100, right: 180, bottom: 140 }),
    ).toBe(false);

    expect(
      clampMenuPosition(
        { x: 950, y: 780 },
        { width: 220, height: 260 },
        { width: 1000, height: 800 },
      ),
    ).toEqual({ x: 772, y: 532 });
    expect(
      clampMenuPosition(
        { x: -10, y: -5 },
        { width: 220, height: 260 },
        { width: 1000, height: 800 },
      ),
    ).toEqual({ x: 8, y: 8 });

    const sampleItems = [
      { label: "Satoma Sans" },
      { label: "Blog" },
      { label: "Fungus" },
    ];
    expect(
      sortDesktopItems(sampleItems, "default").map((i) => i.label),
    ).toEqual(["Satoma Sans", "Blog", "Fungus"]);
    expect(
      sortDesktopItems(sampleItems, "name-asc").map((i) => i.label),
    ).toEqual(["Blog", "Fungus", "Satoma Sans"]);
    expect(
      sortDesktopItems(sampleItems, "name-desc").map((i) => i.label),
    ).toEqual(["Satoma Sans", "Fungus", "Blog"]);
  });

  it("merges conditional class names with Tailwind conflict resolution", () => {
    expect(cn("px-2", false && "hidden", "px-4")).toBe("px-4");
  });
});

describe("blog content", () => {
  it("renders every blog block type", () => {
    render(<BlogPostContent post={SAMPLE_POST} />);

    expect(screen.getByRole("heading", { name: "Heading" })).toBeVisible();
    expect(screen.getByText("Paragraph")).toBeVisible();
    expect(screen.getByRole("list")).toBeVisible();
    expect(screen.getByText("One")).toBeVisible();
    expect(screen.getByText("const value = 1;")).toBeVisible();
    expect(screen.getByRole("link", { name: "Example link" })).toHaveAttribute(
      "href",
      "https://example.com",
    );
  });
});

describe("routes", () => {
  it("creates the root document and router", async () => {
    const rootModule = await import("@/src/routes/__root");
    const routerModule = await import("@/src/router");
    const route = asTestRoute(rootModule.Route);

    expect(route.head?.({ params: {} }).meta).toContainEqual({
      title: SITE_TITLE,
    });
    expect(
      renderToStaticMarkup(React.createElement(route.component)),
    ).toContain('data-app="robin.build"');
    expect(typeof routerModule.getRouter).toBe("function");
    routerModule.getRouter();
  });

  it("serves robots.txt", async () => {
    const { Route } = await import("@/src/routes/robots[.]txt");
    const response = await requireRouteServer(
      asTestRoute(Route),
    ).handlers.GET();

    expect(response.headers.get("content-type")).toBe(
      "text/plain; charset=utf-8",
    );
    expect(await response.text()).toContain(`Sitemap: ${SITE_URL}/sitemap.xml`);
  });

  it("serves sitemap.xml with static and blog URLs", async () => {
    const { Route } = await import("@/src/routes/sitemap[.]xml");
    const response = await requireRouteServer(
      asTestRoute(Route),
    ).handlers.GET();
    const xml = await response.text();

    expect(response.headers.get("content-type")).toBe(
      "application/xml; charset=utf-8",
    );
    expect(xml).toContain(`<loc>${SITE_URL}</loc>`);
    expect(xml).toContain(`<loc>${getBlogPostUrl(FIRST_BLOG_POST.slug)}</loc>`);
  });

  it("serves sitemap.xml when there are no blog posts", async () => {
    const getPosts = vi.spyOn(blog, "getBlogPosts").mockReturnValue([]);
    try {
      const { Route } = await import("@/src/routes/sitemap[.]xml");
      const response = await requireRouteServer(
        asTestRoute(Route),
      ).handlers.GET();
      expect(await response.text()).toContain(`<loc>${SITE_URL}/blog</loc>`);
    } finally {
      getPosts.mockRestore();
    }
  });

  it("renders the index route metadata, entity profile, and component", async () => {
    const { Route } = await import("@/src/routes/index");
    const route = asTestRoute(Route);
    const head = route.head?.({ params: {} });

    expect(head?.meta).toContainEqual({
      title: SITE_TITLE,
    });
    expect(head?.meta).toContainEqual({
      property: "og:type",
      content: "profile",
    });
    expect(head?.links).toContainEqual({
      rel: "canonical",
      href: SITE_URL,
    });
    expect(head?.links).toContainEqual({
      rel: "me",
      href: PERSON_SAME_AS[0],
    });

    const { container } = render(React.createElement(route.component));
    expect(screen.getByLabelText("robin.build")).toBeVisible();
    const hiddenProfile = container.querySelector<HTMLElement>("main.sr-only");
    if (!hiddenProfile) {
      throw new Error("Expected the server-rendered profile landmark.");
    }
    expect(
      within(hiddenProfile).getByRole("heading", { level: 1 }),
    ).toHaveTextContent(PERSON_PROFILE.name);
    for (const link of within(hiddenProfile).getAllByRole("link")) {
      expect(link).toHaveAttribute("tabindex", "-1");
    }
    const jsonLd = container.querySelector(
      'script[type="application/ld+json"]',
    );
    expect(jsonLd).toHaveTextContent(PERSON_PROFILE.name);
    expect(jsonLd).toHaveTextContent(PERSON_SAME_AS[0]);
  });

  it("redirects the blog index to the newest post", async () => {
    const { Route } = await import("@/src/routes/blog/index");
    const route = asTestRoute(Route);

    expect(route.head?.({ params: {} }).links).toContainEqual({
      rel: "canonical",
      href: `${SITE_URL}/blog`,
    });
    render(React.createElement(route.component));

    const redirect = screen.getByTestId("navigate");
    expect(redirect).toHaveAttribute("data-to", "/blog/$slug");
    expect(redirect).toHaveAttribute(
      "data-params",
      JSON.stringify({ slug: FIRST_BLOG_POST.slug }),
    );
  });

  it("renders the blog index desktop when there are no posts", async () => {
    const getPosts = vi.spyOn(blog, "getBlogPosts").mockReturnValue([]);
    try {
      const { Route } = await import("@/src/routes/blog/index");
      const route = asTestRoute(Route);
      render(React.createElement(route.component));
      expect(screen.getByLabelText("robin.build")).toBeVisible();
    } finally {
      getPosts.mockRestore();
    }
  });

  it("builds blog post metadata for known and missing slugs", async () => {
    const { Route } = await import("@/src/routes/blog/$slug");
    const route = asTestRoute(Route);
    const knownHead = route.head?.({ params: { slug: FIRST_BLOG_POST.slug } });
    const missingHead = route.head?.({ params: { slug: "nope" } });

    expect(knownHead?.meta).toContainEqual({ title: FIRST_BLOG_POST.title });
    expect(knownHead?.links).toContainEqual({
      rel: "canonical",
      href: getBlogPostUrl(FIRST_BLOG_POST.slug),
    });
    expect(missingHead?.meta).toContainEqual({
      title: `Post not found | ${SITE_NAME}`,
    });
  });

  it("renders a shareable blog post route", async () => {
    const { Route } = await import("@/src/routes/blog/$slug");
    const route = asTestRoute(Route);
    testRouterState.params = { slug: FIRST_BLOG_POST.slug };

    const { container } = render(React.createElement(route.component));

    // The blog window can render a second article once it has lazy-loaded.
    const hiddenArticle =
      container.querySelector<HTMLElement>("article.sr-only");
    if (!hiddenArticle) {
      throw new Error("Expected the server-rendered article.");
    }
    expect(
      within(hiddenArticle).getByRole("heading", { level: 1 }),
    ).toHaveTextContent(FIRST_BLOG_POST.title);
    expect(
      document.querySelector('script[type="application/ld+json"]'),
    ).toHaveTextContent(FIRST_BLOG_POST.title);
  });

  it("falls back to the blog desktop when a blog slug is missing", async () => {
    const { Route } = await import("@/src/routes/blog/$slug");
    const route = asTestRoute(Route);
    testRouterState.params = { slug: "missing" };

    render(React.createElement(route.component));

    expect(screen.getByLabelText("robin.build")).toBeVisible();
    expect(document.body.style.overflow).toBe("hidden");
  });
});
