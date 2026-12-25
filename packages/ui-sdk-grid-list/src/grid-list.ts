import {
  type ChangeDetails,
  createChange,
  createController,
  createFocusRecovery,
  createRovingFocus,
  createSelection,
  definePrimitive,
  dispatch,
  elements,
  idPart,
  isComposing,
  isFocusFromKeyboard,
  labelOf,
  live,
  selects,
} from "@ui-sdk/core";

/** How many rows can be selected. */
export type GridListMode = "none" | "single" | "multiple";

export type GridListSortState = { column: string; direction: "ascending" | "descending" };

/** `"select-all"` is the one reason ui-sdk's shared vocabulary lacks. */
export type GridListValueChangeReason =
  | "item-press"
  | "list-navigation"
  | "select-all"
  | "escape-key"
  | "reset"
  | "imperative";

export type GridListSortChangeReason = "item-press" | "imperative";

export type GridListOptions = {
  /** How many rows can be selected. Defaults to `"none"`. */
  mode?: GridListMode | undefined;
  /** The selected rows' values. Pass it to control the selection. A list in every mode. */
  value?: string[] | undefined;
  /** The rows selected at first, and after a form reset. */
  defaultValue?: string[] | undefined;
  /** Runs when the selection wants to change. `details.reason` says why, and `details.cancel()` stops it. */
  onValueChange?: ((value: string[], details: ChangeDetails<GridListValueChangeReason>) => void) | undefined;
  /** The sorted column. Pass it to control the sort. Putting the rows in that order is yours. */
  sort?: GridListSortState | null | undefined;
  /** The column sorted at first, when uncontrolled. */
  defaultSort?: GridListSortState | null | undefined;
  /** Runs when a column's sort button is pressed. */
  onSortChange?: ((sort: GridListSortState | null, details: ChangeDetails<GridListSortChangeReason>) => void) | undefined;
  /** Runs when Enter is pressed on a row itself, like opening it or expanding a pile. */
  onAction?: ((value: string, details: ChangeDetails<"item-press">) => void) | undefined;
  /** Whether Up and Down wrap around at the ends. */
  loop?: boolean | undefined;
  /** Submits each selected value under this name with the form around the grid. */
  name?: string | undefined;
  /** The id of the form to submit with, when the grid is outside it. */
  form?: string | undefined;
  /** Whether the form needs at least one row selected. */
  required?: boolean | undefined;
  /** Drives the grid from outside it. Create one with `createGridListController()`. */
  controller?: GridListController | undefined;
};

export type GridListRowProps = {
  /** Identifies the row, unique in the grid. */
  value: string;
  /** Skips the row, and its controls, for the keyboard and for selection. */
  disabled?: boolean | undefined;
  /** Keeps the row's selection as it is. The row still takes focus. */
  readOnly?: boolean | undefined;
  /** Hides the row and takes it out of keyboard order. */
  hidden?: boolean | undefined;
  /**
   * The values this row stands for, like the entries of a collapsed pile. Selecting it selects them,
   * and its own value is never part of the selection.
   */
  members?: readonly string[] | undefined;
};

/** Methods for code outside the grid. Before the grid mounts they do nothing. */
export type GridListController = {
  setValue: (value: string[]) => boolean;
  /** Selects or clears one row, or everything a pile stands for. */
  toggle: (row: string) => void;
  /** Selects every selectable row, or clears them once they all are. */
  toggleAll: () => void;
  /** Clears the selection, except disabled and read-only rows. */
  clear: () => boolean;
  /** Focuses a row, now or as soon as it renders. Without a value, the row or control with the tab stop. */
  focus: (row?: string) => void;
};

export const createGridListController = (): GridListController => createController<GridListController>();

export type Checked = "true" | "false" | "mixed";

export type Shown = {
  value: string[];
  sort: GridListSortState | null;
  /** Whether everything selectable is selected, for "select all". */
  all: Checked;
};

