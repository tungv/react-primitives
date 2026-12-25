// Runs in the shared happy-dom (scripts/happy-dom.ts); see the root `test` script.
import { afterEach, beforeAll, describe, expect, spyOn, test } from "bun:test";
import { useState } from "react";
import type { GridListOptions, GridListProps, GridListRowProps, GridListSortState } from "./index.js";

declare global {
  var __UI_SDK_STRICT__: boolean | undefined;
}

type Testing = typeof import("@testing-library/react");
type UserEvent = (typeof import("@testing-library/user-event"))["userEvent"];
type Parts = typeof import("./index.js");

let testing: Testing;
let userEvent: UserEvent;
let parts: Parts;

beforeAll(async () => {
  // Turns ui-sdk's development warnings, about roles, names and ARIA, into errors.
  globalThis.__UI_SDK_STRICT__ = true;
  testing = await import("@testing-library/react");
  userEvent = (await import("@testing-library/user-event")).userEvent;
  parts = await import("./index.js");
});

afterEach(() => testing.cleanup());

type Person = { id: string; name: string } & Omit<GridListRowProps, "value">;

const PEOPLE: Person[] = [
  { id: "ada", name: "Ada" },
  { id: "bo", name: "Bo" },
  { id: "cy", name: "Cy" },
  { id: "di", name: "Di" },
];

function Rows({ people }: { people: Person[] }) {
  const { GridListRow, GridListCell, GridListCheck, GridListRowHeader, GridListAction } = parts;
  return people.map(({ id, name, ...row }) => (
    <GridListRow key={id} value={id} {...row}>
      <GridListCell>
        <GridListCheck />
      </GridListCell>
      <GridListRowHeader>{name}</GridListRowHeader>
      <GridListCell>
        <GridListAction>Edit {name}</GridListAction>
        <GridListAction render={<a href={`#${id}`} />}>Open {name}</GridListAction>
      </GridListCell>
    </GridListRow>
  ));
}

function People({ people = PEOPLE, header = false, ...props }: { people?: Person[]; header?: boolean } & GridListProps) {
  const p = parts;
  return (
    <>
      <button type="button">Before</button>
      <p.GridList {...props}>
        <p.GridListContent aria-label="People">
          <p.GridListHighlight />
          {header ? (
            <p.GridListHeader>
              <p.GridListHeaderRow>
                <p.GridListColumnHeader>
                  <p.GridListSelectAll />
                </p.GridListColumnHeader>
                <p.GridListColumnHeader value="name">
                  <p.GridListSort>Name</p.GridListSort>
                </p.GridListColumnHeader>
                <p.GridListColumnHeader>Actions</p.GridListColumnHeader>
              </p.GridListHeaderRow>
            </p.GridListHeader>
          ) : null}
          <p.GridListBody>
            <Rows people={people} />
          </p.GridListBody>
        </p.GridListContent>
      </p.GridList>
      <button type="button">After</button>
    </>
  );
}

const settle = () =>
  testing.act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

type View = ReturnType<Testing["render"]>;

async function show(element: React.ReactElement) {
  const user = userEvent.setup();
  const view = testing.render(element);
  await settle();
  return { user, view };
}

const button = (view: View, name: string) => view.getByRole("button", { name });
const pickForm = (view: View) => view.getByRole("form", { name: "Pick" }) as HTMLFormElement;
const row = (view: View, name: string) => {
  const found = view.getAllByRole("row").find((element) => element.textContent?.includes(name));
  if (!found) throw new Error(`No row named ${name}`);
  return found;
};
/** An element as "row Ada" or "button Edit Ada". Comparing elements themselves prints the whole DOM on a failure. */
const describeElement = (element: Element | null) => {
  if (!element || element === document.body) return "nothing";
  const role = element.getAttribute("role") ?? { A: "link", BUTTON: "button", INPUT: "field" }[element.tagName];
  const name =
    role === "row"
      ? (element.querySelector("[role=rowheader]")?.textContent ?? element.textContent)
      : (element.getAttribute("aria-label") ?? element.textContent);
  return `${role} ${name}`;
};
const focused = () => describeElement(document.activeElement);
const selected = (view: View) =>
  view
    .getAllByRole("row")
    .filter((element) => element.getAttribute("aria-selected") === "true")
    .map((element) => element.querySelector("[role=rowheader]")?.textContent);
const tabStops = (view: View) =>
  [...view.getByRole("grid").querySelectorAll("[tabindex='0'], a:not([tabindex]), button:not([tabindex])")].map(describeElement);

