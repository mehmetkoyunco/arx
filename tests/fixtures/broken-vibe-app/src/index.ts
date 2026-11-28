// Synthetic test fixture with intentional defects (non-live dummy values).
export const api_key = "arxSyntheticFixtureKey9xK4mP2vQ7nR8wL5zB3tY6cD";
export const brokenTotal: number = "this-should-fail-tsc";

export function swallowErrors(payload: any): void {
  try {
    void payload;
  } catch {}
}
