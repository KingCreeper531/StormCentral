"use client";

import { Component, type ReactNode } from "react";

/**
 * Contains a crash to one panel: the rest of the page keeps working and the
 * broken panel renders nothing, or `fallback` with a way to try again (the
 * error is still logged). Resets when `resetKey` changes, e.g. a new location.
 */
export class PanelBoundary extends Component<{ children: ReactNode; name: string; resetKey?: string; fallback?: (retry: () => void) => ReactNode }, { failed: boolean; key?: string }> {
  state: { failed: boolean; key?: string } = { failed: false, key: this.props.resetKey };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  static getDerivedStateFromProps(props: { resetKey?: string }, state: { failed: boolean; key?: string }) {
    return props.resetKey !== state.key ? { failed: false, key: props.resetKey } : null;
  }

  componentDidCatch(error: unknown) {
    console.error(`[panel] ${this.props.name} failed:`, error);
  }

  retry = () => this.setState({ failed: false });

  render() {
    return this.state.failed ? (this.props.fallback?.(this.retry) ?? null) : this.props.children;
  }
}
