// Re-declarations of the 0.3.3 types the addition files refer to, so each file reads on its own.
export type ActionSource = "ui" | "agent" | "http" | "mcp";
export interface AnyAction {
  readonly description: string;
  readonly confirm?: boolean | undefined;
}
