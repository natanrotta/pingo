import { useState, useRef, useEffect } from "react";
import {
  ArrowDownRight,
  Pause,
  Play,
  MessageCircle,
  Camera,
  ContactRound,
  Columns3,
  BrainCircuit,
  Clock4,
  Plug,
  UsersRound,
  FileText,
  MessagesSquare,
} from "lucide-react";
import { usePrefersReducedMotion } from "../hooks/usePrefersReducedMotion";
import { useCopy } from "../content";
import { useMotion } from "../motion/gsap";
import { useMediaQuery } from "../hooks/useMediaQuery";
import film from "../assets/escritorio.mp4";
import portrait from "../assets/escritorio-vertical.mp4";
import cover from "../assets/escritorio.webp";
import verticalCover from "../assets/escritorio-vertical.webp";
import "../theme/opening.css";

const icons = [
  MessageCircle,
  Camera,
  ContactRound,
  Columns3,
  BrainCircuit,
  Clock4,
  Plug,
  UsersRound,
  FileText,
  MessagesSquare,
];
const featureTopics = [0, 0, 1, 2, 6, 0, 5, 3, 4, 0];
export function Hero({
  select,
  suspended,
}: {
  select: (index: number) => void;
  suspended: boolean;
}) {
  const { hero: c, language } = useCopy();
  const scene = useRef<HTMLElement>(null),
    video = useRef<HTMLVideoElement>(null);
  const compact = useMediaQuery("(max-aspect-ratio: 3/4)");
  const reduced = usePrefersReducedMotion();
  const [paused, stop] = useState(() => {
    const { connection } = navigator as Navigator & {
      connection?: { saveData?: boolean };
    };
    return connection?.saveData === true;
  });
  const [visible, show] = useState(false);
  const moving = !paused && visible && !reduced && !suspended;
  useEffect(() => {
    const el = scene.current!;
    // At #plataforma the fixed header still covers a sliver of this section.
    const threshold = 0.2;
    const observer = new IntersectionObserver(
      ([entry]) => show(entry.intersectionRatio >= threshold),
      { threshold },
    );
    // Starting playback earlier can hold up the page's load event.
    const observe = () => observer.observe(el);
    if (document.readyState === "complete") observe();
    else window.addEventListener("load", observe, { once: true });
    return () => {
      window.removeEventListener("load", observe);
      observer.disconnect();
    };
  }, []);
  useEffect(() => {
    const el = video.current!;
    let live = true;
    if (moving)
      void el.play().catch((e: DOMException) => {
        if (live && e.name !== "AbortError") stop(true);
      });
    else el.pause();
    return () => {
      live = false;
      el.pause();
    };
  }, [moving, compact]);
  useMotion(
    ({ gsap }) => {
      if (reduced) return;
      const el = scene.current;
      gsap.to(el, {
        scale: 0.955,
        borderRadius: "34px",
        ease: "none",
        scrollTrigger: {
          trigger: el,
          start: "top top",
          end: "42% top",
          scrub: 0.35,
        },
      });
    },
    { scope: scene, dependencies: [reduced] },
  );
  return (
    <section className="introFilm" id="inicio" ref={scene}>
      <video
        ref={video}
        src={reduced ? undefined : compact ? portrait : film}
        preload="none"
        muted
        playsInline
        loop
        aria-hidden
        poster={compact ? verticalCover : cover}
      />
      <div className="introShade" aria-hidden />
      <div className="introCore" key={language}>
        <h1>
          {c.title} <span>{c.end}</span>
        </h1>
        <p>{c.lede}</p>
        <a href="#plataforma" className="primary">
          {c.demo}
          <ArrowDownRight size={20} />
        </a>
      </div>
      <div className="featureReel">
        <div className="featureRail" data-stop={!moving}>
          <div className="featureTrack">
            {[0, 1].map((copy) => (
              <div key={copy} aria-hidden={!!copy}>
                {c.features.map((name, i) => {
                  const Icon = icons[i];
                  return (
                    <a
                      href="#produto"
                      onClick={() => select(featureTopics[i])}
                      tabIndex={copy ? -1 : 0}
                      key={name}
                    >
                      <i>
                        <Icon size={18} />
                      </i>
                      {name}
                    </a>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
        {!reduced && (
          <button
            onClick={() => stop(!paused)}
            aria-label={paused ? c.resume : c.pause}
          >
            {paused ? <Play size={17} /> : <Pause size={17} />}
          </button>
        )}
      </div>
    </section>
  );
}
