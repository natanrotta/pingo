import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useImperativeHandle,
  type Ref,
} from "react";
import {
  MessageCircle,
  ContactRound,
  ChartNoAxesCombined,
  SlidersHorizontal,
  MessagesSquare,
  BrainCircuit,
  Bot,
  Mail,
  Store,
  Import,
  Webhook,
  Play,
  UsersRound,
  RefreshCw,
} from "lucide-react";
import { useCopy } from "../content";
import { film, type FilmIndex } from "../films";
import logo from "../../../web/public/kacto-logo.svg";
import "../theme/gallery.css";

const icons = [
  MessageCircle,
  ContactRound,
  ChartNoAxesCombined,
  SlidersHorizontal,
  MessagesSquare,
  BrainCircuit,
  Bot,
  Mail,
  Store,
  Import,
  Webhook,
];
export type Playback = {
  onPlaying: (active: boolean) => void;
  suspended: boolean;
};

export function Cover({
  index,
  small = false,
  failed = false,
}: {
  index: FilmIndex;
  small?: boolean;
  failed?: boolean;
}) {
  const { web: c, story, language } = useCopy();
  const { poster, duration } = film(language, index);
  const [title, name, detail] =
    index === "platform" ? story.cover : c.covers[index];
  const Icon = index === "platform" ? UsersRound : icons[index];
  return (
    <span className="cover" data-for={index} aria-hidden>
      <span className="orbital" />
      <img className="coverLogo" alt="" src={logo} />
      <span className="coverText">
        <small>{index === "platform" ? c.product : c.names[index]}</small>
        {title}
      </span>
      <img
        alt=""
        src={poster}
        loading="lazy"
        className="coverScreen"
      />
      <span className="coverTile">
        <Icon />
        <span>
          {name}
          <small>{detail}</small>
        </span>
      </span>
      {!small && (
        <span className="coverPlay">
          {failed ? <RefreshCw /> : <Play fill="currentColor" />}
          {failed ? c.retry : c.watch} · <time>{duration}</time>
        </span>
      )}
    </span>
  );
}

export type FilmControls = { toggle: () => void };

type PlayerProps = Playback & {
  index: FilmIndex;
  ref?: Ref<FilmControls>;
};

export function FilmPlayer({ index, onPlaying, suspended, ref }: PlayerProps) {
  const video = useRef<HTMLVideoElement>(null);
  const { web: c, story, language } = useCopy();
  const { src, captions } = film(language, index);
  const name = index === "platform" ? story.label : c.names[index];
  const [started, start] = useState(false),
    [failed, fail] = useState(false);
  const resume = useRef(false);
  const showCaptions = useRef(false);
  const cover = useRef<HTMLButtonElement>(null);

  const play = useCallback(
    (el: HTMLVideoElement) => {
      void el.play().catch((error: DOMException) => {
        if (video.current !== el || error.name === "AbortError") return;
        fail(true);
        onPlaying(false);
      });
    },
    [onPlaying],
  );
  function toggle() {
    const el = video.current!;
    if (!el.paused) {
      el.pause();
      return;
    }
    el.scrollIntoView({ block: "nearest", behavior: "instant" });
    if (el.error) el.load();
    play(el);
  }
  useImperativeHandle(ref, () => ({ toggle }));

  useLayoutEffect(() => {
    const el = video.current!;
    fail(false);
    start(false);
    const track = el.textTracks[0];
    if (track && showCaptions.current) track.mode = "showing";
    if (resume.current) play(el);
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) el.pause();
    });
    observer.observe(el);
    return () => {
      showCaptions.current = track?.mode === "showing";
      resume.current = !el.paused;
      observer.disconnect();
      el.pause();
      onPlaying(false);
    };
  }, [onPlaying, language, play]);
  useEffect(() => {
    if (suspended) video.current?.pause();
  }, [suspended]);

  return (
    <div className="player">
      <video
        ref={video}
        key={language}
        preload="none"
        aria-label={name}
        src={src}
        controls={started && !failed}
        playsInline
        tabIndex={started && !failed ? 0 : -1}
        onPlaying={(event) => {
          if (document.activeElement === cover.current)
            event.currentTarget.focus({ preventScroll: true });
          start(true);
        }}
        onPlay={() => {
          fail(false);
          onPlaying(true);
        }}
        onPause={() => onPlaying(false)}
        onEnded={() => {
          start(false);
          onPlaying(false);
        }}
        onError={() => {
          fail(true);
          onPlaying(false);
        }}
      >
        {captions && (
          <track
            kind="captions"
            src={captions}
            srcLang={language === "pt" ? "pt-BR" : language}
          />
        )}
      </video>
      {(!started || failed) && (
        <button
          ref={cover}
          className="watch"
          onClick={toggle}
          aria-label={(failed ? c.retry : c.watch) + " · " + name}
        >
          <Cover index={index} failed={failed} />
        </button>
      )}
      {failed && <span role="alert">{c.failed}</span>}
    </div>
  );
}
