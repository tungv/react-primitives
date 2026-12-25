// Runs in the shared happy-dom (scripts/happy-dom.ts); see the root `test` script.
//
// Streamed rows sit in Suspense boundaries that hydrate after the grid, in any order. React reports an
// attribute that differs from the server's there, and never corrects it.
import { afterEach, beforeAll, beforeEach, expect, spyOn, test } from "bun:test";
import { type ReactNode, Suspense, use } from "react";
import type { GridListController } from "./index.js";

type Parts = typeof import("./index.js");

let act: (typeof import("@testing-library/react"))["act"];
let render: (typeof import("react-dom/server"))["renderToString"];
let hydrate: (typeof import("react-dom/client"))["hydrateRoot"];
let parts: Parts;
let grid: GridListController;

beforeAll(async () => {
  act = (await import("@testing-library/react")).act;
  render = (await import("react-dom/server")).renderToString;
  hydrate = (await import("react-dom/client")).hydrateRoot;
  parts = await import("./index.js");
});

const IDS = ["ada", "bo", "cy", "di"];
let onServer = true;
let gates: Record<string, { open: () => void; opened: Promise<void> }>;

const gate = () => {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => (open = resolve));
  return { open, opened };
};

/** Renders on the server, and in the browser holds its boundary back until the test opens it. */
function Late({ id, children }: { id: string; children: ReactNode }) {
  if (!onServer) use(gates[id]!.opened);
  return children;
}

function App() {
  const p = parts;
  return (
    <p.GridList mode="multiple" name="people" defaultValue={["bo"]} controller={grid}>
      <p.GridListDescription>Everyone</p.GridListDescription>
      <Suspense fallback={null}>
        <Late id="grid">
          <p.GridListContent aria-label="People">
            <Suspense fallback={null}>
              <Late id="header">
                <p.GridListHeaderRow>
                  <p.GridListColumnHeader value="name">
                    <p.GridListSelectAll />
                    <p.GridListSort>Name</p.GridListSort>
                  </p.GridListColumnHeader>
                </p.GridListHeaderRow>
              </Late>
            </Suspense>
            {IDS.map((id) => (
              <Suspense key={id} fallback={null}>
                <Late id={id}>
                  <p.GridListRow value={id}>
                    <p.GridListCheck />
                    <p.GridListRowHeader>{id}</p.GridListRowHeader>
                    <p.GridListAction>Edit</p.GridListAction>
                  </p.GridListRow>
                </Late>
              </Suspense>
            ))}
          </p.GridListContent>
        </Late>
      </Suspense>
    </p.GridList>
  );
}

let page: HTMLElement;
let root: ReturnType<typeof hydrate>;
let errors: ReturnType<typeof spyOn>;
let recovered: unknown[];

beforeEach(async () => {
  grid = parts.createGridListController();
  gates = Object.fromEntries(["grid", "header", ...IDS].map((id) => [id, gate()]));
  recovered = [];
  page = document.body.appendChild(document.createElement("div"));
  onServer = true;
  page.innerHTML = render(<App />);
  onServer = false;
  errors = spyOn(console, "error").mockImplementation(() => {});
  await act(async () => {
    root = hydrate(page, <App />, { onRecoverableError: (error) => recovered.push(error) });
  });
});

afterEach(() => {
  act(() => root.unmount());
  page.remove();
  errors.mockRestore();
});

const open = (...ids: string[]) =>
  act(async () => {
    for (const id of ids) gates[id]!.open();
    await new Promise((resolve) => setTimeout(resolve, 5));
  });

const rows = () => [...page.querySelectorAll<HTMLElement>("[data-slot=grid-list-row]")];
const stops = () =>
  [...page.querySelectorAll("[tabindex='0']")].map((element) => `${element.getAttribute("data-slot")} ${element.textContent}`);
const selected = () => rows().filter((row) => row.getAttribute("aria-selected") === "true").map((row) => row.querySelector("[role=rowheader]")?.textContent);
const checked = () => rows().filter((row) => row.querySelector("[role=checkbox]")?.getAttribute("aria-checked") === "true").map((row) => row.querySelector("[role=rowheader]")?.textContent);
const silent = () => {
  expect(errors.mock.calls.map((call: unknown[]) => String(call[0]).slice(0, 200))).toEqual([]);
  expect(recovered).toEqual([]);
};

test("rows that hydrate out of order keep one tab stop, on the row focus went to", async () => {
  expect(stops()).toEqual([]);
  await open("grid", "cy");
  expect(stops()).toEqual(["grid-list-row cyEdit"]);
  act(() => rows()[2]!.focus());
  await open("di", "ada");
  await open("bo", "header");
  expect(stops()).toEqual(["grid-list-row cyEdit"]);
  silent();
});

test("until focus goes somewhere, the first row takes the stop as it hydrates", async () => {
  await open("grid", "cy");
  await open("ada", "bo", "di", "header");
  expect(stops()).toEqual(["grid-list-row adaEdit"]);
  silent();
});

test("a selection that changes before a row hydrates is right once it has, and after", async () => {
  expect(selected()).toEqual(["bo"]);
  expect(checked()).toEqual(["bo"]);
  act(() => void grid.setValue(["ada", "di"]));
  await open("grid", "di", "header");
  expect(page.querySelector("[data-slot=grid-list-select-all]")?.getAttribute("aria-checked")).toBe("true");
  await open("ada", "bo", "cy");
  expect(selected()).toEqual(["ada", "di"]);
  expect(checked()).toEqual(["ada", "di"]);
  expect(page.querySelector("[data-slot=grid-list-select-all]")?.getAttribute("aria-checked")).toBe("mixed");
  act(() => void grid.setValue(["bo"]));
  expect(selected()).toEqual(["bo"]);
  expect(checked()).toEqual(["bo"]);
  silent();
});

test("a header that hydrates last shows what the rows before it already are", async () => {
  await open("grid", ...IDS);
  act(() => grid.toggleAll());
  await open("header");
  expect(page.querySelector("[data-slot=grid-list-select-all]")?.getAttribute("aria-checked")).toBe("true");
  expect(page.querySelector("[role=grid]")?.getAttribute("aria-describedby")).toBe(page.querySelector("p")!.id);
  silent();
});

test("a default selection submits before its rows have hydrated", () => {
  const input = page.querySelector<HTMLInputElement>("input[name=people]");
  expect(input?.value).toBe("bo");
  silent();
});
