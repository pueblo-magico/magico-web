import snapshot from './layout-references.json' with { type: 'json' };
import { normalizeLayout, type PageLayout } from './page-layout.ts';

type Appearance = { tag?: string; classes?: string; style?: string; anchor?: string; svg?: string; open?: boolean };
type Recipe = { key: string; kind: 'event' | 'proposal'; title: string; path: string;
  theme: PageLayout['theme']; shell: { outer: string; main: string }; layout: unknown; assets: string[] };
export const layoutAppearances: readonly Appearance[] = snapshot.appearances;
export const layoutRecipes: readonly Recipe[] = snapshot.recipes.map(({ recipe, layout }) => ({ ...recipe, layout })) as Recipe[];

export function referenceLayout(key: unknown) {
  const recipe = layoutRecipes.find(item => item.key === key);
  return recipe ? normalizeLayout(recipe.layout, layoutAppearances.length) : undefined;
}