describe("keyboard", () => {
  test("the grid is one tab stop, and Tab never lands on a control inside a row", async () => {
    const { user, view } = await show(<People />);
    expect(tabStops(view)).toEqual(["row Ada"]);

    await user.click(button(view, "Before"));
    await user.tab();
    expect(focused()).toBe("row Ada");
    await user.tab();
    expect(focused()).toBe("button After");
    await user.tab({ shift: true });
    expect(focused()).toBe("row Ada");
  });

  test("Up, Down, Home, End and Page keys move between rows and stop at the ends", async () => {
    const { user, view } = await show(<People />);
    testing.act(() => row(view, "Ada").focus());
    await user.keyboard("{ArrowUp}");
    expect(focused()).toBe("row Ada");
    await user.keyboard("{ArrowDown}");
    expect(focused()).toBe("row Bo");
    await user.keyboard("{End}{ArrowDown}");
    expect(focused()).toBe("row Di");
    await user.keyboard("{Home}");
    expect(focused()).toBe("row Ada");
    await user.keyboard("{PageDown}");
    expect(focused()).toBe("row Di");
    await user.keyboard("{PageUp}");
    expect(focused()).toBe("row Ada");
    expect(tabStops(view)).toEqual(["row Ada"]);
  });

  test("Page keys move ten rows", async () => {
    const people = Array.from({ length: 25 }, (_, index) => ({ id: `p${index}`, name: `Person ${index}.` }));
    const { user, view } = await show(<People people={people} />);
    testing.act(() => row(view, "Person 3.").focus());
    await user.keyboard("{PageDown}");
    expect(focused()).toBe("row Person 13.");
    await user.keyboard("{PageUp}{PageUp}");
    expect(focused()).toBe("row Person 0.");
  });

  test("`loop` wraps Up and Down", async () => {
    const { user, view } = await show(<People loop />);
    testing.act(() => row(view, "Ada").focus());
    await user.keyboard("{ArrowUp}");
    expect(focused()).toBe("row Di");
    await user.keyboard("{ArrowDown}");
    expect(focused()).toBe("row Ada");
  });

  test("Left and Right move between a row and its controls, and Up and Down from a control move rows", async () => {
    const { user, view } = await show(<People />);
    testing.act(() => row(view, "Ada").focus());
    await user.keyboard("{ArrowRight}");
    expect(focused()).toBe("button Edit Ada");
    await user.keyboard("{ArrowRight}");
    expect(focused()).toBe("link Open Ada");
    await user.keyboard("{ArrowRight}");
    expect(focused()).toBe("row Ada");
    await user.keyboard("{ArrowLeft}");
    expect(focused()).toBe("link Open Ada");
    await user.keyboard("{ArrowDown}");
    expect(focused()).toBe("row Bo");
  });

  test("Tab leaves from a control, and comes back to it", async () => {
    const { user, view } = await show(<People />);
    testing.act(() => row(view, "Bo").focus());
    await user.keyboard("{ArrowRight}");
    expect(tabStops(view)).toEqual(["button Edit Bo"]);
    await user.tab();
    expect(focused()).toBe("button After");
    await user.tab({ shift: true });
    expect(focused()).toBe("button Edit Bo");
    await user.tab({ shift: true });
    expect(focused()).toBe("button Before");
  });

  test("Left and Right swap in right-to-left text", async () => {
    // happy-dom resolves the `direction` property, not the `dir` attribute.
    const { user, view } = await show(<People style={{ direction: "rtl" }} />);
    testing.act(() => row(view, "Ada").focus());
    await user.keyboard("{ArrowLeft}");
    expect(focused()).toBe("button Edit Ada");
    await user.keyboard("{ArrowRight}");
    expect(focused()).toBe("row Ada");
  });

  test("header rows are stops for the arrows, but not the first tab stop or a place Home goes", async () => {
    const { user, view } = await show(<People header mode="multiple" />);
    expect(tabStops(view)).toEqual(["row Ada"]);
    testing.act(() => row(view, "Ada").focus());
    await user.keyboard("{ArrowUp}");
    expect(focused()).toBe("row NameActions");
    await user.keyboard("{ArrowRight}");
    expect(focused()).toBe("checkbox Select all");
    await user.keyboard("{ArrowRight}");
    expect(focused()).toBe("button Name");
    await user.keyboard("{Home}");
    expect(focused()).toBe("row Ada");
  });

  test("disabled and hidden rows are skipped, and so are their controls", async () => {
    const people = PEOPLE.map((person) => ({ ...person, disabled: person.id === "ada", hidden: person.id === "bo" }));
    const { user, view } = await show(<People people={people} />);
    expect(tabStops(view)).toEqual(["row Cy"]);
    testing.act(() => row(view, "Cy").focus());
    await user.keyboard("{ArrowUp}");
    expect(focused()).toBe("row Cy");
  });

  test("the tab stop moves on when its row becomes disabled or hidden", async () => {
    const { view } = await show(<People />);
    for (const change of [{ disabled: true }, { hidden: true }]) {
      view.rerender(<People people={PEOPLE.map((person) => (person.id === "ada" ? { ...person, ...change } : person))} />);
      await settle();
      expect(tabStops(view)).toEqual(["row Bo"]);
      view.rerender(<People />);
      await settle();
    }
  });

  test("the tab stop moves on when a row disables itself", async () => {
    const { GridList, GridListContent, GridListRow } = parts;
    let disable!: () => void;
    function Busy() {
      const [busy, setBusy] = useState(false);
      disable = () => setBusy(true);
      return (
        <GridListRow value="ada" disabled={busy}>
          Ada
        </GridListRow>
      );
    }
    const { view } = await show(
      <GridList>
        <GridListContent aria-label="People">
          <Busy />
          <GridListRow value="bo">Bo</GridListRow>
        </GridListContent>
      </GridList>,
    );
    expect(tabStops(view)).toEqual(["row Ada"]);
    testing.act(() => disable());
    await settle();
    expect(tabStops(view)).toEqual(["row Bo"]);
  });

  test("a row's own handler can take a key first", async () => {
    const { GridList, GridListContent, GridListRow } = parts;
    const { user, view } = await show(
      <GridList>
        <GridListContent aria-label="People">
          <GridListRow value="ada" onKeyDown={(event) => event.key === "ArrowDown" && event.preventDefault()}>
            Ada
          </GridListRow>
          <GridListRow value="bo">Bo</GridListRow>
        </GridListContent>
      </GridList>,
    );
    testing.act(() => row(view, "Ada").focus());
    await user.keyboard("{ArrowDown}");
    expect(focused()).toBe("row Ada");
    await user.keyboard("{End}");
    expect(focused()).toBe("row Bo");
  });

  test("Enter on a row runs `onAction`, and on a control does what the control does", async () => {
    const actions: string[] = [];
    const { user, view } = await show(
      <People onAction={(value, details) => actions.push(`${value} ${details.reason}`)} />,
    );
    testing.act(() => row(view, "Bo").focus());
    await user.keyboard("{Enter}{ArrowRight}{Enter}");
    expect(actions).toEqual(["bo item-press"]);
  });

  test("a text field keeps its keys, and Escape goes back to its row", async () => {
    const { GridList, GridListContent, GridListRow, GridListAction } = parts;
    const { user, view } = await show(
      <GridList mode="multiple" defaultValue={["bo"]}>
        <GridListContent aria-label="People">
          <GridListRow value="ada">
            <GridListAction render={<input aria-label="Name" defaultValue="Ada" />} />
          </GridListRow>
          <GridListRow value="bo">Bo</GridListRow>
        </GridListContent>
      </GridList>,
    );
    const field = view.getByRole("textbox", { name: "Name" }) as HTMLInputElement;
    testing.act(() => field.closest<HTMLElement>("[role=row]")?.focus());
    await user.keyboard("{ArrowRight}");
    expect(focused()).toBe("field Name");
    await user.keyboard("{Home}x {ArrowDown}{Control>}a{/Control}");
    expect(focused()).toBe("field Name");
    expect(field.value).toContain("x ");
    expect(row(view, "Bo").getAttribute("aria-selected")).toBe("true");
    await user.keyboard("{Escape}");
    expect(focused()).toBe("row ");
    expect(row(view, "Bo").getAttribute("aria-selected")).toBe("true");
  });

  test("a ui-sdk menu works as a row's control, and keeps its own keys while open", async () => {
    const { Menu, MenuTrigger, MenuContent, MenuItem } = await import("@ui-sdk/react/menu");
    const { GridList, GridListContent, GridListRow, GridListAction } = parts;
    const { user, view } = await show(
      <GridList mode="multiple" defaultValue={["ada"]}>
        <GridListContent aria-label="People">
          <GridListRow value="ada">
            <Menu>
              <GridListAction render={<MenuTrigger />}>More</GridListAction>
              <MenuContent>
                <MenuItem>Rename</MenuItem>
                <MenuItem>Archive</MenuItem>
              </MenuContent>
            </Menu>
          </GridListRow>
          <GridListRow value="bo">Bo</GridListRow>
        </GridListContent>
      </GridList>,
    );
    const more = button(view, "More");
    expect(more.tabIndex).toBe(-1);
    testing.act(() => more.focus());
    await user.keyboard("{ArrowDown}");
    expect(focused()).toBe("row Bo");
    testing.act(() => more.focus());
    await user.keyboard("{Enter}");
    await testing.act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(more.getAttribute("aria-expanded")).toBe("true");
    await user.keyboard("{ArrowDown}");
    expect(focused()).toBe("menuitem Archive");
    await user.keyboard("{Escape}");
    await testing.act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(focused()).toBe("button More");
    expect(view.getByRole("grid").querySelector("[aria-selected=true]")).not.toBeNull();
  });
});

