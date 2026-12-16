# Healing Ark component library

Every new-view screen is built from these components, or from shadcn parts they wrap. Screens live
in `src/ui-new/screens/**` and may not use raw HTML tags or inline styles: lint fails the build if
they do. When a screen needs something the library lacks, add or extend a component here.

## Layers

| Folder | What it holds |
| --- | --- |
| `tokens.ts` | Tone, spacing and colour maps over the new-view CSS variables |
| `layout/` | Page, PageHeader, Section, Stack, Inline, Grid, Toolbar, AuthLayout, Divider |
| `typography/` | Heading, Text, Numeral |
| `surfaces/` | Surface (solid, glass, sheet, inset, outline), Card |
| `actions/` | Button, IconButton, TextLink |
| `data/` | ResponsiveTable, StatCard, StatusPill, Tag, ListRow, KeyValueList, EmptyState, PersonAvatar, Pagination, LoadMoreTrigger |
| `forms/` | Form, Field, TextField, TextAreaField, SelectField, SearchField, SwitchRow, CheckboxRow, SegmentedControl, CopyField |
| `feedback/` | Banner |
| `overlays/` | ResponsiveSheet (dialog on desktop, bottom sheet on phones), ActionMenu, ConfirmDialog |
| `navigation/` | AppFrame, SideNav, TopBar, MobileHeader, Breadcrumbs, TabBar, ThemeToggle |
| `brand/` | BrandLogo, GoogleIcon |

## Rules

- Import from `@/ui-new/ds`, never from a file inside it.
- One component per job: a list of records is a `ResponsiveTable`, any overlay is a `ResponsiveSheet`
  or `ConfirmDialog`, every status is a `StatusPill`. Phones and desktop come from the same component.
- Colours come from tones (`neutral`, `brand`, `success`, `warning`, `danger`, `info`), never hex values.
- Every control has a visible or spoken label; components wire ids, `aria-*` and error messages.
- Screens keep logic in hooks next to them (`usePatientFilters`, `usePatientCaseActions`) and render
  only components, so the same rules apply wherever a record appears.

## Moving a classic page

1. Build the screen in `screens/<area>/` with its hooks and a test.
2. Add a `pages/<Name>Route.tsx` that wraps the classic page with `versioned(...)`, and point the
   route at it. The classic page stays as the fallback while the new view is switched off.
