import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { Button } from "@/components/ui/button";

export function CtaSection() {
  return (
    <section className="px-4 pb-24 sm:px-6">
      <div className="mx-auto flex max-w-4xl flex-col items-center gap-5 rounded-3xl border border-b-[3px] border-border bg-accent/60 px-6 py-14 text-center">
        <Image src="/workly-bot-face.png" alt="" width={96} height={96} className="size-20 object-contain motion-safe:animate-[bob_3s_ease-in-out_infinite]" />
        <h2 className="text-balance font-display text-[32px] font-extrabold leading-tight tracking-[-0.015em] text-foreground sm:text-[40px]">
          Got a job open in another tab?
        </h2>
        <p className="max-w-md text-balance text-muted-foreground">
          Find out in 30 seconds whether it&apos;s worth your evening. Free, no signup.
        </p>
        <div className="flex w-full flex-col items-center gap-3 sm:w-auto sm:flex-row">
          <Button asChild variant="chunky" size="xl" className="w-full sm:w-auto">
            <Link href="#check">
              Check it now
              <ArrowRight />
            </Link>
          </Button>
          <Button asChild size="xl" variant="chunkyOutline" className="w-full sm:w-auto">
            <Link href="/pricing">See Pro plans</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