describe("rows that come and go", () => {
  test("focus moves to the row that takes the place of a removed one, then to the one before, then to the grid", async () => {
    const without = (...ids: string[]) => <People people={PEOPLE.filter((person) => !ids.includes(person.id))} />;
    const { view } = await show(<People />);
    testing.act(() => button(view, "Edit Cy").focus());
    view.rerender(without("cy"));
    await settle();
    expect(focused()).toBe("row Di");
    view.rerender(without("cy", "di"));
    await settle();
    expect(focused()).toBe("row Bo");
    view.rerender(without("ada", "bo", "cy", "di"));
    await settle();
    expect(focused()).toBe("grid People");
  });

  test("when only the focused control leaves, focus goes to its row", async () => {
    const { GridList, GridListContent, GridListRow, GridListAction } = parts;
    const App = ({ done }: { done: boolean }) => (
      <GridList>
        <GridListContent aria-label="People">
          <GridListRow value="ada">Ada</GridListRow>
          <GridListRow value="bo">Bo{done ? null : <GridListAction>Finish</GridListAction>}</GridListRow>
        </GridListContent>
      </GridList>
    );
    const { view } = await show(<App done={false} />);
    testing.act(() => button(view, "Finish").focus());
    view.rerender(<App done />);
    await settle();
    expect(focused()).toBe("row Bo");
  });

  test("a selected row that leaves stops counting and submitting, and counts again if it returns", async () => {
    const App = ({ people }: { people: Person[] }) => (
      <form aria-label="Pick">
        <People people={people} mode="multiple" name="people" defaultValue={["ada", "bo"]} />
      </form>
    );
    const { user, view } = await show(<App people={PEOPLE} />);
    const submitted = () => new FormData(pickForm(view)).getAll("people");
    expect(submitted()).toEqual(["ada", "bo"]);
    view.rerender(<App people={PEOPLE.slice(1)} />);
    await settle();
    expect(submitted()).toEqual(["bo"]);
    view.rerender(<App people={PEOPLE} />);
    await settle();
    expect(submitted()).toEqual(["ada", "bo"]);

    view.rerender(<App people={PEOPLE.slice(1)} />);
    await settle();
    await user.click(view.getByRole("checkbox", { name: "Select Cy" }));
    view.rerender(<App people={PEOPLE} />);
    await settle();
    expect(submitted()).toEqual(["bo", "cy"]);
  });
});

