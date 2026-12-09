import Image from "next/image";
import type { CSSProperties, ReactNode } from "react";

// The login page, after the user's 1536×1024 mock: the whole photo on the left at full
// height, never cropped, blurred or faded, and the login card on a clean navy panel that
// fills the rest.
//   login-stage-hero.jpg  880×1024  the photo with the copy, laptop and phone (mock x 0–880)
//
// --h is the photo's width: the window's height at the photo's own 880:1024 shape.
// --s is one mock pixel for the card and the ribbons: the largest that fits both the
// window's height (1024 mock px) and the navy panel's width (656 mock px, as drawn).
//   3:2 window       the page is the mock 1:1.
//   wider            the navy panel widens; the card keeps its size, centred on it.
//   taller to 4:3    the panel narrows and the card shrinks with it.
// Narrower than 4:3, or below lg, the card stands alone on navy (the login-split variant
// in app/globals.css). Viewport units are divided by --ui-zoom (app/globals.css) so the
// page still fills the window under the interface scale.
const HERO_SRC = "/login-stage-hero.jpg";

/** What the picture says, for readers who cannot see it. */
const HERO_COPY =
  "Zoiko Suite. All your business in one intelligent suite. Accounting. Finance. Operations. " +
  "Compliance. Smarter tools for a stronger tomorrow. Streamline operations, accurate accounting, " +
  "built-in compliance, global readiness.";

// Computed CSS goes in inline styles: Tailwind cannot see classes built from template strings.
const heroStyle: CSSProperties = { width: "var(--h)" };

// The navy sampled from the mock's slab: darker at the top and bottom, bluest in the middle.
const panelStyle: CSSProperties = {
  left: "var(--h)",
  backgroundImage: "linear-gradient(165deg, #062f57 0%, #03366a 45%, #0a2e56 80%, #0f2b47 100%)",
};

// The gold ribbons in the panel's corners, traced from the mock's slab (mock pixels).
const topRibbonStyle: CSSProperties = { width: "calc(180 * var(--s))", height: "calc(214 * var(--s))" };
const bottomRibbonStyle: CSSProperties = { width: "calc(286 * var(--s))", height: "calc(310 * var(--s))" };

/** One curved band across the panel's top-left corner. */
function TopRibbon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 180 214"
      className="absolute top-0 left-0"
      style={topRibbonStyle}
    >
      <defs>
        <linearGradient id="login-ribbon-top" x1="180" y1="0" x2="0" y2="214" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#e8b049" />
          <stop offset="0.5" stopColor="#c88d37" />
          <stop offset="1" stopColor="#ad7420" />
        </linearGradient>
      </defs>
      <path
        fill="url(#login-ribbon-top)"
        d={
          "M101 0H178L168 10L157 20L146 30L134 40L124 50L114 60L104 70L95 80L86 90L77 100L69 110L61 120" +
          "L54 130L47 140L40 150L33 160L25 170L19 180L13 190L7 200L2 210L0 212V125L3 120L9 110L16 100" +
          "L23 90L30 80L37 70L45 60L54 50L63 40L71 30L81 20L92 10Z"
        }
      />
    </svg>
  );
}

/** Three parallel bands running from the panel's right edge to its bottom edge. */
function BottomRibbons() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 286 310"
      className="absolute right-0 bottom-0"
      style={bottomRibbonStyle}
    >
      <defs>
        <linearGradient id="login-ribbon-bottom" x1="286" y1="0" x2="0" y2="310" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#e8b049" />
          <stop offset="0.55" stopColor="#c88d37" />
          <stop offset="1" stopColor="#ad7420" />
        </linearGradient>
      </defs>
      <g fill="url(#login-ribbon-bottom)">
        <path d="M286 10V86L81 310H11Z" />
        <path d="M286 136V216L199.8 310H126.5Z" />
        <path d="M286 246V270L249.3 310H227.3Z" />
      </g>
    </svg>
  );
}

type LoginSceneProps = {
  children: ReactNode;
};

export function LoginScene({ children }: LoginSceneProps) {
  return (
    <div
      className={
        "relative flex min-h-[calc(100dvh/var(--ui-zoom))] w-full items-center justify-center overflow-clip bg-[#0b2547] px-4 py-5 " +
        "[--h:calc(100dvh/var(--ui-zoom)*880/1024)] [--s:min(calc(100dvh/var(--ui-zoom)/1024),calc((100vw/var(--ui-zoom)-var(--h))/656))] " +
        "login-split:justify-end login-split:p-0"
      }
    >
      {/* Phones, tablets and windows narrower than 4:3: navy, without the photo. */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[linear-gradient(160deg,#0a2a52_0%,#103a6a_55%,#0c2747_100%)] login-split:hidden"
      />

      <div aria-hidden="true" className="absolute inset-0 hidden login-split:block">
        <div className="absolute inset-y-0 left-0" style={heroStyle}>
          <Image
            src={HERO_SRC}
            alt=""
            fill
            sizes="(min-aspect-ratio: 3/2) 57vw, 66vw"
            loading="eager"
            fetchPriority="high"
            className="object-cover"
          />
        </div>

        <div className="absolute inset-y-0 right-0 overflow-hidden" style={panelStyle}>
          <TopRibbon />
          <BottomRibbons />
        </div>
      </div>
      <p className="sr-only">{HERO_COPY}</p>

      {/* The card measures itself against this box (container units in LoginForm). Centred on
          the navy panel, 3.5 units right of centre as drawn; the 7-unit top margin puts it 37.5
          units from the top on a 3:2 window. */}
      <div
        className={
          "@container relative flex w-full max-w-[464px] flex-col " +
          "login-split:mt-[calc(7*var(--s))] login-split:mr-[calc((100%-var(--h)-607*var(--s))/2)] " +
          "login-split:min-h-[calc(956*var(--s))] login-split:w-[calc(600*var(--s))] login-split:max-w-none"
        }
      >
        {children}
      </div>
    </div>
  );
}
