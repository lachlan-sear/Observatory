/** 'Orca.AI' -> 'orca-ai'. The same rule the engine uses for data/memos/<slug>.json. */
export function slug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
