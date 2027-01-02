import { act, fireEvent, render, screen } from "@testing-library/react";
import opening from "../../index.html?raw";
import { Hero } from "./Hero";

vi.mock("../motion/gsap", () => ({ useMotion: vi.fn() }));

function mount() {
  let notify: (ratio: number) => void;
  const observe = vi.fn();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(
        callback: (entries: { intersectionRatio: number }[]) => void,
      ) {
        notify = (intersectionRatio) => callback([{ intersectionRatio }]);
      }
      observe = observe;
      disconnect() {}
    },
  );
  const play = vi
    .mocked(HTMLMediaElement.prototype.play)
    .mockClear()
    .mockResolvedValue(undefined);
  const { container } = render(<Hero select={vi.fn()} suspended={false} />);
  const video = container.querySelector("video")!;
  return {
    video,
    play,
    observe,
    intersect: (ratio: number) => act(() => notify(ratio)),
  };
}

describe("Opening film", () => {
  it("matches the initial HTML copy and responsive posters before JavaScript runs", () => {
    const html = new DOMParser().parseFromString(opening, "text/html");
    const { video } = mount();
    for (const selector of ["h1", "p"]) {
      const text = html
        .querySelector(selector)!
        .textContent.trim()
        .replace(/\s+/g, " ");
      expect(document.querySelector(selector)).toHaveTextContent(text);
    }
    const portrait = html.querySelector("picture source");
    expect(portrait?.getAttribute("media")).toBe("(max-aspect-ratio: 3/4)");
    expect(portrait?.getAttribute("srcset")).toBe(
      "/src/assets/escritorio-vertical.webp",
    );
    expect(html.querySelector("picture img")?.getAttribute("src")).toBe(
      video.getAttribute("poster"),
    );
    expect(html.querySelector("video")).toBeNull();
  });

  it("waits for page load and ignores the strip hidden by the fixed header", () => {
    vi.spyOn(document, "readyState", "get").mockReturnValue("interactive");
    const { observe, play, intersect } = mount();
    expect(observe).not.toHaveBeenCalled();
    fireEvent.load(window);
    expect(observe).toHaveBeenCalledWith(document.getElementById("inicio"));
    intersect(0.1);
    expect(play).not.toHaveBeenCalled();
    intersect(0.8);
    expect(play).toHaveBeenCalledTimes(1);
  });

  it("waits for visibility and keeps a manual pause across scrolling", () => {
    const { video, play, intersect } = mount();
    expect(video).toHaveAttribute("preload", "none");
    expect(video.poster).toMatch(/escritorio\.webp$/);
    intersect(0);
    expect(play).not.toHaveBeenCalled();
    intersect(1);
    expect(play).toHaveBeenCalledTimes(1);
    const pause = vi.spyOn(video, "pause").mockClear();
    intersect(0);
    expect(pause).toHaveBeenCalled();
    intersect(1);
    expect(play).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole("button", { name: "Pausar movimento" }));
    intersect(0);
    intersect(1);
    expect(play).toHaveBeenCalledTimes(2);
  });

  it("keeps the portrait poster until a data saver visitor requests playback", () => {
    vi.stubGlobal("navigator", { connection: { saveData: true } });
    const match = window.matchMedia;
    vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
      ...match(query),
      matches: query === "(max-aspect-ratio: 3/4)",
    }));
    const { video, play, intersect } = mount();
    intersect(1);
    expect(video.poster).toMatch(/escritorio-vertical\.webp$/);
    expect(play).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Retomar movimento" }));
    expect(video.src).toMatch(/escritorio-vertical\.mp4$/);
    expect(play).toHaveBeenCalledTimes(1);
  });
});
