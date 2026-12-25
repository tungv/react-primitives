# @tungv/ui-sdk-grid-list

Rows a person moves through and acts on, with aligned columns, built on [UI SDK](https://ui-sdk.dev). The grid
is one tab stop. Arrow keys move between rows and between a row's controls. Rows can be selected one by one, in
ranges or all at once, and a named grid submits with its form. It stays correct when rows stream in through
Suspense and hydrate in any order.

It's one UI SDK primitive and a thin React layer: parts take `render`, changes report a `reason` and can be
canceled, and agents can use it. React 19 and modern browsers. Part of
[tungv/react-primitives](https://github.com/tungv/react-primitives).

```sh
npm install @tungv/ui-sdk-grid-list @ui-sdk/core @ui-sdk/react
```

UI SDK is in beta. This package is tested with `0.1.0-beta.26`.

```css
/* The first goes above everything, the second after your reset or `@import "tailwindcss"`. */
@import "@ui-sdk/core/layer.css";
@import "@tungv/ui-sdk-grid-list/styles.css";
```

```tsx
import {
  GridList,
  GridListAction,
  GridListBody,
  GridListCell,
  GridListCheck,
  GridListContent,
  GridListHighlight,
  GridListRow,
  GridListRowHeader,
  GridListTitle,
} from "@tungv/ui-sdk-grid-list";

<GridList mode="multiple" name="fitting">
  <GridListTitle>Queue</GridListTitle>
  <GridListContent className="grid-cols-[auto_minmax(0,1fr)_auto] gap-x-3">
    <GridListHighlight />
    <GridListBody>
      {fittings.map((fitting) => (
        <GridListRow key={fitting.id} value={fitting.id}>
          <GridListCell>
            <GridListCheck />
          </GridListCell>
          <GridListRowHeader>
            <GridListAction render={<a href={`/fittings/${fitting.id}`} />}>{fitting.name}</GridListAction>
          </GridListRowHeader>
          <GridListCell>
            <GridListAction onClick={() => remove(fitting.id)}>Remove</GridListAction>
          </GridListCell>
        </GridListRow>
      ))}
    </GridListBody>
  </GridListContent>
</GridList>;
```

The parts are client components. A server component can render them and pass server-rendered rows as children.

## Composition

```text
GridList                     state, and the form fields
├── GridListTitle            names the grid
├── GridListDescription
├── GridListSelection        "3 selected", or a toolbar
└── GridListScroll           optional: scrolls a grid wider than its container
    └── GridListContent      the grid
        ├── GridListHighlight
        ├── GridListHeader
        │   └── GridListHeaderRow
        │       └── GridListColumnHeader
        │           ├── GridListSelectAll
        │           └── GridListSort
        ├── GridListBody
        │   └── GridListRow
        │       ├── GridListRowHeader
        │       └── GridListCell
        │           ├── GridListCheck
        │           └── GridListAction
        └── GridListFooter
            └── GridListFooterRow
```

- **Put every control in a row in a `GridListAction`**, a button by default. `render` makes it anything else: a
  link, an input, or another UI SDK part, like `<GridListAction render={<MenuTrigger />}>`. A control left out
  is a tab stop of its own, and the arrows don't reach it.
- **Give each row a `GridListRowHeader`.** It names the row's checkbox: "Select Ada". `label` on
  `GridListCheck` replaces "Select", for other languages, and `aria-label` replaces the whole name.
- **Name the grid** with `GridListTitle`, or `aria-label` or `aria-labelledby` on `GridListContent`.
- **Set columns and gaps on `GridListContent`.** Rows take them through subgrid, so cells line up. Keep text
  columns at `minmax(0, 1fr)` so a long name wraps.

## `GridList`

| Prop | | |
| --- | --- | --- |
| `mode` | `"none"` | How many rows can be selected: `"none"`, `"single"` or `"multiple"` |
| `value`, `defaultValue`, `onValueChange` | | The selected rows' values, a `string[]` in every mode |
| `sort`, `defaultSort`, `onSortChange` | | `{ column, direction }` or `null`. Ordering the rows is yours |
| `onAction` | | Runs when Enter is pressed on a row itself |
| `loop` | `false` | Up and Down wrap around at the ends |
| `name`, `form`, `required` | | Submit the selection with a form. See [Forms](#forms) |
| `controller` | | Drives the grid from outside. See [From outside](#from-outside) |

Change callbacks get `(value, details)`. `details.reason` is `"item-press"`, `"list-navigation"`,
`"select-all"`, `"escape-key"`, `"reset"` or `"imperative"`, `details.source` says who did it, and
`details.cancel()` refuses it.

## `GridListRow`

| Prop | |
| --- | --- |
| `value` | Identifies the row, unique in the grid |
| `disabled` | Skipped by the keyboard and by selection. Its controls can't be pressed |
| `readOnly` | Keeps the selection it has, and still takes focus |
| `hidden` | Hidden, and out of keyboard order |
| `members` | The values a pile stands for. See [Piles](#piles) |

## Keyboard

| Key | |
| --- | --- |
| `Tab` / `Shift+Tab` | Into the grid, to the row or control focused last, and out of it |
| `Up` / `Down` | Previous or next row, from the row or any of its controls |
| `Left` / `Right` | Between the row and its controls. They swap in right-to-left text |
| `Home` / `End` | First or last row |
| `PageUp` / `PageDown` | Ten rows |
| `Enter` | On a row, runs `onAction` |
| `Space` | Selects the focused row, or clears it |
| `Shift` + any of the moves above, or `Space` | Selects a range |
| `Ctrl/Cmd+A` | Selects every row, or clears them once they all are |
| `Escape` | Clears the selection. With nothing selected it's left alone, so it can close a dialog |

Text fields, selects and comboboxes keep their own keys. Escape in one goes back to its row. A row's own
`onKeyDown` runs first, and `preventDefault()` keeps the grid from handling that key.

When the focused row leaves the page, focus goes to the row that took its place, then the one before, then the
grid.

## Selection

Pressing `GridListCheck` selects its row, and Shift with a press selects the range from the last one. Pressing
elsewhere on a row does nothing, so give selectable rows a checkbox.

`GridListSelection` renders what's selected, beside the grid:

```tsx
<GridListSelection>
  {({ selected, focused, invalid }) => (selected.length ? <Toolbar ids={selected} /> : null)}
</GridListSelection>
```

A selected row that leaves the page, like one just deleted, stops counting and isn't submitted. The next change
drops it from `value`. If the row comes back first, it's still selected.

### Piles

A row can stand for several others, like a day's entries collapsed into one line. Give it their values as
`members`: selecting it, select all and ranges then cover each of them, and its own value is never selected.
It shows mixed while only some are.

```tsx
const [open, setOpen] = useState(false);

<GridListRow value="26-oct" members={entries.map((entry) => entry.id)}>…</GridListRow>
{open ? entries.map((entry) => <GridListRow key={entry.id} value={entry.id}>…</GridListRow>) : null}
```

Open and close it from a `GridListAction` with `aria-expanded`, and from `onAction` so Enter on the row does too.

## Forms

A grid with `name` submits each selected value under it, from the server's first HTML on. A form reset goes back
to `defaultValue`. A controlled grid without a `defaultValue` is left as it is.

With `required`, submitting nothing blocks the form and moves focus to the grid. The browser has no message to
show there, so show one yourself: `invalid` in `GridListSelection`, or `data-invalid` on `GridList`.

## Sorting

Give a `GridListColumnHeader` a `value` and put a `GridListSort` in it. The first press sorts ascending, the next
the other way. The header gets `aria-sort`; put the rows in order from `sort` or `onSortChange`.

## From outside

```tsx
const queue = createGridListController();

<GridList controller={queue}>…</GridList>;

queue.focus("new-id"); // now, or as soon as the row renders
```

It has `setValue`, `toggle`, `toggleAll`, `clear` and `focus`. An agent connected through UI SDK's `createAgent`
can call the same ones, except `focus`, and `sortBy`. It finds rows by their text.

`@tungv/ui-sdk-grid-list/primitive` exports `gridList`, the primitive with no React in it, for UI SDK's other
adapters. Only React is tested.

## Styling

`styles.css` holds the layout, focus ring, selected tint, checkboxes and highlight. Its rules sit in the
`components` cascade layer inside `:where()`, so a class or Tailwind utility on a part always wins.

Every part has a `data-slot`: `grid-list` on `GridList`, and `grid-list-<part>` on the rest, like
`grid-list-row`. Style state through ARIA: `aria-selected`, `aria-checked` (with `mixed`), `aria-sort`,
`aria-disabled`. Rows also have `data-disabled`, `data-readonly` and `data-highlighted`.

| Property | Default | |
| --- | --- | --- |
| `--gl-accent` | `currentColor` | selected tint (10%), highlight (7%), checked box |
| `--gl-ring` | `#1a56db` | a focused row's ring |
| `--gl-radius` | `0` | the highlight's corners |
| `--gl-highlight-speed` | `220ms` | travel time |
| `--gl-highlight-ease` | overshoots about 4% | travel curve |

`GridListHighlight` is one fill that glides to the row under the pointer or the keyboard. CSS anchor positioning
places it, so nothing is measured, and hovering renders nothing. Rows light up on their own without it, and in
browsers without anchor positioning. A row must not have an opaque background at rest, or it hides the highlight.

The grid clips, so the overshoot can't grow a scrollbar. UI SDK popups open in the top layer and aren't clipped.

## Streaming and hydration

Rows can each sit in a Suspense boundary and hydrate long after the grid, in any order. React reports an
attribute that differs from the server's HTML there, and never corrects it: a row whose tab stop or selection
moved before it hydrated would stay wrong.

So a part's `attrs` always render what the server rendered, from a copy of the first state, and UI SDK's `live`
attributes keep the element current. That also means moving focus, selecting and hovering re-render no row. When
you add an attribute that depends on state, put it in both, with a value rather than its mere presence:
`live` can't remove an attribute it never wrote.

Controls render with `tabindex="-1"` on the server, so Tab skips them before anything has hydrated. The grid
takes focus once its first row hydrates.

## Coming from `@tungv/react-grid-list`

Both are maintained. This one needs UI SDK; that one needs only React.

| `react-grid-list` | Here |
| --- | --- |
| `GridListContainer`, `gridClassName` | `GridList`, `className` on `GridListContent` |
| `selectionMode`, `initialValue`, `cycleRowFocus` | `mode`, `defaultValue`, `loop` |
| `value` a string in `"single"` | always a `string[]` |
| `rowId`, `selectionIds` | `value`, `members` |
| `asChild` | `render` |
| any control in a row | `GridListAction` around it |
| `GridListItemIndicatorRoot` and its three indicators | `GridListCheck`, with children as a function of `{ checked }` |
| the same in a header | `GridListSelectAll` |
| `sortable`, `sortDirection`, `onSort` | `GridListSort`, `sort`, `onSortChange` |
| `GridTabNavigation` | not needed |
| `usePileToggle`, `pileRowEnter` | your own state, and `onAction` |
| `<name>.focused`, `GridCurrentFocusFormField` | a hidden input from `focused` in `GridListSelection` |
| `rowData` and its hooks | your own data, by `value` |
| double-click on a row header selects | gone: nothing told people it was there |

## Licence

MIT