describe("selection", () => {
  const changes: string[] = [];
  const onValueChange: GridListOptions["onValueChange"] = (value, details) =>
    void changes.push(`${value.join(",")} ${details.reason}`);
  afterEach(() => void changes.splice(0));

  test("Space toggles the focused row, Ctrl+A selects every row and Escape clears", async () => {
    const { user, view } = await show(<People mode="multiple" onValueChange={onValueChange} />);
    testing.act(() => row(view, "Ada").focus());
    await user.keyboard(" ");
    expect(selected(view)).toEqual(["Ada"]);
    expect(view.getByRole("checkbox", { name: "Select Ada" }).getAttribute("aria-checked")).toBe("true");
    await user.keyboard("{Control>}a{/Control}");
    expect(selected(view)).toEqual(["Ada", "Bo", "Cy", "Di"]);
    await user.keyboard("{Escape}");
    expect(selected(view)).toEqual([]);
    expect(changes).toEqual(["ada item-press", "ada,bo,cy,di select-all", " escape-key"]);
  });

  test("Escape is left alone when there's nothing to clear", async () => {
    const { view } = await show(<People mode="multiple" />);
    expect(testing.fireEvent.keyDown(row(view, "Ada"), { key: "Escape" })).toBe(true);
  });

  test("Shift-pressing a checkbox selects the range from the last one", async () => {
    const { user, view } = await show(<People mode="multiple" />);
    await user.click(view.getByRole("checkbox", { name: "Select Ada" }));
    await user.keyboard("{Shift>}");
    await user.click(view.getByRole("checkbox", { name: "Select Cy" }));
    expect(selected(view)).toEqual(["Ada", "Bo", "Cy"]);
    await user.click(view.getByRole("checkbox", { name: "Select Bo" }));
    await user.keyboard("{/Shift}");
    expect(selected(view)).toEqual(["Ada", "Bo"]);
  });

  test("Shift with the arrows grows and shrinks a range from the focused row", async () => {
    const { user, view } = await show(<People mode="multiple" />);
    testing.act(() => row(view, "Ada").focus());
    await user.keyboard("{ArrowDown}{Shift>}{ArrowDown}{ArrowDown}");
    expect(selected(view)).toEqual(["Bo", "Cy", "Di"]);
    await user.keyboard("{ArrowUp}");
    expect(selected(view)).toEqual(["Bo", "Cy"]);
    await user.keyboard("{ArrowUp}{ArrowUp}{/Shift}");
    expect(selected(view)).toEqual(["Ada", "Bo"]);
  });

  test("a range starts where the arrows left off, and adds to what's selected", async () => {
    const { user, view } = await show(<People mode="multiple" />);
    testing.act(() => row(view, "Ada").focus());
    await user.keyboard(" {ArrowDown}{ArrowDown}{Shift>}{ArrowDown}{/Shift}");
    expect(selected(view)).toEqual(["Ada", "Cy", "Di"]);
    await user.keyboard("{Escape}{Home}{Shift>}{End}{/Shift}");
    expect(selected(view)).toEqual(["Ada", "Bo", "Cy", "Di"]);
  });

  test("disabled and read-only rows keep the selection they have", async () => {
    const people = PEOPLE.map((person) => ({ ...person, readOnly: person.id === "ada", disabled: person.id === "cy" }));
    const { user, view } = await show(<People people={people} mode="multiple" defaultValue={["ada"]} header />);
    await user.click(view.getByRole("checkbox", { name: "Select Ada" }));
    await user.click(view.getByRole("checkbox", { name: "Select Cy" }));
    expect(selected(view)).toEqual(["Ada"]);
    const all = view.getByRole("checkbox", { name: "Select all" });
    await user.click(all);
    expect(selected(view)).toEqual(["Ada", "Bo", "Di"]);
    expect(all.getAttribute("aria-checked")).toBe("true");
    await user.click(all);
    expect(selected(view)).toEqual(["Ada"]);
    testing.act(() => row(view, "Ada").focus());
    await user.keyboard("{ArrowDown} {Escape}");
    expect(selected(view)).toEqual(["Ada"]);
  });

  test("a disabled row's controls can't be pressed", async () => {
    const pressed: string[] = [];
    const { GridList, GridListContent, GridListRow, GridListAction } = parts;
    const { user, view } = await show(
      <GridList>
        <GridListContent aria-label="People">
          {["ada", "bo"].map((id) => (
            <GridListRow key={id} value={id} disabled={id === "ada"}>
              <GridListAction onClick={() => pressed.push(id)}>Edit {id}</GridListAction>
            </GridListRow>
          ))}
        </GridListContent>
      </GridList>,
    );
    await user.click(button(view, "Edit ada"));
    await user.click(button(view, "Edit bo"));
    expect(pressed).toEqual(["bo"]);
    expect(button(view, "Edit ada").getAttribute("aria-disabled")).toBe("true");
  });

  test("select all shows whether every row, some or none are selected", async () => {
    const { user, view } = await show(<People mode="multiple" header />);
    const all = view.getByRole("checkbox", { name: "Select all" });
    expect(all.getAttribute("aria-checked")).toBe("false");
    await user.click(view.getByRole("checkbox", { name: "Select Bo" }));
    expect(all.getAttribute("aria-checked")).toBe("mixed");
    await user.click(all);
    expect(all.getAttribute("aria-checked")).toBe("true");
  });

  test("`single` keeps one row, and has no select all", async () => {
    const { user, view } = await show(<People mode="single" header onValueChange={onValueChange} />);
    expect(view.queryByRole("checkbox", { name: "Select all" })).toBeNull();
    await user.click(view.getByRole("checkbox", { name: "Select Ada" }));
    await user.click(view.getByRole("checkbox", { name: "Select Bo" }));
    await user.keyboard("{Control>}a{/Control}");
    expect(selected(view)).toEqual(["Bo"]);
    await user.click(view.getByRole("checkbox", { name: "Select Bo" }));
    expect(selected(view)).toEqual([]);
    expect(changes).toEqual(["ada item-press", "bo item-press", " item-press"]);
  });

  test("`none` has no checkboxes and no selected state, and leaves Space alone", async () => {
    const { view } = await show(<People />);
    expect(view.queryAllByRole("checkbox")).toEqual([]);
    expect(row(view, "Ada").hasAttribute("aria-selected")).toBe(false);
    expect(view.getByRole("grid").hasAttribute("aria-multiselectable")).toBe(false);
    expect(testing.fireEvent.keyDown(row(view, "Ada"), { key: " " })).toBe(true);
  });

  test("a controlled grid shows the value it's given, and a canceled change does nothing", async () => {
    function Controlled() {
      const [value, setValue] = useState(["bo"]);
      return <People mode="multiple" value={value} onValueChange={(next) => next.length < 3 && setValue(next)} />;
    }
    const { user, view } = await show(<Controlled />);
    expect(selected(view)).toEqual(["Bo"]);
    await user.click(view.getByRole("checkbox", { name: "Select Cy" }));
    expect(selected(view)).toEqual(["Bo", "Cy"]);
    await user.click(view.getByRole("checkbox", { name: "Select Ada" }));
    expect(selected(view)).toEqual(["Bo", "Cy"]);
    view.unmount();

    const { user: other, view: refused } = await show(
      <People mode="multiple" onValueChange={(_value, details) => details.cancel()} />,
    );
    await other.click(refused.getByRole("checkbox", { name: "Select Cy" }));
    expect(selected(refused)).toEqual([]);
  });

  test("`GridListSelection` reports what's selected and the row focus was last in", async () => {
    const { GridList, GridListSelection, GridListContent } = parts;
    const { user, view } = await show(
      <GridList mode="multiple">
        <GridListSelection role="status">
          {({ selected: values, focused: current }) => `${values.length} selected, on ${current ?? "nothing"}`}
        </GridListSelection>
        <GridListContent aria-label="People">
          <Rows people={PEOPLE} />
        </GridListContent>
      </GridList>,
    );
    expect(view.getByRole("status").textContent).toBe("0 selected, on nothing");
    await user.click(view.getByRole("checkbox", { name: "Select Cy" }));
    expect(view.getByRole("status").textContent).toBe("1 selected, on cy");
  });
});

