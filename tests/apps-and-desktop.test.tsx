import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  setSystemTime,
  vi,
} from "bun:test";
import { AppWindow } from "@/components/os/AppWindow";
import BlogApp from "@/components/os/apps/BlogApp";
import BrowserApp from "@/components/os/apps/BrowserApp";
import CalculatorApp from "@/components/os/apps/CalculatorApp";
import { FilesApp } from "@/components/os/apps/FilesApp";
import ImageViewerApp from "@/components/os/apps/ImageViewerApp";
import NotesApp from "@/components/os/apps/NotesApp";
import SnakeApp from "@/components/os/apps/SnakeApp";
import TextReaderApp from "@/components/os/apps/TextReaderApp";
import { Desktop } from "@/components/os/Desktop";
import { DesktopContextMenu } from "@/components/os/DesktopContextMenu";
import StatusBar, { navigateHome } from "@/components/os/StatusBar";
import { BLOG_POSTS } from "@/lib/blog";
import {
  DESKTOP_README_CONTENT,
  DESKTOP_README_FILE_NAME,
} from "@/lib/desktop-shortcuts";
import { HomeScreen } from "@/src/features/home/HomeScreen";

const FIRST_BLOG_POST = BLOG_POSTS[0];
if (!FIRST_BLOG_POST) {
  throw new Error("Expected at least one blog post fixture.");
}

/** Browser UUID return shape used by crypto.randomUUID. */
type BrowserUuid = `${string}-${string}-${string}-${string}-${string}`;

/** Stable UUID used by notes tests when mocking browser crypto. */
const TEST_NOTE_ID: BrowserUuid = "00000000-0000-4000-8000-000000000000";

/** Stable UUID used for generated note content blocks. */
const TEST_NOTE_BLOCK_ID: BrowserUuid = "00000000-0000-4000-8000-000000000001";

/** Creates deterministic browser UUIDs without repeating React keys. */
function createTestUuidGenerator() {
  const ids = [TEST_NOTE_ID, TEST_NOTE_BLOCK_ID];
  let nextIndex = 0;

  return vi.fn<() => BrowserUuid>(() => {
    const id = ids[nextIndex % ids.length];
    if (!id) {
      throw new Error("Expected at least one test UUID.");
    }
    nextIndex += 1;
    return id;
  });
}

const blockNoteState = {
  document: [
    {
      content: "Typed note",
      id: "typed-note",
      type: "paragraph",
    },
  ],
  replaceBlocks: vi.fn(),
};

vi.mock("@blocknote/react", () => ({
  useCreateBlockNote: () => ({
    document: blockNoteState.document,
    replaceBlocks: blockNoteState.replaceBlocks,
  }),
}));

vi.mock("@blocknote/shadcn", () => ({
  BlockNoteView: ({
    onChange,
    theme,
  }: {
    onChange: () => void;
    theme: "light" | "dark";
  }) => (
    <button data-theme={theme} onClick={onChange} type="button">
      BlockNote editor
    </button>
  ),
}));

/** Clicks a calculator key by its visible label. */
async function clickCalcKey(
  user: ReturnType<typeof userEvent.setup>,
  label: string,
) {
  await user.click(screen.getByRole("button", { name: label }));
}

/** Returns the calculator display node that currently shows a value. */
function getCalculatorDisplay(value: string) {
  return screen.getByText(value, {
    selector: ".tabular-nums",
  });
}

/** Mocks matchMedia for a single render pass. */
function setMobileViewport(matches: boolean) {
  (window.matchMedia as Mock<typeof window.matchMedia>).mockImplementation(
    (query: string) => ({
      addEventListener: vi.fn(),
      addListener: vi.fn(),
      dispatchEvent: vi.fn(),
      matches,
      media: query,
      onchange: null,
      removeEventListener: vi.fn(),
      removeListener: vi.fn(),
    }),
  );
}

