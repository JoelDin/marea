import 'react';

declare module 'react' {
  // Custom properties in `style`: `{ '--sheet-head': '56px' }`.
  interface CSSProperties {
    [name: `--${string}`]: string | number | undefined;
  }
}
