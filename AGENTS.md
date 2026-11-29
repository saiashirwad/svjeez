# svjeez

## Code style

- Write each call where it's used. A named helper earns its place with real logic shared by several callers, or a name
  that says what the expression can't. A function that only forwards to one call, fixes its arguments or wraps a
  constructor is a hop for the reader: inline it.

  ```ts
  // Inline this at its call sites:
  const refused = (message: string) => Result.fail(new EditRefused({ message }));
  ```