describe("small app surfaces", () => {
  it("renders text and image reader apps", () => {
    render(
      <>
        <TextReaderApp content="Hello file" fileName="hello.txt" />
        <ImageViewerApp fileName="icon.png" src="/icon.png" />
      </>,
    );

    expect(screen.getByText("hello.txt")).toBeVisible();
    expect(screen.getByText("Hello file")).toBeVisible();
    expect(screen.getByRole("img", { name: "icon.png" })).toHaveAttribute(
      "src",
      "/icon.png",
    );
  });

  it("performs calculator operations and utilities", async () => {
    const user = userEvent.setup();
    render(<CalculatorApp />);

    await clickCalcKey(user, "1");
    await clickCalcKey(user, "+");
    await clickCalcKey(user, "2");
    await clickCalcKey(user, "=");
    expect(getCalculatorDisplay("3")).toBeVisible();

    await clickCalcKey(user, "AC");
    await clickCalcKey(user, "9");
    await clickCalcKey(user, "÷");
    await clickCalcKey(user, "0");
    await clickCalcKey(user, "=");
    expect(getCalculatorDisplay("Error")).toBeVisible();

    await clickCalcKey(user, "AC");
    await clickCalcKey(user, "5");
    await clickCalcKey(user, "±");
    expect(getCalculatorDisplay("-5")).toBeVisible();
    await clickCalcKey(user, "±");
    await clickCalcKey(user, "DEL");
    expect(getCalculatorDisplay("0")).toBeVisible();
    await clickCalcKey(user, ".");
    await clickCalcKey(user, ".");
    expect(getCalculatorDisplay("0.")).toBeVisible();

    await clickCalcKey(user, "AC");
    await clickCalcKey(user, "2");
    await clickCalcKey(user, "+");
    await clickCalcKey(user, "3");
    await clickCalcKey(user, "×");
    await clickCalcKey(user, "4");
    await clickCalcKey(user, "=");
    expect(getCalculatorDisplay("20")).toBeVisible();
  });
});

describe("Browser app", () => {
  it("normalizes URLs, validates input, tracks history, reloads, and opens externally", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<BrowserApp initialUrl="example.com/path" />);

    expect(
      screen.getByTitle("Browser preview for https://example.com/path"),
    ).toBeVisible();

    await user.clear(screen.getByLabelText("URL"));
    await user.keyboard("notaurl");
    await user.click(screen.getByRole("button", { name: "Go" }));
    expect(
      screen.getByTitle("Browser preview for https://notaurl/"),
    ).toBeVisible();

    await user.clear(screen.getByLabelText("URL"));
    await user.keyboard("mailto:test@example.com");
    await user.click(screen.getByRole("button", { name: "Go" }));
    expect(screen.getByText("Enter a valid http(s) URL.")).toBeVisible();

    await user.clear(screen.getByLabelText("URL"));
    await user.keyboard("https://robin.build/blog");
    await user.click(screen.getByRole("button", { name: "Go" }));
    expect(
      screen.getByTitle("Browser preview for https://robin.build/blog"),
    ).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(
      screen.getByTitle("Browser preview for https://notaurl/"),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Forward" }));
    expect(
      screen.getByTitle("Browser preview for https://robin.build/blog"),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Reload" }));
    await user.click(screen.getByRole("button", { name: "Open in new tab" }));
    expect(window.open).toHaveBeenCalledWith(
      "https://robin.build/blog",
      "_blank",
      "noopener,noreferrer",
    );

    rerender(<BrowserApp initialUrl="https://liquidium.fi" />);
    expect(
      screen.getByTitle("Browser preview for https://liquidium.fi/"),
    ).toBeVisible();
  });
});

describe("Blog app", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders the selected post, syncs history, and copies links", async () => {
    const writeText = vi
      .spyOn(navigator.clipboard, "writeText")
      .mockResolvedValue(undefined);
    render(<BlogApp initialSlug="not-a-post" />);

    expect(
      screen.getByRole("heading", { name: FIRST_BLOG_POST.title }),
    ).toBeVisible();
    expect(window.location.pathname).toBe(`/blog/${FIRST_BLOG_POST.slug}`);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
      await Promise.resolve();
    });
    expect(screen.getByRole("button", { name: "Copied link" })).toBeVisible();
    expect(writeText).toHaveBeenCalledWith(
      `http://localhost:3000/blog/${FIRST_BLOG_POST.slug}`,
    );

    act(() => {
      vi.advanceTimersByTime(1600);
    });
    expect(screen.getByRole("button", { name: "Copy link" })).toBeVisible();

    // Mobile post picker expands and switches posts
    const togglePosts = screen.getByRole("button", {
      name: new RegExp(`All posts \\(${BLOG_POSTS.length}\\)`),
    });
    expect(togglePosts).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(togglePosts);
    expect(togglePosts).toHaveAttribute("aria-expanded", "true");
    const secondPost = BLOG_POSTS[1];
    if (secondPost) {
      const mobilePostButtons = screen.getAllByRole("button", {
        name: new RegExp(secondPost.title),
      });
      const firstMatch = mobilePostButtons[0];
      if (firstMatch) fireEvent.click(firstMatch);
      expect(togglePosts).toHaveAttribute("aria-expanded", "false");
      expect(
        screen.getByRole("heading", { name: secondPost.title }),
      ).toBeVisible();
    }
  });

  it("falls back to execCommand when clipboard writes fail", async () => {
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValueOnce(
      new Error("no clipboard"),
    );
    document.execCommand = vi.fn();

    render(<BlogApp initialSlug={FIRST_BLOG_POST.slug} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
      await Promise.resolve();
    });

    expect(document.execCommand).toHaveBeenCalledWith("copy");
  });
});