describe("piles", () => {
  const PILE: Person[] = [
    { id: "ada", name: "Ada" },
    { id: "pile", name: "Pile", members: ["p1", "p2"] },
    { id: "bo", name: "Bo" },
  ];
  const OPEN: Person[] = [PILE[0]!, PILE[1]!, { id: "p1", name: "One" }, { id: "p2", name: "Two" }, PILE[2]!];
  let value: string[] = [];
  const props: GridListProps = { mode: "multiple", header: true, onValueChange: (next: string[]) => (value = next) } as GridListProps;

  test("selecting a pile selects its members, never itself", async () => {
    const { user, view } = await show(<People people={PILE} {...props} />);
    const pile = view.getByRole("checkbox", { name: "Select Pile" });
    await user.click(pile);
    expect(value).toEqual(["p1", "p2"]);
    expect(pile.getAttribute("aria-checked")).toBe("true");
    await user.click(pile);
    expect(value).toEqual([]);
    await user.click(view.getByRole("checkbox", { name: "Select all" }));
    expect(value).toEqual(["ada", "p1", "p2", "bo"]);
  });

  test("an open pile shows mixed while some of its members are selected, and closing it keeps them", async () => {
    const { user, view } = await show(<People people={OPEN} {...props} />);
    await user.click(view.getByRole("checkbox", { name: "Select Two" }));
    expect(view.getByRole("checkbox", { name: "Select Pile" }).getAttribute("aria-checked")).toBe("mixed");
    await user.click(view.getByRole("checkbox", { name: "Select One" }));
    expect(selected(view)).toEqual(["Pile", "One", "Two"]);
    await user.click(view.getByRole("checkbox", { name: "Select One" }));
    expect(selected(view)).toEqual(["Two"]);
    view.rerender(<People people={PILE} {...props} />);
    await settle();
    expect(view.getByRole("checkbox", { name: "Select Pile" }).getAttribute("aria-checked")).toBe("mixed");
    await user.click(view.getByRole("checkbox", { name: "Select Pile" }));
    expect(value.toSorted()).toEqual(["p1", "p2"]);
  });

  test("a range takes in whole piles, in either direction", async () => {
    const { user, view } = await show(<People people={PILE} {...props} />);
    testing.act(() => row(view, "Ada").focus());
    await user.keyboard("{Shift>}{ArrowDown}{/Shift}");
    expect(value).toEqual(["ada", "p1", "p2"]);
    await user.keyboard("{Escape}{ArrowDown}{ArrowUp}{Shift>}{ArrowUp}{/Shift}");
    expect(value.toSorted()).toEqual(["ada", "p1", "p2"]);
    await user.keyboard("{Escape}{End}{Shift>}{ArrowUp}{/Shift}");
    expect(value.toSorted()).toEqual(["bo", "p1", "p2"]);
  });
});

