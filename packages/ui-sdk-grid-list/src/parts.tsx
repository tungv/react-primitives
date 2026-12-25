"use client";

import type { SlotName } from "@ui-sdk/core";
import { createParts, type PartComponent, type PartProps } from "@ui-sdk/react/primitive";
import type { JSX, ReactNode } from "react";
import { gridList, type GridListOptions } from "./grid-list.js";

const parts = createParts(gridList, {
  root: "div",
  title: "h2",
  description: "p",
  selection: "div",
  scroll: "div",
  content: "div",
  highlight: "div",
  header: "div",
  body: "div",
  footer: "div",
  "header-row": "div",
  "footer-row": "div",
  row: "div",
  "column-header": "div",
  "row-header": "div",
  cell: "div",
  action: "button",
  check: "button",
  "select-all": "button",
  sort: "button",
  fields: "div",
  field: "input",
  validity: "input",
});

export type GridListProps = GridListOptions &
  Omit<PartProps<"div", { selected: string[]; invalid: boolean }>, "children" | "defaultValue" | "id" | keyof GridListOptions> & {
    id?: string;
    children?: ReactNode;
  };

/** Owns the grid's state. Everything else goes inside it, and only `GridListContent` is the grid itself. */
export function GridList({ children, ...props }: GridListProps) {
  return (
    <parts.Root {...props}>
      {children}
      <parts.Fields>
        {({ selected }) => (
          <>
            {selected.map((value) => (
              <parts.Field key={value} value={value} />
            ))}
            <parts.Validity onChange={ignore} />
          </>
        )}
      </parts.Fields>
    </parts.Root>
  );
}

/** React asks a text input with a value for a change handler; nobody can type in this one. */
const ignore = () => {};

/** Named, so declarations refer to the primitive rather than spell it out for every part. */
type Part<Slot extends SlotName<typeof gridList>, Tag extends keyof JSX.IntrinsicElements> = PartComponent<
  typeof gridList,
  Slot,
  Tag
>;

/** The grid's visible name. Put it beside `GridListContent`, not in it. */
export const GridListTitle: Part<"title", "h2"> = parts.Title;
/** Read out after the grid's name. Put it beside `GridListContent`, not in it. */
export const GridListDescription: Part<"description", "p"> = parts.Description;
/** Shows what's selected: its children can be a function of `{ selected, focused, invalid }`. */
export const GridListSelection: Part<"selection", "div"> = parts.Selection;
/** Scrolls a grid that's wider than its container. */
export const GridListScroll: Part<"scroll", "div"> = parts.Scroll;
/** The grid itself. Its class sets the columns every row lines up with. */
export const GridListContent: Part<"content", "div"> = parts.Content;
/** One fill that glides to the row under the pointer, or the one the keyboard is on. */
export const GridListHighlight: Part<"highlight", "div"> = parts.Highlight;
export const GridListHeader: Part<"header", "div"> = parts.Header;
export const GridListBody: Part<"body", "div"> = parts.Body;
export const GridListFooter: Part<"footer", "div"> = parts.Footer;
export const GridListHeaderRow: Part<"header-row", "div"> = parts.HeaderRow;
export const GridListFooterRow: Part<"footer-row", "div"> = parts.FooterRow;
export const GridListRow: Part<"row", "div"> = parts.Row;
/** Give it a `value` to sort by it. */
export const GridListColumnHeader: Part<"column-header", "div"> = parts.ColumnHeader;
/** The cell that names its row, and the row's checkbox. */
export const GridListRowHeader: Part<"row-header", "div"> = parts.RowHeader;
export const GridListCell: Part<"cell", "div"> = parts.Cell;
/** A control in a row: a button, or anything else with `render`, like a link, a field or a menu's trigger. */
export const GridListAction: Part<"action", "button"> = (props) => (
  // Only for our own button: a field given to `render` has a type of its own.
  <parts.Action {...(props.render ? {} : { type: "button" })} {...props} />
);
/** The row's checkbox. Shift and a press selects the range from the last one. */
export const GridListCheck: Part<"check", "button"> = parts.Check;
/** Selects every row, or clears them. Shows only in `mode="multiple"`. */
export const GridListSelectAll: Part<"select-all", "button"> = parts.SelectAll;
/** Sorts by the column header around it. */
export const GridListSort: Part<"sort", "button"> = parts.Sort;
