import Image from "next/image";

// The building photo is cut from the user's mock (public/executive-hero.jpg,
// 2× its 643×103 mock size). Its left edge fades into the banner's own wash.
const FADE = "linear-gradient(to right, transparent 0%, #000 22%)";

export function WelcomeHero({ name }: { name: string }) {
  return (
    <section className="relative h-[105px] overflow-hidden rounded-xl border border-slate-200/80 bg-[linear-gradient(90deg,#fcfdff_0%,#fbfcfe_24%,#edf2f8_40%,#e5eaf0_48%)] shadow-[0_1px_2px_rgba(16,24,40,0.04)] dark:border-slate-800 dark:bg-[linear-gradient(90deg,#0f172a_0%,#0f172a_30%,#13233d_48%)]">
      {/* The photo never runs under the subtitle (which ends ~520px in): it
          narrows from the left as the banner does. */}
      <div className="absolute inset-y-0 right-0 hidden w-[min(643px,calc(100%-540px))] md:block" style={{ maskImage: FADE, WebkitMaskImage: FADE }}>
        <Image src="/executive-hero.jpg" alt="" fill priority sizes="643px" className="object-cover object-right dark:opacity-80" />
      </div>
      <div className="relative px-[16px] pt-[17px]">
        <h1 className="truncate text-[28px] font-bold leading-[36px] tracking-[-0.015em] text-[#0b1838] dark:text-white">Welcome back, {name}</h1>
        <p className="mt-[6px] line-clamp-2 text-[14px] leading-5 text-slate-500 dark:text-slate-400">
          Platform governance status across all legal entities, jurisdictions, and domains.
        </p>
      </div>
    </section>
  );
}
