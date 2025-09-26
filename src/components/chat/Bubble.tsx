import React from "react";

export function Bubble({
  side,
  children
}: {
  side: "left" | "right";
  children: React.ReactNode;
}) {
  const isRight = side === "right";
  return (
    <div
      className={`flex ${isRight ? "justify-end" : "justify-start"} w-full mb-2`}
    >
      <div
        className={
          "max-w-[80%] rounded-2xl px-3.5 py-2.5 text-[15px] leading-6 " +
          (isRight
            ? "bg-[linear-gradient(135deg,rgba(52,211,153,0.6),rgba(16,185,129,0.45))] text-white shadow-lg shadow-emerald-500/10"
            : "bg-[linear-gradient(135deg,rgba(255,255,255,0.9),rgba(255,255,255,0.7))] dark:bg-[linear-gradient(135deg,rgba(255,255,255,0.35),rgba(255,255,255,0.18))] text-neutral-800 dark:text-white/90 border border-neutral-200 dark:border-white/15") +
          " backdrop-blur-xl"
        }
        style={{
          boxShadow: isRight
            ? "0 6px 18px rgba(16,185,129,0.25)"
            : "0 6px 18px rgba(0,0,0,0.1)"
        }}
      >
        {children}
      </div>
    </div>
  );
}

export function Timestamp({ children }: { children: React.ReactNode }) {
  return <div className="text-[11px] text-neutral-500 dark:text-white/50 mt-1 ml-2">{children}</div>;
}