describe("Files and notes apps", () => {
  it("opens files, folders, images, links, and apps through callbacks", async () => {
    const user = userEvent.setup();
    const onOpenText = vi.fn();
    const onOpenImage = vi.fn();
    const onOpenLink = vi.fn();
    const onOpenApp = vi.fn();

    render(
      <FilesApp
        onOpenApp={onOpenApp}
        onOpenImage={onOpenImage}
        onOpenLink={onOpenLink}
        onOpenText={onOpenText}
      />,
    );

    await user.click(screen.getByRole("button", { name: /README\.md/ }));
    expect(onOpenText).toHaveBeenCalledWith({
      content: DESKTOP_README_CONTENT,
      fileName: DESKTOP_README_FILE_NAME,
    });

    await user.click(screen.getByText("Applications"));
    await user.click(screen.getByRole("button", { name: /Calculator/ }));
    expect(onOpenApp).toHaveBeenCalledWith({ appId: "calculator" });

    await user.click(screen.getByText("Images"));
    await user.click(screen.getByRole("button", { name: /icon\.png/ }));
    expect(onOpenImage).toHaveBeenCalledWith({
      fileName: "icon.png",
      src: "/icon.png",
    });

    await user.click(screen.getByText("Desktop"));
    await user.click(screen.getByRole("button", { name: /RunesSwap/ }));
    expect(onOpenLink).toHaveBeenCalledWith({ href: "https://runesswap.app" });
  });

  it("uses window.open for links when no link callback is provided", async () => {
    const user = userEvent.setup();
    render(<FilesApp />);

    await user.click(screen.getByRole("button", { name: /RunesSwap/ }));
    expect(window.open).toHaveBeenCalledWith(
      "https://runesswap.app",
      "_blank",
      "noopener,noreferrer",
    );
  });

  it("creates, selects, updates, deletes, and persists notes", async () => {
    const user = userEvent.setup();
    crypto.randomUUID = createTestUuidGenerator();

    render(<NotesApp />);

    await user.click(screen.getByRole("button", { name: "BlockNote editor" }));
    expect(await screen.findByText("Typed note")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "New" }));
    expect(screen.getAllByText("paragraph").length).toBeGreaterThan(0);
    expect(localStorage.getItem("notesApp.bn.notes")).toContain(TEST_NOTE_ID);

    const deleteButton = screen
      .getAllByRole("button")
      .find((button) => button.querySelector("svg"));
    expect(deleteButton).toBeDefined();
    if (!deleteButton) {
      throw new Error("Expected a note delete button.");
    }
    await user.click(deleteButton);
    expect(screen.queryByText("Typed note")).not.toBeInTheDocument();
    expect(localStorage.getItem("notesApp.bn.notes")).toBe("[]");
  });
});

