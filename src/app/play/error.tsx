"use client";

import { useEffect } from "react";
import { ErrorScreen } from "@/game/ui/ErrorScreen";

export default function PlayError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="fixed inset-0 bg-neutral-950">
      <ErrorScreen
        message={error instanceof Error ? error.message : null}
        onRetry={retry}
      />
    </main>
  );
}
