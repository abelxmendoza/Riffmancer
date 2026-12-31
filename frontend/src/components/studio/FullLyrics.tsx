/** A static lyric sheet that stays readable regardless of playback or timing. */
export function FullLyrics({ text }: { text: string }) {
  return (
    <section aria-label="Full lyrics" className="space-y-3 py-3 text-left">
      <h2 className="text-xl font-black text-foreground">Full Lyrics</h2>
      {text.trim() ? (
        <div className="whitespace-pre-wrap break-words text-lg leading-8 text-foreground sm:text-xl sm:leading-9">{text}</div>
      ) : (
        <p className="text-sm text-foreground/70">No lyrics have been added to this song yet.</p>
      )}
    </section>
  )
}
