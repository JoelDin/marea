import { Component, type ReactNode } from 'react';

interface Props {
  readonly children: ReactNode;
  /** What to show in the place of the part that failed. `retry` draws it again from zero. */
  readonly fallback: (retry: () => void) => ReactNode;
}
/** A failure inside stays inside. */
export class Boundary extends Component<Props, { readonly failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError(): { readonly failed: boolean } {
    return { failed: true };
  }
  private readonly retry = (): void => this.setState({ failed: false });
  override render(): ReactNode {
    return this.state.failed ? this.props.fallback(this.retry) : this.props.children;
  }
}