/** The grid's internal state. Parts show what their slot's `state` picks from it. */
export type State = Shown & {
  mode: GridListMode;
  name: string | undefined;
  form: string | undefined;
  required: boolean;
  /** Selected values whose row has left, like after a delete. They neither submit nor count. */
  gone: string[];
  /** The key of the row or control with the tab stop. */
  focused: string | null;
  /** The row focus was last in. */
  active: string | null;
  highlighted: string | null;
  highlighting: boolean;
  described: boolean;
  invalid: boolean;
  /**
   * What the server rendered. Rows can hydrate long after the grid, each in its own Suspense boundary,
   * and React neither patches an attribute that differs there nor writes it later, once it thinks it's
   * set. So `attrs` reads this, which never changes, and `live` keeps the element current.
   */
  first: Shown;
};

export type Kind = "row" | "band" | "control";
export type ItemProps = { kind: Kind; disabled?: boolean | undefined; hidden?: boolean | undefined };

/** What the slots call, beside the controller's methods. */
export type GridListApi = GridListController & {
  tabIndex: (state: State, key: string, props: ItemProps) => "0" | "-1";
  /** Joins a row or a control to the grid's one tab stop. */
  join: (el: HTMLElement, key: string, props: () => ItemProps & { row?: string | undefined }) => () => void;
  keydown: (event: KeyboardEvent, el: HTMLElement | undefined, key: string) => void;
  /** A press on a row's checkbox. Shift selects from the last one. */
  press: (row: string, event?: Event) => void;
  pressAll: (event?: Event) => void;
  sortBy: (column: string, event?: Event) => boolean;
  /** Moves the highlight to a row, or off it. */
  point: (row: string | null, from: "pointer" | "keyboard") => void;
  /** A row is leaving: it can't hold the highlight. */
  unpoint: (row: string) => void;
  /** Follows rows that become disabled, read-only or hidden on their own, which changes no state here. */
  watch: (el: HTMLElement) => () => void;
  /** Its form was reset. */
  reset: () => void;
  /** Its form was submitted with nothing selected. */
  reject: () => void;
  /** The rows on the page, named for an agent. */
  rows: () => { value: string; label: string }[];
};

const SEPARATOR = "\u001f";
/** A control's key starts with its row's value, so either can be told from the other. */
const controlKey = (row: string | undefined, id: string) => `${row ?? ""}${SEPARATOR}${id}`;
const rowOf = (key: string | null) => key?.split(SEPARATOR)[0] || null;

const checkedOf = (ids: readonly string[], value: readonly string[]): Checked => {
  const count = ids.filter((id) => value.includes(id)).length;
  return count === 0 ? "false" : count === ids.length ? "true" : "mixed";
};

const idsOf = (row: { key: string; props: GridListRowProps }) => row.props.members ?? [row.key];

/** Fields that need the arrows, Home, End and Space for themselves. */
const FIELD =
  "input:not([type=button], [type=checkbox], [type=color], [type=file], [type=image], [type=radio], [type=reset], [type=submit]), select, textarea, [contenteditable]:not([contenteditable=false]), [role=combobox], [role=slider], [role=spinbutton], [role=textbox]";

