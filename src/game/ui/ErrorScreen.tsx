export function ErrorScreen({
  title = "Something went wrong",
  message,
  onRetry,
}: {
  title?: string;
  message?: string | null;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-neutral-950 px-4 text-center text-neutral-100"
    >
      <h2 className="font-mono text-xl font-bold tracking-widest text-red-400">
        {title}
      </h2>
      {message && (
        <p className="max-w-md font-mono text-sm text-neutral-400">{message}</p>
      )}
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded border border-neutral-600 px-4 py-2 font-mono text-sm uppercase tracking-widest hover:bg-neutral-800"
        >
          Retry
        </button>
      )}
    </div>
  );
}
