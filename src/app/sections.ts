import { CART } from './shared/icon';

export interface SectionPage {
  path: string;
  label: string;
}

/** A tab in the main navigation: one page, or several with tabs of their own (section-tabs.ts). */
export interface Section extends SectionPage {
  /** One word that fits under its icon in the phone's tab bar, when the label doesn't. */
  short?: string;
  /** Line icon for the phone's tab bar (24 × 24, drawn as strokes). */
  icon: readonly string[];
  adultsOnly?: boolean;
  /** Its pages, when it has more than one. `path` is the one it opens on. */
  pages?: readonly SectionPage[];
}

export const SECTIONS: readonly Section[] = [
  {
    path: '/planner',
    label: 'Meals',
    // A fork and a knife
    icon: [
      'M4.5 3v5a3 3 0 0 0 6 0V3',
      'M7.5 3v18',
      'M17.5 14.5V3c-2.3 1-3.5 4-3.5 7.5 0 2.5 1.2 4 3.5 4z',
      'M17.5 14.5V21',
    ],
    pages: [
      { path: '/planner', label: 'Planner' },
      { path: '/recipes', label: 'Recipes' },
    ],
  },
  {
    path: '/shopping-list',
    label: 'Shopping list',
    short: 'Shopping',
    icon: [CART],
  },
  {
    path: '/todos',
    label: 'Tasks',
    icon: ['M4 5.5l1.5 1.5 3-3M4 12.5l1.5 1.5 3-3M4 19.5l1.5 1.5 3-3', 'M12 6h8M12 13h8M12 20h8'],
  },
  {
    path: '/days-out',
    label: 'Days out',
    // A map pin
    icon: [
      'M12 21c-4.3-4.6-6.5-8.1-6.5-11.5a6.5 6.5 0 0 1 13 0c0 3.4-2.2 6.9-6.5 11.5z',
      'M9.7 9.5a2.3 2.3 0 1 0 4.6 0a2.3 2.3 0 1 0-4.6 0',
    ],
  },
  {
    path: '/bills',
    label: 'Bills',
    adultsOnly: true,
    // A receipt with a torn bottom edge
    icon: ['M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5-2 1.5z', 'M9 8h6M9 12h6M9 16h3'],
  },
];

/** Whether a path is a page or something further in: /recipes/42 is within /recipes. */
export const isWithin = (path: string, page: string) =>
  path === page || path.startsWith(`${page}/`);

/** The section a path is in, if any: Meals for /recipes/42. */
export const sectionAt = (sections: readonly Section[], path: string) =>
  sections.find((section) =>
    (section.pages ?? [section]).some((page) => isWithin(path, page.path)),
  );

/** The pages to show as tabs along the top at a path: only on one of them, not further in. */
export const sectionPagesAt = (sections: readonly Section[], path: string) => {
  const pages = sectionAt(sections, path)?.pages;
  return pages?.some((page) => page.path === path) ? pages : undefined;
};
