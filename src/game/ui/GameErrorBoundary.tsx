"use client";

import { Component, type ReactNode } from "react";
import { ErrorScreen } from "./ErrorScreen";

interface Props {
  children: ReactNode;
  onReset?: () => void;
}

interface State {
  error: unknown;
}

/**
 * Catches errors thrown inside the Canvas tree (R3F re-throws them into the
 * parent React tree), and remounts the game on retry.
 */
export class GameErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: unknown): State {
    return { error };
  }

  componentDidCatch(error: unknown) {
    console.error("[NEO CITY] render error:", error);
  }

  private handleRetry = () => {
    this.props.onReset?.();
    this.setState({ error: null });
  };

  render() {
    if (this.state.error) {
      const message =
        this.state.error instanceof Error ? this.state.error.message : null;
      return (
        <ErrorScreen
          title="The renderer crashed"
          message={message}
          onRetry={this.handleRetry}
        />
      );
    }
    return this.props.children;
  }
}
