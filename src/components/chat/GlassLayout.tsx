import React from "react";

type Props = {
  header?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
};

export default function GlassLayout({ header, footer, children }: Props) {
  return (
    <div className="min-h-svh w-full bg-[radial-gradient(1200px_800px_at_50%_0%,rgba(244,129,32,0.08),transparent_60%)] dark:bg-[radial-gradient(1200px_800px_at_50%_0%,rgba(244,129,32,0.18),transparent_60%)] text-foreground flex items-center justify-center p-4">
      <div className="relative w-full max-w-[820px] h-[calc(100svh-2rem)] rounded-3xl border border-neutral-200 dark:border-white/10 shadow-2xl overflow-hidden">
        {/* glass frame */}
        <div className="absolute inset-0 bg-white/80 dark:bg-white/5 backdrop-blur-2xl" />

        {/* content */}
        <div className="relative z-10 h-full flex flex-col">
          {/* header */}
          {header && (
            <div className="flex items-center gap-3 p-3 sm:p-4 border-b border-neutral-200 dark:border-white/10 bg-white/60 dark:bg-white/5 backdrop-blur-xl">
              {header}
            </div>
          )}

          {/* body */}
          <div className="flex-1 overflow-y-auto p-3 sm:p-4">{children}</div>

          {/* footer */}
          {footer && (
            <div className="p-3 sm:p-4 border-t border-neutral-200 dark:border-white/10 bg-white/60 dark:bg-white/5 backdrop-blur-xl">
              {footer}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
