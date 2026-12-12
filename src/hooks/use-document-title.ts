import { useEffect } from "react";

/**
 * The site name every route title ends with. Kept here rather than imported
 * from src/seo/site.ts, which is SSR-only by design and must not be pulled
 * into the client bundle.
 */
export const SITE_NAME = "Micah's Chart System";

/**
 * Keep <title> in step with the route after client-side navigation.
 *
 * The prerenderer writes the right <title> into each route's HTML, but a
 * router link swaps the page without a load, so the tab, the history menu
 * and a screen reader's page announcement all kept the first page's title.
 * Strings here match the prerendered ones in src/seo/site.ts.
 */
export function useDocumentTitle(title: string | undefined) {
  useEffect(() => {
    if (title) document.title = title;
  }, [title]);
}
