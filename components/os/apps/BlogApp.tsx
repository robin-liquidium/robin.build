"use client";

import { Check, ChevronDown, Copy, Rss } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BlogPostContent } from "@/components/blog/BlogPostContent";
import { Button } from "@/components/ui/button";
import { Haptic } from "@/components/ui/haptic";
import { getBlogPosts } from "@/lib/blog";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";

interface BlogAppProps {
  className?: string;
  initialSlug?: string;
}

const COPIED_STATE_DURATION_MS = 1600;

/** Renders the desktop blog reader and keeps shareable blog URLs in sync. */
export default function BlogApp({ className, initialSlug }: BlogAppProps) {
  const copiedTimerRef = useRef<number | null>(null);
  const articleRef = useRef<HTMLElement | null>(null);
  const mobilePickerToggleRef = useRef<HTMLButtonElement | null>(null);
  const mobilePickerListRef = useRef<HTMLDivElement | null>(null);
  const nativeHistoryInitializedRef = useRef(false);
  const posts = useMemo(() => getBlogPosts(), []);
  const firstPostSlug = posts[0]?.slug ?? "";
  const validInitialSlug = posts.some((post) => post.slug === initialSlug)
    ? initialSlug
    : firstPostSlug;
  const [selectedSlug, setSelectedSlug] = useState(validInitialSlug ?? "");
  const [copied, setCopied] = useState(false);
  const [mobilePostsOpen, setMobilePostsOpen] = useState(false);
  const selectedPost =
    posts.find((post) => post.slug === selectedSlug) ?? posts[0];
  const selectedPostIndex = posts.findIndex(
    (post) => post.slug === selectedPost?.slug,
  );

  useEffect(() => {
    if (!selectedPost) return;
    const postPath = `/blog/${selectedPost.slug}`;
    if (window.location.pathname === postPath) {
      nativeHistoryInitializedRef.current = true;
      return;
    }

    if (nativeHistoryInitializedRef.current) {
      window.history.pushState({}, "", postPath);
    } else {
      window.history.replaceState({}, "", postPath);
      nativeHistoryInitializedRef.current = true;
    }
  }, [selectedPost]);

  const selectPost = useCallback((slug: string) => {
    if (copiedTimerRef.current !== null) {
      window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = null;
    }
    const shouldRestorePickerFocus = Boolean(
      mobilePickerListRef.current?.contains(document.activeElement),
    );
    setCopied(false);
    setSelectedSlug(slug);
    setMobilePostsOpen(false);
    if (shouldRestorePickerFocus) {
      mobilePickerToggleRef.current?.focus({ preventScroll: true });
    }
    articleRef.current?.scrollTo({ top: 0 });
    window.history.pushState({}, "", `/blog/${slug}`);
    nativeHistoryInitializedRef.current = true;
  }, []);

  useEffect(() => {
    const syncNativeHistorySlug = () => {
      const maybeSlug =
        window.location.pathname.match(/^\/blog\/([^/]+)$/)?.[1];
      if (!maybeSlug) return;
      if (!posts.some((post) => post.slug === maybeSlug)) return;
      setSelectedSlug(maybeSlug);
      articleRef.current?.scrollTo({ top: 0 });
    };

    window.addEventListener("popstate", syncNativeHistorySlug);
    return () => window.removeEventListener("popstate", syncNativeHistorySlug);
  }, [posts]);

  const copySelectedPostUrl = useCallback(async () => {
    if (!selectedPost) return;
    const postUrl = new URL(
      `/blog/${selectedPost.slug}`,
      window.location.origin,
    ).toString();

    try {
      await navigator.clipboard.writeText(postUrl);
    } catch {
      const textArea = document.createElement("textarea");
      textArea.value = postUrl;
      textArea.style.position = "fixed";
      textArea.style.opacity = "0";
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand("copy");
      document.body.removeChild(textArea);
    }

    setCopied(true);
    haptic("success");
    if (copiedTimerRef.current !== null) {
      window.clearTimeout(copiedTimerRef.current);
    }
    copiedTimerRef.current = window.setTimeout(() => {
      setCopied(false);
      copiedTimerRef.current = null;
    }, COPIED_STATE_DURATION_MS);
  }, [selectedPost]);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  if (!selectedPost) {
    return (
      <div className={cn("grid min-h-0 flex-1 place-items-center", className)}>
        <p className="text-sm text-muted-foreground">No posts yet.</p>
      </div>
    );
  }

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col md:flex-row", className)}>
      {/* Compact mobile post picker so the article owns almost the full screen */}
      <div className="shrink-0 border-b border-border/80 md:hidden">
        <button
          ref={mobilePickerToggleRef}
          type="button"
          aria-expanded={mobilePostsOpen}
          onClick={() => setMobilePostsOpen((open) => !open)}
          className="relative flex w-full touch-manipulation items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-medium transition-colors hover:bg-accent/40"
        >
          <span className="flex min-w-0 items-center gap-2">
            <Rss className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate">All posts ({posts.length})</span>
          </span>
          <span className="flex shrink-0 items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
            <span>
              {selectedPostIndex + 1}/{posts.length}
            </span>
            <ChevronDown
              className={cn(
                "h-3.5 w-3.5 transition-transform duration-150",
                mobilePostsOpen && "rotate-180",
              )}
            />
          </span>
          <Haptic kind="selection" />
        </button>

        {mobilePostsOpen ? (
          <div
            ref={mobilePickerListRef}
            className="max-h-60 space-y-1 overflow-y-auto overscroll-y-contain border-t border-border/70 p-2 touch-pan-y [-webkit-overflow-scrolling:touch]"
          >
            {posts.map((post) => (
              <button
                className={cn(
                  "relative w-full touch-manipulation rounded-lg px-2.5 py-2 text-left transition-colors",
                  post.slug === selectedPost.slug
                    ? "bg-accent text-accent-foreground"
                    : "hover:bg-accent/50",
                )}
                key={post.slug}
                onClick={() => selectPost(post.slug)}
                type="button"
              >
                <span className="block text-sm font-medium leading-5">
                  {post.title}
                </span>
                <span className="mt-0.5 block font-mono text-[11px] text-muted-foreground">
                  {post.publishedAt} / {post.readingTime}
                </span>
                <Haptic
                  kind="selection"
                  silent={post.slug === selectedPost.slug}
                />
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {/* Desktop sidebar */}
      <aside className="hidden shrink-0 overflow-y-auto overscroll-y-contain border-r border-border/80 p-3 md:block md:w-72">
        <div className="mb-3 flex items-center gap-2 px-1 text-sm font-medium">
          <Rss className="h-4 w-4" />
          Blog
        </div>
        <div className="space-y-1">
          {posts.map((post) => (
            <button
              className={cn(
                "relative w-full rounded-md px-2 py-2 text-left transition-colors",
                post.slug === selectedPost.slug
                  ? "bg-accent text-accent-foreground"
                  : "hover:bg-accent/50",
              )}
              key={post.slug}
              onClick={() => selectPost(post.slug)}
              type="button"
            >
              <span className="block text-sm font-medium leading-5">
                {post.title}
              </span>
              <span className="mt-1 block font-mono text-[11px] text-muted-foreground">
                {post.publishedAt} / {post.readingTime}
              </span>
              <Haptic
                kind="selection"
                silent={post.slug === selectedPost.slug}
              />
            </button>
          ))}
        </div>
      </aside>

      <article
        ref={articleRef}
        className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain p-4 pb-10 select-text [-webkit-overflow-scrolling:touch] sm:p-6"
      >
        <header className="border-b border-border pb-5">
          <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-muted-foreground">
            <time dateTime={selectedPost.publishedAt}>
              {selectedPost.publishedAt}
            </time>
            <span aria-hidden="true">/</span>
            <span>{selectedPost.readingTime}</span>
          </div>
          <h1 className="mt-3 text-2xl font-semibold tracking-normal sm:text-3xl">
            {selectedPost.title}
          </h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            {selectedPost.description}
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {selectedPost.tags.map((tag) => (
              <span
                className="rounded-md border border-border px-2 py-1 font-mono text-[11px] text-muted-foreground"
                key={tag}
              >
                {tag}
              </span>
            ))}
            <Button
              className="ml-auto gap-1.5"
              onClick={copySelectedPostUrl}
              size="sm"
              type="button"
              variant="outline"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copied ? "Copied link" : "Copy link"}
            </Button>
          </div>
        </header>

        <div className="mt-5">
          <BlogPostContent post={selectedPost} />
        </div>
      </article>
    </div>
  );
}