export const gridList = definePrimitive({
  name: "grid-list",
  options: {
    mode: "string",
    value: "list",
    defaultValue: "list",
    onValueChange: "callback",
    sort: "value",
    defaultSort: "value",
    onSortChange: "callback",
    onAction: "callback",
    loop: "boolean",
    name: "string",
    form: "string",
    required: "boolean",
    controller: "value",
  },
  controlled: ["value", "sort"],
  // It resets with its form, so `value` may come with the `defaultValue` a reset returns to.
  formField: true,
  live: ["active", "highlighted", "highlighting"],
  state: (options: GridListOptions): State => {
    const value = options.value ?? options.defaultValue ?? [];
    const first: Shown = {
      value,
      sort: options.sort ?? options.defaultSort ?? null,
      all: value.length > 0 ? "mixed" : "false",
    };
    return {
      ...first,
      mode: options.mode ?? "none",
      name: options.name,
      form: options.form,
      required: options.required ?? false,
      gone: [],
      focused: null,
      active: null,
      highlighted: null,
      highlighting: false,
      described: false,
      invalid: false,
      first,
    };
  },
  sync: (options) => ({
    mode: options.mode ?? "none",
    name: options.name,
    form: options.form,
    required: options.required ?? false,
    ...(options.value === undefined ? {} : { value: options.value }),
    ...(options.sort === undefined ? {} : { sort: options.sort }),
  }),
  api: (context): GridListApi => {
    const { store } = context;
    const change = createChange(context);
    const multiple = () => store.get().mode === "multiple";

    const rows = () => elements<GridListRowProps>(context, "row");
    /** Every value the rows stand for, in document order. A pile and its open entries share theirs. */
    const order = () => [...new Set(rows().flatMap(idsOf))];
    const lockedIds = () =>
      new Set(rows().flatMap((row) => (row.props.disabled || row.props.readOnly ? [row.key, ...idsOf(row)] : [])));
    // Read once per action: `selectable` is asked about every value of a range.
    let locked = lockedIds();

    const setValue = (value: readonly string[], why: { reason: GridListValueChangeReason; event?: Event }) => {
      const { gone } = store.get();
      return change("value", value.filter((id) => !gone.includes(id)), why);
    };

    const selection = createSelection<GridListOptions, State, "value", GridListValueChangeReason>(context, {
      key: "value",
      set: setValue,
      order,
      multiple,
      selectable: (id) => !locked.has(id),
    });

    // The row a range starts from. A pile stands for several values, so which of them the range starts
    // at depends on the direction it goes in.
    let anchorRow: string | null = null;
    const anchorAt = (row: { key: string; props: GridListRowProps } | undefined, end = 0) => {
      anchorRow = row?.key ?? null;
      selection.setAnchor((row && idsOf(row).at(end)) ?? null);
    };

    const toggle = (value: string, why: { reason: GridListValueChangeReason; event?: Event }) => {
      const row = rows().find((candidate) => candidate.key === value);
      if (!row || store.get().mode === "none") return;
      locked = lockedIds();
      if (row.props.members === undefined) {
        selection.toggle(value, why);
        anchorRow = value;
        return;
      }
      const ids = row.props.members.filter((id) => !locked.has(id));
      if (!multiple() || ids.length === 0) return;
      const current = store.get().value;
      const rest = current.filter((id) => !ids.includes(id));
      setValue(checkedOf(ids, current) === "true" ? rest : [...rest, ...ids], why);
      anchorAt(row);
    };

    const extend = (value: string, from: string | null, why: { reason: GridListValueChangeReason; event?: Event }) => {
      const list = rows();
      const to = list.findIndex((row) => row.key === value);
      const start = list.findIndex((row) => row.key === (selection.anchor() === null ? from : anchorRow));
      if (!multiple() || !list[to]) return;
      if (!list[start]) return toggle(value, why);
      locked = lockedIds();
      const up = to < start;
      if (selection.anchor() !== idsOf(list[start]).at(up ? -1 : 0)) anchorAt(list[start], up ? -1 : 0);
      const target = idsOf(list[to]).at(up ? 0 : -1);
      if (target !== undefined) selection.extend(target, why);
    };

    const toggleAll = (why: { reason: GridListValueChangeReason; event?: Event }) => {
      locked = lockedIds();
      selection.toggleAll(why);
    };

    const clear = (why: { reason: GridListValueChangeReason; event?: Event }) => {
      locked = lockedIds();
      return setValue(store.get().value.filter((id) => locked.has(id)), why);
    };

    const seen = new Set<string>();
    let present: string[] = [];
    /** Follows rows as they come and go: which selected values lost theirs, and what "select all" shows. */
    const track = () => {
      present = order();
      for (const id of present) seen.add(id);
      const here = new Set(present);
      const gone = [...seen].filter((id) => !here.has(id));
      const { active, gone: before } = store.get();
      store.set({
        ...(gone.join(SEPARATOR) === before.join(SEPARATOR) ? {} : { gone }),
        ...(active === null || context.element("row", active) ? {} : { active: null }),
      });
      roving.check();
      summarize();
    };
    const summarize = () => {
      const { value, all } = store.get();
      const fixed = lockedIds();
      const next = checkedOf(present.filter((id) => !fixed.has(id)), value);
      if (next !== all) store.set({ all: next });
    };

    let rowOrder: string[] = [];
    let rowOrderBefore: string[] = [];
    const roving = createRovingFocus<State, ItemProps>(context, {
      slot: "row",
      key: "focused",
      focusable: ({ props }) => !props.disabled && !props.hidden,
      preferred: ({ props }) => props.kind === "row",
      claims: (_state, { props }) => props.kind === "row" && !props.disabled && !props.hidden,
      onItemsChange: () => {
        rowOrderBefore = rowOrder;
        rowOrder = rows().map((row) => row.key);
        track();
      },
      move: (event, { from, items, rtl }) => {
        if (event.ctrlKey || event.metaKey) return undefined;
        const lines = items.filter((item) => item.props.kind !== "control");
        const line = lines.findLast((item) => item.el.contains(from.el));
        if (!line) return undefined;

        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          const stops = items.filter((item) => line.el.contains(item.el));
          const by = (event.key === "ArrowRight") === rtl ? -1 : 1;
          const at = stops.findIndex((item) => item.key === from.key);
          return stops[(at + by + stops.length) % stops.length]?.key;
        }
        if (event.key === "ArrowUp" || event.key === "ArrowDown") {
          const to = lines.indexOf(line) + (event.key === "ArrowDown" ? 1 : -1);
          const wrapped = context.options().loop ? (to + lines.length) % lines.length : to;
          return (lines[wrapped] ?? line).key;
        }
        // Jumps mean the data: they skip header and footer rows.
        const data = lines.filter((item) => item.props.kind === "row");
        const at = Math.max(0, data.indexOf(line));
        const to = { Home: 0, End: data.length - 1, PageUp: at - 10, PageDown: at + 10 }[event.key];
        if (to === undefined) return undefined;
        return (data[Math.min(Math.max(to, 0), data.length - 1)] ?? from).key;
      },
    });

    const recovery = createFocusRecovery<{ row?: string | undefined }>({
      fallback: (lost) => {
        const row = lost.props.row ?? lost.key;
        const known = [rowOrder, rowOrderBefore].find((keys) => keys.includes(row)) ?? [];
        const at = known.indexOf(row);
        const left = roving.items().filter((item) => item.props.kind === "row");
        const near = [row, ...known.slice(at + 1), ...known.slice(0, Math.max(at, 0)).reverse()];
        const next = near.map((key) => left.find((item) => item.key === key)).find(Boolean) ?? left[0];
        return next?.el ?? context.element("content");
      },
    });

    // Whichever moved last wins, the pointer or the keyboard. The last row keeps the highlight while it
    // fades out: without an anchor it would jump to the corner first.
    let pointed: string | null = null;
    let keyed: string | null = null;
    const highlight = () => {
      const row = pointed ?? keyed;
      store.set(row === null ? { highlighting: false } : { highlighted: row, highlighting: true });
    };

    let { value: lastValue } = store.get();
    context.onDestroy(
      store.subscribe(() => {
        const { value } = store.get();
        if (value === lastValue) return;
        lastValue = value;
        if (value.length > 0) store.set({ invalid: false });
        summarize();
      }),
    );
    // A pile's `members` can change with no row joining or leaving.
    context.onOptions(() => queueMicrotask(track));

    return {
      tabIndex: (state, key, props) => roving.tabIndex(state, { key, props }),
      join(el, key, props) {
        const part = {
          key,
          get props() {
            return props();
          },
        };
        const cleanups = [roving.bind(el, part), recovery.bind(el, part)];
        const onFocus = (event: FocusEvent) => {
          if (event.target === el) store.set({ active: rowOf(key) });
        };
        el.addEventListener("focus", onFocus);
        return () => {
          el.removeEventListener("focus", onFocus);
          for (const cleanup of cleanups) cleanup();
        };
      },
      keydown(event, el, key) {
        // A key from inside, like in a row's open menu, is that widget's.
        if (!el || event.target !== el || isComposing(event)) return;
        const row = rowOf(key);
        if (el.matches(FIELD)) {
          if (event.key !== "Escape" || row === null || el.getAttribute("aria-expanded") === "true") return;
          event.preventDefault();
          roving.focus(row);
          return;
        }
        const mod = event.ctrlKey || event.metaKey;
        const { mode, value } = store.get();
        if (mod && event.key.toLowerCase() === "a" && multiple()) {
          event.preventDefault();
          toggleAll({ reason: "select-all", event });
          return;
        }
        // Only while there's something to clear, so Escape still closes a dialog around the grid.
        if (event.key === "Escape" && mode !== "none" && value.length > 0) {
          if (clear({ reason: "escape-key", event })) event.preventDefault();
          return;
        }
        if (row === key && !mod && !event.altKey) {
          if (event.key === " " && mode !== "none") {
            event.preventDefault();
            if (event.shiftKey) extend(row, row, { reason: "item-press", event });
            else toggle(row, { reason: "item-press", event });
            return;
          }
          if (event.key === "Enter" && context.options().onAction) {
            event.preventDefault();
            dispatch(context, "onAction", row, { reason: "item-press", event });
            return;
          }
        }
        const moved = roving.keydown(event, el);
        const to = moved ? rowOf(moved.key) : null;
        if (!multiple() || to === null || to === row) return;
        if (event.shiftKey) extend(to, row, { reason: "list-navigation", event });
        else anchorAt(rows().find((candidate) => candidate.key === to));
      },
      press(row, event) {
        const why = { reason: "item-press" as const, ...(event ? { event } : {}) };
        if (event && "shiftKey" in event && event.shiftKey) extend(row, null, why);
        else toggle(row, why);
      },
      pressAll: (event) => toggleAll({ reason: "select-all", ...(event ? { event } : {}) }),
      sortBy(column, event) {
        const { sort } = store.get();
        const direction = sort?.column === column && sort.direction === "ascending" ? "descending" : "ascending";
        return change("sort", { column, direction }, { reason: event ? "item-press" : "imperative", event });
      },
      point(row, from) {
        if (from === "pointer") pointed = row;
        else {
          keyed = row;
          if (row !== null) pointed = null;
        }
        highlight();
      },
      unpoint(row) {
        if (pointed === row) pointed = null;
        if (keyed === row) keyed = null;
        highlight();
      },
      watch(el) {
        const observer = new MutationObserver(track);
        observer.observe(el, { subtree: true, attributeFilter: ["hidden", "data-disabled", "data-readonly"] });
        return () => observer.disconnect();
      },
      reset() {
        const { value, defaultValue } = context.options();
        // Without a default, a controlled selection stays the app's.
        if (value !== undefined && defaultValue === undefined) return;
        change("value", defaultValue ?? [], { reason: "reset" });
      },
      reject() {
        store.set({ invalid: true });
        roving.focus();
      },
      rows: () => rows().map((row) => ({ value: row.key, label: labelOf(row.el) })),
      setValue: (value) => change("value", value, { reason: "imperative" }),
      toggle: (row) => toggle(row, { reason: "imperative" }),
      toggleAll: () => toggleAll({ reason: "imperative" }),
      clear: () => clear({ reason: "imperative" }),
      focus: (row) => roving.focus(row),
    };
  },
  slots: (slot) => {
    const none = { none: "The rows and their controls take focus and handle the keys." };
    const selected = ({ value, gone }: State) => (gone.length ? value.filter((id) => !gone.includes(id)) : value);

    /** A header or footer row: a stop for the arrows, but never the first one, and never selected. */
    const band = () =>
      slot<{ id?: string }>({
        role: "row",
        props: { id: "id" },
        selects: selects({ focused: ({ key }) => [controlKey(undefined, key), null] }),
        attrs: () => ({ tabindex: "-1" }),
        live: live((state, { key, api }) => ({
          tabindex: api.tabIndex(state, controlKey(undefined, key), { kind: "band" }),
        })),
        on: { keydown: (event, { el, key, api }) => api.keydown(event, el, controlKey(undefined, key)) },
        bind: (el, part) => part.api.join(el, controlKey(undefined, part.key), () => ({ kind: "band" })),
      });

    return {
      root: slot<object, { selected: string[]; invalid: boolean }>({
        state: (state) => ({ selected: selected(state), invalid: state.invalid }),
        attrs: (state) => ({ "data-invalid": state.invalid ? "" : undefined }),
      }),
      title: slot({ attrs: (_state, { id }) => ({ id: `${id}-title` }) }),
      description: slot({
        attrs: (_state, { id }) => ({ id: `${id}-description` }),
        bind: (_el, { store }) => {
          store.set({ described: true });
          return () => store.set({ described: false });
        },
      }),
      /** What's selected and which row focus was last in, for a toolbar beside the grid. */
      selection: slot<object, { selected: string[]; focused: string | null; invalid: boolean }>({
        state: (state) => ({ selected: selected(state), focused: state.active, invalid: state.invalid }),
      }),
      scroll: slot({}),
      content: slot({
        role: "grid",
        keys: none,
        attrs: (state, { id }) => ({
          // Focus lands here once the last row has gone.
          tabindex: "-1",
          "aria-labelledby": `${id}-title`,
          "aria-multiselectable": state.mode === "none" ? undefined : String(state.mode === "multiple"),
        }),
        live: live((state, { id }) => ({
          "aria-describedby": state.described ? `${id}-description` : undefined,
        })),
        bind: (el, { api }) => api.watch(el),
        on: {
          pointerleave: (event, { api }) => {
            if (event.pointerType !== "touch") api.point(null, "pointer");
          },
        },
      }),
      highlight: slot({
        attrs: () => ({ "aria-hidden": "true" }),
        live: live((state) => ({ "data-visible": state.highlighting ? "" : undefined })),
      }),
      header: slot({ role: "rowgroup" }),
      body: slot({ role: "rowgroup" }),
      footer: slot({ role: "rowgroup" }),
      "header-row": band(),
      "footer-row": band(),
      row: slot<GridListRowProps, { selected: boolean | "indeterminate"; disabled: boolean; readOnly: boolean }>({
        role: "row",
        props: { value: "string", disabled: "boolean", readOnly: "boolean", hidden: "boolean", members: "value" },
        selects: selects({
          focused: ({ key }) => [key, null],
          value: ({ key, props }) => props.members ?? [key],
          highlighted: ({ key }) => [key],
        }),
        state: (state, part) => {
          const checked = checkedOf(idsOf(part), state.value);
          return {
            selected: checked === "mixed" ? "indeterminate" : checked === "true",
            disabled: !!part.props.disabled,
            readOnly: !!part.props.readOnly,
          };
        },
        attrs: (state, part) => ({
          tabindex: "-1",
          hidden: part.props.hidden ? "" : undefined,
          "aria-selected":
            state.mode === "none" ? undefined : String(checkedOf(idsOf(part), state.first.value) === "true"),
          "aria-disabled": part.props.disabled ? "true" : undefined,
          "data-disabled": part.props.disabled ? "" : undefined,
          "data-readonly": part.props.readOnly ? "" : undefined,
        }),
        live: live((state, part) => ({
          tabindex: part.api.tabIndex(state, part.key, { kind: "row", ...part.props }),
          "aria-selected": state.mode === "none" ? undefined : String(checkedOf(idsOf(part), state.value) === "true"),
          "data-highlighted": state.highlighted === part.key ? "" : undefined,
        })),
        on: {
          keydown: (event, { el, key, api }) => api.keydown(event, el, key),
          focus: (event, { el, key, api }) => {
            if (event.target === el && isFocusFromKeyboard()) api.point(key, "keyboard");
          },
          blur: (event, { el, api }) => {
            if (event.target === el) api.point(null, "keyboard");
          },
          pointerenter: (event, { key, api }) => {
            if (event.pointerType !== "touch") api.point(key, "pointer");
          },
          pointerleave: (event, { api }) => {
            if (event.pointerType !== "touch") api.point(null, "pointer");
          },
        },
        bind: (el, part) => {
          const leave = part.api.join(el, part.key, () => ({ kind: "row", ...part.props }));
          return () => {
            leave();
            part.api.unpoint(part.key);
          };
        },
      }),
      "column-header": slot<{ value?: string }>({
        role: "columnheader",
        focus: none,
        props: { value: "string" },
        attrs: ({ first }, { props }) => ({
          "aria-sort": first.sort?.column === props.value ? first.sort?.direction : undefined,
        }),
        live: live(({ sort }, { props }) => ({
          "aria-sort": sort && sort.column === props.value ? sort.direction : undefined,
        })),
      }),
      "row-header": slot<{ value?: string }>({
        role: "rowheader",
        focus: none,
        props: { value: { kind: "string", from: "row", required: true } },
        attrs: (_state, { id, key }) => ({ id: `${id}-header-${idPart(key)}` }),
      }),
      cell: slot({ role: "gridcell", focus: none }),
      /** Any control in a row: the arrows reach it, Tab doesn't. */
      action: slot<{ id?: string; row?: string; disabled?: boolean | undefined; hidden?: boolean | undefined }>({
        props: {
          id: "id",
          row: { kind: "string", from: "row.value" },
          disabled: { kind: "boolean", from: "row.disabled" },
          hidden: { kind: "boolean", from: "row.hidden" },
        },
        selects: selects({ focused: ({ key, props }) => [controlKey(props.row, key), null] }),
        attrs: (_state, { props }) => ({
          tabindex: "-1",
          "aria-disabled": props.disabled ? "true" : undefined,
          "data-disabled": props.disabled ? "" : undefined,
        }),
        live: live((state, { key, props, api }) => ({
          tabindex: api.tabIndex(state, controlKey(props.row, key), { kind: "control", ...props }),
        })),
        on: { keydown: (event, { el, key, props, api }) => api.keydown(event, el, controlKey(props.row, key)) },
        bind: (el, part) => {
          const { row } = part.props;
          const leave = part.api.join(el, controlKey(row, part.key), () => ({ kind: "control", ...part.props }));
          // `aria-disabled` keeps focus where it is, so the press has to be stopped here, before the author's own handler.
          const stop = (event: MouseEvent) => {
            if (!part.props.disabled) return;
            event.preventDefault();
            event.stopImmediatePropagation();
          };
          el.addEventListener("click", stop, true);
          return () => {
            leave();
            el.removeEventListener("click", stop, true);
          };
        },
      }),
      /** Selects its row. Named after its row header: "Select Ada". */
      check: slot<
        {
          value?: string;
          label?: string;
          disabled?: boolean | undefined;
          readOnly?: boolean | undefined;
          hidden?: boolean | undefined;
          members?: readonly string[] | undefined;
        },
        { checked: boolean | "indeterminate" }
      >({
        role: "checkbox",
        focus: "roving",
        props: {
          value: { kind: "string", from: "row", required: true },
          label: "string",
          disabled: { kind: "boolean", from: "row" },
          readOnly: { kind: "boolean", from: "row" },
          hidden: { kind: "boolean", from: "row" },
          members: { kind: "value", from: "row" },
        },
        present: (state) => state.mode !== "none",
        selects: selects({
          focused: ({ key }) => [controlKey(key, "check"), null],
          value: ({ key, props }) => props.members ?? [key],
        }),
        state: (state, { key, props }) => {
          const checked = checkedOf(props.members ?? [key], state.value);
          return { checked: checked === "mixed" ? "indeterminate" : checked === "true" };
        },
        attrs: ({ first }, { id, key, props }) => ({
          type: "button",
          tabindex: "-1",
          id: `${id}-check-${idPart(key)}`,
          "aria-label": props.label ?? "Select",
          "aria-labelledby": `${id}-check-${idPart(key)} ${id}-header-${idPart(key)}`,
          "aria-checked": checkedOf(props.members ?? [key], first.value),
          "aria-disabled": props.disabled ? "true" : undefined,
          "aria-readonly": props.readOnly ? "true" : undefined,
        }),
        live: live((state, { key, props, api }) => ({
          tabindex: api.tabIndex(state, controlKey(key, "check"), { kind: "control", ...props }),
          "aria-checked": checkedOf(props.members ?? [key], state.value),
        })),
        press: ({ key, api }, event) => api.press(key, event),
        on: { keydown: (event, { el, key, api }) => api.keydown(event, el, controlKey(key, "check")) },
        bind: (el, part) =>
          part.api.join(el, controlKey(part.key, "check"), () => ({ kind: "control", row: part.key, ...part.props })),
      }),
      "select-all": slot<{ id?: string }, { checked: boolean | "indeterminate" }>({
        role: "checkbox",
        focus: "roving",
        props: { id: "id" },
        present: (state) => state.mode === "multiple",
        selects: selects({ focused: ({ key }) => [controlKey(undefined, key), null] }),
        state: ({ all }) => ({ checked: all === "mixed" ? "indeterminate" : all === "true" }),
        attrs: ({ first }) => ({
          type: "button",
          tabindex: "-1",
          "aria-label": "Select all",
          "aria-checked": first.all,
        }),
        live: live((state, { key, api }) => ({
          tabindex: api.tabIndex(state, controlKey(undefined, key), { kind: "control" }),
          "aria-checked": state.all,
        })),
        press: ({ api }, event) => api.pressAll(event),
        on: { keydown: (event, { el, key, api }) => api.keydown(event, el, controlKey(undefined, key)) },
        bind: (el, part) => part.api.join(el, controlKey(undefined, part.key), () => ({ kind: "control" })),
      }),
      /** Sorts by the column header around it: ascending first, then the other way. */
      sort: slot<{ value?: string }, { direction: GridListSortState["direction"] | null }>({
        role: "button",
        focus: "roving",
        props: { value: { kind: "string", from: "column-header", required: true } },
        selects: selects({ focused: ({ key }) => [controlKey(undefined, `sort-${key}`), null] }),
        state: ({ sort }, { key }) => ({ direction: sort?.column === key ? sort.direction : null }),
        attrs: () => ({ type: "button", tabindex: "-1" }),
        live: live((state, { key, api }) => ({
          tabindex: api.tabIndex(state, controlKey(undefined, `sort-${key}`), { kind: "control" }),
        })),
        press: ({ key, api }, event) => api.sortBy(key, event),
        on: { keydown: (event, { el, key, api }) => api.keydown(event, el, controlKey(undefined, `sort-${key}`)) },
        bind: (el, part) =>
          part.api.join(el, controlKey(undefined, `sort-${part.key}`), () => ({ kind: "control" })),
      }),
      /** Holds the hidden inputs a form submits and validates. */
      fields: slot<object, { selected: string[] }>({
        present: (state) => state.mode !== "none" && (state.name !== undefined || state.required),
        state: (state) => ({ selected: state.name === undefined ? [] : selected(state) }),
        attrs: () => ({ hidden: "" }),
        bind: (el, { store, api }) => {
          const page = el.ownerDocument;
          const onReset = (event: Event) => {
            const { form } = store.get();
            const own = form === undefined ? el.closest("form") : page.getElementById(form);
            if (event.target === own && !event.defaultPrevented) api.reset();
          };
          page.addEventListener("reset", onReset);
          return () => page.removeEventListener("reset", onReset);
        },
      }),
      field: slot<{ value: string }>({
        props: { value: "string" },
        attrs: ({ name, form }, { key }) => ({ type: "hidden", name, form, value: key }),
      }),
      /** A nameless text input, since the browser never validates `type="hidden"`. */
      validity: slot({
        present: (state) => state.required,
        attrs: (state) => ({
          type: "text",
          form: state.form,
          required: "",
          tabindex: "-1",
          "aria-hidden": "true",
          value: selected(state).length > 0 ? "selected" : "",
        }),
        on: {
          invalid: (event, { api }) => {
            // The browser can't focus a hidden input, so it would block the form and say nothing.
            event.preventDefault();
            api.reject();
          },
        },
      }),
    };
  },
  agent: {
    actions: ["setValue", "toggle", "toggleAll", "clear", "sortBy"],
    items: (api) => api.rows(),
  },
});