describe("sorting", () => {
  test("a column's button sorts ascending, then descending", async () => {
    const sorts: (GridListSortState | null)[] = [];
    const { user, view } = await show(<People header onSortChange={(sort) => void sorts.push(sort)} />);
    const name = view.getByRole("columnheader", { name: "Name" });
    expect(name.hasAttribute("aria-sort")).toBe(false);
    await user.click(button(view, "Name"));
    expect(name.getAttribute("aria-sort")).toBe("ascending");
    await user.keyboard("{Enter}");
    expect(name.getAttribute("aria-sort")).toBe("descending");
    expect(sorts).toEqual([
      { column: "name", direction: "ascending" },
      { column: "name", direction: "descending" },
    ]);
  });
});

describe("forms", () => {
  test("a required grid blocks its form, takes focus, and says so until something is selected", async () => {
    const { user, view } = await show(
      <form aria-label="Pick">
        <People mode="multiple" name="people" required />
      </form>,
    );
    const form = pickForm(view);
    const root = view.getByRole("grid").parentElement;
    let valid = true;
    await testing.act(async () => void (valid = form.checkValidity()));
    expect(valid).toBe(false);
    expect(focused()).toBe("row Ada");
    expect(root?.hasAttribute("data-invalid")).toBe(true);
    await user.keyboard(" ");
    expect(root?.hasAttribute("data-invalid")).toBe(false);
    expect(form.checkValidity()).toBe(true);
    expect([...new FormData(form).entries()]).toEqual([["people", "ada"]]);
  });

  test("a reset returns to the default, and tells a controlled grid only when it has one", async () => {
    const reasons: string[] = [];
    const form = (props: GridListProps) => (
      <form aria-label="Pick">
        <People mode="multiple" name="people" onValueChange={(_value, details) => void reasons.push(details.reason)} {...props} />
      </form>
    );
    const { user, view } = await show(form({ defaultValue: ["bo"] }));
    const pick = pickForm(view);
    await user.click(view.getByRole("checkbox", { name: "Select Ada" }));
    testing.act(() => pick.reset());
    expect(selected(view)).toEqual(["Bo"]);
    expect(new FormData(pick).getAll("people")).toEqual(["bo"]);
    expect(reasons).toEqual(["item-press", "reset"]);
    view.unmount();

    reasons.splice(0);
    const controlled = await show(form({ value: ["cy"] }));
    testing.act(() => pickForm(controlled.view).reset());
    expect(selected(controlled.view)).toEqual(["Cy"]);
    expect(reasons).toEqual([]);
  });
});

