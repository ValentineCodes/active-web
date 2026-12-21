export function GistGroupEmptyChat() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 text-center">
      <div className="flex h-28 w-28 items-center justify-center rounded-full bg-info-soft shadow-raised">
        <span className="text-6xl leading-none" aria-hidden>
          🥶
        </span>
      </div>
      <div className="flex max-w-xs flex-col gap-1">
        <p className="text-xl font-semibold text-ink">It&apos;s cold in here</p>
        <p className="text-base text-muted">
          Be the first to say <span className="font-semibold text-ink">Hi</span>
        </p>
      </div>
    </div>
  );
}
