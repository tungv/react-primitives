// Runs with no browser globals (see the root `test` script), which is what proves this renders on a server.
import { expect, test } from "bun:test";
import { checkServer } from "@ui-sdk/core/testing";
import { renderToStaticMarkup } from "react-dom/server";
import * as parts from "./index.js";

const {
  GridList,
  GridListAction,
  GridListBody,
  GridListCell,
  GridListCheck,
  GridListColumnHeader,
  GridListContent,
  GridListHeader,
  GridListHeaderRow,
  GridListRow,
  GridListRowHeader,
  GridListSelectAll,
  GridListSort,
  GridListTitle,
} = parts;

const html = renderToStaticMarkup(
  <GridList
    mode="multiple"
    name="people"
    required
    defaultValue={["bo", "p1"]}
    defaultSort={{ column: "name", direction: "descending" }}
  >
    <GridListTitle>People</GridListTitle>
    <GridListContent className="grid-cols-3">
      <GridListHeader>
        <GridListHeaderRow>
          <GridListColumnHeader>
            <GridListSelectAll />
          </GridListColumnHeader>
          <GridListColumnHeader value="name">
            <GridListSort>Name</GridListSort>
          </GridListColumnHeader>
        </GridListHeaderRow>
      </GridListHeader>
      <GridListBody>
        {["ada", "bo", "pile"].map((id) => (
          <GridListRow key={id} value={id} members={id === "pile" ? ["p1", "p2"] : undefined} disabled={id === "ada"}>
            <GridListCell>
              <GridListCheck />
            </GridListCell>
            <GridListRowHeader>{id}</GridListRowHeader>
            <GridListCell>
              <GridListAction render={<a href={`/${id}`} />}>Open</GridListAction>
            </GridListCell>
          </GridListRow>
        ))}
      </GridListBody>
    </GridListContent>
  </GridList>,
);

const tags = (slot: string) => html.match(new RegExp(`<[^>]*data-slot="grid-list-${slot}"[^>]*>`, "g")) ?? [];

test("the grid renders its names, roles and state", () => {
  expect(html).toContain('role="grid"');
  const [title] = tags("title");
  expect(tags("content")[0]).toContain(`aria-labelledby="${title?.match(/id="([^"]+)"/)?.[1]}"`);
  expect(tags("content")[0]).toContain('aria-multiselectable="true"');
  expect(tags("row").map((tag) => tag.match(/aria-selected="(\w+)"/)?.[1])).toEqual(["false", "true", "false"]);
  expect(tags("check").map((tag) => tag.match(/aria-checked="(\w+)"/)?.[1])).toEqual(["false", "true", "mixed"]);
  expect(tags("select-all")[0]).toContain('aria-checked="mixed"');
  expect(tags("column-header")[1]).toContain('aria-sort="descending"');
  expect(tags("row")[0]).toContain('aria-disabled="true"');
});

test("no control in a row is a tab stop before it hydrates", () => {
  for (const tag of ["action", "check", "select-all", "sort"].flatMap(tags)) expect(tag).toContain('tabindex="-1"');
  expect(html).not.toContain('tabindex="0"');
});

test("the default selection is in the form from the first paint", () => {
  expect(tags("field").map((tag) => tag.match(/value="(\w+)"/)?.[1])).toEqual(["bo", "p1"]);
  expect(tags("validity")[0]).toContain('value="selected"');
});

test("the primitive reads nothing a server and a browser could disagree on", () => {
  const markup = `<root><title>People</title><content><header-row><column-header value="name"><sort>Name</sort></column-header></header-row><row value="ada"><check></check><row-header>Ada</row-header><action id="edit">Edit</action></row></content></root>`;
  expect(checkServer(parts.gridList, { mode: "multiple", defaultValue: ["ada"] }, markup)).toContain('aria-selected="true"');
});