describe("names", () => {
  test("a title and a description name the grid", async () => {
    const { GridList, GridListTitle, GridListDescription, GridListContent } = parts;
    const { view } = await show(
      <GridList>
        <GridListTitle>Queue</GridListTitle>
        <GridListDescription>Today's fittings</GridListDescription>
        <GridListContent>
          <Rows people={PEOPLE} />
        </GridListContent>
      </GridList>,
    );
    const grid = view.getByRole("grid", { name: "Queue", description: "Today's fittings" });
    expect(grid).toBeDefined();
  });

  test("a checkbox is named after its row header, in any language, or as the author says", async () => {
    const { GridList, GridListContent, GridListRow, GridListRowHeader, GridListCheck } = parts;
    const { view } = await show(
      <GridList mode="multiple">
        <GridListContent aria-label="People">
          <GridListRow value="a b">
            <GridListCheck label="Choisir" />
            <GridListRowHeader>Ada</GridListRowHeader>
          </GridListRow>
          <GridListRow value="bo">
            <GridListCheck aria-label="Pick Bo" />
            <GridListRowHeader>Bo</GridListRowHeader>
          </GridListRow>
        </GridListContent>
      </GridList>,
    );
    expect(view.getByRole("checkbox", { name: "Choisir Ada" }).textContent).toBe("");
    expect(view.getByRole("checkbox", { name: "Pick Bo" }).textContent).toBe("");
  });
});