describe("AppWindow and status bar", () => {
  it("handles controls and desktop resizing", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onMinimize = vi.fn();
    const { container } = render(
      <AppWindow
        title="Test Window"
        onClose={onClose}
        onMinimize={onMinimize}
        initialWidth={500}
        initialHeight={400}
        minWidth={300}
        minHeight={300}
      >
        Window body
      </AppWindow>,
    );

    await user.click(screen.getByRole("button", { name: "Close" }));
    await user.click(screen.getByRole("button", { name: "Minimize" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onMinimize).toHaveBeenCalledTimes(1);

    const resizeHandle = container.querySelector(".cursor-nwse-resize");
    expect(resizeHandle).toBeInstanceOf(HTMLElement);
    if (!(resizeHandle instanceof HTMLElement)) {
      throw new Error("Expected a resize handle.");
    }
    fireEvent.pointerDown(resizeHandle, { clientX: 500, clientY: 400 });
    fireEvent.pointerMove(window, { clientX: 560, clientY: 460 });
    fireEvent.pointerUp(window);

    await user.click(screen.getByRole("button", { name: "Toggle maximize" }));
    expect(screen.getByRole("dialog", { name: "Test Window" })).toHaveClass(
      "w-screen",
    );
  });

  it("uses mobile window sizing when matchMedia matches", () => {
    setMobileViewport(true);

    render(
      <AppWindow title="Mobile Window" initialWidth={360}>
        Mobile body
      </AppWindow>,
    );

    const mobileDialog = screen.getByRole("dialog", { name: "Mobile Window" });
    expect(mobileDialog).toHaveAttribute("tabindex", "-1");
    expect(mobileDialog).toHaveStyle({
      top: "calc(48px + env(safe-area-inset-top, 0px))",
      "max-width": "360px",
    });
    expect(mobileDialog.style.width).toBe("calc(100vw - 12px)");
    expect(
      document.querySelector(".cursor-nwse-resize"),
    ).not.toBeInTheDocument();
  });

  it("opens and closes status bar calendar and clock popovers", () => {
    vi.useFakeTimers();
    setSystemTime(new Date("2026-06-22T13:14:15"));
    render(<StatusBar />);

    fireEvent.click(screen.getByRole("button", { name: "Open calendar" }));
    expect(screen.getByRole("dialog")).toBeVisible();
    fireEvent.keyDown(screen.getByRole("button", { name: "Close calendar" }), {
      key: "Escape",
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Open clock" }));
    expect(screen.getByText(/Monday, June 22, 2026/)).toBeVisible();
    fireEvent.keyDown(screen.getByRole("button", { name: "Close clock" }), {
      key: "Enter",
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    vi.useRealTimers();
  });

  it("toggles fullscreen and handles home navigation", () => {
    const requestFullscreen = vi.fn();
    const exitFullscreen = vi.fn();
    Object.defineProperty(document.documentElement, "requestFullscreen", {
      configurable: true,
      value: requestFullscreen,
    });
    Object.defineProperty(document, "exitFullscreen", {
      configurable: true,
      value: exitFullscreen,
    });

    render(<StatusBar />);

    fireEvent.click(screen.getByRole("button", { name: "Enter fullscreen" }));
    expect(requestFullscreen).toHaveBeenCalled();
    Object.defineProperty(document, "fullscreenElement", {
      configurable: true,
      value: document.documentElement,
    });
    fireEvent(document, new Event("fullscreenchange"));
    fireEvent.click(screen.getByRole("button", { name: "Exit fullscreen" }));
    expect(exitFullscreen).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Go to home" })).toBeVisible();

    const assign = vi.fn();
    navigateHome({ assign, href: "" });
    expect(assign).toHaveBeenCalledWith("/");

    const blockedAssign = vi.fn(() => {
      throw new Error("navigation blocked");
    });
    const fallbackTarget = { assign: blockedAssign, href: "" };
    navigateHome(fallbackTarget);
    expect(fallbackTarget.href).toBe("/");
  });
});

describe("Desktop and Snake app", () => {
  it.each(["Skip", "Blog"])(
    "activates %s with Enter during terminal boot",
    async (label) => {
      vi.useFakeTimers();
      const user = userEvent.setup();
      try {
        render(<HomeScreen />);
        await act(async () => {
          vi.advanceTimersByTime(2000);
          await Promise.resolve();
        });
        const continueButton = screen.getByRole("button", {
          name: "Continue Continue",
        });
        fireEvent.click(continueButton);
        expect(continueButton).toBeDisabled();
        expect(screen.getByText("starting robin.build...")).toBeVisible();

        vi.useRealTimers();
        screen.getByRole("button", { name: label }).focus();
        await user.keyboard("{Enter}");

        expect(
          screen.queryByText("starting robin.build..."),
        ).not.toBeInTheDocument();
        expect(document.body.style.overflow).toBe("hidden");
        if (label === "Blog") {
          expect(
            await screen.findByRole("dialog", { name: "Blog" }),
          ).toBeVisible();
        } else {
          expect(
            await screen.findByRole("button", { name: "Open desktop README" }),
          ).toBeVisible();
          expect(
            screen.queryByRole("dialog", { name: "Blog" }),
          ).not.toBeInTheDocument();
        }

        const desktopShortcut = screen.getByRole("button", {
          name: "Open desktop README",
        });
        expect(continueButton).toBeDisabled();
        continueButton.focus();
        expect(continueButton).not.toHaveFocus();
        await user.keyboard("{Enter}");
        expect(desktopShortcut).toBeInTheDocument();
        expect(
          screen.queryByText("starting robin.build..."),
        ).not.toBeInTheDocument();
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it("launches HomeScreen through skip and continue flows", async () => {
    vi.useFakeTimers();
    const { unmount } = render(<HomeScreen />);

    await act(async () => {
      vi.advanceTimersByTime(2000);
      await Promise.resolve();
    });
    fireEvent.click(screen.getByRole("button", { name: "Blog" }));
    expect(document.body.style.overflow).toBe("hidden");
    unmount();

    render(<HomeScreen />);
    await act(async () => {
      vi.advanceTimersByTime(2000);
      await Promise.resolve();
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue Continue" }));
    expect(screen.getByText("starting robin.build...")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(
      screen.queryByText("starting robin.build..."),
    ).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("hidden");
    expect(
      screen.queryByRole("button", { name: "Skip" }),
    ).not.toBeInTheDocument();
    vi.useRealTimers();
  });

  it("opens desktop windows from shortcuts and dock controls", async () => {
    const user = userEvent.setup();
    render(<Desktop name="Robin" />);

    expect(screen.getAllByText("Files")[0]).toBeVisible();
    await user.click(
      screen.getByRole("button", { name: "Open desktop README" }),
    );
    expect(
      await screen.findByRole("dialog", { name: DESKTOP_README_FILE_NAME }),
    ).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Open Calculator" }));
    expect(
      await screen.findByRole("dialog", { name: "Calculator" }),
    ).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Open Browser" }));
    expect(
      await screen.findByRole("dialog", { name: "Browser" }),
    ).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Open Files" }));
    expect(await screen.findByRole("dialog", { name: "Files" })).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Open Notes" }));
    expect(await screen.findByRole("dialog", { name: "Notes" })).toBeVisible();

    const openBlogButton = screen.getAllByRole("button", {
      name: "Open Blog",
    })[0];
    expect(openBlogButton).toBeDefined();
    if (!openBlogButton) {
      throw new Error("Expected an Open Blog desktop shortcut.");
    }
    await user.click(openBlogButton);
    expect(await screen.findByRole("dialog", { name: "Blog" })).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Open RunesSwap" }));
    expect(
      await screen.findByRole("dialog", { name: "Browser" }),
    ).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Toggle theme" }));
    expect(localStorage.getItem("theme")).toBe("dark");
  });

  it("supports desktop right-click menus, marquee drag selection, and keyboard selection", async () => {
    const user = userEvent.setup();
    const writeText = vi
      .spyOn(navigator.clipboard, "writeText")
      .mockResolvedValue(undefined);

    const { container } = render(<Desktop name="Robin" />);
    const desktopRoot = container.firstElementChild as HTMLElement;

    const satomaButton = screen.getByRole("button", {
      name: "Open Satoma Sans",
    });
    const fungusButton = screen.getByRole("button", { name: "Open Fungus" });
    const budsButton = screen.getByRole("button", {
      name: "Open Redmi Buds Bar",
    });
    expect(satomaButton).toBeVisible();
    expect(fungusButton).toBeVisible();
    expect(budsButton).toBeVisible();

    // Stub bounding rects so marquee hit-testing can intersect Satoma and Fungus
    vi.spyOn(satomaButton, "getBoundingClientRect").mockReturnValue(
      new DOMRect(20, 20, 80, 80),
    );
    vi.spyOn(fungusButton, "getBoundingClientRect").mockReturnValue(
      new DOMRect(20, 120, 80, 80),
    );
    vi.spyOn(budsButton, "getBoundingClientRect").mockReturnValue(
      new DOMRect(320, 320, 80, 80),
    );

    // Click+drag marquee across Satoma and Fungus
    fireEvent.pointerDown(desktopRoot, { button: 0, clientX: 10, clientY: 10 });
    fireEvent.pointerMove(window, { clientX: 110, clientY: 210 });
    expect(screen.getByTestId("desktop-marquee")).toBeVisible();
    expect(satomaButton).toHaveAttribute("data-selected", "true");
    expect(fungusButton).toHaveAttribute("data-selected", "true");
    expect(budsButton).toHaveAttribute("data-selected", "false");
    fireEvent.pointerUp(window);
    expect(screen.queryByTestId("desktop-marquee")).not.toBeInTheDocument();

    // Right-clicking one of the multi-selected icons shows multi-item actions
    fireEvent.contextMenu(satomaButton, { clientX: 60, clientY: 60 });
    expect(
      screen.getByRole("menu", { name: "Desktop item actions" }),
    ).toBeVisible();
    expect(
      screen.getByRole("menuitem", { name: "Open 2 Selected" }),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("menuitem", { name: "Copy 2 Links" }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(writeText).toHaveBeenCalledWith(
      "https://satoma.robin.build\nhttps://fungus.build",
    );

    // Open 2 Selected opens the right-clicked link in Browser and the other in a new tab
    fireEvent.contextMenu(satomaButton, { clientX: 60, clientY: 60 });
    fireEvent.click(screen.getByRole("menuitem", { name: "Open 2 Selected" }));
    expect(
      await screen.findByRole("dialog", { name: "Browser" }),
    ).toBeVisible();
    expect(window.open).toHaveBeenCalledWith(
      "https://fungus.build",
      "_blank",
      "noopener,noreferrer",
    );

    // Close Browser so subsequent desktop keyboard checks stay focused on desktop
    fireEvent.contextMenu(desktopRoot, { clientX: 300, clientY: 200 });
    fireEvent.click(
      screen.getByRole("menuitem", { name: "Close All Windows" }),
    );

    // Ctrl-clicking two items and pressing Enter while one icon has focus opens both
    const filesButton = screen.getByRole("button", { name: "Files" });
    const readmeButton = screen.getByRole("button", {
      name: "Open desktop README",
    });
    fireEvent.pointerDown(desktopRoot, {
      button: 0,
      clientX: 400,
      clientY: 400,
    });
    fireEvent.pointerUp(window);
    fireEvent.click(filesButton, { ctrlKey: true });
    readmeButton.focus();
    fireEvent.click(readmeButton, { ctrlKey: true });
    fireEvent.keyDown(readmeButton, { key: "Enter" });
    expect(await screen.findByRole("dialog", { name: "Files" })).toBeVisible();
    expect(
      await screen.findByRole("dialog", { name: DESKTOP_README_FILE_NAME }),
    ).toBeVisible();
    fireEvent.contextMenu(desktopRoot, { clientX: 300, clientY: 200 });
    fireEvent.click(
      screen.getByRole("menuitem", { name: "Close All Windows" }),
    );

    // Click empty desktop to clear selection
    fireEvent.pointerDown(desktopRoot, {
      button: 0,
      clientX: 400,
      clientY: 400,
    });
    fireEvent.pointerUp(window);
    expect(satomaButton).toHaveAttribute("data-selected", "false");

    // Right-click a single web shortcut -> Get Info + Open in New Tab
    fireEvent.contextMenu(satomaButton, { clientX: 50, clientY: 50 });
    fireEvent.click(screen.getByRole("menuitem", { name: "Get Info" }));
    expect(
      await screen.findByRole("dialog", { name: "Satoma Sans Info.txt" }),
    ).toBeVisible();

    // Right-click empty desktop -> Close All Windows + About robin.build + Sort
    fireEvent.contextMenu(desktopRoot, { clientX: 300, clientY: 200 });
    expect(screen.getByRole("menu", { name: "Desktop actions" })).toBeVisible();
    fireEvent.click(
      screen.getByRole("menuitem", { name: "Close All Windows" }),
    );
    expect(
      screen.queryByRole("dialog", { name: "Satoma Sans Info.txt" }),
    ).not.toBeInTheDocument();

    fireEvent.contextMenu(desktopRoot, { clientX: 300, clientY: 200 });
    fireEvent.click(screen.getByRole("menuitem", { name: "Sort Icons (A-Z)" }));
    expect(screen.getByRole("status")).toHaveTextContent("Sorted icons A-Z");

    // Focus a desktop icon before opening a reader window; the open window owns Cmd/Ctrl+A
    satomaButton.focus();
    fireEvent.contextMenu(desktopRoot, { clientX: 300, clientY: 200 });
    fireEvent.click(
      screen.getByRole("menuitem", { name: "About robin.build" }),
    );
    const aboutDialog = await screen.findByRole("dialog", {
      name: "About robin.build.txt",
    });
    expect(aboutDialog).toBeVisible();

    const selectAllInReader = new KeyboardEvent("keydown", {
      key: "a",
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      document.body.dispatchEvent(selectAllInReader);
    });
    expect(selectAllInReader.defaultPrevented).toBe(false);
    expect(budsButton).toHaveAttribute("data-selected", "false");

    // Moving focus to a desktop shortcut gives the desktop keyboard ownership again
    act(() => {
      budsButton.focus();
    });
    const selectAllOnDesktop = new KeyboardEvent("keydown", {
      key: "a",
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      document.body.dispatchEvent(selectAllOnDesktop);
    });
    expect(selectAllOnDesktop.defaultPrevented).toBe(true);
    expect(satomaButton).toHaveAttribute("data-selected", "true");
    expect(budsButton).toHaveAttribute("data-selected", "true");

    // Clicking inside the reader returns keyboard ownership to the window
    fireEvent.pointerDown(aboutDialog);
    const selectAllAfterWindowClick = new KeyboardEvent("keydown", {
      key: "a",
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      document.body.dispatchEvent(selectAllAfterWindowClick);
    });
    expect(selectAllAfterWindowClick.defaultPrevented).toBe(false);

    // Ctrl+Click multi-selects without opening
    fireEvent.click(budsButton, { ctrlKey: true });
    expect(budsButton).toHaveAttribute("data-selected", "false");
    await user.keyboard("{Escape}");
  });

  it("handles DesktopContextMenu keyboard navigation, dismissal, and selection", () => {
    const onClose = vi.fn();
    const onFirst = vi.fn();
    const onSecond = vi.fn();

    render(
      <DesktopContextMenu
        ariaLabel="Test menu"
        position={{ x: 40, y: 40 }}
        onClose={onClose}
        entries={[
          {
            id: "first",
            label: "First action",
            icon: <span aria-hidden="true">*</span>,
            shortcut: "⌘1",
            onSelect: onFirst,
          },
          { id: "sep", type: "separator" },
          {
            id: "disabled",
            label: "Disabled action",
            disabled: true,
            onSelect: vi.fn(),
          },
          {
            id: "second",
            label: "Second action",
            onSelect: onSecond,
          },
        ]}
      />,
    );

    const menu = screen.getByRole("menu", { name: "Test menu" });
    const firstItem = screen.getByRole("menuitem", { name: /First action/ });
    const secondItem = screen.getByRole("menuitem", { name: "Second action" });

    // Right-click inside the menu is suppressed
    const contextEvent = new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
    });
    menu.dispatchEvent(contextEvent);
    expect(contextEvent.defaultPrevented).toBe(true);

    // Arrow keys cycle enabled menu items only (ArrowUp starts from the last item)
    fireEvent.keyDown(window, { key: "ArrowUp" });
    expect(secondItem).toHaveFocus();
    secondItem.blur();
    fireEvent.keyDown(window, { key: "ArrowDown" });
    expect(firstItem).toHaveFocus();
    fireEvent.keyDown(window, { key: "ArrowDown" });
    expect(secondItem).toHaveFocus();
    fireEvent.keyDown(window, { key: "ArrowUp" });
    expect(firstItem).toHaveFocus();

    // Pointer down inside menu does not dismiss it
    fireEvent.pointerDown(firstItem);
    expect(onClose).not.toHaveBeenCalled();

    // Clicking an item closes menu and invokes handler
    fireEvent.click(firstItem);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onFirst).toHaveBeenCalledTimes(1);

    // Outside pointerdown, Escape, and resize all call onClose
    fireEvent.pointerDown(document.body);
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent(window, new Event("resize"));
    expect(onClose).toHaveBeenCalledTimes(4);
  });

  it("runs snake movement, scoring, pause, and restart controls", () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random")
      .mockReturnValueOnce(0.5)
      .mockReturnValueOnce(0.5)
      .mockReturnValue(0);

    render(<SnakeApp />);

    expect(screen.getByText("Score: 0")).toBeVisible();
    act(() => {
      vi.advanceTimersByTime(140);
    });
    expect(screen.getByText("Score: 1")).toBeVisible();

    fireEvent.keyDown(window, { key: " " });
    fireEvent.keyDown(window, { key: "w" });
    fireEvent.keyDown(window, { key: "a" });
    fireEvent.click(screen.getByRole("button", { name: "Restart" }));
    expect(screen.getByText("Score: 0")).toBeVisible();
    vi.useRealTimers();
  });
});
