// The model and effort an AI card's run really uses, in one place: the runtime resolves a
// run with it, and the card editor names its "(default)" choices with it. Pure (no host
// calls), so the browser build and the canvas can import it.

export interface AgentDefaultsEntry {
  id: string;
  defaultModel: string;
  defaultEffort?: string | null;
  efforts?: readonly string[];
  models: ReadonlyArray<{ id: string; efforts?: readonly string[] }>;
}
export type FieldAgentDefaults = Record<string, { model?: string; effort?: string }> | undefined;
export interface AgentSpecChoice {
  model?: string;
  effort?: string;
}

/** The card's model, else the Field's default for this harness, else the harness's. */
export function resolveRunModel(entry: AgentDefaultsEntry, fieldDefaults?: FieldAgentDefaults, spec?: AgentSpecChoice): string {
  return spec?.model ?? fieldDefaults?.[entry.id]?.model ?? entry.defaultModel;
}

/** The efforts a model accepts: its own list, else the harness's. */
export function allowedEffortsFor(entry: AgentDefaultsEntry, model: string): readonly string[] {
  return entry.models.find((m) => m.id === model)?.efforts ?? entry.efforts ?? [];
}

/**
 * The card's effort, else the Field's default, else the harness's default when the model
 * accepts it, else the model's first effort; null when the model takes no effort.
 */
export function resolveRunEffort(entry: AgentDefaultsEntry, fieldDefaults?: FieldAgentDefaults, spec?: AgentSpecChoice): string | null {
  if (spec?.effort !== undefined) return spec.effort;
  const fieldEffort = fieldDefaults?.[entry.id]?.effort;
  if (fieldEffort !== undefined) return fieldEffort;
  const allowed = allowedEffortsFor(entry, resolveRunModel(entry, fieldDefaults, spec));
  if (allowed.length === 0) return null;
  return entry.defaultEffort && allowed.includes(entry.defaultEffort) ? entry.defaultEffort : allowed[0] ?? null;
}

export function resolveRunDefaults(
  entry: AgentDefaultsEntry,
  fieldDefaults?: FieldAgentDefaults,
  spec?: AgentSpecChoice,
): { model: string; effort: string | null } {
  return { model: resolveRunModel(entry, fieldDefaults, spec), effort: resolveRunEffort(entry, fieldDefaults, spec) };
}