describe("hover highlight", () => {
  const highlighted = (view: View) =>
    [...view.container.querySelectorAll("[data-highlighted]")].map((element) => element.querySelector("[role=rowheader]")?.textContent);

  test("it follows the pointer, stays on the last row while it fades, and ignores touch", async () => {
    const { user, view } = await show(<People />);
    const fill = view.container.querySelector("[data-slot=grid-list-highlight]");
    expect(fill?.hasAttribute("data-visible")).toBe(false);
    await user.hover(view.getByText("Bo"));
    expect(highlighted(view)).toEqual(["Bo"]);
    expect(fill?.hasAttribute("data-visible")).toBe(true);
    await user.hover(view.getByText("Cy"));
    expect(highlighted(view)).toEqual(["Cy"]);
    await user.hover(button(view, "After"));
    expect(highlighted(view)).toEqual(["Cy"]);
    expect(fill?.hasAttribute("data-visible")).toBe(false);
    testing.fireEvent.pointerEnter(row(view, "Ada"), { pointerType: "touch" });
    expect(highlighted(view)).toEqual(["Cy"]);
  });

  test("it follows the keyboard, and goes when its row does", async () => {
    const { user, view } = await show(<People />);
    await user.click(button(view, "Before"));
    await user.tab();
    await user.keyboard("{ArrowDown}");
    expect(highlighted(view)).toEqual(["Bo"]);
    await user.hover(view.getByText("Di"));
    expect(highlighted(view)).toEqual(["Di"]);
    view.rerender(<People people={PEOPLE.slice(0, 3)} />);
    await settle();
    await user.click(button(view, "Before"));
    expect(view.container.querySelector("[data-slot=grid-list-highlight]")?.hasAttribute("data-visible")).toBe(false);
  });
});

describe("from outside", () => {
  test("a controller selects, clears, and focuses a row before it renders", async () => {
    const grid = parts.createGridListController();
    const { view } = await show(<People mode="multiple" controller={grid} />);
    testing.act(() => grid.toggle("bo"));
    expect(selected(view)).toEqual(["Bo"]);
    testing.act(() => grid.toggleAll());
    expect(selected(view)).toEqual(["Ada", "Bo", "Cy", "Di"]);
    testing.act(() => void grid.clear());
    expect(selected(view)).toEqual([]);
    testing.act(() => grid.focus("di"));
    expect(focused()).toBe("row Di");
    testing.act(() => grid.focus("ed"));
    view.rerender(<People mode="multiple" controller={grid} people={[...PEOPLE, { id: "ed", name: "Ed" }]} />);
    await settle();
    expect(focused()).toBe("row Ed");
  });

  test("an agent finds the rows by name and selects them", async () => {
    const { createAgent } = await import("@ui-sdk/react/agent");
    const agent = createAgent();
    const { GridList, GridListTitle, GridListContent } = parts;
    const { view } = await show(
      <GridList mode="multiple" aria-label="Queue">
        <GridListTitle>Queue</GridListTitle>
        <GridListContent>
          <Rows people={PEOPLE} />
        </GridListContent>
      </GridList>,
    );
    const entry = agent.snapshot().find((component) => component.component === "grid-list");
    expect(entry?.label).toBe("Queue");
    expect(entry?.actions.toSorted()).toEqual(["clear", "setValue", "sortBy", "toggle", "toggleAll"]);
    expect(entry?.items?.[2]).toMatchObject({ value: "cy", label: expect.stringContaining("Cy") });
    let ok = false;
    await testing.act(async () => {
      ok = (await agent.act({ steps: [{ ref: "Queue", action: "setValue", args: [["cy"]] }] })).ok;
    });
    expect(ok).toBe(true);
    expect(selected(view)).toEqual(["Cy"]);
  });
});

test("selecting, moving and hovering re-render no row", async () => {
  const { GridList, GridListContent, GridListRow, GridListCheck, GridListRowHeader } = parts;
  const renders = new Map<string, number>();
  const { user, view } = await show(
    <GridList mode="multiple">
      <GridListContent aria-label="People">
        {PEOPLE.map(({ id, name }) => (
          <GridListRow
            key={id}
            value={id}
            className={() => {
              renders.set(id, (renders.get(id) ?? 0) + 1);
              return undefined;
            }}
          >
            <GridListCheck />
            <GridListRowHeader>{name}</GridListRowHeader>
          </GridListRow>
        ))}
      </GridListContent>
    </GridList>,
  );
  const before = [...renders.values()];
  await user.hover(view.getByText("Bo"));
  testing.act(() => row(view, "Ada").focus());
  await user.keyboard("{ArrowDown} {Shift>}{ArrowDown}{/Shift}");
  expect(selected(view)).toEqual(["Bo", "Cy"]);
  expect([...renders.values()]).toEqual(before);
});

// Kept last: it watches the console for the whole run of the checks above it.
test("nothing here logs an error", async () => {
  const errors = spyOn(console, "error");
  const { view } = await show(<People mode="multiple" header required name="people" defaultValue={["ada"]} />);
  view.rerender(<People mode="multiple" header required name="people" people={PEOPLE.slice(1)} />);
  await settle();
  expect(errors).not.toHaveBeenCalled();
  errors.mockRestore();
});
