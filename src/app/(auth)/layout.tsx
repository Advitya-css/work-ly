import type { ReactNode } from "react";

// Always rendered per request: proxy.ts gives these pages the nonce-based
// script policy, which a cached page could not satisfy.
export const dynamic = "force-dynamic";
import Image from "next/image";
import Link from "next/link";

import { Logo } from "@/components/shared/logo";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="px-6 py-5">
        <Link href="/">
          <Logo />
        </Link>
      </header>
      <main className="flex flex-1 flex-col items-center justify-center px-4 pb-16">
        {/* The robot greets every way in: sign-up, sign-in, resets. */}
        <Image
          src="/workly-bot-face.png"
          alt=""
          width={128}
          height={128}
          priority
          className="relative z-10 -mb-5 size-20 object-contain drop-shadow-sm motion-safe:animate-[bob_3s_ease-in-out_infinite]"
        />
        <div
          className={[
            "w-full max-w-[26rem] rounded-3xl border border-b-[3px] border-border bg-card px-6 pb-7 pt-9 sm:px-8",
            // One look for every page in here: the headings in the display
            // face, roomier fields. Buttons are set on the forms themselves.
            "[&_h1]:font-display [&_h1]:text-[27px] [&_h1]:font-extrabold [&_h1]:leading-tight [&_h1]:tracking-[-0.01em]",
            "[&_h2]:font-display [&_h2]:text-[24px] [&_h2]:font-extrabold",
            "[&_input:not([type=checkbox])]:h-11 [&_input:not([type=checkbox])]:rounded-xl",
          ].join(" ")}
        >
          {children}
        </div>
      </main>
    </div>
  );
}
